import type { FollowUp } from '@betreuungsbuero/contracts/mutation-status';
export function FollowUpStatus({ job }: { job: FollowUp }) {
  const messages = {
    pending: 'Die Fachdaten sind gespeichert. Die Ordnernachführung steht noch aus.',
    running: 'Die Fachdaten sind gespeichert. Die Ordnernachführung läuft.',
    retrying: 'Die Fachdaten sind gespeichert. Die Ordnernachführung wird nach einem Fehler erneut versucht.',
    completed: 'Die Ordnernachführung ist abgeschlossen.',
    failed: 'Die Fachdaten sind gespeichert. Die Ordnernachführung benötigt Unterstützung durch die Administration. Bitte den Fachvorgang nicht erneut anlegen.',
  };
  return <p>{messages[job.status]}{job.errorCode && <> Fehlerkennung: {job.errorCode}.</>}</p>;
}
