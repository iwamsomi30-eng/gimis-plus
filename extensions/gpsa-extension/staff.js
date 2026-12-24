// staff.js - Hatua 19: backup ya kumbukumbu, na top admin kutoa vyeo.
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles;
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('msg').textContent = t; };
  const TABLES = ['tokens', 'daily_reports', 'report_entries', 'debts', 'debt_payments', 'debt_history', 'gimis_tx', 'institution_emails', 'debt_messages', 'reminder_settings', 'token_failures', 'failure_log', 'message_templates'];
  const rpc = (name, body) => C.api('rpc/' + name, { method: 'POST', body: body || {} });
  async function pages(path) {
    const out = [];
    for (let at = 0; ; at += 1000) { const p = await C.api(`${path}&limit=1000&offset=${at}`); out.push(...p); if (p.length < 1000) return out; }
  }
  $('backup').onclick = async () => {
    $('backup').disabled = true;
    try {
      const depot = await C.depotId(); if (!depot) throw new Error('Choose your depot first.');
      const data = { depot, at: new Date().toISOString() };
      // tables linked through a parent row are filtered by the parent's depot
      const via = { report_entries: 'daily_reports', debt_payments: 'debts', debt_history: 'debts' };
      const order = { reminder_settings: 'depot_id', gimis_tx: 'token', token_failures: 'token', message_templates: 'name' };
      for (const t of TABLES) {
        say('Reading ' + t + '…');
        const p = via[t];
        data[t] = t === 'debt_history' || t === 'debt_payments' || t === 'report_entries'
          ? await pages(`${t}?select=*,${p}!inner(depot_id)&${p}.depot_id=eq.${depot}&order=id`)
          : await pages(`${t}?select=*&depot_id=eq.${depot}&order=${order[t] || 'id'}`);
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
      a.download = `gimis-chams-backup-${data.at.slice(0, 10)}.json`; a.click();
      say('Backup downloaded.');
    } catch (e) { say('Backup not made: ' + e.message); }
    $('backup').disabled = false;
  };
  async function show() {
    const me = await rpc('my_staff'), top = !!(me && me.top);
    $('login').hidden = top; $('panel').hidden = !top; if (!top) return;
    const people = await rpc('staff_list');
    $('staff').replaceChildren(...(people.length ? people : []).map((p) => {
      const l = document.createElement('label'), s = document.createElement('select'), on = document.createElement('select'), b = document.createElement('button');
      l.textContent = `${p.full_name} · ${p.username} · ${p.depot}`;
      s.add(new Option('— no role —', '')); Object.entries(R.ROLES).forEach(([k, v]) => s.add(new Option(v.label, k))); s.value = p.job || '';
      on.add(new Option('Active', '1')); on.add(new Option('Blocked', '')); on.value = p.active ? '1' : '';
      const save = async (pin) => { try { const n = await rpc('staff_set', { p_id: p.id, p_job: s.value, p_active: !!on.value, p_new_pin: pin }); say(n ? `New PIN for ${p.username}: ${n}` : 'Saved.'); } catch (e) { say(e.message); } };
      s.onchange = on.onchange = () => save(false); b.type = 'button'; b.textContent = 'New PIN'; b.onclick = () => save(true);
      l.append(s, on, b); return l;
    }));
    if (!people.length) $('staff').textContent = 'No staff yet.';
  }
  const forget = () => new Promise((r) => chrome.storage.local.remove(['gpsaStaff', 'gpsaRole'], r));
  $('login').onsubmit = async (e) => {
    e.preventDefault();
    try { await C.signIn($('email').value.trim(), $('pw').value); $('pw').value = ''; await forget(); say(''); await show(); } catch (x) { say(x.message); }
  };
  $('out').onclick = async () => {
    try { await C.signOut(); await forget(); await C.signInGuest(); say('Signed out.'); await show(); } catch (x) { say(x.message); }
  };
  (async () => {
    try {
      if (!await new Promise((r) => chrome.storage.local.get('gpsaAuth', (v) => r(v.gpsaAuth)))) await C.signInGuest();
      await show();
    } catch (e) { say(/my_staff|staff_list/.test(e.message) ? 'Run supabase/pin-login.sql first.' : e.message); }
  })();
})();
