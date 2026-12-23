// access.js - v3.0.0: sign up / sign in with email + password, kept only on this device.
// This is a screen lock for the dashboard; it does not encrypt the stored data.
(() => {
  if (window.__gpsaAccess) return;
  const USERS = 'gpsaUsers', SESSION = 'gpsaSession', HOURS = 12;
  let readyRes; const A = window.__gpsaAccess = { locked: true, reason: 'Sign in first.', ready: new Promise((r) => { readyRes = r; }) };
  const get = (k) => new Promise((r) => chrome.storage.local.get(k, (v) => r(v[k])));
  const set = (k, v) => new Promise((r) => chrome.storage.local.set({ [k]: v }, r));
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  async function hash(password, salt) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, key, 256));
  }
  const lockCss = document.createElement('style');
  lockCss.textContent = '#gpsa-host{display:none!important}';
  document.documentElement.appendChild(lockCss);
  const host = document.createElement('div');
  host.id = 'gpsa-access-host';
  host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483646;font-family:Arial,sans-serif';
  document.documentElement.appendChild(host);
  const R = host.attachShadow({ mode: 'closed' });
  R.innerHTML = `<style>
    *{box-sizing:border-box} [hidden]{display:none!important}
    #m{position:fixed;inset:0;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:16px}
    .c{background:#fff;border-radius:14px;max-width:400px;width:100%;padding:22px;color:#1f2937}
    h2{margin:0 0 8px} label{display:block;margin:10px 0 3px;font-weight:bold}
    input{width:100%;font-size:16px;padding:9px;border:1px solid #9ca3af;border-radius:8px}
    button{padding:9px 14px;border:0;border-radius:8px;background:#16a34a;color:#fff;font-size:15px;cursor:pointer;margin:14px 8px 0 0}
    .g{background:#6b7280} #er{color:#b91c1c;margin-top:8px}
    #bd{position:fixed;right:16px;bottom:16px;margin:0}
  </style><div id="m" hidden><div class="c" id="c"></div></div><button id="bd" hidden>Sign in - Gimis Chams</button>`;
  const $ = (id) => R.getElementById(id);

  // Loading animation on the way in. It sits on top while the dashboard is drawn behind it.
  async function splash() {
    if (await get('gpsaView') === 'gimis') return;
    const h = document.createElement('div');
    h.id = 'gpsa-splash';
    h.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
    const r = h.attachShadow({ mode: 'open' });
    r.innerHTML = `<style>
      #w{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#e6f6ee;color:#14532d;font-family:Arial,sans-serif;transition:opacity .35s}
      .s{width:72px;height:72px;border-radius:50%;border:8px solid #bbe5cf;border-top-color:#16a34a;animation:s .9s linear infinite}
      b{font-size:26px} #m{font-size:16px;min-height:20px}
      .p{width:240px;height:8px;border-radius:4px;background:#bbe5cf;overflow:hidden} .p i{display:block;height:100%;background:#16a34a;animation:p 1.8s ease-out forwards}
      @keyframes s{to{transform:rotate(360deg)}} @keyframes p{from{width:0}to{width:100%}}
    </style><div id="w" role="status"><div class="s"></div><b>Gimis Chams</b><div class="p"><i></i></div><div id="m">Signing you in…</div></div>`;
    document.documentElement.appendChild(h);
    setTimeout(() => { r.getElementById('m').textContent = 'Loading your tokens…'; }, 700);
    setTimeout(() => { r.getElementById('m').textContent = 'Almost ready…'; }, 1300);
    setTimeout(() => { r.getElementById('w').style.opacity = '0'; }, 1800);
    setTimeout(() => h.remove(), 2200);
  }

  async function form(mode) {
    const users = (await get(USERS)) || {};
    const up = mode ? mode === 'up' : !Object.keys(users).length;
    $('c').innerHTML = `<h2>${up ? 'Sign up' : 'Sign in'}</h2>
      <label>Email</label><input id="e" type="email" autocomplete="username">
      <label>Password</label><input id="p" type="password" autocomplete="${up ? 'new-password' : 'current-password'}">
      <div id="er"></div><button id="go">${up ? 'Sign up' : 'Sign in'}</button><button class="g" id="sw">${up ? 'Sign in' : 'New account'}</button><button class="g" id="no">Close</button>`;
    $('m').hidden = false; $('bd').hidden = true;
    const go = async () => {
      const email = $('e').value.trim().toLowerCase(), pw = $('p').value, fail = (t) => { $('er').textContent = t; };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Enter a valid email address.');
      if (pw.length < 6) return fail('The password needs at least 6 characters.');
      $('er').style.color = '#14532d'; fail('Please wait…');
      const all = (await get(USERS)) || {};
      $('er').style.color = ''; fail('');
      if (up) {
        if (all[email]) return fail('This email already has an account. Sign in.');
        const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
        all[email] = { salt, hash: await hash(pw, salt) };
        await set(USERS, all);
        await form('in'); $('e').value = email; $('p').focus(); return;
      }
      const u = all[email];
      if (!u || u.hash !== await hash(pw, u.salt)) return fail('Wrong email or password.');
      // Full screen must be asked for right after the user's click
      try { document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
      await set('gpsaView', 'chams');
      await set(SESSION, { email, until: Date.now() + HOURS * 3600e3 });
    };
    $('go').onclick = go; $('p').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    $('sw').onclick = () => form(up ? 'in' : 'up');
    $('no').onclick = () => { $('m').hidden = true; $('bd').hidden = false; };
  }
  $('bd').onclick = () => form();

  async function refresh() {
    const s = await get(SESSION), ok = !!(s && s.until > Date.now()), was = A.locked;
    A.locked = !ok; lockCss.disabled = ok; readyRes();
    if (ok) { $('m').hidden = true; $('bd').hidden = true; if (was) splash(); if (was) window.dispatchEvent(new Event('gpsa-access-active')); }
    else await form();
  }
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[SESSION]) refresh(); });
  refresh();
})();
