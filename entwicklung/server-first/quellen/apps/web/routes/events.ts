import type {LoaderFunctionArgs} from 'react-router';
import {appContext,publicFailure} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
const active=new Map<string,number>();let total=0;
export async function loader({request,params,context}:LoaderFunctionArgs){
  const ctx=appContext(context);let cursor=request.headers.get('last-event-id')??new URL(request.url).searchParams.get('cursor')??'0';
  try {
    if(!ctx.events)throw new Fault(503,'EVENTS_UNAVAILABLE','Änderungshinweise sind hier nicht eingerichtet.');
    const service=ctx.events,actor=()=>ctx.currentActor?ctx.currentActor():ctx.actor;
    const first=await service.read(await actor(),params.caseId!,cursor);
    if(!request.headers.get('accept')?.includes('text/event-stream'))return Response.json(first,{headers:{'Cache-Control':'no-store'}});
    // A caller can leave while the first permission check is in flight.
    // No listener registered below would receive that earlier abort.
    if(request.signal.aborted)return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
    const key=ctx.actor!;if(total>=200||(active.get(key)??0)>=4)throw new Fault(429,'RATE_LIMITED','Zu viele offene Verbindungen.');
    total++;active.set(key,(active.get(key)??0)+1);let closed=false,initial=true,timer:ReturnType<typeof setTimeout>|undefined,wake:(()=>void)|undefined;
    let stream:ReadableStreamDefaultController<Uint8Array>;
    const onAbort=()=>{if(!closed){release();stream.close();}};
    const release=()=>{
      if(closed)return;
      closed=true;request.signal.removeEventListener('abort',onAbort);
      clearTimeout(timer);wake?.();total--;
      const n=(active.get(key)??1)-1;if(n)active.set(key,n);else active.delete(key);
    };
    const encoder=new TextEncoder(),deadline=Date.now()+30000;
    const body=new ReadableStream<Uint8Array>({
      // A pending reader must finish even when no more events will arrive.
      start(controller){stream=controller;request.signal.addEventListener('abort',onAbort,{once:true});},
      async pull(controller){
        if(closed)return;try{
          if(!initial)await new Promise<void>(resolve=>{wake=resolve;timer=setTimeout(resolve,500);});if(closed)return;
          const page=initial?first:await service.read(await actor(),params.caseId!,cursor);initial=false;
          // Revalidate both session and current grant immediately before delivery.
          await service.read(await actor(),params.caseId!,page.cursor);if(closed)return;
          cursor=page.cursor;controller.enqueue(encoder.encode(`id: ${cursor}\nevent: ${page.reset?'reset':'changes'}\ndata: ${JSON.stringify(page)}\n\n`));
          if(page.reset||Date.now()>=deadline){release();controller.close();}
        }catch(error){if(closed)return;const denied=error instanceof Fault&&[401,403,404].includes(error.status);
          controller.enqueue(encoder.encode(`event: ${error instanceof Fault&&error.status===401?'session-expired':denied?'access-revoked':'unavailable'}\ndata: {}\n\n`));release();controller.close();}
      },cancel(){release();},
    },{highWaterMark:1});
    return new Response(body,{headers:{'Content-Type':'text/event-stream','Cache-Control':'private, no-store','X-Accel-Buffering':'no'}});
  }catch(error){const failure=publicFailure(error,ctx);return Response.json(failure.body,{status:failure.status,headers:{'Cache-Control':'no-store'}});}
}
