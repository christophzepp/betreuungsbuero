import { PassThrough, Readable } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { ServerRouter, type EntryContext, type RouterContextProvider } from 'react-router';
import { appContext } from '@betreuungsbuero/http-context';
export const streamTimeout = 5000;
export default function handleRequest(request: Request, status: number, headers: Headers, router: EntryContext, context: RouterContextProvider) {
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  const nonce = appContext(context).shell?.nonce;
  return new Promise<Response>((resolve, reject) => {
    const timer = setTimeout(() => abort(), streamTimeout + 1000);
    const { pipe, abort } = renderToPipeableStream(<ServerRouter context={router} url={request.url} nonce={nonce}/>, {
      nonce,
      onAllReady() {
        clearTimeout(timer);
        const body = new PassThrough(); headers.set('Content-Type', 'text/html; charset=utf-8');
        resolve(new Response(Readable.toWeb(body) as ReadableStream<Uint8Array>, { status, headers })); pipe(body);
      },
      onShellError(error) { clearTimeout(timer); reject(error); },
      onError() { status = 500; },
    });
    request.signal.addEventListener('abort', () => { clearTimeout(timer); abort(); }, { once: true });
  });
}
