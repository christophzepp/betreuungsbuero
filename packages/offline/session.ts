import type {OfflinePolicy} from './policy.ts';
import { requireValue } from './model.ts';
export type OnlineSession = { offlinePolicy?:OfflinePolicy; actor: string; installationId: string; csrf: string };
export async function onlineSession(): Promise<OnlineSession> {
  const response = await fetch('/api/v2/offline-session', { cache: 'no-store', credentials: 'same-origin' });
  requireValue(response.status === 200 && response.headers.get('content-type')?.includes('application/json'), 'Bitte am Server anmelden und anschließend erneut übertragen.');
  const s = await response.json();
  requireValue(typeof s.actor === 'string' && typeof s.installationId === 'string' && typeof s.csrf === 'string', 'Die Sitzung konnte nicht bestätigt werden.');
  return s;
}
