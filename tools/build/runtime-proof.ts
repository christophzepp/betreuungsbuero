import {serviceRuntimeProof} from './service-runtime.ts';
import {preferenceRuntimeProof} from './preference-runtime.ts';
import { cp, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import {npmArguments} from './npm.ts';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile, fork } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { fixture } from '../test-lab/fixture.ts';
import { artifacts, sources } from './files.ts';
import { migrationRuntime } from './migration-runtime.ts';
import { workerRuntimeProof } from './worker-runtime.ts';
import {annotationRuntimeProof} from './annotation-runtime.ts';
import { reminderRuntimeProof } from './reminder-runtime.ts';
const exec = promisify(execFile);
export async function runtimeProof() {
  const parent = await mkdtemp(join(tmpdir(), 'ap04-compiled-')), root = join(parent, 'runtime');
  // Copy only compiled bytes. No parent node_modules, TS loader or source tree.
  await cp(resolve('dist/runtime'), root, { recursive: true });
  const copied = artifacts(root);
  for(const sql of sources(process.cwd()).filter(f=>f.path.startsWith('packages/persistence/')&&f.path.endsWith('.sql')))if(!copied.some(f=>f.path===sql.path&&f.sha256===sql.sha256))throw new Error('Runtime schema missing or changed: '+sql.path);
  if (copied.some(file => /(^|\/)(tests|tools|node_modules|legacy-source)\//.test(file.path) || /(?<!\.d)\.tsx?$/.test(file.path))) throw new Error('Development source in runtime artifact');
  const env: NodeJS.ProcessEnv = {};
  for (const key of ['PATH', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR']) if (process.env[key]) env[key] = process.env[key];
  env.npm_config_userconfig = join(parent, 'empty.npmrc'); env.npm_config_cache = join(parent, 'npm-cache');
  await writeFile(env.npm_config_userconfig, '');
  let database: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    const installed = await exec(process.execPath, npmArguments(['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund']), { cwd: root, env, maxBuffer: 2_000_000 });
    await writeFile('test-results/runtime-install.log', installed.stdout + installed.stderr);
    try { await readFile(join(root, 'node_modules/tsx/package.json')); throw new Error('TypeScript loader leaked into runtime'); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const server = fork(join(root, 'apps/server/main.js'), [], { cwd: root, env: { ...env, PORT: '0' }, execArgv: [], stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    try {
      const address = await Promise.race([once(server, 'message').then(([message]) => message as { port: number }), once(server, 'exit').then(([code]) => { throw new Error(`Runtime exited: ${code}`); }), new Promise<never>((_, reject) => { const timer = setTimeout(() => reject(new Error('Runtime startup timeout')), 10000); timer.unref(); })]);
      const origin = `http://127.0.0.1:${address.port}`;
      if ((await fetch(origin + '/health/live')).status !== 200 || (await fetch(origin + '/health/ready')).status !== 503) throw new Error('Unconfigured runtime readiness is incorrect');
    } finally { if (server.exitCode === null && server.signalCode === null) { const exit = once(server, 'exit'); server.kill('SIGTERM'); await exit; } }
    database = await fixture();
    await database.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true); INSERT INTO poc_office_grants(actor,display_name,finance_view,finance_write,invoice_view,invoice_write,manage) VALUES('editor','Testperson Editor',true,true,true,true,true); INSERT INTO poc_schedule_grants VALUES('editor',true,true,true); INSERT INTO poc_comm_grants VALUES('editor',true,true,true); INSERT INTO poc_file_grants VALUES('editor',true,true)");
    await cp('tools/build/office-register-smoke.mjs',join(root,'office-register-smoke.mjs'));
    await cp('tools/build/runtime-smoke.mjs', join(root, 'acceptance.mjs'));
    await cp('tools/build/coordinate-smoke.mjs',join(root,'coordinate-smoke.mjs'));
    await cp('tools/build/annual-history-smoke.mjs',join(root,'annual-history-smoke.mjs'));
    await cp('tools/build/file-export-smoke.mjs',join(root,'file-export-smoke.mjs'));
    await cp('tools/build/file-explorer-smoke.mjs',join(root,'file-explorer-smoke.mjs'));
    await cp('tools/build/scheduling-review-smoke.mjs',join(root,'scheduling-review-smoke.mjs'));
    await cp('tools/build/scheduling-personal-smoke.mjs',join(root,'scheduling-personal-smoke.mjs'));
    await cp('tools/build/scheduling-reminder-smoke.mjs',join(root,'scheduling-reminder-smoke.mjs'));
    await cp('tools/build/scheduling-history-smoke.mjs',join(root,'scheduling-history-smoke.mjs'));
    const result = await exec(process.execPath, ['acceptance.mjs'], { cwd: root, env: { ...env, AP04_TEST_DATABASE: JSON.stringify(database.options), AP08_TEST_WORKER_DATABASE: JSON.stringify(database.followUpOptions), AP20_TEST_WORKER_DATABASE: JSON.stringify(database.jobOptions), AP04_TEST_ARTIFACTS: database.artifactDirectory }, timeout: 60000, maxBuffer: 1_000_000 });
    const proof = JSON.parse(result.stdout.trim());
    proof.serviceBudgets=await serviceRuntimeProof(root,parent,env);
    proof.preferenceMigration=await preferenceRuntimeProof(root,parent,env,database);
    await cp('tools/build/integration-runtime.mjs',join(root,'integration-acceptance.mjs'));
    await cp('tools/build/identity-runtime.mjs',join(root,'identity-acceptance.mjs'));
    await cp('tools/build/identity-history-smoke.mjs',join(root,'identity-history-smoke.mjs'));
    const identityResult=await exec(process.execPath,['identity-acceptance.mjs'],{cwd:root,env:{...env,AP22_OWNER:JSON.stringify(database.adminOptions),AP22_DATABASE:JSON.stringify(database.options),AP22_DIRECTORY:parent},timeout:60000,maxBuffer:100000});
    proof.identity=JSON.parse(identityResult.stdout.trim());
    proof.sqliteMigration = await migrationRuntime(root,parent,env,database.pool,database.adminOptions);
    proof.worker = await workerRuntimeProof(root,parent,env,database);
    proof.annotationMigration = await annotationRuntimeProof(root,parent,env,database);
    proof.reminders = await reminderRuntimeProof(root,parent,env,database);
    await writeFile('test-results/runtime-proof.json', JSON.stringify(proof, null, 2) + '\n');
    return proof;
  } finally { if (database) await database.close(); await rm(parent, { force: true, recursive: true }); }
}
if (process.argv[1]?.replaceAll('\\','/').endsWith('/runtime-proof.ts')) console.log(await runtimeProof());
