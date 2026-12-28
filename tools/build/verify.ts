import { checkContracts } from '../architecture/contracts.ts';
import {npmArguments} from './npm.ts';
import { verifyResources } from '../resources/verify.ts';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { artifacts, sources, hash } from './files.ts';
import { check } from '../architecture/check.ts';
import { verifyAssets } from './budgets.ts';
const root = process.cwd();
const run = () => execFileSync(process.execPath, ['--import', 'tsx', 'tools/build/build.ts'], { stdio: 'inherit' });
const inputs = sources(root), identity = hash(JSON.stringify(inputs));
run(); const first = artifacts(resolve('dist/runtime'));
run(); const second = artifacts(resolve('dist/runtime'));
if (JSON.stringify(first) !== JSON.stringify(second)) throw new Error('Consecutive build bytes differ');
if (identity !== hash(JSON.stringify(sources(root)))) throw new Error('Build changed its own source inputs');
const policy = JSON.parse(readFileSync('tools/architecture/policy.json', 'utf8'));
const manifest = {
  schemaVersion: 1, purpose: 'AP-04 module build, not a production release',
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  sourceIdentity: identity, lockSha256: hash(readFileSync('package-lock.json')),
  environment: { node: process.version, npm: execFileSync(process.execPath, npmArguments(['--version']), { encoding: 'utf8' }).trim(), platform: process.platform, arch: process.arch },
  identicalConsecutiveBuilds: true, contracts: checkContracts(root), resourceExtraction: verifyResources(root).summary, sources: inputs,
  resources: inputs.filter(file => file.path.startsWith('assets/')),
  artifacts: second, architecture: check(root, policy), browserBytes: verifyAssets(root, policy.budgets),
};
mkdirSync('test-results', { recursive: true });
writeFileSync('test-results/build-manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(`Verified ${second.length} artifacts; source identity ${identity}`);
