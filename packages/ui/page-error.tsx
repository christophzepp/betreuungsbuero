export function PageError({ status = 503, message, traceId, path }: { status?: number; message?: string; traceId?: string; path: string }) {
  const heading = status === 401 ? 'Sitzung abgelaufen' : status === 403 ? 'Zugriff nicht erlaubt' : status === 404 ? 'Seite nicht verfügbar' : 'Bereich konnte nicht geladen werden';
  return <section className="page-error"><p className="eyebrow">Fehler {status}</p><h1>{heading}</h1>
    <p role="alert">{message || (status === 404 ? 'Diese Adresse ist nicht vorhanden oder für diesen Zugang nicht verfügbar.' : 'Der Bereich konnte nicht geladen werden. Bitte erneut versuchen.')}</p>
    <p>Es wurden keine leeren Ersatzdaten angelegt.</p><p>Vorgangskennung: {traceId ?? 'nicht verfügbar'}</p>
    <p><a href={path} target="_blank" rel="noreferrer">Bereich in neuem Tab erneut laden</a></p>
    <p><a href="/" target="_blank" rel="noreferrer">Zur Anmeldung in neuem Tab</a> · <a href="/start">Zum Arbeitsplatz</a></p>
  </section>;
}
