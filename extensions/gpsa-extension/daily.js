// daily.js - Hatua 5 (cover page na taarifa za juu) na 6 (mteja mmoja mmoja, Save, orodha, TOTAL).
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles;
  const $ = (id) => document.getElementById(id);
  const day = $('day'), cust = $('cust');
  const NUM = ['opening_meter', 'closing_meter', 'opening_balance', 'closing_balance', 'gimis_balance', 'receipts'];
  const KEY = 'gpsaDrafts', pad = $('pad'), pen = pad.getContext('2d');
  const F = ['pe', 'mv_no', 'token', 'qty', 'driver_name', 'driver_phone'];
  const E = ['id', 'sn', ...F, 'signature', 'by_name'];
  let who, depot, all = {}, doc = null, editing = null, newId = crypto.randomUUID(), sign = '', chain = Promise.resolve();
  const say = (t) => { $('msg').textContent = t; $('msg').hidden = !t; if (t) $('msg').scrollIntoView({ block: 'nearest' }); };
  const open = () => !doc || doc.status === 'draft' || doc.status === 'returned';
  const send = (path, method, body, prefer) => C.api(path, { method, body, headers: { prefer: prefer || 'return=representation' } });
  const UPSERT = 'resolution=merge-duplicates,return=representation';
  // the copy on this device is written first; the server comes second
  const persist = () => new Promise((ok, no) => chrome.storage.local.set({ [KEY]: all }, () => (chrome.runtime && chrome.runtime.lastError ? no(new Error('Could not save on this device: ' + chrome.runtime.lastError.message)) : ok())));
  const mine = (d) => d.depot === depot && d.owner === who.name.toLowerCase();
  const local = (date, pump) => Object.values(all).find((d) => mine(d) && d.head.report_date === date && d.head.pump_no === pump);
  const pending = (d) => d.headDirty || d.removed.length > 0 || d.entries.some((x) => x.dirty);
  const newDoc = (head, id) => ({ id: id || crypto.randomUUID(), depot, owner: who.name.toLowerCase(), head, headDirty: !id, serial: null, status: 'draft', entries: [], removed: [], form: null, v: 1 });
  const where = (d) => `daily_reports?select=*&depot_id=eq.${d.depot}&report_date=eq.${d.head.report_date}&pump_no=eq.${encodeURIComponent(d.head.pump_no)}`;
  const HEAD = ['report_date', 'pump_no', 'region', 'tank_no', ...NUM];
  const headOf = (r) => Object.fromEntries(HEAD.map((k) => [k, r[k]]));

  // server -> device, without losing anything not yet sent
  async function pull(d) {
    const r = (await C.api(`daily_reports?select=*&id=eq.${d.id}`))[0];
    if (!r) return;
    const rows = await C.api(`report_entries?select=${E}&report_id=eq.${d.id}&order=sn`);
    d.serial = r.serial_no; d.status = r.status; d.note = r.return_note || '';
    if (!d.headDirty) d.head = headOf(r);
    const dirty = new Map(d.entries.filter((x) => x.dirty).map((x) => [x.id, x]));
    d.entries = rows.filter((x) => !d.removed.includes(x.id) && !dirty.has(x.id)).concat([...dirty.values()]).sort((x, y) => x.sn - y.sn);
  }
  // device -> server
  async function push(d) {
    const body = Object.assign({}, d.head, { by_name: who.name, by_role: who.role });
    if (d.serial == null) {
      const found = (await C.api(where(d)))[0];
      if (found && found.id !== d.id) {   // started on another device: join it and keep its day details
        delete all[d.id]; d.id = found.id; all[d.id] = d; d.headDirty = false; d.head = headOf(found);
      }
      if (!found) await send('daily_reports', 'POST', Object.assign({ id: d.id, depot_id: d.depot }, body), UPSERT);
      else if (d.headDirty) await send(`daily_reports?id=eq.${d.id}`, 'PATCH', body);
      d.headDirty = false; await pull(d);
    } else if (d.headDirty) {
      const v = d.v;
      await send(`daily_reports?id=eq.${d.id}`, 'PATCH', body);
      if (v === d.v) d.headDirty = false;
    }
    for (const id of [...d.removed]) { await send(`report_entries?id=eq.${id}`, 'DELETE'); d.removed = d.removed.filter((x) => x !== id); }
    if (d.entries.some((x) => x.dirty)) {
      const server = await C.api(`report_entries?select=id,sn&report_id=eq.${d.id}`);
      let top = server.reduce((m, x) => Math.max(m, x.sn), 0);
      for (const x of d.entries.filter((y) => y.dirty)) {
        const v = x.v, old = server.find((y) => y.id === x.id);
        x.sn = old ? old.sn : ++top;
        const row = Object.fromEntries(E.map((k) => [k, x[k]]));
        await send('report_entries', 'POST', Object.assign(row, { report_id: d.id }), UPSERT);
        if (x.v === v) x.dirty = false;
      }
    }
    await pull(d);
  }
  // one sync at a time; no internet is not an error, the data waits on the device
  function sync(d) {
    chain = chain.then(async () => {
      if (!d || !all[d.id]) return;
      try {
        await push(d);
        if (!open2(d) && !pending(d)) delete all[d.id];
        if (doc === d) say(pending(d) ? '' : 'Saved and synced.');
      } catch (e) {
        if (doc === d) say(e.status === 0 ? 'No internet. Saved on this device; it will be sent automatically.' : 'Saved on this device, but the server refused it: ' + e.message);
      }
      await persist(); if (doc === d) show(false); else list();
    }).catch((e) => say(e.message));
    return chain;
  }
  const open2 = (d) => d.status === 'draft' || d.status === 'returned';
  async function keep() { doc.v++; all[doc.id] = doc; await persist(); list(); }

  function list() {
    const items = Object.values(all).filter(mine).sort((a, b) => b.head.report_date.localeCompare(a.head.report_date));
    $('drafts').replaceChildren(...items.map((d) => {
      const li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.textContent = 'Open'; b.onclick = () => { day.elements.report_date.value = d.head.report_date; day.elements.pump_no.value = d.head.pump_no; load(); };
      li.append(`${d.head.report_date}, pump ${d.head.pump_no}: ${d.entries.length} customer(s), ${d.status}${pending(d) ? ', waiting to sync' : ''} `, b);
      return li;
    }));
    if (!items.length) $('drafts').textContent = 'No drafts.';
  }

  const sig = window.__gpsaPad($('pad'), () => autosave());
  const sub = $('submit');
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });
  const prep = window.__gpsaPad($('prepPad'), () => keepSub());
  function keepSub() {
    if (!doc || !open()) return;
    doc.sub = { name: sub.elements.name.value, date: sub.elements.date.value, remarks: sub.elements.remarks.value, sign: prep.get() };
    keep().catch((e) => say(e.message));
  }
  let filled = null;
  function showSubmit() {
    sub.hidden = !(doc && open() && doc.entries.length);
    $('note').hidden = !(doc && doc.note); $('note').textContent = doc && doc.note ? 'Returned for correction: ' + doc.note : '';
    if (!doc || filled === doc.id) return;
    filled = doc.id; const p = doc.sub || {};
    sub.elements.name.value = p.name || who.name; sub.elements.date.value = p.date || today(); sub.elements.remarks.value = p.remarks || ''; prep.set(p.sign);
    $('send').textContent = 'SUBMIT DAILY REPORT';
  }
  async function sent() {
    try {
      const rows = await C.api(`daily_reports?select=report_date,pump_no,status,serial_no&depot_id=eq.${depot}&status=neq.draft&order=report_date.desc&limit=30`);
      $('sent').replaceChildren(...rows.map((r) => {
        const li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button'; b.textContent = 'Open'; b.onclick = () => { day.elements.report_date.value = r.report_date; day.elements.pump_no.value = r.pump_no; load(); };
        li.append(`${r.report_date}, pump ${r.pump_no}, No. ${r.serial_no}: ${STATUS[r.status]} `, b); return li;
      }));
      if (!rows.length) $('sent').textContent = 'No sent reports.';
    } catch (e) { $('sent').textContent = e.status === 0 ? 'Needs internet.' : e.message; }
  }
  const STATUS = { draft: 'Draft', submitted: 'Submitted', returned: 'Returned for Correction', supplier_approved: 'Approved by Supplier', approved: 'Approved by Manager' };
  // first click asks for confirmation, second click sends
  sub.onsubmit = async (e) => {
    e.preventDefault();
    const d = doc, btn = $('send');
    if (!d || !open() || btn.disabled) return;
    if (!prep.get()) return say('Sign under Prepared by before you submit.');
    if (d.form && d.form.values && Object.values(d.form.values).some((v) => v.trim())) return say('A customer is typed but not saved. Save it or clear it first.');
    if (btn.textContent !== 'Confirm submit') { btn.textContent = 'Confirm submit'; return say(`${d.entries.length} customer(s), total ${$('total').textContent} litres. Press Confirm submit to send.`); }
    btn.disabled = true;
    try {
      const body = { status: 'submitted', return_note: '', by_name: who.name, by_role: who.role, prepared_by_name: sub.elements.name.value.trim(), prepared_signature: prep.get(), prepared_date: sub.elements.date.value, prepared_remarks: sub.elements.remarks.value.trim() };
      await sync(d);
      if (pending(d) || d.serial == null) return say('Not submitted: every customer must reach the server first. Check the internet and try again.');
      const rows = await send(`daily_reports?id=eq.${d.id}`, 'PATCH', body);
      if (!rows.length) return say('Not submitted. Open the report again.');
      d.status = 'submitted'; d.note = ''; d.form = null; delete all[d.id]; await persist();
      if (doc === d) { reset(); show(false); }
      say('Report submitted to the Supplier.'); sent();
    } catch (x) { say(x.status === 0 ? 'No internet. The report is NOT submitted.' : x.message); }
    finally { btn.disabled = false; btn.textContent = 'SUBMIT DAILY REPORT'; }
  };

  // whatever is typed or signed but not yet saved survives a shutdown
  function autosave() {
    if (!doc || !open()) return;
    $('send').textContent = 'SUBMIT DAILY REPORT';
    doc.form = { values: Object.fromEntries(F.map((k) => [k, cust.elements[k].value])), sign: sig.get(), editing: editing && editing.id, newId };
    keep().catch((e) => say(e.message));
  }

  function draw() {
    const f = $('find').value.trim().toLowerCase();
    $('rows').replaceChildren(...(doc ? doc.entries : []).map((x, i) => [x, i + 1]).filter(([x]) => !f || [x.pe, x.mv_no, x.token, x.driver_name].join(' ').toLowerCase().includes(f)).map(([x, sn]) => {
      const tr = document.createElement('tr');
      [sn, x.pe, x.mv_no, x.token, x.qty, x.driver_name, x.driver_phone].forEach((v) => { tr.insertCell().textContent = v; });
      const cell = tr.insertCell();
      if (x.signature) { const img = new Image(); img.src = x.signature; img.alt = 'Signature'; img.className = 'sig'; cell.append(img); }
      const td = tr.insertCell();
      if (open()) [['Edit', () => edit(x)], ['Delete', (b) => remove(x, b)]].forEach(([label, fn]) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => fn(b); td.append(b);
      });
      return tr;
    }));
    // add in thousandths so that decimals do not drift
    showSubmit();
    $('total').textContent = (doc ? doc.entries : []).reduce((s, x) => s + Math.round(x.qty * 1000), 0) / 1000;
    $('count').textContent = `${doc ? doc.entries.length : 0} customer(s)`;
  }
  function reset() {
    editing = null; newId = crypto.randomUUID(); cust.reset(); sig.set('');
    $('custTitle').textContent = 'New customer'; $('cancel').hidden = true;
  }
  function edit(x) {
    editing = x; F.forEach((k) => { cust.elements[k].value = x[k]; }); sig.set(x.signature);
    $('custTitle').textContent = 'Edit customer'; $('cancel').hidden = false; autosave(); cust.scrollIntoView();
  }
  // second click confirms
  async function remove(x, b) {
    if (b.textContent !== 'Confirm delete') { b.textContent = 'Confirm delete'; return; }
    doc.entries = doc.entries.filter((y) => y.id !== x.id); doc.removed.push(x.id);
    if (editing && editing.id === x.id) { reset(); doc.form = null; }
    await keep(); draw(); sync(doc);
  }
  // draw the current draft; fill = also put the day details back into the form
  function show(fill = true) {
    if (fill) HEAD.forEach((k) => { day.elements[k].value = doc.head[k] == null ? '' : doc.head[k]; });
    $('serial').textContent = doc.serial || 'pending';
    day.querySelector('button').disabled = !open();
    cust.hidden = !open(); $('list').hidden = false;
    if (!open()) say(`This report is ${doc.status.replace('_', ' ')}. It is read only.`);
    draw(); list(); showSubmit();
  }
  // open the draft of this date and pump: from this device first, else from the server
  let seq = 0;
  async function load() {
    const n = ++seq, date = day.elements.report_date.value, pump = day.elements.pump_no.value.trim();
    doc = null; filled = null; reset(); showSubmit(); say(''); $('serial').textContent = 'new'; cust.hidden = $('list').hidden = true;
    ['tank_no', ...NUM].forEach((k) => { day.elements[k].value = ''; });
    day.querySelector('button').disabled = false;
    if (!date || !pump) return;
    let d = local(date, pump);
    if (!d) {
      try {
        const r = (await C.api(where({ depot, head: { report_date: date, pump_no: pump } })))[0];
        if (!r) return;
        d = Object.assign(newDoc(headOf(r), r.id), { serial: r.serial_no, status: r.status, note: r.return_note || '' });
        await pull(d);
        if (open2(d)) { all[d.id] = d; await persist(); }
      } catch (e) { return say(e.status === 0 ? 'No internet. You can still record; it will be sent later.' : e.message); }
    }
    if (n !== seq) return;
    doc = d; show();
    const f = d.form;
    if (f) {
      newId = f.newId; editing = d.entries.find((x) => x.id === f.editing) || null;
      F.forEach((k) => { cust.elements[k].value = f.values[k]; }); sig.set(f.sign);
      if (editing) { $('custTitle').textContent = 'Edit customer'; $('cancel').hidden = false; }
    }
    if (all[d.id]) sync(d);
  }
  const readHead = () => {
    const v = (k) => day.elements[k].value.trim(), head = {};
    HEAD.forEach((k) => { head[k] = NUM.includes(k) ? (v(k) === '' ? null : Number(v(k))) : v(k); });
    return head;
  };
  async function saveHead() {
    const head = readHead();
    if (!head.report_date || !head.pump_no) return;
    if (!doc) doc = local(head.report_date, head.pump_no) || newDoc(head);
    if (!open()) return;
    doc.head = head; doc.headDirty = true; await keep(); show(false);
  }
  day.onsubmit = async (e) => { e.preventDefault(); try { await saveHead(); say('Day details saved on this device.'); sync(doc); } catch (x) { say(x.message); } };
  let saving = false;
  cust.onsubmit = async (e) => {
    e.preventDefault(); if (saving || !doc || !open()) return; saving = true;
    try {
      const v = (k) => cust.elements[k].value.trim().replace(/\s+/g, ' ');
      const body = { pe: v('pe').toUpperCase(), mv_no: v('mv_no').toUpperCase(), token: v('token').replace(/\s/g, ''), qty: Number(v('qty')), driver_name: v('driver_name'), driver_phone: v('driver_phone'), signature: sig.get(), by_name: who.name };
      if (!body.pe || !body.mv_no || !body.token || !body.driver_name) return say('Fill in every field.');
      if (!sig.get()) return say('The customer must sign before you save.');
      const id = editing ? editing.id : newId;
      if (doc.entries.some((x) => x.token === body.token && x.id !== id)) return say('This token is already on this report.');
      const old = doc.entries.find((x) => x.id === id);
      const x = Object.assign(old || { id, sn: doc.entries.reduce((m, y) => Math.max(m, y.sn), 0) + 1, v: 0 }, body, { dirty: true });
      x.v = (x.v || 0) + 1;
      if (!old) doc.entries.push(x);
      doc.form = null; await keep(); reset(); draw(); say('Customer saved on this device.'); sync(doc); cust.elements.pe.focus();
    } catch (x) { say(x.message); } finally { saving = false; }
  };
  // changing date or pump opens another report
  ['report_date', 'pump_no'].forEach((k) => { day.elements[k].onchange = () => load().catch((e) => say(e.message)); });
  day.addEventListener('change', (e) => {
    if (e.target.name !== 'report_date' && e.target.name !== 'pump_no' && (doc || e.target.value)) saveHead().then(() => sync(doc)).catch((x) => say(x.message));
  });
  cust.addEventListener('input', autosave);
  $('cancel').onclick = () => { reset(); if (doc) { doc.form = null; keep(); } };
  $('wipe').onclick = () => { sig.set(''); autosave(); };
  $('prepWipe').onclick = () => { prep.set(''); keepSub(); };
  sub.addEventListener('input', () => { $('send').textContent = 'SUBMIT DAILY REPORT'; keepSub(); });
  $('find').oninput = draw;
  $('open').onclick = () => { $('cover').hidden = true; $('book').hidden = false; list(); sent(); };
  const syncAll = () => Object.values(all).filter((d) => mine(d) && pending(d)).forEach(sync);
  window.addEventListener('online', syncAll);
  setInterval(syncAll, 30000);

  (async () => {
    try {
      who = await R.get();
      if (!who || !R.can(who, 'enter')) return say('Only a Pump Attendant records customers. Set your name and role in Record Management.');
      try { await C.refreshMe(); } catch (e) { if (e.status !== 0) throw e; }   // offline: use what is stored
      depot = await C.depotId();
      if (!depot) return say('Choose your depot in Record Management first (internet needed once).');
      all = await new Promise((r) => chrome.storage.local.get(KEY, (v) => r(v[KEY] || {})));
      day.elements.report_date.value = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });
      say(''); $('cover').hidden = false;
      const [a, z] = await Promise.all(['asc', 'desc'].map((o) => C.api(`daily_reports?select=serial_no&depot_id=eq.${depot}&order=serial_no.${o}&limit=1`))).catch(() => [[], []]);
      if (a[0]) { $('from').textContent = a[0].serial_no; $('to').textContent = z[0].serial_no; $('range').textContent = z[0].serial_no; }
      syncAll();
    } catch (e) { say(e.message); }
  })();
})();
