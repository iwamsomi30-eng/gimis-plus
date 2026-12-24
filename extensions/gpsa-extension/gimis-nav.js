// gimis-nav.js - safari kati ya Gimis Chams na GIMIS:
//  1) ukitoka kwenye kitufe cha GIMIS Login, fomu ya kuingia inafunguliwa yenyewe;
//  2) ukilog out GIMIS, unarudishwa kwenye dashboard yenye mifumo miwili (home.html).
(() => {
  const get = (k) => new Promise((r) => chrome.storage.local.get(k, r));
  const set = (v) => new Promise((r) => chrome.storage.local.set(v, r));
  const atLanding = () => /^\/(login\/?)?$/.test(location.pathname);
  const waiting = {};
  let n = 0, logoutAt = 0, misses = 0, leaving = false;
  addEventListener('message', (e) => {
    const d = e.data;
    if (e.source === window && d && d.src === 'gpsa-page' && waiting[d.id]) { waiting[d.id](!!d.valid); delete waiting[d.id]; }
  });
  const loggedIn = () => new Promise((res) => {
    const id = 'nav' + (++n); waiting[id] = res;
    postMessage({ src: 'gpsa-ext', op: 'status', id }, '*');
    setTimeout(() => { if (waiting[id]) { delete waiting[id]; res(null); } }, 20000);
  });
  addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button, a, li, [role="menuitem"]');
    const t = b ? (b.textContent || '').trim() : '';
    if (t.length < 30 && /log[\s_-]?out|sign[\s_-]?out/i.test(t)) logoutAt = Date.now();
  }, true);

  async function openLoginForm() {
    if (!atLanding()) return;
    const { gpsaWantLogin } = await get('gpsaWantLogin');
    if (!gpsaWantLogin || Date.now() - gpsaWantLogin > 60000) return;
    const b = [...document.querySelectorAll('button, a')].find((x) => /log\s*in\s*(in)?to\s+your\s+account/i.test(x.textContent));
    if (b) { await set({ gpsaWantLogin: 0 }); b.click(); }
  }

  async function watch() {
    if (leaving) return;
    await openLoginForm();
    const { gpsaIn } = await get('gpsaIn');
    const clicked = Date.now() - logoutAt < 60000;
    if (atLanding() && gpsaIn) {
      // ameingia kabla, sasa yuko ukurasa wa mwanzo: amelog out (au session imeisha)
      const ok = clicked ? false : await loggedIn();
      misses = ok === false ? misses + 1 : 0;
      if (clicked || misses >= 2) {
        leaving = true;
        await set({ gpsaIn: false, gpsaView: 'chams' });
        location.replace(chrome.runtime.getURL('home.html'));
      }
    } else if (!atLanding() && !gpsaIn && !clicked && await loggedIn()) await set({ gpsaIn: true });
  }
  (async function loop() { try { await watch(); } catch (e) {} setTimeout(loop, 1500); })();
})();
