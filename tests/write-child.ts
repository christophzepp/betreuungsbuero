import { Pool } from 'pg';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { Fault } from '@betreuungsbuero/contracts';
const pool = new Pool(JSON.parse(process.env.POC_DB!));
try {
  const receipt = await healthNotes(postgresNotes(pool)).change('editor', JSON.parse(process.env.POC_CHANGE!));
  console.log(JSON.stringify({ status: 200, receipt }));
} catch (error) {
  console.log(JSON.stringify({ status: error instanceof Fault ? error.status : 503 }));
} finally { await pool.end(); }
