// daily.js - Hatua 5 (cover page na taarifa za juu) na 6 (mteja mmoja mmoja, Save, orodha, TOTAL).
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles;
  const $ = (id) => document.getElementById(id);
  const day = $('day'), cust = $('cust');
  const NUM = ['opening_meter', 'closing_meter', 'opening_balance', 'closing_balance', 'gimis_balance', 'receipts'];
  let who, depot, report = null, entries = [], editing = null, newId = crypto.randomUUID(), busy = false, seq = 0;
  const say = (t) => { $('msg').textContent = t; $('msg').hidden = !t; if (t) $('msg').scrollIntoView({ block: 'nearest' }); };
  const open = () => !report || report.status === 'draft' || report.status === 'returned';
  const send = (path, method, body, prefer) => C.api(path, { method, body, headers: { prefer: prefer || 'return=representation' } });
  // one save at a time, with the error shown on screen
  const run = async (fn) => {
    if (busy) return; busy = true;
    try { say(''); await fn(); } catch (e) { say(e.code === '23505' ? 'Someone else saved at the same time. Press Save again.' : e.message); await refresh().catch(() => {}); }
    finally { busy = false; }
  };

  function draw() {
    const f = $('find').value.trim().toLowerCase();
    $('rows').replaceChildren(...entries.map((x, i) => [x, i + 1]).filter(([x]) => !f || [x.pe, x.mv_no, x.token, x.driver_name].join(' ').toLowerCase().includes(f)).map(([x, sn]) => {
      const tr = document.createElement('tr');
      [sn, x.pe, x.mv_no, x.token, x.qty, x.driver_name, x.driver_phone].forEach((v) => { tr.insertCell().textContent = v; });
      const td = tr.insertCell();
      if (open()) [['Edit', () => edit(x)], ['Delete', (b) => remove(x, b)]].forEach(([label, fn]) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => fn(b); td.append(b);
      });
      return tr;
    }));
    // add in thousandths so that decimals do not drift
    $('total').textContent = entries.reduce((s, x) => s + Math.round(x.qty * 1000), 0) / 1000;
    $('count').textContent = `${entries.length} customer(s)`;
  }
  function reset() {
    editing = null; newId = crypto.randomUUID(); cust.reset();
    $('custTitle').textContent = 'New customer'; $('cancel').hidden = true;
  }
  function edit(x) {
    editing = x; ['pe', 'mv_no', 'token', 'qty', 'driver_name', 'driver_phone'].forEach((k) => { cust.elements[k].value = x[k]; });
    $('custTitle').textContent = 'Edit customer'; $('cancel').hidden = false; cust.scrollIntoView();
  }
  // second click confirms
  function remove(x, b) {
    if (b.textContent !== 'Confirm delete') { b.textContent = 'Confirm delete'; return; }
    run(async () => { await send(`report_entries?id=eq.${x.id}`, 'DELETE'); if (editing && editing.id === x.id) reset(); await refresh(); });
  }
  async function refresh() {
    if (!report) return;
    const id = report.id;
    const rows = await C.api(`report_entries?select=id,sn,pe,mv_no,token,qty,driver_name,driver_phone&report_id=eq.${id}&order=sn`);
    if (report && report.id === id) { entries = rows; draw(); }
  }
  // open the report of this date and pump, or start a new one
  async function load() {
    const n = ++seq, date = day.elements.report_date.value, pump = day.elements.pump_no.value.trim();
    report = null; entries = []; reset(); $('serial').textContent = 'new'; $('cust').hidden = $('list').hidden = true;
    ['region', 'tank_no', ...NUM].forEach((k) => { if (k !== 'region') day.elements[k].value = ''; });
    day.querySelector('button').disabled = false;
    if (!date || !pump) return;
    const found = (await C.api(`daily_reports?select=*&depot_id=eq.${depot}&report_date=eq.${date}&pump_no=eq.${encodeURIComponent(pump)}`))[0];
    if (n !== seq || !found) return;
    show(found); await refresh();
  }
  function show(r) {
    report = r;
    ['region', 'tank_no', ...NUM].forEach((k) => { day.elements[k].value = r[k] == null ? '' : r[k]; });
    $('serial').textContent = r.serial_no;
    day.querySelector('button').disabled = !open();
    cust.hidden = !open(); $('list').hidden = false;
    if (!open()) say(`This report is ${r.status.replace('_', ' ')}. It is read only.`);
    draw();
  }

  day.onsubmit = (e) => { e.preventDefault(); run(async () => {
    const v = (k) => day.elements[k].value.trim();
    const body = { region: v('region'), pump_no: v('pump_no'), tank_no: v('tank_no'), report_date: v('report_date'), by_name: who.name, by_role: who.role };
    NUM.forEach((k) => { body[k] = v(k) === '' ? null : Number(v(k)); });
    if (!report) {
      // never overwrite a report that is already there
      const found = (await C.api(`daily_reports?select=*&depot_id=eq.${depot}&report_date=eq.${body.report_date}&pump_no=eq.${encodeURIComponent(body.pump_no)}`))[0];
      if (found) { show(found); await refresh(); return say('This report already exists, so it was opened. Check it, then save.'); }
    }
    const rows = report ? await send(`daily_reports?id=eq.${report.id}`, 'PATCH', body) : await send('daily_reports', 'POST', Object.assign({ depot_id: depot }, body));
    show(rows[0]); await refresh(); say('Day details saved.');
  }); };
  cust.onsubmit = (e) => { e.preventDefault(); run(async () => {
    const v = (k) => cust.elements[k].value.trim().replace(/\s+/g, ' ');
    const body = { pe: v('pe').toUpperCase(), mv_no: v('mv_no').toUpperCase(), token: v('token').replace(/\s/g, ''), qty: Number(v('qty')), driver_name: v('driver_name'), driver_phone: v('driver_phone'), by_name: who.name };
    if (!body.pe || !body.mv_no || !body.token || !body.driver_name) return say('Fill in every field.');
    await refresh();
    if (entries.some((x) => x.token === body.token && x.id !== (editing ? editing.id : newId))) return say('This token is already on this report.');
    if (editing) await send(`report_entries?id=eq.${editing.id}`, 'PATCH', body);
    else {
      // same id on a retry, so a lost reply cannot create the customer twice
      const mine = entries.find((x) => x.id === newId);
      Object.assign(body, { id: newId, report_id: report.id, sn: mine ? mine.sn : entries.reduce((m, x) => Math.max(m, x.sn), 0) + 1 });
      await send('report_entries', 'POST', body, 'resolution=merge-duplicates,return=representation');
    }
    reset(); await refresh(); say('Customer saved.'); cust.elements.pe.focus();
  }); };
  // changing date or pump opens another report
  ['report_date', 'pump_no'].forEach((k) => { day.elements[k].onchange = () => load().catch((e) => say(e.message)); });
  $('cancel').onclick = reset;
  $('find').oninput = draw;
  $('open').onclick = () => { $('cover').hidden = true; $('book').hidden = false; };

  (async () => {
    try {
      who = await R.get();
      if (!who || !R.can(who, 'enter')) return say('Only a Pump Attendant records customers. Set your name and role in Record Management.');
      await C.refreshMe(); depot = await C.depotId();
      if (!depot) return say('Choose your depot in Record Management first.');
      day.elements.report_date.value = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });
      const [a, z] = await Promise.all(['asc', 'desc'].map((d) => C.api(`daily_reports?select=serial_no&depot_id=eq.${depot}&order=serial_no.${d}&limit=1`)));
      if (a[0]) { $('from').textContent = a[0].serial_no; $('to').textContent = z[0].serial_no; $('range').textContent = z[0].serial_no; }
      say(''); $('cover').hidden = false;
    } catch (e) { say(e.message); }
  })();
})();
