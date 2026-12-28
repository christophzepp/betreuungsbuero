'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { probe } = require('../scripts/check-ebo-vibilia.cjs');

test('Netztest akzeptiert ausschließlich einen expliziten Port und ein festes Ziel', async () => {
  for (const value of [undefined, '', '0', '-1', '65536', '1e2', '0443', 'http://example.org', '443/']) {
    assert.throws(() => probe(value, () => assert.fail()), /TCP-Port/);
  }
  const socket = new EventEmitter();
  let closed = false;
  socket.destroy = () => { closed = true; };
  await probe('12345', opts => {
    assert.deepEqual(opts, {host:'ebo-vibilia', port:12345});
    process.nextTick(() => socket.emit('connect'));
    return socket;
  });
  assert.ok(closed);
});

test('Netztest beendet Verbindungsfehler und Zeitüberschreitungen ohne Fehlerdetails', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  for (const timeout of [false, true]) {
    const socket = new EventEmitter();
    let closed = false;
    socket.destroy = () => { closed = true; };
    const result = probe('443', () => socket);
    if (timeout) t.mock.timers.tick(3000);
    else socket.emit('error', new Error('intern'));
    await assert.rejects(result, {message:'Der interne Java-Dienst ist nicht erreichbar.'});
    assert.ok(closed);
  }
});
