import {redirect,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure,verifyWrite,readBody,type AppContext} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {formRevision,uuidPattern} from '@betreuungsbuero/contracts/values';
import {bankWindow} from '@betreuungsbuero/contracts/finance-bank';
import {esc,financeHtml} from '../finance-html.ts';
import {choosePeriod,previewPeriod,periodDetail} from '../finance-bank-report-html.ts';

function render(ctx:AppContext,id:string,body:string,status=200){
 const links=uuidPattern.test(id)?`<p><a href="/faelle/${id}/finanzen/accounts">Bankkonten</a> · <a href="/faelle/${id}/finanzen/snapshots">Festgeschriebene Finanzstände</a> · <a href="/faelle/${id}/rechnungslegung">Neue Rechnungslegung</a></p>`:'';
 return financeHtml(ctx,'Rechnungslegung mit Bankkonten',`<div class="fints">${body}${links}</div>`,status);
}
const period=(q:URLSearchParams)=>bankWindow({from:q.get('from'),through:q.get('through')});
export async function loader({request,params,context}:LoaderFunctionArgs){
 const ctx=appContext(context),id=params.caseId!;
 try{
  const service=financeContext(ctx),q=new URL(request.url).searchParams;
  if([...q.keys()].some(k=>!['from','through','account','snapshot','preview'].includes(k)||k!=='account'&&q.getAll(k).length!==1))throw financeInvalid();
  if(q.has('snapshot')){
   if(q.size!==1)throw financeInvalid();
   const s=await service.template(ctx.actor,id,q.get('snapshot')!);
   if(!s.accounting.from)throw financeInvalid('Dieser Finanzstand hat keine Bankperiode.');
   return render(ctx,id,periodDetail(s));
  }
  if(!q.has('preview'))return render(ctx,id,choosePeriod(id,await service.bankReportPreview(ctx.actor,id),q));
  const w=period(q);
  const p=await service.bankReportPreview(ctx.actor,id,w,q.getAll('account'));
  return render(ctx,id,previewPeriod(id,p,w,ctx.csrf));
 }catch(e){const f=publicFailure(e,ctx);return render(ctx,id,`<p role="alert">${esc(f.body.message)}</p>`,f.status);}
}

function count(v:string|null,max:number){
 if(!v||!/^(0|[1-9]\d{0,3})$/.test(v)||Number(v)>max)throw financeInvalid();
 return Number(v);
}
export async function action({request,params,context}:ActionFunctionArgs){
 const ctx=appContext(context),caseId=params.caseId!;
 let retained:undefined|(()=>Promise<string>);
 try{
  if(request.method!=='POST'||new URL(request.url).search||request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw financeInvalid();
  const service=financeContext(ctx),form=new URLSearchParams(await readBody(request,450000));
  verifyWrite(request,ctx,form.get('csrf'));
  const keys=new Set<string>();
  for(const key of form.keys()){if(keys.has(key))throw financeInvalid();keys.add(key);}
  const take=(key:string)=>{keys.delete(key);return form.get(key)??'';};
  const w=period(form);take('from');take('through');take('csrf');
  const expectedRevision=formRevision(take('revision')),mutationId=take('mutationId'),label=take('label');
  if(!expectedRevision||!uuidPattern.test(mutationId))throw financeInvalid();
  let total=0;
  const accounts=Array.from({length:count(take('count'),99)},(_,i)=>{
   const size=count(take('rows.'+i),5000);
   if((total+=size)>5000)throw financeInvalid();
   const category=take('category.'+i),begin=take('begin.'+i),end=take('end.'+i);
   if(!category)throw financeInvalid('Bitte festlegen, welche Konten in das Vermögensverzeichnis übernommen werden.');
   return {id:take('id.'+i),...(category==='skip'?{}:{inventory:{category,begin,end}}),openingBalance:take('opening.'+i),closingBalance:take('closing.'+i),
    checked:take('checked.'+i)==='yes',receipts:Array.from({length:size},(_,j)=>take('receipt.'+i+'.'+j))};
  });
  if(keys.size)throw financeInvalid();
  retained=async()=>{
   const p=await service.bankReportPreview(ctx.actor,caseId,w,accounts.map(a=>a.id));
   return p.revision===expectedRevision?previewPeriod(caseId,p,w,ctx.csrf,form):'';
  };
  const receipt=await service.bankReportFreeze(ctx.actor,{caseId,mutationId,label,expectedRevision,...w,accounts});
  return redirect('/faelle/'+caseId+'/rechnungslegung?snapshot='+receipt.entry,303);
 }catch(e){
  const f=publicFailure(e,ctx),draft=f.status===422&&retained?await retained().catch(()=>''):'';
  return render(ctx,caseId,`<p role="alert">${esc(f.body.message)}</p>`+draft,f.status);
 }
}
