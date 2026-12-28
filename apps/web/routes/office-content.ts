import {data,type LoaderFunctionArgs} from 'react-router';
import {appContext,officeContext,publicFailure} from '@betreuungsbuero/http-context';
import {officeInvalid} from '@betreuungsbuero/contracts/office';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{const s=officeContext(ctx),url=new URL(request.url),q=url.searchParams;
 if(url.pathname.includes('/receipts/')){if(q.size)throw officeInvalid();return data(await s.receipt(ctx.actor,params.id!));}
 if(url.pathname.includes('/evidence/')){if(q.size)throw officeInvalid();const e=await s.evidence(ctx.actor,params.id!);return new Response(e.bytes as BodyInit,{headers:{'content-type':e.mime,'content-disposition':`attachment; filename*=UTF-8''${encodeURIComponent(e.filename)}`,'cache-control':'private, no-store','x-content-type-options':'nosniff','x-content-sha256':e.sha256}});}
 if(url.pathname.endsWith('/prefill')){if([...q.keys()].some(k=>!['owner','day'].includes(k)||q.getAll(k).length!==1))throw officeInvalid();return data(await s.prefill(ctx.actor,q.get('owner')??'',q.get('day')??''));}
 if(url.pathname.endsWith('/suggestions')){if(q.size)throw officeInvalid();return data(await s.suggestions(ctx.actor));}
 if(q.size)throw officeInvalid();if(params.format==='pdf'){const output=await s.pdf(ctx.actor,params.id!);return new Response(output.bytes as BodyInit,{headers:{'content-type':'application/pdf','content-disposition':'attachment; filename="rechnung.pdf"','x-content-sha256':output.sha256,'cache-control':'private, no-store','x-content-type-options':'nosniff'}});}
 const d=await s.detail(ctx.actor,params.id!);if(params.format==='snapshot')return data(d.item.snapshot);if(params.format==='detail')return data(d);throw officeInvalid();
 }catch(e){const f=publicFailure(e,ctx);return data(f.body,f.status);}}
