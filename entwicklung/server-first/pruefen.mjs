import { createHash } from 'node:crypto'
import { readFileSync, lstatSync, realpathSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const here = fileURLToPath(new URL('.', import.meta.url))
const sha = value => createHash('sha256').update(value).digest('hex')
const identity = records => sha(JSON.stringify(records))
const safePath = path => {
  assert(/^[a-zA-Z0-9._/-]+$/.test(path) && !path.split('/').some(s => !s || s === '..' || s === '.'), path)
}
const read = (root, path) => {
  safePath(path)
  const filename = join(root, path)
  assert(lstatSync(filename).isFile() && realpathSync(filename).startsWith(realpathSync(root) + sep), path)
  return readFileSync(filename)
}
const sums = new Map()
for (const line of read(here, 'SHA256SUMS').toString('utf8').trimEnd().split('\n')) {
  const match = /^([a-f0-9]{64})  (\S+)$/.exec(line)
  assert(match, 'Ungültige Prüfsummenzeile')
  const [, sum, path] = match
  assert(!sums.has(path), path)
  assert.equal(sha(read(here, path)), sum, path)
  sums.set(path, sum)
}
for (const path of ['.gitattributes', 'LICENSE', 'README.md', 'pruefen.mjs', 'quellenverzeichnis.json']) assert(sums.has(path), path)
const json = path => {
  assert(sums.has(path), path)
  return JSON.parse(read(here, path))
}
const m = json('quellenverzeichnis.json')
assert.equal(m.schema, 2)
assert.equal(m.basis, 'v0.8.2')
assert.deepEqual(m.entfernt, [])
assert.equal(identity(m.basisDateien), m.basisSha256)
assert.equal(identity(m.finTsErgaenzungen), m.finTsErgaenzungenSha256)
const before = new Map(m.basisDateien.map(r => [r.path, r]))
assert.equal(before.size, m.eingabenVorher)
assert.equal(m.basisDateien.length, before.size)
const after = new Map(before)
const included = new Set()
function verify(root, entry) {
  const bytes = read(root, entry.path)
  assert.equal(bytes.length, entry.bytes, entry.path)
  assert.equal(sha(bytes), entry.sha256, entry.path)
}
function supplied(entry) {
  const path = 'quellen/' + entry.path
  assert(!included.has(path), path)
  assert.equal(sums.get(path), entry.sha256, path)
  verify(join(here, 'quellen'), entry)
  included.add(path)
}
for (const r of m.geaendertOderNeu) {
  assert.notEqual(before.get(r.path)?.sha256, r.sha256, r.path)
  supplied(r)
  after.set(r.path, r)
}
assert.equal(after.size, m.eingabenNachher)
const entries = [...after.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
assert.equal(identity(entries), m.zielSha256)
assert.equal(after.get('package-lock.json').sha256, m.lockSha256)
for (const path of m.unveraenderteLesehilfe) supplied(before.get(path))
for (const r of m.finTsErgaenzungen) {
  assert(r.path.startsWith('integrations/fints/') && !after.has(r.path), r.path)
  supplied(r)
}
for (const path of sums.keys()) if (path.startsWith('quellen/')) assert(included.has(path), path)

// Die älteren Prüfberichte gehören ausschließlich zum Ausgangsstand.
const checks = json('nachweise/npm/checks.json')
assert.equal(checks.sourceIdentity, m.basisSha256)
assert.equal(checks.lockSha256, before.get('package-lock.json').sha256)
for (const r of checks.reports) assert.equal(sums.get('nachweise/npm/' + r.filename), r.sha256)
for (const r of json('nachweise/lastprobe.json')) assert.equal(r.sourceSha256, before.get('tools/test-lab/capacity-proof.ts').sha256)
console.log('Quellnachtrag, FinTS-Ergänzungen und Zuordnung der historischen Nachweise stimmen überein.')
const [mode, dir, ...extra] = process.argv.slice(2)
if (mode || dir) {
  assert(dir && !extra.length && ['--basis', '--ziel', '--fints'].includes(mode), 'Erwartet --basis ORDNER, --ziel ORDNER oder --fints ORDNER')
  const sources = mode === '--basis' ? m.basisDateien : mode === '--ziel' ? entries
    : [after.get('integrations/fints/release/directory.mjs'), ...m.finTsErgaenzungen]
  for (const r of sources) verify(resolve(dir), r)
  console.log('Alle ' + sources.length + ' verzeichneten Dateien stimmen überein.')
}
