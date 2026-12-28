import {redirect,type ActionFunctionArgs} from 'react-router';
import {appContext,officeContext,publicFailure,verifyWrite} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {officeKind,officeInvalid} from '@betreuungsbuero/contracts/office';
import {officeHtml,esc} from '../office-html.ts';
export async function action({request,context}:ActionFunctionArgs){const ctx=appContext(context);try{
 if(!ctx.actor||request.headers.get('origin')!==ctx.origin)throw new Fault(403,'CSRF_REJECTED','Anfrage nicht freigegeben.');if(request.method!=='POST'||!request.headers.get('content-type')?.startsWith('multipart/form-data;')||!request.body)throw officeInvalid();
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>10600000){await reader.cancel();throw new Fault(413,'BODY_TOO_LARGE','Nachweis zu groß.');}chunks.push(r.value);}}finally{reader.releaseLock();}
 const form=await new Response(Buffer.concat(chunks),{headers:{'content-type':request.headers.get('content-type')!}}).formData();if([...form.keys()].some(k=>!['csrf','kind','id','revision','mutationId','evidenceId','file'].includes(k)||form.getAll(k).length!==1))throw officeInvalid();verifyWrite(request,ctx,form.get('csrf'));const kind=officeKind(form.get('kind')),file=form.get('file');if(!(file instanceof File))throw officeInvalid('Nachweisdatei fehlt.');
 const r=await officeContext(ctx).evidenceAdd(ctx.actor,{id:form.get('id'),evidenceId:form.get('evidenceId'),mutationId:form.get('mutationId'),expectedRevision:Number(form.get('revision')),filename:file.name,mime:file.type},new Uint8Array(await file.arrayBuffer()));return redirect(`/buero/${kind}?entry=${r.id}&mutation=${r.mutationId}`);
 }catch(e){const f=publicFailure(e,ctx);return officeHtml('Nachweis nicht bestätigt',`<p role="alert">${esc(f.body.message)}</p><p>Eintrag erneut öffnen und den Nachweisbestand prüfen. Die Datei bleibt auf Ihrem Gerät.</p>`,f.status);}}
