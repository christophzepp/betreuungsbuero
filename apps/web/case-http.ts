import { Fault } from '@betreuungsbuero/contracts';
import { parseJson } from '@betreuungsbuero/contracts/json';
import { formRevision } from '@betreuungsbuero/contracts/values';
import { readBody, verifyWrite, type AppContext } from '@betreuungsbuero/http-context';
import { invalid } from '@betreuungsbuero/contracts/cases';
export async function caseInput(request: Request, ctx: AppContext, id?: string) {
  verifyWrite(request,ctx,request.headers.get('x-csrf-token'));
  if(request.method!==(id?'PATCH':'POST'))throw new Fault(405,'METHOD_NOT_ALLOWED','Diese Methode wird nicht unterstützt.');
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw new Fault(415,'CONTENT_TYPE','JSON erforderlich.');
  const value=parseJson(await readBody(request,8192));
  if(!value || typeof value!=='object' || Array.isArray(value))throw invalid();
  const v=value as Record<string,unknown>;
  if(Object.keys(v).sort().join(',')!==(id?'archived,fields':'caseId,fields'))throw invalid();
  if(!id)return {...v,mutationId:request.headers.get('idempotency-key')};
  const match=request.headers.get('if-match');
  if(!match)throw new Fault(428,'REVISION_REQUIRED','Die Ausgangsversion fehlt.');
  if(!/^"[1-9][0-9]*"$/.test(match))throw invalid();
  return {...v,caseId:id,mutationId:request.headers.get('idempotency-key'),expectedRevision:formRevision(match.slice(1,-1))};
}
export async function caseForm(request: Request,ctx: AppContext) {
  if(request.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','Diese Methode wird nicht unterstützt.');
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')throw new Fault(415,'CONTENT_TYPE','Formular erforderlich.');
  const form=new URLSearchParams(await readBody(request,8192));
  // The caller retains submitted fields even if CSRF/session validation fails.
  return {form,verify:()=>{
    verifyWrite(request,ctx,form.get('csrf'));
    if([...form.keys()].sort().join(',')!=='archived,caseId,csrf,fileNumber,mutationId,revision,title')throw invalid();
  }};
}
