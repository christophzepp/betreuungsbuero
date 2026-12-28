import {bankObserver} from './banking-center.ts';
import type {Pool} from 'pg';
import type {FintsJournal} from '@betreuungsbuero/application/fints-ports';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid,financeTarget} from '@betreuungsbuero/contracts/finance';
import {maxRevision,uuidPattern} from '@betreuungsbuero/contracts/values';
import {assertOccRole,databaseFault} from './occ.ts';

function identifier(id:string) {
  if(typeof id!=='string'||id.length!==36||!uuidPattern.test(id))throw financeInvalid();
  return id;
}
function account(entry:string) {
  if(!financeTarget(entry))throw financeInvalid();
  return entry;
}
function detail(value:string,max=2000) {
  if(typeof value!=='string'||!value.trim()||value.length>max||value.includes('\0'))throw financeInvalid();
  return value;
}
function revision(n:number) {
  if(!Number.isSafeInteger(n)||n<1||n>=maxRevision)throw financeInvalid();
  return n;
}
function failure(error:unknown) {
  if((error as {code?:string})?.code==='P0412')return new Fault(412,'REVISION_CONFLICT',
    'Der Fall wurde geändert. Bitte Konto und Dauerauftrag erneut prüfen.');
  return databaseFault(error);
}

export function fintsJournal(pool:Pool):FintsJournal {
  // The caller must receive a durable, fresh reservation before sending.
  // In particular a replay is never a successful claim, even after restart.
  async function write(sql:string,params:unknown[]) {
    const db=await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SET LOCAL synchronous_commit = on');
      await db.query("SET LOCAL lock_timeout = '5s'");
      await assertOccRole(db);
      const {rows}=await db.query(sql,params);
      await db.query('COMMIT');
      return rows[0];
    } catch(error) {
      try { await db.query('ROLLBACK'); } catch { /* No confirmation on connection loss. */ }
      throw failure(error);
    } finally { db.release(); }
  }
  const change='SELECT public.poc_fints_change($1,$2,$3,$4,$5,$6,$7,$8) revision';
  return {
    observe:bankObserver(pool,false),
    async check(actor,caseId,entry) {
      try {
        return (await pool.query('SELECT public.poc_fints_check($1,$2,$3) access',
          [actor,identifier(caseId),account(entry)])).rows[0].access;
      } catch(error) { throw failure(error); }
    },
    async claim(actor,c) {
      if(!['create','edit','delete'].includes(c.action))throw financeInvalid();
      const row=await write(change,[actor,identifier(c.caseId),account(c.entry),detail(c.providerKey,200),
        revision(c.expectedRevision),identifier(c.id),c.action,detail(c.details)]);
      return row.revision;
    },
    async assertPending(actor,caseId,id) {
      try {
        await pool.query('SELECT public.poc_fints_assert($1,$2,$3)',[actor,identifier(caseId),identifier(id)]);
      } catch(error) { throw failure(error); }
    },
    async finish(caseId,id,reference) {
      await write('SELECT public.poc_fints_finish($1,$2,$3)',[identifier(caseId),identifier(id),detail(reference,200)]);
    },
    async resolve(actor,caseId,entry,id,note,expectedRevision) {
      await write(change,[actor,identifier(caseId),account(entry),null,revision(expectedRevision),identifier(id),'resolve',detail(note)]);
    },
  };
}
