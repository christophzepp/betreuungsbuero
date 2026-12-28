import {verifyTemplateData} from '../resources/templates.ts';
import { verifyResources } from '../resources/verify.ts';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { hash, sources } from '../build/files.ts';
type Unit = { id: number; purpose: string; files: string[] };
export function review(root: string) {
  const plan = JSON.parse(readFileSync(resolve(root, 'tools/architecture/review-plan.json'), 'utf8')) as { units: Unit[]; generated: string[]; maxLines: number; extensions?:string[] };
  for(const extension of plan.extensions??[]){if(!/^review-[a-z0-9-]+\.json$/.test(extension))throw new Error('Invalid review extension');plan.units.push(...JSON.parse(readFileSync(resolve(root,'tools/architecture',extension),'utf8')).units);}
  if (plan.maxLines !== 500) throw new Error('Review policy requires the 500-line limit');
  const baseline = JSON.parse(readFileSync(resolve(root, 'tools/architecture/extraction-baseline.json'), 'utf8')) as Record<string, string>;
  const extraction = JSON.parse(readFileSync(resolve(root, 'tools/architecture/extraction.json'), 'utf8')) as { files: { target: string; initialTargetSha256: string }[] };
  const totals = new Map(plan.units.map(unit => [unit.id, { id: unit.id, purpose: unit.purpose, changedLines: 0, files: [] as { file: string; added: number; removed: number; sha256: string }[] }]));
  if(totals.size!==plan.units.length)throw new Error('Review unit ID assigned more than once');
  const used = plan.units.flatMap(unit => unit.files);
  if (new Set(used).size !== used.length) throw new Error('Review file assigned more than once');
  for (const item of extraction.files) {
    if (baseline[item.target] !== undefined && hash(baseline[item.target]) !== item.initialTargetSha256) throw new Error(`Extraction baseline hash mismatch: ${item.target}`);
    if (baseline[item.target] === undefined && hash(readFileSync(resolve(root, item.target))) !== item.initialTargetSha256) throw new Error(`Extracted binary changed: ${item.target}`);
  }
  const resourceFiles = verifyResources(root).generated;
  const templateData=verifyTemplateData(root);resourceFiles.set(templateData.path,templateData.sha256);
  const temporary = mkdtempSync(join(tmpdir(), 'ap04-review-'));
  try {
    for (const input of sources(root)) {
      if (resourceFiles.get(input.path) === input.sha256) continue;
      if (plan.generated.includes(input.path) || /\.(?:md|ttf)$/.test(input.path) || input.path.endsWith('/LICENSE')) continue;
      if (/^(apps|packages)\//.test(input.path) && /\.m?js$/.test(input.path) && baseline[input.path] === undefined) throw new Error(`New application code must be TypeScript: ${input.path}`);
      const before = baseline[input.path] ?? '';
      if (hash(before) === input.sha256) continue;
      const unit = plan.units.find(unit => unit.files.includes(input.path));
      if (!unit) throw new Error(`Changed file missing review unit: ${input.path}`);
      writeFileSync(join(temporary, 'before'), before);
      const diff = spawnSync('git', ['diff', '--no-index', '--numstat', '--', join(temporary, 'before'), resolve(root, input.path)], { encoding: 'utf8' });
      if (diff.status !== 0 && diff.status !== 1) throw new Error(diff.stderr);
      const [added, removed] = diff.stdout.split('\t').slice(0, 2).map(Number);
      if (!Number.isSafeInteger(added) || !Number.isSafeInteger(removed)) throw new Error(`Unclassified binary: ${input.path}`);
      const result = totals.get(unit.id)!; result.changedLines += added + removed; result.files.push({ file: input.path, added, removed, sha256: input.sha256 });
    }
    const oversized = [...totals.values()].filter(unit => unit.changedLines > plan.maxLines);
    if (oversized.length) throw new Error(`Review limit ${plan.maxLines} exceeded: ${oversized.map(unit => `${unit.id}: ${unit.changedLines}`).join(', ')}`);
    return { independentReview: 'pending; no human reviewer assigned', mechanicalExtractionFiles: extraction.files.length, generated: plan.generated, units: [...totals.values()] };
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) console.log(JSON.stringify(review(resolve(process.argv[2] ?? '.')), null, 2));
