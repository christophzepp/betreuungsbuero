import { startTransition, StrictMode, useEffect } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';
function Ready() { useEffect(() => { if (document.documentElement.dataset.shellLoad !== 'failed') document.documentElement.dataset.shellLoad = 'ready'; window.dispatchEvent(new Event('bb:hydrated')); }, []); return null; }
startTransition(() => { hydrateRoot(document, <StrictMode><HydratedRouter/><Ready/></StrictMode>, {
  onUncaughtError() { document.documentElement.dataset.shellLoad = 'failed'; },
  onRecoverableError() { document.documentElement.dataset.shellLoad = 'failed'; },
}); });
