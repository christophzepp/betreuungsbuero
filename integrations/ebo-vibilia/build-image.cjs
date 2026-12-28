'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');

const usage = [
  'node build-image.cjs --source DIR --jar NAME.jar --java-image REPO@sha256:DIGEST --tag NAME:TAG',
  '                     [--platform linux/amd64|linux/arm64] [--build]',
  'Ohne --build erfolgt ausschließlich eine lokale Prüfung der Eingaben.',
].join('\n');

const repository = /^(?:[a-z0-9]+(?:[.-][a-z0-9]+)*(?::[0-9]{1,5})?\/)?(?:[a-z0-9]+(?:[._-][a-z0-9]+)*\/)*[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const tag = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
const jar = /^[A-Za-z0-9][A-Za-z0-9._+-]*\.jar$/;

function validImage(value, requireTag) {
  const match = /^(.*):([^/:]+)$/.exec(value);
  return match ? repository.test(match[1]) && tag.test(match[2]) : !requireTag && repository.test(value);
}

function options(args) {
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      source: { type: 'string' },
      jar: { type: 'string' },
      'java-image': { type: 'string' },
      tag: { type: 'string' },
      platform: { type: 'string' },
      build: { type: 'boolean' },
    },
  });
  const names = tokens.filter(token => token.kind === 'option').map(token => token.name);
  if (new Set(names).size !== names.length) throw new Error('Doppelte Option.');
  if (!values.source?.trim() || !values.jar || !jar.test(values.jar)) {
    throw new Error('Quellverzeichnis und einfacher JAR-Dateiname sind erforderlich.');
  }
  const base = /^([^@]+)@sha256:[0-9a-f]{64}$/.exec(values['java-image'] || '');
  if (!base || !validImage(base[1], false)) throw new Error('Java-Basisimage mit festem SHA-256-Digest erforderlich.');
  if (!values.tag || !validImage(values.tag, true)) throw new Error('Lokaler Image-Name mit explizitem Tag erforderlich.');
  if (values.platform !== undefined && !['linux/amd64', 'linux/arm64'].includes(values.platform)) {
    throw new Error('Unbekannte Zielplattform.');
  }
  return values;
}

function copyJar(source, destination) {
  const info = fs.lstatSync(source);
  if (!info.isFile() || info.nlink !== 1) throw new Error('Nur reguläre, unverknüpfte JAR-Dateien sind zulässig.');
  const input = fs.openSync(source, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const current = fs.fstatSync(input);
    if (!current.isFile() || current.nlink !== 1 || current.ino !== info.ino || current.dev !== info.dev) {
      throw new Error('Datei während der Prüfung gewechselt.');
    }
    const buffer = Buffer.alloc(65536);
    // Nur Plausibilitätsprüfung des lokalen ZIP-Headers. Kein Nachweis der Herkunft.
    if (fs.readSync(input, buffer, 0, 4, 0) !== 4 || buffer.readUInt32LE(0) !== 0x04034b50) {
      throw new Error('JAR ohne ZIP-Dateikopf.');
    }
    if (!destination) return;
    const output = fs.openSync(destination, 'wx', 0o600);
    try {
      let copied = 0;
      while (copied < current.size) {
        const size = fs.readSync(input, buffer, 0, Math.min(buffer.length, current.size - copied), copied);
        if (!size) throw new Error('JAR während der Kopie verkürzt.');
        fs.writeFileSync(output, buffer.subarray(0, size));
        copied += size;
      }
      const after = fs.fstatSync(input);
      if (after.size !== current.size || after.ctimeMs !== current.ctimeMs) throw new Error('JAR während der Kopie geändert.');
      fs.fchmodSync(output, 0o444);
    } finally {
      fs.closeSync(output);
    }
  } finally {
    fs.closeSync(input);
  }
}

function collect(settings, context) {
  const root = path.resolve(settings.source);
  if (!fs.lstatSync(root).isDirectory()) throw new Error('Quellverzeichnis darf kein Link sein.');
  const source = fs.realpathSync(root);
  const library = path.join(source, 'lib');
  const libStat = fs.lstatSync(library, { throwIfNoEntry: false });
  if (libStat && !libStat.isDirectory()) throw new Error('lib muss ein echtes Verzeichnis sein.');
  const files = libStat ? fs.readdirSync(library).sort() : [];
  if (files.some(name => !jar.test(name))) throw new Error('In lib werden nur JAR-Dateien direkt unter lib/ unterstützt.');

  const payload = context && path.join(context, 'payload');
  if (context) {
    for (const name of ['Dockerfile', '.dockerignore']) {
      fs.copyFileSync(path.join(__dirname, name), path.join(context, name));
    }
    fs.mkdirSync(path.join(payload, 'lib'), { recursive: true, mode: 0o755 });
    fs.chmodSync(path.join(payload, 'lib'), 0o755);
    fs.mkdirSync(path.join(payload, 'state', 'vibilia'), { recursive: true, mode: 0o700 });
  }
  copyJar(path.join(source, settings.jar), payload && path.join(payload, 'app.jar'));
  for (const name of files) {
    copyJar(path.join(library, name), payload && path.join(payload, 'lib', name));
  }
  return files.length;
}

function localDocker(args) {
  const host = process.env.DOCKER_HOST || 'unix:///var/run/docker.sock';
  if (!host.startsWith('unix:///') || !fs.statSync(host.slice('unix://'.length)).isSocket()) {
    throw new Error('Für den Bau ist ein lokaler Docker-Unix-Socket erforderlich.');
  }
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(DOCKER_|BUILDKIT_|BUILDX_)/.test(name)) delete env[name];
  }
  const result = spawnSync('docker', ['--host', host, ...args], { env, stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Lokaler Docker-Bau fehlgeschlagen.');
}

function buildImage(args, runDocker = localDocker) {
  const settings = options(args);
  if (!settings.build) return { built: false, libraries: collect(settings) };
  const context = fs.mkdtempSync(path.join(os.tmpdir(), 'ebo-vibilia-'));
  try {
    const libraries = collect(settings, context);
    const command = ['build', '--network=none', '--pull=false', '--tag', settings.tag,
      '--build-arg', 'JAVA_BASE_IMAGE=' + settings['java-image']];
    if (settings.platform) command.push('--platform', settings.platform);
    runDocker([...command, context]);
    return { built: true, libraries };
  } finally {
    fs.rmSync(context, { recursive: true, force: true });
  }
}

module.exports = { buildImage };
if (require.main === module) {
  if (process.argv.length === 3 && process.argv[2] === '--help') {
    console.log(usage);
  } else {
    try {
      const result = buildImage(process.argv.slice(2));
      console.log('Haupt-JAR und ' + result.libraries + ' Bibliothek(en) geprüft.');
      console.log(result.built ? 'Lokales Image gebaut.' : 'Nur Vorprüfung. Docker wurde nicht aufgerufen.');
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
