import { createServer } from 'node:http';
// The infrastructure entry point exposes readiness only. Domain routes require
// the authenticated composition adapter; AP-22/AP-30 configure installations.
const rawPort = process.env.PORT ?? '4180';
if (!/^\d+$/.test(rawPort) || Number(rawPort) > 65535) throw new Error('Invalid PORT');
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  if (request.url === '/health/live') { response.end(JSON.stringify({ live: true })); return; }
  response.statusCode = 503;
  response.end(JSON.stringify({ ready: false, code: 'INSTALLATION_NOT_CONFIGURED' }));
});
server.listen(Number(rawPort), '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string') process.send?.({ port: address.port });
});
function close() { server.close(); server.closeAllConnections(); }
process.once('SIGTERM', close); process.once('SIGINT', close);
