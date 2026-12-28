import { Readable } from 'node:stream';
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import { parseJson } from '@betreuungsbuero/contracts/json';
import { appContext, documentsContext, publicFailure, readBody, verifyWrite } from '@betreuungsbuero/http-context';
export function documentKey(params: Record<string,string | undefined>) { return { caseId: params.caseId!,documentId: params.documentId!,versionId: params.versionId! }; }
export async function loader({ params,context }: LoaderFunctionArgs) {
  const ctx=appContext(context); try { return Response.json(await documentsContext(ctx).read(ctx.actor,documentKey(params))); }
  catch (error) { const fail=publicFailure(error,ctx); return Response.json(fail.body,{status:fail.status}); }
}
export async function action({ request,params,context }: ActionFunctionArgs) {
  const ctx=appContext(context);
  try {
    verifyWrite(request,ctx,request.headers.get('x-csrf-token')); const service=documentsContext(ctx),key=documentKey(params);
    if (request.method==='POST') {
      if (request.headers.get('content-type')?.split(';')[0]!=='application/json') throw new Fault(415,'CONTENT_TYPE','Upload-Metadaten als JSON senden.');
      return Response.json(await service.reserve(ctx.actor,key,parseJson(await readBody(request,4096))));
    }
    if (request.method!=='PUT') throw new Fault(405,'METHOD_NOT_ALLOWED','Für diesen Vorgang ist PUT erforderlich.');
    if (request.headers.get('content-type')!=='application/octet-stream') throw new Fault(415,'CONTENT_TYPE','Datei als unveränderten Binärstrom senden.');
    const record=await service.read(ctx.actor,key);
    const size=request.headers.get('content-length');
    if (size && Number(size)>record.spec.bytes) throw new Fault(413,'BODY_TOO_LARGE',`Vorgemerkt sind ${record.spec.bytes} Byte.`);
    if (!request.body) throw new Fault(422,'UPLOAD_MISMATCH','Die Datei fehlt.');
    return Response.json(await service.upload(ctx.actor,key,Readable.fromWeb(request.body as import('node:stream/web').ReadableStream<Uint8Array>)));
  } catch (error) { const fail=publicFailure(error,ctx); return Response.json(fail.body,{status:fail.status}); }
}
