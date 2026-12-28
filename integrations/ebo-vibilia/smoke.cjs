'use strict';
// Bewusst separater Docker-Test. Keine .env, Büro-Volumes oder Herstellerdateien.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { buildImage } = require('./build-image.cjs');

async function check() {
  const project = 'ebo-smoke-' + randomBytes(8).toString('hex');
  const host = process.env.DOCKER_HOST || 'unix:///var/run/docker.sock';
  assert.ok(host.startsWith('unix:///') && fs.statSync(host.slice(7)).isSocket(), 'Lokaler Docker-Socket fehlt');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), project));
  const image = project + ':test';
  const config = path.join(tmp, 'config');
  const env = {PATH:process.env.PATH, HOME:process.env.HOME, EBO_VIBILIA_IMAGE:image, EBO_VIBILIA_CONFIG:config};
  function docker(...args) {
    return execFileSync('docker', ['--host', host, ...args], {cwd:tmp, env, timeout:90000,
      encoding:'utf8', stdio:['ignore','pipe','inherit']}).trim();
  }
  const compose = (...args) => docker('compose', '--env-file', '/dev/null', '-p', project,
    '-f', path.join(tmp, 'test.json'), '-f', path.join(__dirname, 'compose.yaml'),
    '-f', path.join(__dirname, 'compose.app.yaml'), ...args);
  const inspect = id => JSON.parse(docker('inspect', id))[0];
  const local = tag => {
    const ref = docker('image','inspect','--format','{{index .RepoDigests 0}}',tag);
    assert.match(ref, /@sha256:[0-9a-f]{64}$/);
    return ref;
  };
  let built = false, started = false;
  try {
    const jdk = local('eclipse-temurin:21-jdk-jammy');
    const jre = local('eclipse-temurin:21-jre-jammy');
    const node = local('node:24.18.0-bookworm-slim');
    // Nur ein synthetisches JAR mit Testbibliothek und leerem TCP-Dienst.
    docker('run','--rm','--pull=never','--network=none','--read-only','--cap-drop=ALL',
      '--user',process.getuid()+':'+process.getgid(),'--tmpfs','/tmp:rw,mode=1777',
      '-v',path.join(__dirname,'test-fixture')+':/src:ro','-v',tmp+':/out',
      jdk,'sh','/src/build.sh','/out/fixture');
    buildImage(['--source',path.join(tmp,'fixture'),'--jar','fixture.jar','--java-image',jre,
      '--tag',image,'--build']);
    built = true;
    fs.mkdirSync(config);
    fs.writeFileSync(path.join(config,'test.txt'), 'vibilia-offline-test\n');
    fs.writeFileSync(path.join(config,'start.args'), '-jar\n/opt/vibilia/app.jar\n');
    const script = path.resolve(__dirname, '../../server/scripts/check-ebo-vibilia.cjs');
    // Gleiche Netz-Ergänzung wie für die spätere Testinstanz. Auch das Standardnetz bleibt hier intern.
    fs.writeFileSync(path.join(tmp,'test.json'), JSON.stringify({
      services:{betreuungsbuero:{
        image:node, pull_policy:'never', user:'10001:10001', read_only:true, cap_drop:['ALL'],
        volumes:[script+':/check.cjs:ro'], command:['node','/check.cjs','18443']
      }},networks:{default:{internal:true}}
    }));
    const model = JSON.parse(compose('config','--format','json'));
    assert.deepEqual(Object.keys(model.services).sort(), ['betreuungsbuero','ebo-vibilia']);
    assert.ok(Object.values(model.networks).every(n => n.internal));
    assert.ok(model.services['ebo-vibilia'].ports == null);
    started = true;
    compose('up','--pull','never','--no-build','-d','ebo-vibilia');
    const id = compose('ps','-a','-q','ebo-vibilia');
    assert.match(id,/^[a-f0-9]{12,64}$/);
    const info = inspect(id);
    assert.equal(info.Config.User,'10001:10001');
    assert.equal(info.HostConfig.ReadonlyRootfs,true);
    assert.equal(info.HostConfig.Privileged,false);
    assert.deepEqual(info.HostConfig.CapDrop,['ALL']);
    assert.deepEqual(Object.keys(info.HostConfig.PortBindings ?? {}),[]);
    assert.deepEqual(Object.keys(info.NetworkSettings.Networks),[project+'_ebo-private']);
    assert.equal(info.Mounts.find(m=>m.Destination==='/opt/vibilia/config')?.RW,false);
    // Kein zusätzlicher Prüfaufruf. Die einmalige Verbindung muss vom CLI kommen.
    for (let i=0; i<40; i++) {
      const state = inspect(id).State;
      assert.equal(state.Running,true,'Java-Testdienst vor dem Netztest beendet');
      if (docker('exec',id,'cat','/proc/net/tcp','/proc/net/tcp6').match(/:480B\s+\S+\s+0A\b/i)) break;
      if (i===39) throw Error('Testdienst lauscht nicht');
      await delay(250);
    }
    console.log(compose('run','--rm','--no-deps','--pull','never','betreuungsbuero'));
    assert.equal(docker('wait',id),'0','Java-Testdienst hat den Datenaustausch abgelehnt');
    console.log('OK · '+docker('image','inspect',image,'--format','{{.Os}}/{{.Architecture}}')+
      ' · Java, Bibliothek, Konfiguration, temporärer Speicher und internes Netz geprüft.');
  } finally {
    try {
      if (started) compose('down','--timeout','2');
      if (built) docker('image','rm',image);
    } finally {
      fs.rmSync(tmp,{recursive:true,force:true});
    }
  }
}
check().catch(error => { console.error(error.message); process.exitCode = 1; });
