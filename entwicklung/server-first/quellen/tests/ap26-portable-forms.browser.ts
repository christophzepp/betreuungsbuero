import {portablePdfText} from './helpers/portable-pdf-reader.ts';
import {createHash} from 'node:crypto';
import {test,expect} from '@playwright/test';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {openFormFile,openPortable,isDocument} from '@betreuungsbuero/offline/portable';
import {initialWork,parseWork} from '@betreuungsbuero/offline/model';
import {documentInitial,parseDocumentWork} from '@betreuungsbuero/offline/documentation';
import {initialCareDraft,parseCareDraft} from '@betreuungsbuero/offline/care-draft';
import {initialDraft,parseFormDraft} from '@betreuungsbuero/offline/draft-state';
import {createVault} from '@betreuungsbuero/offline/vault-crypto';
import type {Scope} from '@betreuungsbuero/offline/vault-model';

const password='Synthetische Prüfung!',caseId=crypto.randomUUID();
const scope:Scope={origin:'https://test.invalid',installationId:crypto.randomUUID(),actor:'editor',deviceId:crypto.randomUUID(),mode:'form-draft',lease:[new Date(Date.now()+3600000).toISOString(),1]};
const upload=(text:string)=>({name:'geheim.json',mimeType:'application/json',buffer:Buffer.from(text)});
const app=pathToFileURL(resolve('build/portable/app.html')).href;
test('AP26 portable care file checks versions, saves a separate copy and enforces byte verification before closing',async({page},info)=>{
  if(info.project.name==='chromium-no-js'){
    await page.goto(app);await expect(page.locator('#startup-notice')).toContainText('JavaScript');return;
  }
  const requests:string[]=[];page.on('request',req=>requests.push(req.url()));
  const work=initialCareDraft({caseId,kind:'care',section:'person',entryId:''},5,{firstName:'Alt',lastName:'Unverändert\r\nä'});
  const data=await createVault(work,scope,password,parseCareDraft),text=JSON.stringify(data.envelope);
  await page.goto(app);await page.locator('#password').fill(password);
  await page.getByText('Vor einem Programmwechsel Dateien prüfen').click();
  await page.locator('#inspect').setInputFiles([upload(text),upload('{"format":9}')]);
  await expect(page.locator('#results')).toContainText('Datenformat 4');
  await expect(page.locator('#results')).toContainText('Unbekannte Dateifassung');
  await expect(page.locator('#results')).not.toContainText('geheim');
  await page.locator('#password').fill(password);await page.locator('#input').setInputFiles(upload(text));
  const first=page.getByLabel('Vorname',{exact:true});await expect(first).toHaveValue('Alt');
  await first.fill('Neu <img src=x>');await expect(page.locator('#lock')).toBeDisabled();
  await expect(page.locator('#pdf-fields input:checked')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const wait=page.waitForEvent('download');await page.locator('#download').click();
  const result=await wait;expect(result.suggestedFilename()).toMatch(/\.json$/);
  const returned=await readFile(await result.path(),'utf8');expect(returned).not.toContain('Neu <img');
  expect((await openFormFile(returned,password)).work.values).toEqual({...work.values,firstName:'Neu <img src=x>'});
  await page.locator('#verify').setInputFiles(upload(text));await expect(page.locator('#error')).toContainText('stimmt nicht');
  await expect(page.locator('#lock')).toBeDisabled();await page.locator('#verify').setInputFiles(upload(returned));
  await expect(page.locator('#lock')).toBeEnabled();
  await page.locator('#pdf-output summary').click();
  await page.locator('#pdf-resource').setInputFiles(resolve('build/portable-pdf/pdf-erweiterung.bbpdf'));
  await expect(page.locator('#pdf-status')).toContainText('Schrift geprüft');
  await page.locator('#pdf-download').click();await expect(page.locator('#error')).toContainText('Formularfelder');
  await page.getByLabel('PDF · Vorname',{exact:true}).check();
  const pdf=page.waitForEvent('download');await page.locator('#pdf-download').click();
  const pdfText=(await portablePdfText(await readFile(await (await pdf).path()))).join(' ');
  expect(pdfText).toContain('Neu <img src=x>');expect(pdfText).not.toContain('Unverändert');
  expect(pdfText.replaceAll(' ','')).toContain(createHash('sha256').update(returned).digest('hex'));
  await page.locator('#lock').click();await expect(page.locator('#form-fields input')).toHaveCount(0);
  expect(requests.filter(url=>/^https?:/.test(url))).toEqual([]);
});
test('AP26 expired offline forms stay read-only and can be rescued',async({page},info)=>{
  if(info.project.name==='chromium-no-js'){
    await page.goto(app);await expect(page.locator('#working')).toBeHidden();return;
  }
  const work=initialDraft({caseId,kind:'health',entryId:null},4,{note:'Notiz'});
  const data=await createVault(work,{...scope,lease:['2000-01-01T00:00:00Z',1]},password,parseFormDraft);
  await page.goto(app);await page.locator('#password').fill(password);
  await page.locator('#input').setInputFiles(upload(JSON.stringify(data.envelope)));
  await expect(page.locator('#lease')).toContainText('abgelaufen');
  await expect(page.locator('#form-note')).toBeDisabled();await expect(page.locator('#download')).toBeEnabled();
});

test('AP14/26 transcript stays separate until the source and case have been checked',async({page},info)=>{
  if(info.project.name==='chromium-no-js'){
    await page.goto(app);await expect(page.locator('#source-player')).toBeHidden();return;
  }
  const work=initialDraft({caseId,kind:'health',entryId:null},4,{note:'Alt'});
  const data=await createVault(work,scope,password,parseFormDraft);
  await page.goto(app);await page.locator('#password').fill(password);
  await page.locator('#input').setInputFiles(upload(JSON.stringify(data.envelope)));
  await page.locator('#transcript summary').click();
  const wav=Buffer.alloc(8044);wav.write('RIFF');wav.writeUInt32LE(8036,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);
  wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(8000,40);wav.fill(128,44);
  await page.locator('#audio-file').setInputFiles({name:'memo.wav',mimeType:'audio/wav',buffer:wav});
  const digest=createHash('sha256').update(wav).digest('hex');
  await expect(page.locator('#source-hash')).toContainText(digest);
  const text='<img src=x> – Wortlaut';
  await page.locator('#transcript-file').setInputFiles({name:'memo.txt',mimeType:'text/plain',buffer:Buffer.from(text)});
  await expect(page.locator('#transcript-preview')).toHaveText(text);
  await expect(page.locator('#transcript-preview img')).toHaveCount(0);
  await page.locator('#append-transcript').click();await expect(page.locator('#form-note')).toHaveValue('Alt');
  await page.locator('#time-mark').check();await page.locator('#audio-review').check();
  await page.locator('#append-transcript').click();
  await expect(page.locator('#form-note')).toHaveValue('Alt\n\n[Geprüftes Transkript · Audio SHA-256 '+digest+' · Sekunde 0]\n'+text);
  await expect(page.locator('#lock')).toBeDisabled();await expect(page.locator('#transcript-preview')).toHaveText('');
  await expect(page.locator('#source-player')).not.toHaveAttribute('src',/./);
});

test('AP14 stopping during pause releases the microphone and keeps both chunks',async({page},info)=>{
  if(info.project.name==='chromium-no-js'){
    await page.goto(app);await expect(page.locator('#startup-notice')).toBeVisible();return;
  }
  await page.route('https://test.invalid/**',route=>route.fulfill({contentType:'text/html',body:
    '<section id="file-upload" data-scope="office" data-id="entry"><input type="file"><button>Upload</button><p role="status"></p></section>'+
    '<section id="voice-recorder" hidden><input type="checkbox" data-protect><input data-password><button data-restore></button><p data-local-status></p>'+
    '<button data-record>Start</button><button data-stop>Stopp</button><button data-discard></button><audio hidden></audio><a data-save hidden></a><p role="status"></p></section>'}));
  await page.goto('https://test.invalid/');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){document.body.dataset.stopped='yes';}}]})}});
    class Recorder{
      static isTypeSupported(){return true;}
      state='inactive';mimeType='audio/webm';ondataavailable?:(e:{data:Blob})=>void;onstop?:()=>void;
      start(){this.state='recording';this.ondataavailable?.({data:new Blob(['begin'])});}
      pause(){this.state='paused';}resume(){this.state='recording';}
      stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['end'])});this.onstop?.();}
    }
    Object.defineProperty(window,'MediaRecorder',{configurable:true,value:Recorder});
  });
  await page.addScriptTag({content:await readFile('build/file-tools/tools.js','utf8'),type:'module'});
  await page.locator('[data-record]').click();await page.getByText('Aufnahme pausieren').click();
  await expect(page.locator('#voice-recorder [role=status]')).toContainText('Mikrofon bleibt geöffnet');
  await page.getByText('Aufnahme fortsetzen').click();await page.getByText('Aufnahme pausieren').click();
  await page.locator('[data-stop]').click();
  await expect(page.locator('#voice-recorder [role=status]')).toContainText('Aufnahme bereit');
  await expect(page.locator('body')).toHaveAttribute('data-stopped','yes');
  expect(await page.locator('#file-upload input').evaluate((e:HTMLInputElement)=>e.files![0].text())).toBe('beginend');
});

test('AP24/26 offline package verifies exact bytes, lists only authenticated entries and reopens an individual file',async({page,javaScriptEnabled})=>{
  await page.goto(app);
  if(javaScriptEnabled===false){await expect(page.locator('#package-list li')).toHaveCount(0);return;}
  const work=initialDraft({caseId,kind:'health',entryId:null},4,{note:'Paketnotiz'});
  const data=await createVault(work,scope,password,parseFormDraft),source=JSON.stringify(data.envelope,null,2);
  await page.getByText('Verschlüsselte Arbeitsdateien gemeinsam mitnehmen').click();
  await page.locator('#password').fill(password);const wait=page.waitForEvent('download');
  await page.locator('#package-create').setInputFiles(upload(source));
  const bundle=await readFile(await (await wait).path());
  await page.locator('#password').fill(password);
  await page.locator('#package-open').setInputFiles({name:'paket.bbpack',mimeType:'application/octet-stream',buffer:bundle});
  await expect(page.locator('#package-info')).toContainText('bytegleich zurückgelesen');
  await expect(page.locator('#package-list')).toContainText(caseId);
  const second=page.waitForEvent('download');
  await page.getByText('Original speichern').click();
  expect(await readFile(await (await second).path(),'utf8')).toBe(source);
  await page.locator('#password').fill(password);await page.getByText('Einzeln öffnen').click();
  await expect(page.locator('#form-note')).toHaveValue('Paketnotiz');
  await expect(page.locator('#package-list li')).toHaveCount(0);
});

test('AP13/26 expiry while typing freezes the form and keeps the last captured change downloadable',async({page,javaScriptEnabled})=>{
  await page.goto(app);
  if(javaScriptEnabled===false){await expect(page.locator('#working')).toBeHidden();return;}
  const work=initialDraft({caseId,kind:'health',entryId:null},4,{note:'Anfang'});
  const data=await createVault(work,scope,password,parseFormDraft);
  await page.locator('#password').fill(password);await page.locator('#input').setInputFiles(upload(JSON.stringify(data.envelope)));
  await page.locator('#form-note').fill('Rechtzeitig erfasst');
  await page.evaluate((expiry)=>{Date.now=()=>expiry;document.dispatchEvent(new Event('visibilitychange'));},Date.parse(scope.lease![0])+1);
  await expect(page.locator('#form-note')).toBeDisabled();
  await expect(page.locator('#lease')).toContainText('Vor Fristablauf');
  const wait=page.waitForEvent('download');await page.locator('#download').click();
  const saved=await readFile(await (await wait).path(),'utf8');
  expect((await openFormFile(saved,password)).work.values).toEqual({note:'Rechtzeitig erfasst'});
  await page.locator('#verify').setInputFiles(upload(saved));
  await expect(page.locator('#form-note')).toBeDisabled();
  await expect(page.locator('#lock')).toBeEnabled();
  const office={...scope,mode:'poc' as const},base={caseId,title:'Test',revision:4,canWrite:true};
  const fields={freeDetail:'Anfang',note:'Intern',reportRelevant:false,topicCodes:[],reportTargets:[]};
  for(const id of ['#note','#detail']){
    const original=id==='#note'?await createVault(initialWork({...base,note:'Anfang'}),office,password,parseWork):
      await createVault(documentInitial({...base,entryId:crypto.randomUUID(),date:'2026-10-09',actor:'editor',attachmentCount:0,reportSummary:'Anfang',fields}),office,password,parseDocumentWork);
    await page.locator('#lock').click();await page.reload();
    await page.locator('#password').fill(password);await page.locator('#input').setInputFiles(upload(JSON.stringify(original.envelope)));
    await page.locator(id).fill('Erster Stand');await page.locator(id).fill('Noch rechtzeitig');
    await page.evaluate(expiry=>{Date.now=()=>expiry;document.dispatchEvent(new Event('visibilitychange'));},Date.parse(scope.lease![0])+1);
    await expect(page.locator(id)).toBeDisabled();await expect(page.locator('#lease')).toContainText('Vor Fristablauf');
    await page.locator(id).evaluate(node=>{(node as HTMLTextAreaElement).value='Zu spät';node.dispatchEvent(new Event('input',{bubbles:true}));});
    const waitForDownload=page.waitForEvent('download');await page.locator('#download').click();
    const text=await readFile(await (await waitForDownload).path(),'utf8'),next=await openPortable(text,password);
    expect(next.envelope.scope).toEqual(office);expect(next.envelope.generation).toBe(2);
    expect(next.work.phase).toBe('pending');expect(next.work.baseRevision).toBe(4);
    if(isDocument(next.work))expect(next.work.fields).toEqual({...fields,freeDetail:'Noch rechtzeitig'});
    else expect(next.work.note).toBe('Noch rechtzeitig');
    await page.locator('#verify').setInputFiles(upload(text));await expect(page.locator('#lock')).toBeEnabled();
    await expect(page.locator(id)).toBeDisabled();
  }
});

test('AP24/26 local package upgrade verifies readback and attachment before releasing plaintext',async({page,javaScriptEnabled})=>{
  const requests:string[]=[];page.on('request',req=>requests.push(req.url()));
  await page.goto(app);
  if(javaScriptEnabled===false){await expect(page.locator('#package-edit')).toBeHidden();return;}
  const work=initialDraft({caseId,kind:'health',entryId:null},4,{note:'Paketnotiz'});
  const data=await createVault(work,scope,password,parseFormDraft);
  const bytes=Buffer.from('Vertraulich – Gespräch mit Anlage.');
  const unlock=()=>page.locator('#password').fill(password);
  const open=async(buffer:Buffer)=>{
    await expect(page.locator('#password')).toBeEnabled();await unlock();
    await page.locator('#package-open').setInputFiles({name:'paket.bbpack',mimeType:'application/octet-stream',buffer});
  };
  await page.getByText('Verschlüsselte Arbeitsdateien gemeinsam mitnehmen').click();
  await unlock();const first=page.waitForEvent('download');
  await page.locator('#package-create').setInputFiles(upload(JSON.stringify(data.envelope)));
  const v1=await readFile(await (await first).path());await open(v1);
  await expect(page.locator('#package-info')).toContainText('Format 1');
  await page.locator('#package-review').check();
  await page.locator('#package-list input').setInputFiles({name:'privat.txt',mimeType:'text/plain',buffer:bytes});
  await expect(page.locator('#package-review')).not.toBeChecked();
  await expect(page.locator('#package-list ul')).toContainText('privat.txt');
  await page.locator('#package-upgrade').click();await expect(page.locator('#error')).toContainText('Zuordnung');
  await page.locator('#package-review').check();await unlock();
  const next=page.waitForEvent('download');await page.locator('#package-upgrade').click();
  const v2=await readFile(await (await next).path());
  expect(v2.toString()).not.toContain('privat');expect(v2.toString()).not.toContain('Vertraulich');
  await open(v1);await expect(page.locator('#package-info')).toContainText('Andere Datei');
  await expect(page.locator('#package-list li')).toHaveCount(0);
  const corrupt=Buffer.from(v2);corrupt[corrupt.length-1]^=1;await open(corrupt);
  await expect(page.locator('#error')).toContainText('Anhang fehlt');await expect(page.locator('#package-list li')).toHaveCount(0);
  await open(v2);await expect(page.locator('#package-info')).toContainText('bytegleich zurückgelesen');
  await expect(page.locator('#package-list')).toContainText('privat.txt');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const saved=page.waitForEvent('download');await page.getByText('Anhang unverschlüsselt speichern').click();
  const result=await saved;expect(result.suggestedFilename()).toMatch(/^anhang-[a-f0-9]{16}\.txt$/);
  expect(await readFile(await result.path())).toEqual(bytes);
  await page.locator('#package-clear').click();await expect(page.locator('#package-list')).toBeEmpty();
  await expect(page.locator('#package-edit')).toBeHidden();
  await page.getByText('Vor einem Programmwechsel Dateien prüfen').click();await unlock();
  await page.locator('#inspect').setInputFiles([v2,v1].map((buffer,i)=>({name:i+'.bbpack',mimeType:'application/octet-stream',buffer})));
  await expect(page.locator('#results')).toContainText('Paketwechsel 1 → 2 geprüft');
  await expect(page.locator('#results')).toContainText('Paketformat 2');await expect(page.locator('#results')).not.toContainText('privat');
  expect(requests.filter(url=>/^https?:/.test(url))).toEqual([]);
});
