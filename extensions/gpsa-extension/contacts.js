// contacts.js - Hatua 15: kwenye ukurasa wa GIMIS, soma miamala na email za token zilizo kwenye kumbukumbu. Inasoma tu.
(() => {
  const C = window.__gpsaCloud, waiting = {};
  let n = 0;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source === window && d && d.src === 'gpsa-page' && waiting[d.id]) { waiting[d.id](d); delete waiting[d.id]; }
  });
  const check = (token, chassis) => new Promise((res) => {
    const id = 'ct' + (++n); waiting[id] = res;
    window.postMessage({ src: 'gpsa-ext', op: 'check', id, token, chassis, meta: true }, '*');
    setTimeout(() => { if (waiting[id]) { delete waiting[id]; res({ ok: false, error: 'No response from GIMIS' }); } }, 60000);
  });
  const btn = document.createElement('button');
  btn.textContent = 'Collect institution emails';
  btn.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483000;padding:10px 14px;border:0;border-radius:8px;background:#14532d;color:#fff';
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      const A = window.__gpsaAccess;
      if (A) { await A.ready; if (A.locked) throw new Error(A.reason || 'Access is not allowed'); }
      if (!await C.me()) await C.refreshMe();
      const depot = await C.depotId(); if (!depot) throw new Error('Choose your depot first');
      const debts = await C.api(`debts?select=token_ref,mv_no&depot_id=eq.${depot}&order=debt_no.desc&limit=1000`);
      const daily = await C.api(`report_entries?select=token,mv_no,daily_reports!inner(depot_id)&daily_reports.depot_id=eq.${depot}&order=created_at.desc&limit=1000`);
      const failed = await C.api(`token_failures?select=token,mv_no&depot_id=eq.${depot}&limit=1000`).catch(() => []);
      const done = new Set((await C.api(`gimis_tx?select=token&depot_id=eq.${depot}&limit=10000`)).map((x) => x.token));
      const todo = new Map();
      debts.map((d) => [d.token_ref, d.mv_no]).concat(daily.map((d) => [d.token, d.mv_no]), failed.map((d) => [d.token, d.mv_no])).forEach(([t, mv]) => { if (!done.has(t.trim())) todo.set(t.trim(), mv.trim()); });
      const list = [...todo].slice(0, 100);   // 100 kwa mara moja, ili GIMIS isilemewe
      let ok = 0, i = 0;
      for (const [token, mv] of list) {
        btn.textContent = `Reading ${++i} of ${list.length}…`;
        const r = await check(token, mv);
        if (!r.ok) { if (/NO_TOKEN|BAD_SESSION/.test(r.error)) throw new Error('Log in to GIMIS first'); continue; }
        const d = r.detail || {}, item = (d.items || [])[0] || {};
        const institution = r.institution || d.institution; if (!institution) continue;
        await C.api('gimis_tx?on_conflict=depot_id,token', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: {
          depot_id: depot, token, mv_no: mv, institution, requester: d.requesterName || '', email: String(d.requesterEmail || '').trim().toLowerCase(),
          product: item.name || '', litres: (d.items || []).reduce((s, x) => s + Number(x.litres || 0), 0), price: item.unitPrice || null,
          tx_date: (r.issuedAt || r.noteCreatedAt || '').slice(0, 10) || null, state: r.state || '' } });
        ok++;
      }
      btn.textContent = `Saved ${ok} of ${list.length}. ${todo.size - list.length} left.`;
    } catch (e) { btn.textContent = e.message; }
    btn.disabled = false;
  };
  document.body.append(btn);
})();
