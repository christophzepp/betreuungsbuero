import type { Express } from 'express';
import { Fault } from '@betreuungsbuero/contracts';
import { publicFailure, type AppContext } from '@betreuungsbuero/http-context';
// Install before optional adapters: a legacy router must not re-enable unrestricted blob writes.
export function legacyWriteBarrier(app: Express) {
  app.use(['/api/cases', '/api/office-json', '/api/v1'], (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) { next(); return; }
    const ctx = res.locals.poc as AppContext;
    const error = !ctx.actor ? new Fault(401, 'AUTH_REQUIRED', 'Bitte erneut anmelden.')
      : !req.headers['if-match'] ? new Fault(428, 'REVISION_REQUIRED', 'Dieser ältere Schreibweg hat keine geprüfte Ausgangsversion. Bitte das aktuelle Formular öffnen.')
      : new Fault(409, 'LEGACY_WRITE_BLOCKED', 'Dieser ältere Schreibweg ist hier gesperrt. Bitte das aktuelle Formular öffnen; Ihre Eingaben wurden nicht übernommen.');
    const failure = publicFailure(error, ctx); res.status(failure.status).json(failure.body);
  });
}
