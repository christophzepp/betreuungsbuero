import { createHash } from 'node:crypto'
import { readFileSync, lstatSync, realpathSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const here = fileURLToPath(new URL('.', import.meta.url))
const sha = value => createHash('sha256').update(value).digest('hex')
const read = (root, path) => {
  assert(/^[a-zA-Z0-9._/-]+$/.test(path) && !path.split('/').some(s => !s || s === '..' || s === '.'))
  const filename = join(root, path)
  assert(lstatSync(filename).isFile() && realpathSync(filename).startsWith(realpathSync(root) + sep), path)
  return readFileSync(filename)
}
const json = path => JSON.parse(read(here, path))
for (const line of read(here, 'SHA256SUMS').toString('utf8').trimEnd().split('\n')) {
  const [sum, path] = line.split('  ')
  assert.equal(sha(read(here, path)), sum, path)
}
const m = json('quellenverzeichnis.json')
const before = new Map(m.basisDateien.map(r => [r.path, r]))
assert.equal(before.size, m.eingabenVorher)
assert.equal(sha(JSON.stringify(m.basisDateien)), m.basisSha256)
const after = new Map(before)
assert.deepEqual(m.entfernt, [])
for (const r of m.geaendertOderNeu) after.set(r.path, r)
assert.equal(after.size, m.eingabenNachher)
const entries = [...after.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
assert.equal(sha(JSON.stringify(entries)), m.zielSha256)
function verify(root, entry) {
  const bytes = read(root, entry.path)
  assert.equal(bytes.length, entry.bytes, entry.path)
  assert.equal(sha(bytes), entry.sha256, entry.path)
}
for (const r of m.geaendertOderNeu) verify(join(here, 'quellen'), r)
for (const path of m.unveraenderteLesehilfe) verify(join(here, 'quellen'), before.get(path))
const checks = json('nachweise/npm/checks.json')
assert.equal(checks.sourceIdentity, m.zielSha256)
assert.equal(checks.lockSha256, after.get('package-lock.json').sha256)
assert.equal(m.lockSha256, checks.lockSha256)
for (const r of checks.reports) assert.equal(sha(read(here, 'nachweise/npm/' + r.filename)), r.sha256)
for (const r of json('nachweise/lastprobe.json')) assert.equal(r.sourceSha256, after.get('tools/test-lab/capacity-proof.ts').sha256)
console.log('Nachtrag und Nachweise stimmen mit dem Quellenverzeichnis überein.')
const [mode, dir, ...extra] = process.argv.slice(2)
if (mode || dir) {
  assert(dir && !extra.length && ['--basis', '--ziel'].includes(mode), 'Erwartet --basis ORDNER oder --ziel ORDNER')
  const sources = mode === '--basis' ? m.basisDateien : entries
  for (const r of sources) verify(resolve(dir), r)
  console.log('Alle ' + sources.length + ' verzeichneten Dateien stimmen überein.')
}
