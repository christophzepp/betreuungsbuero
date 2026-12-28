import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';
import { compactCareCatalogue } from './tools/build/care-catalog.ts';
// Every subpath must keep one runtime identity across HTTP and SSR bundles (Fault and context).
export default defineConfig({ plugins: [compactCareCatalogue(),reactRouter()], environments: {
  ssr: { build: { rollupOptions: { external: [/^@betreuungsbuero\/(?:contracts|http-context|resources)(?:\/|$)/] } } },
} });
