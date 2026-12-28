import type { MigrationReader } from '@betreuungsbuero/application/migration-ports';
import type { MigrationIssue } from '@betreuungsbuero/contracts/migration';
import { canonical } from './migration-values.ts';
// Independent readback: no importer counters, row hashes or successful INSERTs are trusted.
export async function* compareMigration(source:MigrationReader,target:MigrationReader):AsyncIterable<MigrationIssue> {
  const objects=await source.schemaObjects(),otherObjects=await target.schemaObjects();
  for(let row=0;row<Math.max(objects.length,otherObjects.length);row++)if(canonical(objects[row])!==canonical(otherObjects[row]))yield {code:'SCHEMA_OBJECT_MISMATCH',row};
  const left=await source.tables(),right=await target.tables();
  if(left.length!==right.length)yield {code:'TABLE_COUNT_MISMATCH'};
  for(let table=0;table<Math.max(left.length,right.length);table++){
    const a=left[table],b=right[table];if(!a||!b){yield {code:'TABLE_MISSING',table};continue;}
    if(canonical(a)!==canonical(b))yield {code:'TABLE_DEFINITION_MISMATCH',table};
    const l=source.rows(a.name)[Symbol.asyncIterator](),r=target.rows(b.name)[Symbol.asyncIterator]();
    try {for(;;){const [x,y]=await Promise.all([l.next(),r.next()]);if(x.done&&y.done)break;
      const row=x.value?.ordinal??y.value?.ordinal;
      if(x.done||y.done){yield {code:'ROW_COUNT_MISMATCH',table,row};continue;}
      if(x.value.ordinal!==y.value.ordinal)yield {code:'ROW_IDENTITY_MISMATCH',table,row};
      for(let column=0;column<Math.max(x.value.cells.length,y.value.cells.length);column++)if(canonical(x.value.cells[column])!==canonical(y.value.cells[column]))yield {code:'FIELD_MISMATCH',table,row,column};
    }} finally {await l.return?.();await r.return?.();}
  }
  const files=await source.documents(),other=await target.documents();
  if(files.length!==other.length)yield {code:'DOCUMENT_REFERENCE_COUNT_MISMATCH'};
  for(let row=0;row<Math.max(files.length,other.length);row++)if(canonical(files[row])!==canonical(other[row]))yield {code:'DOCUMENT_REFERENCE_MISMATCH',row};
}
