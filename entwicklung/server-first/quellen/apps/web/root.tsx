import {basicCare} from '@betreuungsbuero/http-context/care-presentation';
import { LiveCase, HtmlCase } from '@betreuungsbuero/ui/live-case';
import { ApplicationShell, ShellNotices } from '@betreuungsbuero/ui/shell';
import { Links, Meta, Outlet, Scripts, useRouteLoaderData, useLocation, useMatches, type LoaderFunctionArgs } from 'react-router';
import { appContext } from '@betreuungsbuero/http-context';
import '@betreuungsbuero/ui/style.css';
export function loader({ context, request }: LoaderFunctionArgs) {
  const { shell, traceId,careBasicAreas } = appContext(context), url = new URL(request.url);
  return { shell, traceId,basicCare:basicCare(request,careBasicAreas), path: url.pathname + url.search };
}
// Only successful read-only overviews opt in. Forms and receipts keep their route scripts.
function useHtmlOverview() {
  return useMatches().some(({ loaderData: value }) => !!value && typeof value === 'object'
    && 'htmlOverview' in value && value.htmlOverview === true);
}
export function Layout({ children }: { children: React.ReactNode }) {
  const loaded = useRouteLoaderData<typeof loader>('root'), location = useLocation(), shell = loaded?.shell;
  const native = useHtmlOverview();
  return <html data-html-overview={native ? '' : undefined} lang="de" suppressHydrationWarning data-release={shell?.release} data-presentation={shell?.mode} data-legacy-editor={String(shell?.legacyEditor ?? true)}>
    <head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><Meta/><Links/><link rel="stylesheet" href="/finanz-stil.css?themeOnly=1"/>
      {shell && <script nonce={shell.nonce} src={shell.script} defer />}</head>
    <body><ApplicationShell pathname={location.pathname} shell={shell}>
      <ShellNotices traceId={loaded?.traceId ?? 'nicht verfügbar'} path={loaded?.path ?? location.pathname} />{children}
    </ApplicationShell>{!native&&!loaded?.basicCare&&<Scripts nonce={shell?.nonce}/>}</body>
  </html>;
}
export default function App() {
  const location = useLocation(), matches = useMatches();
  const allowed = matches.some(match => !!match.loaderData && typeof match.loaderData === 'object' && 'caseAccess' in match.loaderData && match.loaderData.caseAccess === true);
  const caseId = allowed ? /^\/faelle\/([^/]+)/.exec(location.pathname)?.[1] ?? null : null;
  // HtmlCase is served without React hydration. Exclude its static controls from the client bundle.
  const overview = useHtmlOverview();
  const View = import.meta.env.SSR && overview ? HtmlCase : LiveCase;
  return <View caseId={caseId}><Outlet/></View>;
}
export { RouteError as ErrorBoundary } from './route-error.tsx';
