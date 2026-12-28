import { Fault } from '@betreuungsbuero/contracts';
import { data } from 'react-router';
import { publicFailure } from '@betreuungsbuero/http-context';
import { useEffect, useRef, useState } from 'react';
import { useLoaderData, type LoaderFunctionArgs } from 'react-router';
import { appContext } from '@betreuungsbuero/http-context';
import { NativeNote } from '@betreuungsbuero/ui/native-note';
export async function loader({ context, params }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  try {
    if (ctx.shell?.legacyEditor === false) throw new Fault(503, 'RESULT_UNCONFIRMED', 'Der Alt-Editor ist in dieser Darstellung abgeschaltet.');
    const view = await ctx.notes.read(ctx.actor, params.caseId!);
    return { caseAccess: true, title: view.title, canWrite: view.canWrite };
  } catch (error) { const failure = publicFailure(error, ctx); throw data(failure.body, failure.status); }
}
const sample = '<h2>Künstliches Anschreiben</h2><p>Sehr geehrte Damen und Herren,</p><p><strong>Formatierter Text</strong> mit <em>Hervorhebung</em>.</p><ul><li>Erster Punkt</li><li>Zweiter Punkt</li></ul><table><tbody><tr><th>Angabe</th><th>Wert</th></tr><tr><td>Referenz</td><td>synthetisch</td></tr></tbody></table><div data-page-break="true"><br></div><p>Nach dem Seitenumbruch.</p>';
export default function EditorProbe() {
  const view = useLoaderData<typeof loader>(), frame = useRef<HTMLIFrameElement>(null), token = useRef('');
  const [active, setActive] = useState(false), [message, setMessage] = useState('');
  const raw = () => document.getElementById('rich-source') as HTMLTextAreaElement;
  function load() { token.current = crypto.randomUUID(); frame.current?.contentWindow?.postMessage({ type: 'load-editor', token: token.current, html: raw().value }, '*'); }
  useEffect(() => {
    const result = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.type !== 'editor-result' || event.data.token !== token.current || typeof event.data.html !== 'string' || event.data.html.length > 8000) return;
      raw().value = event.data.html; setMessage('Bearbeitetes HTML ins Formular übernommen. Im Technikversuch noch nicht auf dem Server gespeichert.');
    };
    addEventListener('message', result); return () => removeEventListener('message', result);
  }, []);
  return <section><h1>Alt-Editor im SSR-Versuch</h1><p>{view.title}. Eigenständige Integration des vorhandenen Editors mit künstlichem Text. Keine Änderung von Falldaten.</p>
    <label htmlFor="rich-source">HTML-Quelltext</label><NativeNote id="rich-source" name="html" draftKey="rich-probe" initialNote={sample} readOnly={!view.canWrite} />
    <button disabled={!view.canWrite} onClick={() => { if (active) load(); else setActive(true); }}>Alt-Editor laden</button>
    {active && <iframe ref={frame} title="Isolierter Alt-Editor" sandbox="allow-scripts" src="/editor-probe/" onLoad={load} className="legacy-editor-frame" />}
    <p role="status">{message}</p><p>Die HTML-Quelle ist sichtbar; die Formatierungswerkzeuge benötigen JavaScript.</p>
  </section>;
}

export { RouteError as ErrorBoundary } from '../route-error.tsx';
