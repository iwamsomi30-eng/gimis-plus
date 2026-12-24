// records.js - ukurasa wa Record Management: jina + cheo, depot, na uhakiki wa database.
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles;
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('msg').textContent = t; $('msg').hidden = !t; };
  const only = (id) => ['who', 'depotForm', 'portal'].forEach((x) => { $(x).hidden = x !== id; });
  Object.entries(R.ROLES).forEach(([k, v]) => $('role').add(new Option(v.label, k)));

  async function portal(w) {
    const role = R.ROLES[w.role];
    $('title').textContent = role.label;
    $('info').textContent = w.name;
    $('tasks').replaceChildren(...Object.values(role.can).map((t) => {
      const li = document.createElement('li'), s = document.createElement('small');
      if (w.role === 'attendant' && (t === role.can.enter || t === role.can.drafts)) { const a = document.createElement('a'); a.href = 'daily.html'; a.textContent = t + ' →'; li.append(a); return li; }
      if (['review', 'return', 'approve', 'finalApprove', 'returnToSupplier'].some((k) => role.can[k] === t)) { const a = document.createElement('a'); a.href = 'review.html'; a.textContent = t + ' →'; li.append(a); return li; }
      if (role.can.archive === t) { const a = document.createElement('a'); a.href = 'search.html#archive'; a.textContent = t + ' →'; li.append(a); return li; }
      s.textContent = ' (coming in a later step)'; li.append(t, s); return li;
    }));
    only('portal'); say('');
    $('db').textContent = 'Checking the records database…';
    try {
      if (!await C.me()) await C.refreshMe();
      const depot = await C.depotId();
      const rows = await C.api(`daily_reports?select=id&depot_id=eq.${depot}&limit=1000`);
      $('db').textContent = `Records database connected. Daily reports for this depot: ${rows.length}.`;
    } catch (e) {
      $('db').textContent = /daily_reports/.test(e.message) ? 'The records database is not set up yet. Run supabase/records.sql.' : e.message;
    }
  }

  async function start() {
    try {
      say('Connecting…');
      const signedIn = await new Promise((r) => chrome.storage.local.get('gpsaAuth', (v) => r(!!v.gpsaAuth)));
      if (!signedIn) {
        if (!C.noLogin) return say('Sign in first from Token Management.');
        await C.signInGuest();
      }
      const w = await R.get();
      if (!w) { say(''); return only('who'); }
      await C.refreshMe();
      if (!await C.depotId()) {
        const list = await C.depots();
        if (!list.length) return say('No depot yet. Open Token Management, log in to GIMIS and choose your depot.');
        $('depot').replaceChildren(new Option('— choose depot —', ''), ...list.map((d) => new Option(d.name, d.name)));
        say(''); return only('depotForm');
      }
      await portal(w);
    } catch (e) {
      // no internet: still show the role screen if we already know the person
      const w = await R.get();
      if (w) await portal(w); else say(e.message);
    }
  }

  $('who').onsubmit = async (e) => { e.preventDefault(); try { await R.set($('name').value, $('role').value); await start(); } catch (x) { say(x.message); } };
  $('depotForm').onsubmit = async (e) => { e.preventDefault(); try { await C.chooseDepotName($('depot').value); await start(); } catch (x) { say(x.message); } };
  $('change').onclick = async () => { const w = await R.get(); if (w) { $('name').value = w.name; $('role').value = w.role; } only('who'); };
  start();
})();
