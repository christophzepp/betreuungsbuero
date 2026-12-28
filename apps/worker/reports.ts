import { reportWorker } from '@betreuungsbuero/application/report-worker';
import type { ReportJobs, ReportArtifacts } from '@betreuungsbuero/application/report-ports';
import type { ReportSnapshot } from '@betreuungsbuero/contracts/report';
// Composition boundary; service supervision and deployment belong to AP-11/AP-28.
export function createReportWorker(jobs: ReportJobs, artifacts: ReportArtifacts, render: (snapshot: ReportSnapshot) => Promise<Buffer>) {
  return reportWorker(jobs, artifacts, render);
}
