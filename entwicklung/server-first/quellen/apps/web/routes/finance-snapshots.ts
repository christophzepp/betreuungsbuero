import {data,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {financeJson} from '../finance-http.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>!['cursor','format','kind'].includes(k)||q.getAll(k).length!==1))throw financeInvalid();
 const service=financeContext(ctx),id=params.caseId!;
 if(params.snapshotId){const kind=q.get('kind')??'assets';if(!['assets','cash','accounting'].includes(kind)||q.has('cursor')||q.has('format')&&!['pdf','csv','xlsx','ods','template'].includes(q.get('format')!))throw financeInvalid();
  if(q.get('format')==='template')return data(await service.template(ctx.actor,id,params.snapshotId),{headers:{'Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="vorlagen-finanzdaten.json"'}});
  if(q.get('format')==='pdf'){const bytes=await service.pdf(ctx.actor,id,params.snapshotId,kind as 'assets'|'cash'|'accounting');return new Response(bytes as Uint8Array<ArrayBuffer>,{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="finanzstand-${params.snapshotId}.pdf"`,'Cache-Control':'private, no-store'}});}
  if(q.has('format')){const format=q.get('format') as 'csv'|'xlsx'|'ods',bytes=await service.table(ctx.actor,id,params.snapshotId,kind as 'assets'|'cash'|'accounting',format);return new Response(bytes as Uint8Array<ArrayBuffer>,{headers:{'Content-Type':{csv:'text/csv; charset=utf-8',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ods:'application/vnd.oasis.opendocument.spreadsheet'}[format],'Content-Disposition':`attachment; filename="finanzstand-${params.snapshotId}.${format}"`,'Cache-Control':'private, no-store'}});}
  return data(await service.report(ctx.actor,id,params.snapshotId,kind as 'assets'|'cash'|'accounting'));
 }return data(await service.snapshots(ctx.actor,id,q.get('cursor')??''));
 }catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);try{
 const {body,expectedRevision,mutationId}=await financeJson(request,ctx);if(Object.keys(body).sort().join(',')!=='day,label'||typeof body.day!=='string'||typeof body.label!=='string')throw financeInvalid();return data(await financeContext(ctx).snapshot(ctx.actor,{caseId:params.caseId!,expectedRevision,mutationId,day:body.day,label:body.label}));
 }catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
