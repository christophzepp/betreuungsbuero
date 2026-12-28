import {readFile} from 'node:fs/promises';
import type {PoolClient} from 'pg';
export async function bankHistoryInstall(db:PoolClient,role:string){
 if(!/^[a-z_][a-z0-9_]{0,62}$/.test(role))throw Error('IDENTITY_ROLE_INVALID');
 const exists=(await db.query("SELECT to_regclass('public.poc_bank_legacy_orders') IS NOT NULL present")).rows[0].present;
 if(!exists)await db.query(await readFile(new URL('../packages/persistence/finance-legacy-orders.sql',import.meta.url),'utf8'));
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_bank_legacy_orders_read(text,uuid,text) TO "${role}"`);
 const journal=(await db.query("SELECT to_regclass('public.poc_fints_journal') IS NOT NULL present")).rows[0].present;
 const links=(await db.query("SELECT to_regclass('public.poc_fints_booking_links') IS NOT NULL present")).rows[0].present;
 const {files,office,debt,report,refs,restore}=(await db.query(`SELECT to_regclass('public.poc_bank_file_links') IS NOT NULL files,
  to_regclass('public.poc_hibiscus_returns') IS NOT NULL restore,
  to_regclass('public.poc_office_bank_accounts') IS NOT NULL office,to_regclass('public.poc_bank_debt_allocations') IS NOT NULL debt,
  to_regprocedure('public.poc_bank_report_visible(text,uuid)') IS NOT NULL report,
  to_regclass('public.poc_bank_debit_references') IS NOT NULL refs`)).rows[0];
 if(!journal||!links||!files)await db.query(await readFile(new URL('../packages/persistence/fints-journal.sql',import.meta.url),'utf8'));
 await db.query(`GRANT SELECT(provider_key,source_id,incoming) ON public.poc_fints_booking_links TO "${role}"`);
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_fints_link(text,uuid,text,integer,text,jsonb) TO "${role}"`);
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_fints_check(text,uuid,text),public.poc_fints_assert(text,uuid,uuid),
   public.poc_fints_change(text,uuid,text,text,integer,uuid,text,text),public.poc_fints_finish(uuid,uuid,text) TO "${role}"`);
 if(!files)await db.query(await readFile(new URL('../packages/persistence/finance-bank-file.sql',import.meta.url),'utf8'));
 await db.query(await readFile(new URL('../packages/persistence/finance-bank-references.sql',import.meta.url),'utf8'));
 await db.query(await readFile(new URL('../packages/persistence/office-bank.sql',import.meta.url),'utf8'));
 await db.query(await readFile(new URL('../packages/persistence/finance-bank-debt.sql',import.meta.url),'utf8'));
 await db.query(await readFile(new URL('../packages/persistence/finance-bank-documentation.sql',import.meta.url),'utf8'));
 await db.query(await readFile(new URL('../packages/persistence/finance-bank-report.sql',import.meta.url),'utf8'));
 await db.query(`GRANT SELECT(provider_key,source_id,format,incoming) ON public.poc_bank_file_links TO "${role}"`);
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_bank_file_link(text,uuid,text,integer,text,jsonb,jsonb),
   public.poc_bank_references_save(text,uuid,text,integer,jsonb),public.poc_bank_order_matches(text,uuid),
   public.poc_office_bank(text,text,uuid,jsonb),public.poc_office_bank_finish(uuid,uuid,uuid,text),
   public.poc_bank_debt_view(text,uuid,text,text),public.poc_bank_debt_change(text,uuid,jsonb),
   public.poc_bank_report_visible(text,uuid),public.poc_bank_report_freeze(text,uuid,integer,uuid,text,text,jsonb) TO "${role}"`);
 await db.query(await readFile(new URL('../packages/persistence/banking-center.sql',import.meta.url),'utf8'));
 await db.query(await readFile(new URL('../packages/persistence/banking-monitor.sql',import.meta.url),'utf8'));
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_banking_rows(text,boolean,boolean,uuid,text,text,text),
   public.poc_banking_overview(text,boolean,text,text,date) TO "${role}"`);
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_banking_inventory(text,boolean),
   public.poc_banking_record(text,boolean,uuid,text,text,jsonb) TO "${role}"`);
 await db.query(await readFile(new URL('../packages/persistence/finance-bank-restore.sql',import.meta.url),'utf8'));
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_hibiscus_return(text,uuid,text,integer,uuid,text,text),
   public.poc_hibiscus_link(text,uuid,text,integer,jsonb),public.poc_hibiscus_office_history(text,integer) TO "${role}"`);
 await db.query(`GRANT SELECT(provider_key,source_id,incoming,incoming_id) ON public.poc_hibiscus_links TO "${role}"`);
 return !restore||!exists||!journal||!links||!files||!office||!debt||!report||!refs;
}
