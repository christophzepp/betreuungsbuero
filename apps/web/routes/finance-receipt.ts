import {data,type LoaderFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure} from '@betreuungsbuero/http-context';
export async function loader({params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{const receipt=await financeContext(ctx).receipt(ctx.actor,params.caseId!,params.mutationId!);const {claimToken:_,...publicReceipt}=receipt as typeof receipt & {claimToken?:string};return data(publicReceipt);}catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
