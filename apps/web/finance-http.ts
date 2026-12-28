import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {formRevision} from '@betreuungsbuero/contracts/values';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {readBody,verifyWrite,type AppContext} from '@betreuungsbuero/http-context';
export async function financeJson(request:Request,ctx:AppContext,limit=65536){
 verifyWrite(request,ctx,request.headers.get('x-csrf-token'));if(request.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','POST erforderlich.');
 if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw new Fault(415,'CONTENT_TYPE','JSON erforderlich.');
 const body=parseJson(await readBody(request,limit));if(!body||typeof body!=='object'||Array.isArray(body))throw financeInvalid();
 const match=request.headers.get('if-match');if(!match)throw new Fault(428,'REVISION_REQUIRED','Die Ausgangsversion fehlt.');if(!/^"[1-9][0-9]*"$/.test(match))throw financeInvalid();
 const expectedRevision=formRevision(match.slice(1,-1));if(expectedRevision===null)throw financeInvalid();
 return {body:body as Record<string,unknown>,expectedRevision,mutationId:request.headers.get('idempotency-key')??''};
}
