import type {Pool,PoolClient} from 'pg';
import {readFile} from 'node:fs/promises';
import type {MigrationReader} from '@betreuungsbuero/application/migration-ports';
import type {Cell,Table,LegacyRow,DocumentReference,SchemaObject} from '@betreuungsbuero/contracts/migration';
import {digest,canonical} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
export {assertDurability} from './postgres-durability.ts';
async function schemaFingerprint(db:PoolClient){
  const columns=(await db.query(`SELECT c.relname,a.attname,format_type(a.atttypid,a.atttypmod) type,a.attnotnull,a.attidentity,a.attcollation::regcollation::text collation,
    pg_get_expr(d.adbin,d.adrelid) expression FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
    LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`)).rows;
  const constraints=(await db.query("SELECT c.relname,k.conname,pg_get_constraintdef(k.oid) definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,k.conname")).rows;
  const indexes=(await db.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname")).rows;
  return digest(canonical({columns,constraints,indexes}));
}
export async function assertIsolatedTarget(db:Pool|PoolClient) {
  const {rows}=await db.query("SELECT current_database() name,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()");
  if(!/^sf_ap10_[a-z0-9_]+$/.test(rows[0]?.name??'')||rows[0]?.marker!=='AP10 isolated migration target')throw new Error('TARGET_NOT_ISOLATED');
  await assertDurability(db);
}
export async function installMigrationSchema(pool:Pool) {
  const db=await pool.connect();try{
    await db.query('BEGIN');await db.query('SET LOCAL search_path=public,pg_catalog');await db.query('SELECT pg_advisory_xact_lock(8010001)');await assertIsolatedTarget(db);
    const sql=await readFile(new URL('./migration-schema.sql',import.meta.url),'utf8'),hash=digest(sql);
    const tables=await db.query("SELECT c.relname,n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','p','v','m','f')");
    if(tables.rows.length){
      if(!tables.rows.some(r=>r.relname==='sf_schema_migrations'&&r.nspname==='public'))throw new Error('TARGET_NOT_EMPTY');
      const expected=['sf_schema_migrations','sf_migration_run','sf_source_tables','sf_source_objects','sf_source_rows','sf_migration_issues','sf_cases','sf_document_references'];
      if(tables.rows.length!==expected.length||tables.rows.some(r=>r.nspname!=='public'||!expected.includes(r.relname)))throw new Error('TARGET_SCHEMA_DRIFT');
      const applied=await db.query('SELECT checksum,schema_fingerprint FROM public.sf_schema_migrations WHERE version=1');
      if(applied.rows[0]?.checksum!==hash)throw new Error('SCHEMA_CHECKSUM_MISMATCH');
      if(applied.rows[0]?.schema_fingerprint!==await schemaFingerprint(db))throw new Error('TARGET_SCHEMA_DRIFT');
    }else{
      await db.query('CREATE TABLE public.sf_schema_migrations(version integer PRIMARY KEY,checksum text NOT NULL,schema_fingerprint text NOT NULL); REVOKE ALL ON public.sf_schema_migrations FROM PUBLIC');
      await db.query(sql);await db.query('INSERT INTO public.sf_schema_migrations VALUES(1,$1,$2)',[hash,await schemaFingerprint(db)]);
    }
    await db.query('COMMIT');return hash;
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{db.release();}
}
export function postgresMigrationReader(pool:Pool|PoolClient):MigrationReader {
  return {
    async schemaObjects(){return (await pool.query('SELECT definition FROM sf_source_objects ORDER BY ordinal')).rows.map(r=>r.definition as SchemaObject);},
    async tables(){return (await pool.query('SELECT definition FROM sf_source_tables ORDER BY ordinal')).rows.map(r=>r.definition as Table);},
    async *rows(table){let after=-1;for(;;){const {rows}=await pool.query('SELECT ordinal,cells FROM sf_source_rows WHERE table_name=$1 AND ordinal>$2 ORDER BY ordinal LIMIT 100',[table,after]);if(!rows.length)break;
      for(const row of rows)yield {ordinal:Number(row.ordinal),cells:row.cells} as LegacyRow;after=Number(rows.at(-1).ordinal);}},
    async find(table,column,value:Cell){const {rows}=await pool.query('SELECT definition FROM sf_source_tables WHERE name=$1',[table]);const index=(rows[0]?.definition as Table)?.columns.findIndex(c=>c.name===column);
      if(index===undefined||index<0)return false;return (await pool.query('SELECT 1 FROM sf_source_rows WHERE table_name=$1 AND cells->$2::integer=$3::jsonb LIMIT 1',[table,index,JSON.stringify(value)])).rowCount===1;},
    async documents(){return (await pool.query('SELECT reference FROM sf_document_references ORDER BY ordinal')).rows.map(r=>r.reference as DocumentReference);},
  };
}
