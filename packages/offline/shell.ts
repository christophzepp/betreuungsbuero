export async function prepareShell() {
  if (!isSecureContext || !('serviceWorker' in navigator) || !crypto.subtle || !('indexedDB' in window)) throw new Error('Dieser Browser stellt den benötigten geschützten Speicherweg nicht bereit.');
  const registration = await navigator.serviceWorker.register('/aussendienst/sw.js', { scope: '/aussendienst/', updateViaCache: 'none' });
  // No skipWaiting: a newer program must not take over a running work session.
  if (!registration.active) {
    await new Promise<void>((resolve, reject) => {
      const worker = registration.installing ?? registration.waiting;
      if (!worker) { reject(new Error('Offlineprogramm nicht verfügbar.')); return; }
      const timer = setTimeout(() => { cleanup(); reject(new Error('Die Vorbereitung des Offlineprogramms dauert zu lange.')); }, 20000);
      const cleanup = () => { clearTimeout(timer); worker.removeEventListener('statechange', changed); };
      const changed = () => {
        if (worker.state === 'activated') { cleanup(); resolve(); }
        if (worker.state === 'redundant') { cleanup(); reject(new Error('Das Offlineprogramm konnte nicht vollständig geladen werden.')); }
      };
      worker.addEventListener('statechange', changed); changed();
    });
  }
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error('Das Offlineprogramm antwortet nicht.')); }, 5000);
    channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); event.data?.ready === true ? resolve() : reject(new Error('Programmdateien fehlen im Offlinespeicher.')); };
    registration.active!.postMessage({ type: 'VERIFY_SHELL' }, [channel.port2]);
  });
  return await navigator.storage?.persist?.().catch(() => false) ?? false;
}
