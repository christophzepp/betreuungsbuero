import {transportPanel} from './transport-panel.ts';
import {transcriptPanel} from './transcript.ts';
import {inspectFiles} from './preflight.ts';
import {renderForm} from './forms.ts';
import {openFormFile,captureFormFile,formRestriction,type PortableForm} from '@betreuungsbuero/offline/portable';
import {openPdfBundle,pdfReady,portablePdf,sha256} from './pdf.ts';
import {settingsImport} from './settings.ts';
import {openPortable, capturePortable, isDocument, type PortableWork} from '@betreuungsbuero/offline/portable';
import {maxEnvelopeBytes, type Vault} from '@betreuungsbuero/offline/crypto';
import {OfflineError, requireValue} from '@betreuungsbuero/offline/model';
import {leaseCurrent} from '@betreuungsbuero/offline/policy';
import {topicOptions, targetOptions, type DocumentationFields} from '@betreuungsbuero/contracts/documentation';
const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => element<HTMLInputElement>(id);
let form:Vault<PortableForm>|null=null, formChanges:(()=>Record<string,unknown>)|null=null;
let captured:ReturnType<typeof captureFormFile>|null=null;
let capturedWork:ReturnType<typeof capturePortable>|null=null;
let vault: Vault<PortableWork> | null = null, busy = false, dirty = false, offered = '', verified = false, sourceText = '';
const bindTranscript=transcriptPanel();
const status = (text: string) => { element('status').textContent = text; };
function setBusy(next:boolean){
  busy=next;
  for(const id of ['package-controls','password','inspect','input','verify','pdf-form','pdf-resource','pdf-internal','pdf-download','download'])
    input(id).disabled=busy;
  element<HTMLFieldSetElement>('fields').disabled=busy||!!(form&&formRestriction(form))
    ||!!(vault&&(!leaseCurrent(vault.envelope.scope)||['sending','conflict'].includes(vault.work.phase)));
  protect();
}
function protect() { element<HTMLButtonElement>('lock').disabled = busy || dirty || (!!offered && !verified); }
async function run(action: () => Promise<void>) {
  if (busy) return;
  setBusy(true);element('error').hidden=true;
  try { await action(); }
  catch (error) { element('error').textContent = error instanceof OfflineError ? error.message : 'Datei oder Aktion konnte nicht bestätigt werden. Die sichtbaren Angaben bleiben erhalten.'; element('error').hidden = false; }
  finally { input('password').value='';setBusy(false); }
}
async function read(file: File) {
  requireValue(file.size <= maxEnvelopeBytes, 'Die Arbeitsdatei ist zu groß.'); return file.text();
}
function choices(id: string, known: readonly (readonly [string, string])[], selected: string[]) {
  const box = element(id); box.querySelectorAll('label').forEach(e => e.remove());
  for (const [value, label] of [...known, ...selected.filter(s => !known.some(([key]) => key === s)).map(s => [s, 'Bisherige Zuordnung: ' + s])]) {
    const line = document.createElement('label'), check = document.createElement('input');
    line.className = 'choice'; check.type = 'checkbox'; check.value = value; check.checked = selected.includes(value); line.append(check, document.createTextNode(label)); box.append(line);
  }
}
function render() {
  capturedWork=null;
  element('opening').hidden = true; element('working').hidden = false;
  element('form-fields').hidden=element('form-help').hidden=!form;
  element('return-help').hidden=!!form;element('pdf-form').hidden=!form;
  element('pdf-internal-choice').hidden=true;
  if(form){
    captured=null;
    element('note-fields').hidden=element('document-fields').hidden=true;
    formChanges=renderForm(form);
    bindTranscript(form.work.version===3?element<HTMLTextAreaElement>('form-note'):null);return;
  }
  requireValue(vault); const work = vault.work;
  element('title').textContent = work.title; element('scope').textContent = `Büroadresse: ${vault.envelope.scope.origin} · Nutzer: ${vault.envelope.scope.actor} · Fall: ${work.caseId}`;
  element('phase').textContent = `Ausgangsversion: ${work.baseRevision} · Dateifassung: ${vault.envelope.generation} · ${work.phase === 'confirmed' ? 'mit gespeicherter Serverquittung' : 'keine neue Serverbestätigung'}`;
  element('lease').textContent = vault.envelope.scope.lease ? `Offlinefrist: ${vault.envelope.scope.lease[0]} · ${leaseCurrent(vault.envelope.scope) ? 'freigegeben' : 'abgelaufen; Datei bleibt lesbar und exportierbar'}` : 'Diese Versuchskopie enthält keine zeitliche Offlinefreigabe.';
  element<HTMLFieldSetElement>('fields').disabled = !leaseCurrent(vault.envelope.scope) || ['sending', 'conflict'].includes(work.phase);
  bindTranscript(element<HTMLTextAreaElement>(isDocument(work)?'internal-note':'note'));
  element('pdf-internal-choice').hidden = !isDocument(work);
  element('note-fields').hidden = isDocument(work); element('document-fields').hidden = !isDocument(work);
  if (isDocument(work)) {
    input('detail').value = work.fields.freeDetail; input('internal-note').value = work.fields.note; input('relevant').checked = work.fields.reportRelevant;
    choices('topics', topicOptions, work.fields.topicCodes); choices('targets', targetOptions, work.fields.reportTargets);
    element('baseline').textContent = JSON.stringify(work.baseFields, null, 2);
  } else { input('note').value = work.note; element('baseline').textContent = work.baseNote; }
}
function value(): string | DocumentationFields {
  requireValue(vault);
  if (!isDocument(vault.work)) return input('note').value;
  const selected = (id: string) => Array.from(element(id).querySelectorAll<HTMLInputElement>('input:checked')).map(e => e.value);
  return {...vault.work.fields, freeDetail: input('detail').value, note: input('internal-note').value, reportRelevant: input('relevant').checked, topicCodes: selected('topics'), reportTargets: selected('targets')};
}
function expired(){
  const scope=(form??vault)?.envelope.scope;
  if(!scope?.lease||leaseCurrent(scope))return false;
  element<HTMLFieldSetElement>('fields').disabled=true;
  element('lease').textContent=dirty&&(captured||capturedWork)?'Offlinefrist abgelaufen. Vor Fristablauf erfasste Änderungen jetzt verschlüsselt herunterladen.':'Offlinefrist abgelaufen. Nur Lesen und Sichern möglich.';
  return true;
}
setInterval(expired,1000);
addEventListener('pageshow',expired);
document.addEventListener('visibilitychange',expired);
element('fields').addEventListener('beforeinput',e=>{if(expired())e.preventDefault();});
element('fields').addEventListener('input', e => {
  if((e.target as HTMLElement).closest('#transcript'))return;
  if(expired()){
    status('Die letzte Eingabe kam nach dem Fristende. Nur vorher erfasste Änderungen werden gesichert.');return;
  }
  captured=null;capturedWork=null;
  try{
    if(form&&formChanges){
      const changes=formChanges();dirty=Object.keys(changes).length>0;
      if(dirty)captured=captureFormFile(form,changes);
    }else if(vault){
      const inputValue=value();
      dirty=JSON.stringify(inputValue)!==JSON.stringify(isDocument(vault.work)?vault.work.fields:vault.work.note);
      if(dirty)capturedWork=capturePortable(vault,inputValue);
    }
  }catch{dirty=true;verified=false;status('Der Entwurf ist ungültig oder zu groß. Bitte Eingabe prüfen und kürzen.');protect();return;}
  verified = false; status(dirty ? 'Ungesicherte Eingabe – bitte eine neue verschlüsselte Datei herunterladen und zur Leseprüfung öffnen.' : 'Angaben unverändert; Speicherung einer angebotenen Datei gegebenenfalls noch prüfen.'); protect();
});
input('inspect').addEventListener('change',()=>{
  const files=Array.from(input('inspect').files??[]);input('inspect').value='';
  if(!files.length)return;
  void run(async()=>{
    element('results').replaceChildren();status('Dateien werden einzeln geöffnet und geprüft.');
    const report=await inspectFiles(files,input('password').value);
    for(const text of report){const item=document.createElement('li');item.textContent=text;element('results').append(item);}
    status('Dateiprüfung beendet. Hinweise je Datei beachten. Alle Originale bleiben unverändert.');
  });
});
const clearPackage=transportPanel(run,openFile);
async function openFile(file:File){
    requireValue(!vault&&!form, 'Zuerst die geöffnete Arbeitsdatei schließen.');
    const originalText=await read(file), password=input('password').value;
    if(JSON.parse(originalText)?.scope?.mode==='form-draft')form=await openFormFile(originalText,password);
    else vault=await openPortable(originalText,password);
    clearPackage();sourceText=originalText;
    dirty = false; offered = ''; verified = false; render(); status('Arbeitsdatei geprüft und im Arbeitsspeicher geöffnet. Die Ausgangsdatei bleibt unverändert.');
}
input('input').addEventListener('change', () => {
  const file=input('input').files?.[0];input('input').value='';
  if(file)void run(()=>openFile(file));
});
element('download').addEventListener('click', () => void run(async () => {
  requireValue(form||vault);
  requireValue(!dirty||(form?captured:capturedWork),'Bitte zuerst die Eingabe prüfen und kürzen.');
  const updatedForm=form&&dirty?await captured!():form;
  const updatedWork=vault&&dirty?await capturedWork!():vault;
  const next=updatedForm??updatedWork;requireValue(next);
  const text = JSON.stringify(next.envelope), url = URL.createObjectURL(new Blob([text], {type:'application/octet-stream'}));
  const link = document.createElement('a'); link.href = url; link.download = form?`formularentwurf-${next.envelope.vaultId}-${next.envelope.generation}.json`:`arbeitsdatei-${next.envelope.vaultId}-${next.envelope.generation}.bbdata`; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  form=updatedForm;vault=updatedWork;
  sourceText = text; offered = text; dirty = false; verified = false; render();
  status('Verschlüsselte Datei zum Download angeboten. Noch keine bestätigte Speicherung. Bitte die heruntergeladene Datei zur Leseprüfung auswählen.');
}));
input('verify').addEventListener('change', () => {
  const file = input('verify').files?.[0]; if (!file) return;
  void run(async () => { requireValue(!!offered && !dirty, 'Zuerst den aktuellen Stand als Datei herunterladen.'); requireValue(await read(file) === offered, 'Die ausgewählte Datei stimmt nicht mit der angebotenen Fassung überein.'); verified = true; status('Heruntergeladene Datei bytegleich gelesen. Speicherort und getrennte Sicherung selbst prüfen. Noch keine Serverübertragung.'); }); input('verify').value = '';
});
element('lock').addEventListener('click', () => {
  if (busy || dirty || (offered && !verified)) return;
  element('pdf-fields').replaceChildren();bindTranscript(null);element('results').replaceChildren();form=null;formChanges=null;captured=null;element('form-fields').replaceChildren();
  vault = null; sourceText = ''; offered = ''; verified = false; input('pdf-internal').checked = false;
  for (const id of ['note', 'detail', 'internal-note', 'password']) input(id).value = '';
  for (const id of ['title','scope','phase','lease','baseline']) element(id).textContent = '';
  for (const id of ['topics','targets']) element(id).querySelectorAll('label').forEach(e => e.remove());
  input('relevant').checked = false; element('working').hidden = true; element('opening').hidden = false; status('Arbeitsdatei geschlossen und Angaben geleert.');
});
input('pdf-resource').addEventListener('change',()=>{const file=input('pdf-resource').files?.[0];input('pdf-resource').value='';if(!file)return;void run(async()=>{await openPdfBundle(file);element('pdf-status').textContent='PDF-Erweiterung und Schrift geprüft. Für diese geöffnete Programmdatei verfügbar.';});});
element('pdf-download').addEventListener('click',()=>void run(async()=>{
  const active=form??vault;
  requireValue(active&&!dirty&&(!offered||verified),'Zuerst den aktuellen Stand als verschlüsselte Datei herunterladen und zur Leseprüfung auswählen.');
  requireValue(pdfReady(),'Bitte zuerst die zugehörige PDF-Erweiterung öffnen.');
  const props={scope:active.envelope.scope,generation:active.envelope.generation,sourceSha256:await sha256(new TextEncoder().encode(sourceText)),capturedAt:new Date().toISOString(),includeInternal:input('pdf-internal').checked};
  const inputValue=form?{...props,work:form.work,selectedFields:Array.from(element('pdf-fields').querySelectorAll<HTMLInputElement>('input:checked'),e=>e.value)}:{...props,work:vault!.work};
  let bytes:Uint8Array;try{bytes=await portablePdf(inputValue);}catch(error){throw new OfflineError('PDF_FAILED',error instanceof Error?error.message:'PDF konnte nicht erstellt werden.');}
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'})),link=document.createElement('a');link.href=url;link.download=`lokale-arbeitskopie-${active.envelope.generation}.pdf`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);status('Lokale PDF-Arbeitskopie zum Download angeboten. Die verschlüsselte Arbeitsdatei bleibt unverändert. Keine Serverübertragung.');
}));
addEventListener('beforeunload', e => { if (busy || dirty || (offered && !verified)) { e.preventDefault(); e.returnValue = ''; } });
settingsImport();
if (globalThis.crypto?.subtle && typeof FileReader !== 'undefined') element('startup-notice').remove();
else { element<HTMLFieldSetElement>('package-controls').disabled=true; input('inspect').disabled = input('input').disabled = true; element('startup-notice').textContent = 'Dieser Browser stellt die benötigte Verschlüsselung beim Dateistart nicht bereit. Bitte den Außendienst an der Büroadresse verwenden. Die Arbeitsdatei bleibt unverändert.'; }
