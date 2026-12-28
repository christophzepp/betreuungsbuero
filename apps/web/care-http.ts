import {careFormChanges,careFormValues} from '@betreuungsbuero/contracts/care-form';
import {Fault} from '@betreuungsbuero/contracts';
import {isCareReport,careInvalid,careSection,careDisplay,type CarePage} from '@betreuungsbuero/contracts/care';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {readBody,verifyWrite,type AppContext} from '@betreuungsbuero/http-context';
export async function careInput(request:Request,ctx:AppContext,caseId:string,section:string){
  verifyWrite(request,ctx,request.headers.get('x-csrf-token'));
  if(request.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','Diese Methode wird nicht unterstützt.');
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw new Fault(415,'CONTENT_TYPE','JSON erforderlich.');
  const v=parseJson(await readBody(request,262144)) as Record<string,unknown>;
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='action,changes,entry')throw careInvalid();
  const revision=request.headers.get('if-match');if(!revision)throw new Fault(428,'REVISION_REQUIRED','Die Ausgangsversion fehlt.');
  if(!/^"[1-9][0-9]*"$/.test(revision))throw careInvalid();
  return {...v,caseId,section,expectedRevision:formRevision(revision.slice(1,-1)),mutationId:request.headers.get('idempotency-key')};
}
export async function careForm(request:Request){
  if(request.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','Diese Methode wird nicht unterstützt.');
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')throw new Fault(415,'CONTENT_TYPE','Formular erforderlich.');
  return new URLSearchParams(await readBody(request,786432));
}
export function careChanges(form:URLSearchParams,page:CarePage){
  const spec=careSection(page.section),allowed=[...(isCareReport(page.section)?['period','periodRange']:[]),'csrf','mutationId','revision','entry','action','confirm','preview','linkedTarget',...spec.fields.map(f=>'field.'+f.key)];
  if([...form.keys()].some(k=>!allowed.includes(k)||(spec.fields.find(f=>'field.'+f.key===k)?.kind==='modules'?(form.getAll(k).length>6||new Set(form.getAll(k)).size!==form.getAll(k).length):form.getAll(k).length!==1)))throw careInvalid();
  if(formRevision(form.get('revision')??'')!==page.revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Ihre Eingaben bleiben erhalten.');
  if(form.get('action')==='remove'){if(form.get('confirm')!=='yes')throw careInvalid('Bitte das Entfernen bestätigen.');return {};}
  const changes=careFormChanges(page.section,careFormValues(page.section,form),Object.fromEntries(spec.fields.map(f=>[f.key,careDisplay(page.record?.values[f.key])])));
  if(form.has('period')){
    if(form.has('action')||form.get('period')!=='prefill'||!page.periodProposal||!page.canWrite)throw careInvalid();
    const {from,to}=page.periodProposal;
    if(form.get('periodRange')!==from+'/'+to)throw new Fault(412,'REVISION_CONFLICT','Der Zeitraumvorschlag hat sich geändert. Bitte nochmals vergleichen.');
    if(Object.keys(changes).length)throw careInvalid('Bitte Ihre Änderungen zuerst speichern. Der Zeitraum bleibt unverändert.');
    return {'meta.periodFrom':from,'meta.periodTo':to};
  }
  if(['copy','import','need','prefill','link'].includes(form.get('action')??'')&&Object.keys(changes).length)throw careInvalid('Bitte Ihre Änderungen zuerst speichern; die Fachaktion übernimmt den gespeicherten Stand.');
  if(form.get('action')==='link')return {targetSection:form.get('linkedTarget')??''};
  if(form.get('action')==='prefill')return {previewHash:form.get('preview')??''};
  return changes;
}
