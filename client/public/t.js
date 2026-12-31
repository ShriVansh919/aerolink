/* Tells AeroLink how long a visit from one of its links lasted. Runs only when the address carries a visit's id. */
(() => {
  const here = new URL(location.href);
  // The page may have tidied its address before this loaded, so the first address is read too.
  const first = performance.getEntriesByType('navigation')[0]?.name;
  const v = here.searchParams.get('av') ?? (first && new URL(first).searchParams.get('av')) ?? sessionStorage.getItem('av');
  if (!v || v.length !== 12) return;
  sessionStorage.setItem('av', v);
  if (here.searchParams.has('av')) {
    here.searchParams.delete('av');
    history.replaceState(history.state, '', here);
  }
  const to = new URL('/api/stay', document.currentScript.src).href;
  let stayed = Number(sessionStorage.getItem('av-stayed')) || 0;
  let acts = Number(sessionStorage.getItem('av-acts')) || 0;
  let since = document.hidden ? 0 : performance.now();
  let scrolled = 0;
  const act = () => acts++;
  for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, act, { passive: true, capture: true });
  addEventListener('scroll', () => {
    const now = performance.now();
    if (now - scrolled > 1000) act();
    scrolled = now;
  }, { passive: true, capture: true });
  const tell = () => {
    if (since) {
      const now = performance.now();
      stayed += now - since;
      since = document.hidden ? 0 : now;
    }
    sessionStorage.setItem('av-stayed', stayed);
    sessionStorage.setItem('av-acts', acts);
    navigator.sendBeacon(to, JSON.stringify({ v, stayed: Math.round(stayed), acts }));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) tell();
    else since = performance.now();
  });
  addEventListener('pagehide', tell);
  setInterval(() => document.hidden || tell(), 15000);
  setTimeout(tell, 3000);
})();
