import { Pool, type PoolClient, type PoolConfig } from 'pg';

// pg-pool can resolve end() before its idle clients emit their final remove event.
// A fixture must finish those socket closes before stopping its PostgreSQL process.
export function drainingPool(options: PoolConfig) {
  const pool = new Pool(options), connected = new Set<PoolClient>();
  let drained: (() => void) | undefined, closing: Promise<void> | undefined;
  pool.on('connect', client => connected.add(client));
  pool.on('remove', client => {
    connected.delete(client);
    if (!connected.size) drained?.();
  });
  return {
    pool,
    close() {
      return closing ??= (async () => {
        await pool.end();
        if (connected.size) await new Promise<void>(resolve => { drained = resolve; });
      })();
    },
  };
}
