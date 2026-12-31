/* Tells AeroLink how a visit from one of its links goes. Runs only when the address carries a visit's id. */
(() => {
  const here = new URL(location.href);
  // The page may have tidied its address before this loaded, so the first address is read too.
  const first = performance.getEntriesByType('navigation')[0]?.name;
  const kept = JSON.parse(sessionStorage.getItem('aerolink-visit') ?? 'null');
  const v = here.searchParams.get('av') ?? (first && new URL(first).searchParams.get('av')) ?? kept?.v;
  if (!v || v.length !== 12) return;
  if (here.searchParams.has('av')) {
    here.searchParams.delete('av');
    history.replaceState(history.state, '', here);
  }
  const { src, dataset } = document.currentScript;
  const to = new URL('/api/stay', src).href;
  const so = kept?.v === v ? kept : { v, stayed: 0, acts: 0, pages: [], screen: `${screen.width}x${screen.height}` };
  let since = document.hidden ? 0 : performance.now();
  let scrolled = 0;

  /** Only the first part of an address, and only if it is a plain word. Searches, names of notes and private boards stay here. */
  function look() {
    const [, part] = location.pathname.split('/');
    const hash = 'hash' in dataset && /^#[a-z-]{1,24}$/i.test(location.hash) ? location.hash : '';
    const page = `/${/^[a-z-]{1,24}$/i.test(part) ? part : ''}${hash}`;
    if (!so.pages.includes(page) && so.pages.length < 12) so.pages.push(page);
    const tall = document.documentElement.scrollHeight;
    if (tall > innerHeight * 1.2) so.depth = Math.min(100, Math.max(so.depth ?? 0, Math.round(((scrollY + innerHeight) / tall) * 100)));
  }
  function act() {
    so.acts++;
    look();
  }
  function tell(here = !document.hidden) {
    look();
    if (since) {
      const now = performance.now();
      so.stayed = Math.round(so.stayed + now - since);
      since = here ? now : 0;
    }
    sessionStorage.setItem('aerolink-visit', JSON.stringify(so));
    navigator.sendBeacon(to, JSON.stringify({ ...so, here }));
  }

  for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, act, { passive: true, capture: true });
  addEventListener('scroll', () => {
    const now = performance.now();
    if (now - scrolled > 1000) act();
    else look();
    scrolled = now;
  }, { passive: true, capture: true });
  for (const kind of ['popstate', 'hashchange']) addEventListener(kind, look);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) since = performance.now();
    tell();
  });
  addEventListener('pagehide', () => tell(false));
  addEventListener('pageshow', (event) => {
    if (event.persisted && !document.hidden) since = performance.now();
  });
  setInterval(() => document.hidden || tell(), 15000);
  setTimeout(tell, 3000);
})();
