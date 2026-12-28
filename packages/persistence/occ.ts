import type { Pool, PoolClient } from 'pg';
import { Fault } from '@betreuungsbuero/contracts';
import { assertDurability } from './postgres-durability.ts';
// Rechecked for every mutation; privilege changes cannot leave an indefinitely cached approval.
export async function assertOccRole(db: Pool | PoolClient) {
  try { await assertDurability(db); } catch { throw new Fault(503,'OCC_NOT_READY','Die dauerhafte Datenbankspeicherung ist nicht freigegeben. Es wurde nichts bestätigt.'); }
  const { rows } = await db.query(`SELECT r.rolsuper OR r.rolcreaterole OR r.rolbypassrls
    OR EXISTS(SELECT 1 FROM pg_class c WHERE c.oid IN ('public.poc_cases'::regclass,'public.poc_documentation'::regclass) AND pg_has_role(current_user,c.relowner,'MEMBER'))
    OR has_table_privilege(current_user,'public.poc_cases','INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege(current_user,'public.poc_documentation','INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_any_column_privilege(current_user,'public.poc_cases','INSERT,UPDATE')
    OR has_any_column_privilege(current_user,'public.poc_documentation','INSERT,UPDATE') AS unsafe
    FROM pg_roles r WHERE r.rolname=current_user`);
  if (rows[0]?.unsafe !== false) throw new Fault(503, 'OCC_NOT_READY', 'Der Schreibschutz dieser Datenbankverbindung ist nicht freigegeben. Es wurde nichts gespeichert.');
}
export function databaseFault(error: unknown): unknown {
  const code = (error as { code?: string })?.code;
  if (code === 'P0460') return new Fault(409,'FINANCE_CONFLICT','Der Finanzvorgang steht im Konflikt mit einem bereits gespeicherten Stand. Kontozuordnung, Buchungskennung oder Auftragsstatus prüfen; es wurde nichts erneut ausgeführt.');
  if (code === 'P0429') return new Fault(429, 'RATE_LIMITED', 'Die Auftragswarteschlange ist ausgelastet. Bitte später mit derselben Vorgangskennung erneut versuchen.');
  if (code === 'P0428') return new Fault(428, 'REVISION_REQUIRED', 'Die Ausgangsversion fehlt.');
  if (code === 'P0422') return new Fault(422, 'INVALID_INPUT', 'Die Änderung entspricht nicht dem freigegebenen Datenvertrag.');
  if (code === 'P0404') return new Fault(404, 'NOT_FOUND', 'Eintrag nicht gefunden oder nicht freigegeben.');
  if (code === 'P0403') return new Fault(403, 'WRITE_FORBIDDEN', 'Für diesen Fall fehlt das Schreibrecht.');
  if (code === 'P0409') return new Fault(409, 'REVISION_EXHAUSTED', 'Die Revisionsgrenze ist erreicht. Bitte die Administration verständigen; die Daten bleiben erhalten.');
  return error;
}
