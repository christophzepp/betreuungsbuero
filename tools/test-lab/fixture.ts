import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {isAbsolute} from 'node:path';
import { installJobRole } from './job-role.ts';
import { installWriterRole, installFollowUpRole } from './writer-role.ts';
import EmbeddedPostgres from 'embedded-postgres';
import { drainingPool } from './draining-pool.ts';
import { createServer } from 'node:net';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { documentationData, entryId, otherEntryId } from './documentation-fixture.ts';
export const caseId = '11111111-1111-4111-8111-111111111111';
export const otherCaseId = '22222222-2222-4222-8222-222222222222';
export const originalData = { healthInfo: { notes: 'Künstliche Ausgangsnotiz', medications: [{ name: 'Testpräparat', dose: 'synthetisch' }], historicalExtra: { retained: true } }, unknownLegacyField: { value: 'unverändert' } };
async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No TCP port');
  await new Promise<void>(resolve => server.close(() => resolve()));
  return address.port;
}
export async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'sf-poc-'));
  const port = await freePort(), password = randomUUID();
  const logs: string[] = [];let clusterRunning=false;
  const cluster = new EmbeddedPostgres({ databaseDir: join(dir, 'db'), user: 'poc', password, port,
    persistent: true, authMethod: 'scram-sha-256', createPostgresUser: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', `unix_socket_directories=${process.platform==='win32'?'':dir}`, '-c', 'fsync=on', '-c', 'full_page_writes=on', '-c', 'synchronous_commit=on'],
    onLog: text => logs.push(String(text)), onError: text => logs.push(String(text)),
  });
  const options = { host: '127.0.0.1', port, user: 'poc', password, database: 'postgres', max: 8, connectionTimeoutMillis: 5000 };
  let managed = drainingPool(options), pool = managed.pool;
  let writer: ReturnType<typeof drainingPool> | undefined;
  let followUp: ReturnType<typeof drainingPool> | undefined;
  let jobOptions=options;let jobs:ReturnType<typeof drainingPool>|undefined;
  let followUpOptions = options;
  let writerOptions = options;
  try {
    await cluster.initialise(); await cluster.start();clusterRunning=true;
    await pool.query(await readFile(new URL('../../packages/persistence/schema.sql', import.meta.url), 'utf8'));
    writerOptions = { ...options, ...await installWriterRole(pool) };
    writer = drainingPool(writerOptions);
    followUpOptions = { ...options, ...await installFollowUpRole(pool) }; followUp = drainingPool(followUpOptions);
    jobOptions={...options,...await installJobRole(pool)};jobs=drainingPool(jobOptions);
    await pool.query("INSERT INTO poc_case_managers VALUES('editor')");
    await pool.query('INSERT INTO poc_cases(id,title,data) VALUES($1,$2,$3),($4,$5,$3)', [caseId, 'Referenzfall Alpha', originalData, otherCaseId, 'Referenzfall Beta']);
    await pool.query('INSERT INTO poc_access VALUES($1,$2,true),($1,$3,true),($4,$2,false)', ['editor', caseId, otherCaseId, 'reader']);
    await pool.query('INSERT INTO poc_documentation(case_id,id,data) VALUES($1,$2,$3),($1,$4,$3),($5,$2,$3)', [caseId, entryId, documentationData, otherEntryId, otherCaseId]);
  } catch (error) {
    await jobs?.close();await followUp?.close(); await writer?.close(); await managed.close();
    try { await cluster.stop(); } catch { /* Cluster may not have started. */ }
    await rm(dir, { recursive: true, force: true });
    throw new Error(`PostgreSQL fixture failed: ${logs.slice(-8).join('\n')}`, { cause: error });
  }
  return {
    get pool() { return pool; }, get writerPool() { return writer!.pool; }, options: writerOptions, adminOptions: options, artifactDirectory: join(dir, 'exports'),
    get jobPool(){return jobs!.pool;},get jobOptions(){return jobOptions;},
    get followUpPool() { return followUp!.pool; }, followUpOptions,
    async restart() { await jobs!.close();await followUp!.close(); await writer!.close(); await managed.close(); await cluster.stop();clusterRunning=false; await cluster.start();clusterRunning=true; managed = drainingPool(options); pool = managed.pool; writer = drainingPool(writerOptions); followUp = drainingPool(followUpOptions);jobs=drainingPool(jobOptions); },
    async crashRestart(pgCtl:string){
      if(!isAbsolute(pgCtl)||!/^pg_ctl(?:\.exe)?$/.test(pgCtl.split(/[\\/]/).at(-1)!))throw Error('TEST_PG_CTL_REQUIRED');const version=(await pool.query("SELECT current_setting('server_version_num') v")).rows[0].v,exec=promisify(execFile),ctl=await exec(pgCtl,['--version']);if(!ctl.stdout.includes(' '+String(Math.floor(Number(version)/10000))+'.'))throw Error('TEST_PG_MAJOR_MISMATCH');
      await jobs!.close();await followUp!.close();await writer!.close();await managed.close();const before=logs.length;
      await exec(pgCtl,['stop','-D',join(dir,'db'),'-m','immediate','-w','-t','20'],{timeout:25000});clusterRunning=false;
      await cluster.start();clusterRunning=true;managed=drainingPool(options);pool=managed.pool;writer=drainingPool(writerOptions);followUp=drainingPool(followUpOptions);jobs=drainingPool(jobOptions);
      const recovery=logs.slice(before).join('\n');if(!/automatic recovery in progress|redo starts at/.test(recovery))throw Error('TEST_CRASH_RECOVERY_NOT_OBSERVED');return {shutdown:'immediate' as const,automaticRecoveryObserved:true};
    },
    async close() { await jobs!.close();await followUp!.close(); await writer!.close(); await managed.close(); if(clusterRunning)await cluster.stop(); await rm(dir, { recursive: true, force: true }); },
  };
}

// The locked embedded-postgres platform package exports its matching control binary.
export async function embeddedPgCtl():Promise<string>{const platform=process.platform==='win32'?'windows':process.platform;const binaries=await import('@embedded-postgres/'+platform+'-'+process.arch);if(typeof binaries.pg_ctl!=='string')throw Error('TEST_PG_CTL_MISSING');return binaries.pg_ctl;}
