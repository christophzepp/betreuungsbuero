import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { PoolConfig } from 'pg';
export async function serverProcess(options: PoolConfig, actor: string) {
  const child = fork(fileURLToPath(new URL('./occ-process.ts', import.meta.url)), [], { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let errors = ''; child.stderr!.on('data', chunk => { errors = (errors + String(chunk)).slice(-4000); });
  const held = new Set<string>(), waiting = new Map<string, () => void>();
  child.on('message', (m: { held?: string }) => { if (m.held) { held.add(m.held); waiting.get(m.held)?.(); } });
  const ready = new Promise<{ origin: string; pid: number }>((resolve, reject) => {
    const timeout = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('OCC server startup timeout: ' + errors)); }, 15000);
    child.once('error', reject); child.once('exit', code => { clearTimeout(timeout); reject(new Error(`OCC server exited ${code}: ${errors}`)); });
    child.on('message', (m: { origin?: string; pid: number }) => { if (m.origin) { clearTimeout(timeout); resolve({ origin: m.origin, pid: m.pid }); } });
  });
  child.send({ options, actor }); const identity = await ready;
  return { ...identity,
    kill: () => new Promise<void>(resolve => { if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; } child.once('exit', () => resolve()); child.kill('SIGKILL'); }),
    async held(token: string) {
      if (held.has(token)) return;
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => { waiting.delete(token); reject(new Error('Response did not reach hold: ' + errors)); }, 10000);
        waiting.set(token, () => { clearTimeout(timeout); waiting.delete(token); resolve(); });
      });
    },
    release: (token: string) => child.send({ release: token }),
    close: () => new Promise<void>(resolve => {
      if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; }
      const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
      child.once('exit', () => { clearTimeout(timeout); resolve(); }); child.send({ stop: true });
    }),
  };
}
