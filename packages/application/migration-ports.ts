import type { Cell,Table,LegacyRow,DocumentReference,SchemaObject } from '@betreuungsbuero/contracts/migration';
export interface MigrationReader {
  schemaObjects():Promise<SchemaObject[]>;
  tables(): Promise<Table[]>;
  rows(table: string): AsyncIterable<LegacyRow>;
  find(table: string, column: string, value: Cell): Promise<boolean>;
  documents(): Promise<DocumentReference[]>;
}
// Read-only inspection repositories for a sealed source and its disposable PostgreSQL target.
// No business command or cutover is exposed by this port.
