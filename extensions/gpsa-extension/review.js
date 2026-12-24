// review.js - Hatua 10: portal za Mgavi na Manager (kukagua, kupitisha, kurudisha).
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles;
  const $ = (id) => document.getElementById(id);
  const form = $('act'), pad = window.__gpsaPad($('pad'));
  const STATUS = { draft: 'Draft', submitted: 'Submitted', returned: 'Returned for Correction', supplier_approved: 'Approved by Supplier', approved: 'Approved by Manager' };
  const PORTAL = {
    supplier: { title: 'Supplier / Depot Manager', from: 'submitted', ok: ['supplier_approved', 'APPROVE AND SUBMIT TO MANAGER'], back: ['returned', 'Return to Pump Attendant'] },
    manager: { title: 'Manager', from: 'supplier_approved', ok: ['approved', 'FINAL APPROVAL / CONFIRM REPORT'], back: ['submitted', 'Return to Supplier'] }
  };
  let who, depot, P, report = null, busy = false;
  const say = (t) => { $('msg').textContent = t; $('msg').hidden = !t; if (t) $('msg').scrollIntoView({ block: 'nearest' }); };
  const when = (s) => new Date(s).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam' });
  const el = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };

  async function queue() {
    report = null; $('view').hidden = true;
    const rows = await C.api(`daily_reports?select=id,serial_no,report_date,pump_no,status,return_note&depot_id=eq.${depot}&status=neq.draft&order=report_date.desc&limit=200`);
    const item = (r) => {
      const li = el('li', `${r.report_date}, pump ${r.pump_no}, No. ${r.serial_no}: ${STATUS[r.status]} `), b = el('button', 'Open');
      b.type = 'button'; b.onclick = () => view(r.id).catch((e) => say(e.message)); li.append(b); return li;
    };
    [['waiting', rows.filter((r) => r.status === P.from)], ['others', rows.filter((r) => r.status !== P.from)]].forEach(([id, list]) => {
      $(id).replaceChildren(...list.map(item)); if (!list.length) $(id).textContent = 'None.';
    });
    $('queue').hidden = false;
  }
  async function view(id) {
    say('');
    const r = (await C.api(`daily_reports?select=*&id=eq.${id}`))[0];
    const [rows, log] = await Promise.all([
      C.api(`report_entries?select=*&report_id=eq.${id}&order=sn`),
      C.api(`record_history?select=data,at&report_id=eq.${id}&kind=eq.daily_reports&order=id`)
    ]);
    report = r;
    $('serial').textContent = r.serial_no;
    $('note').textContent = r.return_note ? 'Returned: ' + r.return_note : '';
    $('head').replaceChildren(...[['Date', r.report_date], ['Region', r.region], ['Pump No.', r.pump_no], ['Opening Meter Reading', r.opening_meter], ['Closing Meter Reading', r.closing_meter], ['Tank No.', r.tank_no], ['Opening Balance', r.opening_balance], ['Closing Balance', r.closing_balance], ['GIMIS Balance', r.gimis_balance], ['Receipts', r.receipts], ['Status', STATUS[r.status]], ['Submitted', r.submitted_at ? when(r.submitted_at) : '']]
      .flatMap(([k, v]) => [el('dt', k), el('dd', v == null || v === '' ? '—' : v)]));
    $('rows').replaceChildren(...rows.map((x, i) => {
      const tr = document.createElement('tr');
      [i + 1, x.pe, x.mv_no, x.token, x.qty, x.driver_name, x.driver_phone].forEach((v) => { tr.insertCell().textContent = v; });
      const img = new Image(); img.className = 'sig'; img.alt = 'Signature'; if (x.signature) img.src = x.signature; tr.insertCell().append(img);
      return tr;
    }));
    $('total').textContent = rows.reduce((s, x) => s + Math.round(x.qty * 1000), 0) / 1000;
    [['prepared', r.prepared_by_name, r.prepared_date, r.prepared_remarks, r.prepared_signature], ['checked', r.checked_by_name, r.checked_date, r.checked_remarks, r.checked_signature]].forEach(([k, name, date, remarks, sign]) => {
      $(k).textContent = [name, date, remarks].filter(Boolean).join(' · ') || 'Not filled';
      $(k + 'Sign').hidden = !sign; if (sign) $(k + 'Sign').src = sign;
    });
    $('history').replaceChildren(...log.filter((h, i) => !i || h.data.status !== log[i - 1].data.status)
      .map((h) => el('li', `${when(h.at)}: ${STATUS[h.data.status]} by ${h.data.by_name}`)));
    form.hidden = r.status !== P.from; form.reset(); pad.set(r.checked_signature);
    $('check').hidden = who.role !== 'supplier';
    form.elements.name.value = r.checked_by_name || ''; form.elements.date.value = r.checked_date || ''; form.elements.remarks.value = r.checked_remarks || '';
    $('approve').textContent = P.ok[1]; $('back').textContent = P.back[1];
    $('queue').hidden = true; $('view').hidden = false;
  }
  async function decide(button, [status, label], returning) {
    if (busy || !report) return;
    const v = (k) => form.elements[k].value.trim();
    if (returning && !v('note')) return say('Write the reason for returning first.');
    if (button.textContent !== 'Confirm') { button.textContent = 'Confirm'; return say(`Press Confirm: ${label}.`); }
    busy = true;
    const body = { status, return_note: returning ? v('note') : '', by_name: who.name, by_role: who.role };
    if (who.role === 'supplier') Object.assign(body, { checked_by_name: v('name'), checked_signature: pad.get(), checked_date: v('date') || null, checked_remarks: v('remarks') });
    try {
      // only if nobody changed the report since it was opened here
      const rows = await C.api(`daily_reports?id=eq.${report.id}&status=eq.${P.from}&updated_at=eq.${encodeURIComponent(report.updated_at)}`, { method: 'PATCH', body, headers: { prefer: 'return=representation' } });
      await queue(); say(rows.length ? `Done: ${STATUS[status]}.` : 'This report has changed. Open it again.');
    } catch (e) { say(e.message); button.textContent = label; }
    finally { busy = false; }
  }
  $('approve').onclick = (e) => decide(e.target, P.ok, false);
  $('back').onclick = (e) => decide(e.target, P.back, true);
  $('wipe').onclick = () => pad.set('');
  $('close').onclick = () => queue().then(() => say('')).catch((e) => say(e.message));
  $('reload').onclick = () => queue().then(() => say('')).catch((e) => say(e.message));

  (async () => {
    try {
      who = await R.get(); P = who && PORTAL[who.role];
      if (!P) return say('This page is for the Supplier and the Manager. Set your role in Record Management.');
      await C.refreshMe(); depot = await C.depotId();
      if (!depot) return say('Choose your depot in Record Management first.');
      $('title').textContent = P.title + ': waiting for you';
      await queue(); say('');
    } catch (e) { say(e.message); }
  })();
})();
