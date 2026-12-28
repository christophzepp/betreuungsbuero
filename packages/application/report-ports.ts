import type { Readable } from 'node:stream';
import type { ReportRequest, ReportRecord, ReportSnapshot } from '@betreuungsbuero/contracts/report';
// Application-owned ports: adapters depend on this contract, never the reverse.
export interface ReportRepository {
  access(actor: string, caseId: string): Promise<{ title: string; revision: number }>;
  reserve(actor: string, request: ReportRequest, recipe?: string | null): Promise<{ record: ReportRecord; created: boolean }>;
  read(actor: string, caseId: string, exportId: string): Promise<ReportRecord>;
  quarantine(actor: string, caseId: string, exportId: string): Promise<void>;
}
export interface ReportArtifacts {
  recipe(): Promise<string>;
  write(snapshot: ReportSnapshot, bytes: Buffer): Promise<Record<string, unknown>>;
  open(id: string, manifest: Record<string, unknown>): Promise<Readable>;
}
export interface ReportJobs {
  claim(): Promise<{ id: string; token: string; snapshot: ReportSnapshot; recipe: string; attempts: number } | null>;
  finish(id: string, token: string, manifest: Record<string, unknown>): Promise<boolean>;
  fail(id: string, token: string, code: string, permanent: boolean): Promise<void>;
}
