import { defineConfig } from 'vite';
export default defineConfig({ root: 'apps/offline', base: '/aussendienst/', build: { outDir: '../../build/offline', emptyOutDir: true } });
