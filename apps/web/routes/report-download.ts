import { Readable } from 'node:stream';
import type { LoaderFunctionArgs } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import { appContext, reportsContext, publicFailure } from '@betreuungsbuero/http-context';
export async function loader({ params, context }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  try {
    const service = reportsContext(ctx);
    if (params.format === 'manifest') {
      const record = await service.read(ctx.actor, params.caseId!, params.exportId!);
      return Response.json(record, { headers: { 'Content-Disposition': `attachment; filename="auszug-${params.exportId}.json"` } });
    }
    if (params.format !== 'pdf') throw new Fault(404, 'NOT_FOUND', 'Ausgabe nicht gefunden.');
    const { stream, record } = await service.download(ctx.actor, params.caseId!, params.exportId!);
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { headers: { 'Content-Type': 'application/pdf',
      'Content-Length': String(record.manifest!.bytes), 'Content-Disposition': `attachment; filename="auszug-${params.exportId}.pdf"` } });
  } catch (error) { const failure = publicFailure(error, ctx); return Response.json(failure.body, { status: failure.status }); }
}
