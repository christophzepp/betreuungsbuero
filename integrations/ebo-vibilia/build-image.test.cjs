'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildImage } = require('./build-image.cjs');

// Synthetische ZIP-Kopfbytes, keine ausführbare Java- oder Herstellerdatei.
const header = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const sample = Buffer.concat([header, Buffer.alloc(140000, 0x41), Buffer.from('Ende')]);
const base = 'local/test-java:example@sha256:' + 'a'.repeat(64);

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vibilia-test-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const source = path.join(root, 'Test mit Leerzeichen');
  fs.mkdirSync(source);
  const main = path.join(source, 'haupt.jar');
  fs.writeFileSync(main, sample);
  const lib = path.join(source, 'lib');
  const args = ['--source', source, '--jar', 'haupt.jar', '--java-image', base, '--tag', 'test/vibilia:lokal'];
  return { root, source, main, lib, args };
}

test('die Vorprüfung ruft Docker nicht auf und lässt die Auslieferung unverändert', t => {
  const { args, source, main } = fixture(t);
  const result = buildImage(args, () => assert.fail('Docker im Prüfmodus'));
  assert.deepEqual(result, { built: false, libraries: 0 });
  assert.deepEqual(fs.readdirSync(source), ['haupt.jar']);
  assert.deepEqual(fs.readFileSync(main), sample);
});

test('ausschließlich die freigegebenen Dateien landen im temporären Kontext', t => {
  const { source, lib, args } = fixture(t);
  fs.mkdirSync(lib);
  fs.writeFileSync(path.join(lib, 'a-1.0.jar'), sample);
  fs.writeFileSync(path.join(lib, 'b+2.jar'), header);
  fs.mkdirSync(path.join(source, 'config'));
  for (const file of ['config/test.properties', 'beispiel.p12', '.env', 'weitere.jar', 'Dockerfile']) {
    fs.writeFileSync(path.join(source, file), 'NICHT KOPIEREN');
  }
  let context;
  const result = buildImage([...args, '--platform', 'linux/arm64', '--build'], command => {
    context = command.at(-1);
    assert.deepEqual(command.slice(0, -1), ['build', '--network=none', '--pull=false', '--tag',
      'test/vibilia:lokal', '--build-arg', 'JAVA_BASE_IMAGE=' + base, '--platform', 'linux/arm64']);
    assert.notEqual(context, source);
    assert.equal(fs.statSync(context).mode & 0o077, 0);
    assert.deepEqual(fs.readdirSync(context).sort(), ['.dockerignore', 'Dockerfile', 'payload']);
    for (const file of ['Dockerfile', '.dockerignore']) {
      assert.deepEqual(fs.readFileSync(path.join(context, file)), fs.readFileSync(path.join(__dirname, file)));
    }
    const payload = path.join(context, 'payload');
    assert.deepEqual(fs.readdirSync(payload).sort(), ['app.jar', 'lib', 'state']);
    const state = path.join(payload, 'state', 'vibilia');
    assert.deepEqual(fs.readdirSync(state), []);
    assert.equal(fs.statSync(state).mode & 0o777, 0o700);
    assert.deepEqual(fs.readdirSync(path.join(payload, 'lib')).sort(), ['a-1.0.jar', 'b+2.jar']);
    for (const name of ['app.jar', 'lib/a-1.0.jar']) {
      const file = path.join(payload, name);
      assert.deepEqual(fs.readFileSync(file), sample);
      assert.equal(fs.statSync(file).mode & 0o777, 0o444);
    }
  });
  assert.deepEqual(result, { built: true, libraries: 2 });
  assert.equal(fs.existsSync(context), false);
});

test('bei einem simulierten Baufehler wird der Kontext ebenfalls entfernt', t => {
  const { args } = fixture(t);
  let context;
  assert.throws(() => buildImage([...args, '--build'], command => {
    context = command.at(-1);
    assert.deepEqual(fs.readdirSync(path.join(context, 'payload/lib')), []);
    throw new Error('simulierter Fehler');
  }), /simulierter Fehler/);
  assert.equal(fs.existsSync(context), false);
});

test('fehlende, doppelte und unsichere Parameter verhindern den Bau', t => {
  const { args } = fixture(t);
  let calls = 0;
  const fail = values => assert.throws(() => buildImage([...values, '--build'], () => { calls++; }));
  for (let i = 0; i < args.length; i += 2) fail(args.toSpliced(i, 2));
  for (const [index, value] of [[3, '../haupt.jar'], [3, '/tmp/haupt.jar'], [3, '.env'],
    [5, 'test:latest'], [5, 'name@sha256:abc'], [5, 'https://' + base], [5, 'x\n' + base],
    [7, 'kein-tag'], [7, 'test:local --push'], [7, 'name:tag;echo']]) {
    fail(args.with(index, value));
  }
  fail([...args, '--build']);
  fail([...args, '--tag', 'test:neu']);
  fail([...args, '--push']);
  fail([...args, '--platform', 'darwin/arm64']);
  assert.equal(calls, 0);
});

test('Links, fremde Dateiformate und ungültige Archive werden abgelehnt', t => {
  const { source, main, lib, args, root } = fixture(t);
  let calls = 0;
  const fail = (values = args) => assert.throws(() => buildImage([...values, '--build'], () => { calls++; }));
  const alias = path.join(root, 'alias');
  fs.symlinkSync(source, alias);
  fail(args.with(1, alias));
  fs.symlinkSync(source, lib);
  fail();
  fs.unlinkSync(lib);
  fs.mkdirSync(lib);
  const file = path.join(lib, 'link.jar');
  fs.symlinkSync(main, file);
  fail();
  fs.unlinkSync(file);
  fs.linkSync(main, file);
  fail();
  fs.unlinkSync(file);
  fs.writeFileSync(file, 'kein Archiv');
  fail();
  fs.unlinkSync(file);
  fs.writeFileSync(path.join(lib, 'config.properties'), 'kein Archiv');
  fail();
  fs.rmSync(lib, { recursive: true });
  fs.writeFileSync(main, 'kein Archiv');
  fail();
  assert.equal(calls, 0);
});

test('Laufzeitlayout bleibt explizit und enthält keine Startparameter oder Portvorgaben', () => {
  const file = fs.readFileSync(path.join(__dirname, 'Dockerfile'), 'utf8');
  assert.match(file, /^ARG JAVA_BASE_IMAGE$/m);
  assert.match(file, /^FROM \$\{JAVA_BASE_IMAGE\}$/m);
  assert.match(file, /^WORKDIR \/opt\/vibilia$/m);
  assert.match(file, /^COPY --chown=10001:10001 payload\/state\/ \/var\/lib\/$/m);
  assert.match(file, /^USER 10001:10001$/m);
  assert.match(file, /^ENTRYPOINT \["java"\]$/m);
  assert.doesNotMatch(file, /^(?:RUN|ADD|EXPOSE|CMD|ENV|VOLUME)\s/im);
});
