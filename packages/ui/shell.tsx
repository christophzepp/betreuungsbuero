import type { ReactNode } from 'react';
import type { Shell } from '@betreuungsbuero/contracts/presentation';
export function CaseNavigation({ pathname, legacyEditor = true }: { pathname: string; legacyEditor?: boolean }) {
  const match = /^\/faelle\/([^/]+)/.exec(pathname);
  if (!match) return null;
  const base = `/faelle/${match[1]}`;
  const links = [['uebersicht', 'Fallübersicht'], ['gesundheit', 'Gesundheitsnotiz'], ['auszuege', 'Dokumentationsauszug'], ['vordrucke', 'Originalvordrucke']];
  const entry = /^\/faelle\/[^/]+\/dokumentation\/([^/]+)/.exec(pathname)?.[1];
  if (entry) links.splice(2, 0, [`dokumentation/${entry}`, 'Dokumentation']);
  if (legacyEditor) links.push(['editorversuch', 'Alt-Editor-Versuch']);
  return <nav aria-label="Fallnavigation"><ul>{links.map(([path, label]) => <li key={path}>
    <a href={`${base}/${path}`} aria-current={pathname === `${base}/${path}` ? 'page' : undefined}>{label}</a>
  </li>)}</ul></nav>;
}
export function ApplicationShell({ children, pathname, shell }: { children: ReactNode; pathname: string; shell?: Shell }) {
  return <>
    <a className="skip-link" href="#inhalt">Zum Inhalt</a>
    <header className="app-header"><a className="brand" href="/start">Betreuungsbüro <span>0.8</span></a>
      <details className="app-menu"><summary>Menü</summary><nav aria-label="Allgemeine Navigation">
        <a href="/start">Arbeitsplatz</a><a href="/aussendienst/">Außendienst</a><a href="/" target="_blank" rel="noreferrer">Anmeldung in neuem Tab</a>
      </nav></details></header>
    <div className={`app-layout ${shell?.mode === 'basic' ? 'basic-layout' : ''}`}>
      <CaseNavigation pathname={pathname} legacyEditor={shell?.legacyEditor} />
      <main id="inhalt" tabIndex={-1}>{children}</main>
    </div>
    <footer className="app-footer">Serverversion 0.8 · {shell?.mode === 'basic' ? 'Einfache Darstellung' : 'HTML-Grundansicht'}
      <details><summary>Darstellung und Bedienung</summary><p>Helle oder dunkle Farben folgen Ihrer Geräteeinstellung. Alle Grundformulare lassen sich mit der Tastatur und ohne JavaScript bedienen. Zusatzfunktionen wie der Editor benötigen JavaScript.</p>
        <p>Ungespeicherte Eingaben bleiben in diesem Tab. Vor Schließen, Neuladen oder Versionswechsel speichern oder selbst sichern. Der Browser fragt mit gestarteter Erweiterung vor dem Verlassen nach.</p>
        <p>Build: <code>{shell?.release ?? 'unbekannt'}</code></p></details>
    </footer>
  </>;
}
export function ShellNotices({ traceId, path }: { traceId: string; path: string }) {
  return <div className="shell-notices" aria-live="polite">
    <p className="shell-loading">HTML-Grundansicht bereit. Native Formulare sind nutzbar, auch wenn Erweiterungen noch nicht gestartet sind.</p>
    <aside className="shell-failed" aria-label="Ladefehler"><strong>Eine Erweiterung konnte nicht geladen werden.</strong><p>Ihre Eingaben bleiben hier erhalten. Native Formulare sind weiter nutzbar. Zusatzfunktionen stehen möglicherweise nicht bereit.</p><a href={path} target="_blank" rel="noreferrer">Erneut in neuem Tab laden</a><p>Vorgangskennung: {traceId}</p></aside>
    <aside className="shell-version" aria-label="Versionshinweis">Eine neue Version oder Darstellung ist verfügbar. Sichern Sie zunächst Ihre Eingaben. <a href={path} target="_blank" rel="noreferrer">Neue Version in neuem Tab öffnen</a><p>Vorgangskennung: {traceId}</p></aside>
    <aside className="shell-connection" aria-label="Versionsprüfung">Der Versionsstand ist gerade nicht prüfbar. Ihre Eingaben bleiben erhalten. <a href={path} target="_blank" rel="noreferrer">Verbindung in neuem Tab prüfen</a><p>Vorgangskennung: {traceId}</p></aside>
    <p className="shell-pending">Seite wird geladen …</p><aside className="shell-slow">Die Antwort dauert länger. Eingaben bleiben bis zum Seitenwechsel sichtbar. Bei einer Speicherung zunächst die Vorgangskennung prüfen; nicht mit einer neuen Kennung erneut speichern.</aside>
    <noscript><p>JavaScript ist ausgeschaltet. Die Grundformulare funktionieren weiterhin. Vor einem Seitenwechsel offene Eingaben speichern oder sichern.</p></noscript>
  </div>;
}
