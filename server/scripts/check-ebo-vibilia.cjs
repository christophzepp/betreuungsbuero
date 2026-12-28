'use strict';
// Administrator-CLI im Bürocontainer. Kein HTTP-Endpunkt und kein Aufruf beim Serverstart.
const net = require('node:net');

function probe(port, connect = net.createConnection) {
  if (typeof port !== 'string' || !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
    throw new Error('Bitte genau einen bestätigten TCP-Port zwischen 1 und 65535 angeben.');
  }
  return new Promise((resolve, reject) => {
    const socket = connect({host: 'ebo-vibilia', port: Number(port)});
    const timer = setTimeout(fail, 3000);
    function finish() {
      clearTimeout(timer);
      socket.destroy();
    }
    function fail() {
      finish();
      reject(new Error('Der interne Java-Dienst ist nicht erreichbar.'));
    }
    socket.once('error', fail);
    socket.once('connect', () => {
      finish();
      resolve();
    });
  });
}

if (require.main === module) {
  (async () => {
    await probe(process.argv.length === 3 ? process.argv[2] : null);
    console.log('TCP-Verbindung zu ebo-vibilia möglich. Keine Nutzdaten gesendet. REST, Identität und Postfach ungeprüft.');
  })().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = { probe };
