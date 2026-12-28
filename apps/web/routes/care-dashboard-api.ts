import {data,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {careDashboardQuery} from '@betreuungsbuero/contracts/care-dashboard';
export async function loader({request,context}:LoaderFunctionArgs){const ctx=appContext(context);try{return data(await careContext(ctx).dashboard(ctx.actor,careDashboardQuery(new URL(request.url).searchParams)));}
catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
