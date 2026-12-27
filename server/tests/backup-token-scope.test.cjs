'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const backup = require('../src/modules/backup/portable-data');
const secureJson = require('../src/security/secure-json');
const cryptoHelper = require('../src/security/crypto');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-token-recovery-'));
Object.assign(process.env, {
  DB_PATH: path.join(root, 'test.sqlite3'), RUNTIME_ROOT: root,
  DATA_DIR: path.join(root, 'data'), DOCUMENTS_DATA_ROOT: path.join(root, 'data'),
  ENCRYPTION_KEY: randomBytes(32).toString('hex')
});
const db = require('../src/database');
test.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
db.exec(`
  INSERT INTO users (id, username, password_hash) VALUES (1, 'a', 'test'), (2, 'b', 'test');
  INSERT INTO api_tokens (id, user_id, token_hash, revoked) VALUES
    ('old', 1, 'ordinary', 0), ('old-stop', 1, 'old-stop', 1),
    ('task-id', 1, 'task-hash', 0), ('stop-id', 1, 'stop-hash', 0),
    ('other', 1, 'other', 0);
`);
const current = backup.portableSecurityData(db, cryptoHelper);
const previous = structuredClone(current);
previous.recoverySchema.tables.api_tokens = ['id','user_id','token_hash','label','created_at','last_used_at','revoked'];
for (const token of previous.apiTokens) delete token.scope;
const defs = backup.restoreDefinitions('security', { tokenDisposition: 'restore' });
const rows = () => db.prepare('SELECT id, scope, revoked FROM api_tokens ORDER BY id').all();

test('0.7.13 erlaubt nur den vollständigen alten Spaltenvertrag, auch bei leerer Tokentabelle', () => {
  const validate = payload => backup.validatePortableRecoveryPayload(payload, 'security');
  validate({ ...previous, apiTokens: [] });
  validate(current);
  for (const change of [
    copy => copy.recoverySchema.tables.api_tokens.pop(),
    copy => copy.recoverySchema.tables.api_tokens.reverse(),
    copy => copy.recoverySchema.tables.users.pop(),
    copy => { delete copy.apiTokens[0].revoked; },
    copy => { copy.apiTokens[0].scope = 'tasks'; },
    copy => { copy.apiTokens[0].revoked = null; },
    copy => { copy.apiTokens[1].id = copy.apiTokens[0].id; },
    copy => { copy.apiTokens[1].token_hash = copy.apiTokens[0].token_hash; }
  ]) {
    const invalid = structuredClone(previous);
    change(invalid);
    assert.throws(() => validate(invalid));
  }
  assert.throws(() => validate({ ...current, apiTokens: previous.apiTokens }), /Spaltenvertrag/);
  const invalid = structuredClone(current);
  invalid.apiTokens[0].scope = 'unknown';
  assert.throws(() => validate(invalid), /API-Zugang/);
});

test('Authentifiziertes 0.7.13-Abbild erhält bestehende Beschränkungen, auch bei erneutem Restore', () => {
  const key = randomBytes(32).toString('hex');
  const envelope = secureJson.encryptJson(previous, key, 'security/3');
  const decoded = secureJson.decryptJson(envelope, key, 'security/3').payload;
  backup.validatePortableRecoveryPayload(decoded, 'security');
  const prepared = backup.rehydratePortableSecrets(decoded, cryptoHelper);
  assert.ok(prepared.apiTokens.every(token => token.scope === 'extension'));
  assert.deepEqual(decoded, previous);
  db.exec(`
    DELETE FROM api_tokens WHERE id='old';
    UPDATE api_tokens SET id='changed-id', scope='tasks' WHERE token_hash='task-hash';
    UPDATE api_tokens SET token_hash='changed-hash', revoked=1 WHERE id='stop-id';
    UPDATE api_tokens SET user_id=2 WHERE id='other';
  `);
  const before = rows();
  const opts = { strictSkips: true, includeCaseOwners: true };
  const preview = backup.restorePayload(db, prepared, defs, { ...opts, dryRun: true });
  assert.equal(preview.tables.api_tokens.wouldRestore, 5);
  assert.deepEqual(rows(), before);
  // Ein Widerruf zwischen Vorschau und Bestätigung hat ebenfalls Vorrang.
  db.exec("UPDATE api_tokens SET revoked=1 WHERE token_hash='task-hash'");
  const expected = [
    { id: 'old', scope: 'extension', revoked: 0 },
    { id: 'old-stop', scope: 'extension', revoked: 1 },
    { id: 'other', scope: 'extension', revoked: 1 },
    { id: 'stop-id', scope: 'extension', revoked: 1 },
    { id: 'task-id', scope: 'tasks', revoked: 1 }
  ];
  for (const payload of [prepared, prepared, backup.rehydratePortableSecrets(current, cryptoHelper)]) {
    backup.restorePayload(db, payload, defs, opts);
    assert.deepEqual(rows(), expected);
  }
  assert.ok(prepared.apiTokens.every(token => token.scope === 'extension'));
  const discard = backup.restoreDefinitions('security', { tokenDisposition: 'discard' });
  const result = backup.restorePayload(db, prepared, discard, { ...opts, allowedSkipReasons: ['token_discarded'] });
  assert.equal(result.tables.api_tokens.skipReasons.token_discarded, 5);
  assert.deepEqual(rows(), []);
});
