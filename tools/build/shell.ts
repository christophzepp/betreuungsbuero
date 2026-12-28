import { build } from 'vite';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { artifacts, hash } from './files.ts';
export async function buildShell() {
  await build({ configFile: false, build: { outDir: 'build/shell', emptyOutDir: true,
    lib: { entry: 'apps/web/bootstrap.ts', name: 'ShellGuard', formats: ['iife'] },
    rollupOptions: { output: { entryFileNames: 'guard-[hash].js' } } } });
  const shell = artifacts(resolve('build/shell'));
  const release = hash(JSON.stringify(['client', 'server', 'shell'].map(part => artifacts(resolve('build', part))))).slice(0, 24);
  if (shell.length !== 1 || !/^guard-[\w-]+\.js$/.test(shell[0].path)) throw new Error('Unexpected shell assets');
  await writeFile('build/shell/manifest.json', JSON.stringify({ release, script: `/shell-assets/${shell[0].path}`, writeContract: 1 }) + '\n');
}
