import { mkdtemp, cp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { sources, hash } from './files.ts';
import { totals } from './evidence.ts';
import {npmArguments} from './npm.ts';
import {release} from 'node:os';
const root = process.cwd(), temporary = await mkdtemp(join(tmpdir(), 'ap04-clean-'));
const label = process.argv[2] ?? 'clean-checkout';
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw new Error('Invalid evidence label');
const seed = join(temporary, 'seed'), checkout = join(temporary, 'checkout'), evidence = resolve('test-results', label);
await mkdir(seed); await mkdir(evidence, { recursive: true });
const inputs = sources(root);
const env: NodeJS.ProcessEnv = {};
for (const key of ['PATH', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR', 'PLAYWRIGHT_BROWSERS_PATH', 'BACKUP_PG_BIN', 'npm_execpath']) if (process.env[key]) env[key] = process.env[key];
env.npm_config_userconfig = join(temporary, 'empty.npmrc'); env.npm_config_cache = join(temporary, 'npm-cache');
await writeFile(env.npm_config_userconfig, '');
const run = (command: string, args: string[], cwd: string, label?: string) => {
  if(command==='npm'){args=npmArguments(args);command=process.execPath;}
  try {
    // The full integration suite can run for >15 minutes even when every individual
    // test stays inside its own deadline. Match the lower worker count on small hosts.
    const timeout = label === 'integration.tap' ? 45 * 60_000 : 15 * 60_000;
    const output = execFileSync(command, args, { cwd, env, maxBuffer: 12_000_000, timeout, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (label) writeFileSync(join(evidence, label), output);
    return output;
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    if (label) writeFileSync(join(evidence, label), String(failure.stdout ?? '') + String(failure.stderr ?? ''));
    throw error;
  }
};
try {
  for (const input of inputs) { const target = join(seed, input.path); await mkdir(dirname(target), { recursive: true }); await cp(join(root, input.path), target); }
  // A local source-only commit, then a genuinely fresh Git clone with no ignored files.
  run('git', ['init', '--quiet'], seed);
  run('git', ['config', 'core.autocrlf', 'false'], seed);
  run('git', ['add', '-f', '.'], seed);
  run('git', ['-c', 'user.name=AP04 build proof', '-c', 'user.email=build-proof@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Isolated AP-04 input snapshot'], seed);
  const commit = String(run('git', ['rev-parse', 'HEAD'], seed)).trim();
  run('git', ['clone', '--quiet', '--no-local', seed, checkout], temporary);
  console.log(`Fresh clone ${commit}; installing locked dependencies.`);
  await run('npm', ['ci', '--include=dev', '--no-audit', '--no-fund'], checkout, 'install.log');
  const testTotals: Record<string, Record<string, number>> = {};
  for (const [label, args] of [
    ['typecheck.log', ['run', 'typecheck']], ['architecture.log', ['run', 'check:architecture']],
    ['contracts.log', ['run', 'check:contracts']], ['review.json', ['run', '--silent', 'check:review']], ['architecture-tests.tap', ['run', 'test:architecture']],
    ['build.log', ['run', 'verify:build']], ['integration.tap', ['test']],
  ] as [string, string[]][]) {
    console.log(`Clean checkout: ${label}`); const output = run('npm', args, checkout, label);
    if (label.endsWith('.tap')) testTotals[label] = totals(output);
  }
  console.log('Clean checkout: compiled runtime with production-only dependencies.');
  await run(process.execPath, ['--import', 'tsx', 'tools/build/runtime-proof.ts'], checkout, 'runtime.log');
  for (const name of ['build-manifest.json', 'runtime-proof.json', 'runtime-install.log', 'resource-document-proof.json']) await cp(join(checkout, 'test-results', name), join(evidence, name));
  for (const name of ['openapi.v1.json', 'dictionary.v1.json']) await cp(join(checkout, 'dist/runtime/contracts', name), join(evidence, name));
  const manifest = JSON.parse(await readFile(join(evidence, 'build-manifest.json'), 'utf8'));
  if (manifest.sourceIdentity !== hash(JSON.stringify(inputs))) throw new Error('Fresh checkout source hashes differ');
  await writeFile(join(evidence, 'result.json'), JSON.stringify({ passed: true, node: process.version, platform: process.platform, arch: process.arch, osRelease: release(), sourceCommit: commit, originalCommit: String(run('git', ['rev-parse', 'HEAD'], root)).trim(), sourceIdentity: manifest.sourceIdentity, cleanClone: true, freshInstall: true, testTotals, identicalBuilds: true, compiledRuntime: true, productionReleased: false }, null, 2) + '\n');
  console.log(`Fresh checkout accepted. Evidence: ${evidence}`);
} finally { await rm(temporary, { recursive: true, force: true }); }
