export type RetryAction = 'edit' | 'authenticate' | 'blocked' | 'conflict' | 'resolve' | 'wait';
export function retryAdvice(status: number): { action: RetryAction; retryable: boolean; message: string } {
  const advice: Record<number, [RetryAction, string]> = {
    401: ['authenticate', 'Bitte erneut anmelden. Der ursprüngliche Auftrag bleibt erhalten.'],
    403: ['blocked', 'Die Übertragung ist nicht freigegeben. Die Arbeitskopie bleibt erhalten.'],
    404: ['blocked', 'Der Vorgang oder Fall ist nicht freigegeben. Bitte den Zugriff prüfen.'],
    409: ['blocked', 'Die Vorgangskennung oder der Auftrag muss geklärt werden. Keine neue Kennung zum Umgehen verwenden.'],
    412: ['conflict', 'Konflikt: Bitte Basis, eigenen Entwurf und Serverstand vergleichen.'],
    413: ['edit', 'Die Anfrage ist zu groß. Bitte Quittung und Eingaben prüfen; nicht unverändert automatisch wiederholen.'],
    422: ['edit', 'Die Eingaben wurden abgewiesen. Bitte Quittung und Eingaben prüfen.'],
    428: ['blocked', 'Die Ausgangsversion fehlt. Bitte den ursprünglichen Basisstand prüfen.'],
    429: ['wait', 'Der Server begrenzt Anfragen. Bitte später mit derselben Vorgangskennung erneut prüfen.'],
  };
  const [action, message] = advice[status] ?? ['resolve', 'Kein bestätigter Abschluss. Bitte die Quittung prüfen; dieselbe Vorgangskennung und denselben Inhalt beibehalten.'];
  return { action, retryable: action === 'resolve' || action === 'wait', message };
}
