import {randomUUID} from 'node:crypto';
import {Fault} from '@betreuungsbuero/contracts';
import {changeCase,parseCase,type CasePage,type ChangeCase} from '@betreuungsbuero/contracts/cases';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {casesContext,readBody,verifyWrite,publicFailure,type AppContext} from '@betreuungsbuero/http-context';
export function caseBatchItems(page:CasePage){return Object.fromEntries(page.items.filter(i=>i.canWrite).map(i=>[i.caseId,JSON.stringify({caseId:i.caseId,expectedRevision:i.revision,mutationId:randomUUID(),fields:{title:i.title,fileNumber:i.fileNumber}})]));}
export async function caseBatch(request:Request,ctx:AppContext){
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw new Fault(415,'CONTENT_TYPE','Formular erforderlich.');
 const form=new URLSearchParams(await readBody(request,262144));verifyWrite(request,ctx,form.get('csrf'));
 if([...form.keys()].some(k=>!['csrf','archived','item'].includes(k))||form.getAll('csrf').length!==1||form.getAll('archived').length!==1||!['true','false'].includes(form.get('archived')??''))throw new Fault(422,'INVALID_INPUT','Ungültige Auswahl.');
 const items=form.getAll('item');if(!items.length||items.length>100)throw new Fault(422,'INVALID_INPUT','Bitte 1 bis 100 Fälle auswählen.');
 const archived=form.get('archived')==='true',commands:ChangeCase[]=items.map(item=>{const v=parseJson(item);if(!v||typeof v!=='object'||Array.isArray(v)||Object.hasOwn(v,'archived'))throw new Fault(422,'INVALID_INPUT','Ungültiger Fallauftrag.');return parseCase(changeCase,{...v,archived});});
 if(new Set(commands.map(c=>c.caseId)).size!==commands.length||new Set(commands.map(c=>c.mutationId)).size!==commands.length)throw new Fault(422,'INVALID_INPUT','Doppelte Auswahl.');
 const results=[];for(const c of commands){try{const receipt=await casesContext(ctx).change(ctx.actor,c);results.push({caseId:c.caseId,title:c.fields.title,ok:true,message:`Bestätigt · Revision ${receipt.revision}`});}catch(error){const f=publicFailure(error,ctx);results.push({caseId:c.caseId,title:c.fields.title,ok:false,message:f.body.message});}}
 return {archived,items,results};
}
