// Enhance only plain GET links between the two selectors and a read-only overview.
// Never keep case bodies in history. Reload on history traversal to recheck permissions.
const overview = /^\/faelle\/([0-9a-f-]{36})\/uebersicht$/;
const list = (path: string) => path === '/start' || path === '/arbeitsfaelle';
export function caseNavigation(root: HTMLElement, stop: () => void, start: () => void) {
  let active: AbortController | undefined;
  let path = location.pathname;
  const cancel = () => {
    active?.abort();
    active = undefined;
    delete root.dataset.switchPending;
  };
  if (location.search || !overview.test(path) || !root.hasAttribute('data-html-overview')) return () => false;
  for (const event of ['input','change','submit','pagehide','beforeunload','bb:access-revoked']) window.addEventListener(event, cancel, true);
  window.addEventListener('popstate', () => {
    cancel();
    const to = location.pathname;
    if (to === path && !location.search) return;
    stop();
    document.querySelector('.app-layout')!.replaceChildren();
    path = to;
    const id = overview.exec(to)?.[1];
    if (location.search || !id && !list(to)) location.reload();
    else void visit(to, id, true);
  });
  async function visit(to: string, id?: string, back = false) {
    const current = active = new AbortController();
    const timeout = setTimeout(() => current.abort(), 8000);
    root.dataset.switchPending = '';
    try {
      const response = await fetch(to, {mode:'same-origin', redirect:'error', cache:'no-store', signal:current.signal});
      if (response.status !== 200 || response.url !== location.origin + to ||
          !response.headers.get('content-type')?.startsWith('text/html')) throw Error();
      const body = await response.text();
      if (active !== current || location.pathname !== path) return;
      const page = new DOMParser().parseFromString(body, 'text/html');
      const incoming = page.documentElement;
      if (current.signal.aborted || root.dataset.shellVersion === 'changed' || ['release','presentation','legacyEditor'].some(k => root.dataset[k] !== incoming.dataset[k])) throw Error();
      const frame = document.querySelector('.app-layout')!;
      if (id) {
        const next = page.querySelector('.app-layout');
        if (!next || next.querySelector('script') || next.querySelector<HTMLElement>('[data-case-change]')?.dataset.caseChange !== id) throw Error();
        if (!back) history.pushState(null, '', to);
        stop();
        frame.replaceWith(next);
      } else {
        const main = page.querySelector('main');
        if (!main || main.dataset.selector !== to || main.querySelector('script')) throw Error();
        if (!back) history.pushState(null, '', to);
        stop();
        main.id = 'inhalt';
        main.tabIndex = -1;
        main.className = 'case-selector';
        main.querySelector('header')?.remove();
        frame.replaceChildren(main);
      }
      path = to;
      document.title = page.title;
      document.querySelectorAll('details[open]:not(.case-find details)').forEach(menu => menu.removeAttribute('open'));
      document.getElementById('inhalt')!.focus({preventScroll:true});
      window.scrollTo(0,0);
      start();
    } catch {
      if (active === current) back ? location.reload() : location.assign(to);
    } finally {
      clearTimeout(timeout);
      if (active === current) cancel();
    }
  }
  return (url: URL, blocked: boolean) => {
    if (!document.querySelector('.app-layout main')) return false;
    cancel();
    if (blocked || url.origin !== location.origin ||
        url.search || url.hash || location.search || path !== location.pathname || root.dataset.shellLoad !== 'ready') return false;
    const id = overview.exec(url.pathname)?.[1];
    if (!(list(path) && id || overview.test(path) && (list(url.pathname) || id && path !== url.pathname))) return false;
    void visit(url.pathname, id);
    return true;
  };
}
