import { actorId, resourceId as id } from './access.ts';
import { Fault } from '@betreuungsbuero/contracts';
import { parseReportRequest } from '@betreuungsbuero/contracts/report';
import type { ReportRepository, ReportArtifacts } from './report-ports.ts';
export function reports(repository: ReportRepository, artifacts: ReportArtifacts) {
  const read = async (actor: string | null, caseId: string, exportId: string) => {
    const author = actorId(actor), record = await repository.read(author, id(caseId), id(exportId));
    if (record.status === 'ready' && record.manifest) {
      try { const stream = await artifacts.open(exportId, record.manifest); stream.destroy(); }
      catch { await repository.quarantine(author, caseId, exportId); return { ...record, status: 'failed' as const, failure: 'DOCUMENT_INTEGRITY' }; }
    }
    return record;
  };
  return {
    access: async (actor: string | null, caseId: string) => repository.access(actorId(actor), id(caseId)), read,
    async enqueue(actor: string | null, value: unknown) {
      const author = actorId(actor), request = parseReportRequest(value);
      await repository.reserve(author, request, await artifacts.recipe());
      return read(author, request.caseId, request.exportId);
    },
    async download(actor: string | null, caseId: string, exportId: string) {
      const record = await read(actor, caseId, exportId);
      if (record.status !== 'ready' || !record.manifest) throw new Fault(409, 'PDF_NOT_READY', 'Für diesen Auszug liegt kein bestätigtes PDF vor.');
      try { return { record, stream: await artifacts.open(id(exportId), record.manifest) }; }
      catch (error) { await repository.quarantine(actorId(actor),caseId,exportId); throw error; }
    },
  };
}
export type Reports = ReturnType<typeof reports>;
