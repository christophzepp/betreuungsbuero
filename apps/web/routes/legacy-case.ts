import {redirect,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {careInvalid} from '@betreuungsbuero/contracts/care';
export async function loader({request,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].join(',')!=='kennung'||q.getAll('kennung').length!==1)throw careInvalid();
 const id=await careContext(ctx).legacyCase(ctx.actor,q.get('kennung')!);return redirect(`/faelle/${id}/uebersicht`,302);
}catch(error){const f=publicFailure(error,ctx);return Response.json(f.body,{status:f.status});}}
