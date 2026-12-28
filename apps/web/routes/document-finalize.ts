import type { ActionFunctionArgs } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import { appContext,documentsContext,publicFailure,verifyWrite,readBody } from '@betreuungsbuero/http-context';
import { documentKey } from './document-version.ts';
export async function action({request,params,context}: ActionFunctionArgs) {
  const ctx=appContext(context);
  try {
    verifyWrite(request,ctx,request.headers.get('x-csrf-token'));
    if (request.method!=='POST') throw new Fault(405,'METHOD_NOT_ALLOWED','Für diese Bestätigung ist POST erforderlich.');
    if (await readBody(request,0)) throw new Fault(422,'INVALID_UPLOAD','Die Bestätigung benötigt keinen Anfrageinhalt.');
    return Response.json(await documentsContext(ctx).finalize(ctx.actor,documentKey(params)));
  } catch (error) { const fail=publicFailure(error,ctx); return Response.json(fail.body,{status:fail.status}); }
}
