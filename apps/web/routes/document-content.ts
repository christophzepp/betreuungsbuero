import { Readable } from 'node:stream';
import type { LoaderFunctionArgs } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import { appContext,documentsContext,publicFailure } from '@betreuungsbuero/http-context';
import { documentKey } from './document-version.ts';
const escape = (text: string) => text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export async function loader({params,context}: LoaderFunctionArgs) {
  const ctx=appContext(context);
  try {
    const service=documentsContext(ctx),key=documentKey(params);
    if (params.format==='manifest') return Response.json(await service.read(ctx.actor,key),{headers:{'Content-Disposition':`attachment; filename="version-${key.versionId}.json"`}});
    if (!['content','preview'].includes(params.format!)) throw new Fault(404,'NOT_FOUND','Ausgabe nicht gefunden.');
    const {record,stream}=await service.download(ctx.actor,key);
    if (params.format==='content') return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(record.spec.bytes),'Content-Disposition':`attachment; filename="document-${key.versionId}"; filename*=UTF-8''${encodeURIComponent(record.spec.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`,'Content-Security-Policy':"sandbox; default-src 'none'"}});
    let preview='Für dieses Dateiformat wird aus Sicherheitsgründen nur die Dateiinformation angezeigt.',total=0; const chunks: Buffer[]=[];
    try { if (record.manifest?.mediaType==='text/plain') {
      for await (const chunk of stream) { const take=chunk.subarray(0,65536-total); chunks.push(take); total+=take.length; if (total>=65536) break; }
      preview=Buffer.concat(chunks).toString('utf8')+(record.spec.bytes>65536?'\n[Auszug: erste 64 KiB]':'');
    } } finally { stream.destroy(); }
    return new Response(`<!doctype html><html lang="de"><meta charset="utf-8"><title>Dokumentvorschau</title><h1>${escape(record.spec.filename)}</h1><p>${record.spec.bytes} Byte · ${escape(record.manifest!.mediaType)}</p><pre>${escape(preview)}</pre></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"sandbox; default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
  } catch (error) { const fail=publicFailure(error,ctx); return Response.json(fail.body,{status:fail.status}); }
}
