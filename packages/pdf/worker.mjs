import { render } from './render.mjs';
try {
  const chunks = []; let size = 0;
  for await (const chunk of process.stdin) { size += chunk.length; if (size > 2000000) throw new Error('PDF_LIMIT'); chunks.push(chunk); }
  process.stdout.write(await render(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
} catch (error) {
  process.exitCode = error.message === 'UNSUPPORTED_GLYPH' ? 2 : 1;
}
