'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const express = require('express');

test('Texteditor bleibt pro Konto bei Login, Moduswechsel und Wiederherstellung erhalten', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-text-editor-'));
  Object.assign(process.env, {
    DB_PATH: path.join(root, 'test.sqlite3'), RUNTIME_ROOT: root,
    DATA_DIR: path.join(root, 'data'), DOCUMENTS_DATA_ROOT: path.join(root, 'data'),
    SESSION_SECRET: randomBytes(32).toString('hex'), ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    COOKIE_SECURE: '0'
  });
  const db = require('../src/database');
  const { createSessionMiddleware, requireOnlineMode } = require('../src/middleware/authentication');
  const app = express();
  app.use(express.json(), createSessionMiddleware());
  app.use('/api', require('../src/modules/auth/routes'));
  app.use('/api', requireOnlineMode);
  app.use('/api/user-prefs', require('../src/modules/settings/user-preference-routes'));
  app.use('/api/admin', require('../src/modules/admin/routes'));
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  await require('node:events').once(server, 'listening');
  const password = randomBytes(16).toString('hex');
  db.prepare("INSERT INTO users(username,password_hash,is_admin,allow_online,active) VALUES('admin',?,1,1,1)")
    .run(await require('bcrypt').hash(password, 4));
  function session() {
    let cookie = '';
    return async (url, method = 'GET', body, status = 200) => {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + url, {
        method, headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      assert.equal(response.status, status, method + ' ' + url);
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return response.json();
    };
  }
  const admin = session(), staff = session();
  const key = 'user-prefs/text-editor';
  const markdown = { version: 1, mode: 'markdown' };
  const rich = { version: 1, mode: 'rich' };
  await staff(key, 'GET', undefined, 401);
  await staff(key, 'PUT', { prefs: rich }, 401);
  await admin('login', 'POST', { username: 'admin', password, mode: 'online' });
  await admin(key, 'PUT', { prefs: rich });
  const account = (await admin('admin/users', 'POST', {
    username: 'staff', password, allowLocal: true, allowOnline: true,
    canViewCases: false, allowModeSwitch: true
  }, 201)).user;
  assert.equal(account.textEditorMode, null);
  const login = { username: 'staff', password, mode: 'local' };
  const first = await staff('login', 'POST', login);
  assert.equal(first.user.canViewCases, false);
  assert.equal(first.user.textEditorMode, null);
  assert.deepEqual(await staff(key), { prefs: null, updatedAt: null });
  await staff('user-prefs/dashboard', 'GET', undefined, 403);
  await staff(key, 'POST', { prefs: rich }, 403);
  const saved = await staff(key, 'PUT', { prefs: markdown });
  assert.equal(saved.ok, true);
  assert.ok(saved.updatedAt);
  assert.deepEqual(saved.prefs, markdown);
  assert.equal((await staff('me')).user.textEditorMode, 'markdown');
  const switched = await staff('switch-mode', 'POST', { mode: 'online' });
  assert.equal(switched.user.canViewCases, false);
  assert.equal(switched.user.textEditorMode, 'markdown');
  await staff('user-prefs/case-overview', 'GET', undefined, 403);
  for (const prefs of [
    null, [], {}, { mode: 'rich' }, { version: '1', mode: 'rich' }, { version: 2, mode: 'rich' },
    { version: 1, mode: 'html' }, { version: 1, mode: ['rich'] }, { ...rich, content: 'Test' }
  ]) await staff(key, 'PUT', { prefs }, 400);
  await staff(key, 'PUT', { prefs: rich, userId: 1 }, 400);
  assert.deepEqual((await staff(key)).prefs, markdown);
  assert.deepEqual((await admin(key)).prefs, rich);
  const users = (await admin('admin/users')).users;
  assert.equal(users.find(user => user.id === account.id).textEditorMode, 'markdown');
  await staff(key, 'PUT', { prefs: rich });
  assert.equal((await staff('me')).user.textEditorMode, 'rich');
  await staff(key, 'PUT', { prefs: markdown });
  const backup = require('../src/modules/backup/portable-data');
  const payload = backup.moduleData(db);
  assert.deepEqual(backup.officeData(db).tables.user_ui_prefs, payload.userUiPrefs);
  const defs = backup.restoreDefinitions('module').filter(def => def.table === 'user_ui_prefs');
  db.prepare("UPDATE user_ui_prefs SET data_json=? WHERE user_id=?").run(JSON.stringify({ ...rich, extra: 1 }), account.id);
  assert.equal((await staff(key)).prefs, null);
  assert.equal((await staff('me')).user.textEditorMode, null);
  db.exec('DELETE FROM user_ui_prefs');
  assert.equal(backup.restorePayload(db, payload, defs).tables.user_ui_prefs.restored, 2);
  assert.equal((await session()('login', 'POST', login)).user.textEditorMode, 'markdown');
  assert.equal((await admin('me')).user.textEditorMode, 'rich');
  await staff('switch-mode', 'POST', { mode: 'local' });
  db.prepare('UPDATE users SET allow_local=0 WHERE id=?').run(account.id);
  await staff(key, 'PUT', { prefs: rich }, 403);
});
