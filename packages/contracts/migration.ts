// Lossless SQLite storage classes. Text is UTF-8 hex so PostgreSQL never drops NUL/invalid bytes.
export type Cell = { type: 'null' } | { type: 'integer' | 'real' | 'text'; value: string } | { type: 'blob'; sha256: string; bytes: number };
export type Column = { name: string; declaredType: string; notNull: boolean; defaultSql: string | null; primaryKey: number; hidden: number };
export type Table = { name: string; sql: string; columns: Column[]; foreignKeys: { id: number; sequence: number; table: string; from: string; to: string | null }[] };
export type LegacyRow = { ordinal: number; cells: Cell[] };
export type SchemaObject = { type:string; name:string; tableName:string; sql:string|null };
export type JsonRule = { type: 'object'; properties: Record<string, JsonRule> } | { type: 'array'; items: JsonRule } |
  { type: 'string'; format?: 'day' | 'eur'; values?: string[]; reference?:{table:string;column:string} } | { type: 'number' | 'boolean' | 'null' };
export type ColumnRule = { types: Cell['type'][]; json?: JsonRule; values?: string[]; reference?: { table: string; column: string; allowEmpty?: boolean } };
export type MigrationPolicy = { schemaVersion: 1; tables: Record<string, { columns: Record<string, ColumnRule>; identity: string[] }>; caseJson: { table: string; id: string; column: string };
  documents: { table: string; id: string; bytes: string; sha256: string; path: string; caseId?: string; version?: string }[]; localOnlyUsers?: { table: string; online: string } };
export type DocumentReference = { table: string; id: string; version: string; relativePath: string; bytes: number; sha256: string };
export type SnapshotManifest = { schemaVersion: 1; purpose: 'isolated-migration-copy'; databaseSha256: string; files: DocumentReference[] };
export type MigrationIssue = { code: string; table?: number; row?: number; column?: number; path?: number[] };
export type MigrationResult = { schemaVersion: 1; status: 'verified' | 'blocked'; sourceIdentity: string; policyIdentity: string; rows: number; tables: number; issues: number; productionApproved: false };
