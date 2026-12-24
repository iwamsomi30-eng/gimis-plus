// debts.js - Hatua 13 (kusajili, kuhakiki, kupitisha) na 14 (dashboard, malipo, ripoti).
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles, X = window.__gpsaExport;
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('msg').textContent = t; };
  const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
  const money = (n) => 'TZS ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const day = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });
  const FIELDS = [['debt_date', 'Date', 'date', 1], ['due_date', 'Payment due date', 'date', 1], ['region', 'Region', 'text', 1], ['pe', 'Procuring Entity', 'text', 1],
    ['driver_name', "Driver's name", 'text', 1], ['driver_phone', "Driver's phone", 'tel', 1], ['driver_email', "Driver's email", 'email'], ['mv_no', 'Vehicle number', 'text', 1],
    ['cio_name', 'CIO name', 'text'], ['transport_officer', 'Transportation officer', 'text'], ['qty', 'Quantity (litres)', 'number', 1], ['price', 'Price per litre (TZS)', 'number', 1],
    ['paid_before', 'Amount already paid (TZS)', 'number'], ['token_ref', 'Token / transaction reference', 'text', 1], ['remarks', 'Remarks', 'text']];
  const STATUS = { draft: 'Saved', submitted: 'With Accountant', returned: 'Returned', verified: 'With Manager', approved: 'Approved' };
  let who, depot, rows = [], editing = null, busy = false;

  FIELDS.forEach(([k, label, type, need]) => {
    const l = el('label', label), i = el('input'); i.id = 'f_' + k; i.type = type; i.required = !!need;
    if (type === 'number') { i.step = '0.01'; i.min = k === 'paid_before' ? '0' : '0.01'; }
    l.append(i); $('fields').append(l);
  });
  $('st').add(new Option('All statuses', ''));
  Object.entries(STATUS).forEach(([k, v]) => $('st').add(new Option(v, k)));

  const balance = (d) => Number(d.total) - Number(d.paid);
  const overdue = (d) => d.status === 'approved' && balance(d) > 0 && d.due_date < day(Date.now());
  const state = (d) => d.status !== 'approved' ? STATUS[d.status] : balance(d) <= 0 ? 'Fully paid' : overdue(d) ? 'Overdue' : Number(d.paid) > 0 ? 'Partly paid' : 'Unpaid';
  const id = (d) => 'D-' + String(d.debt_no).padStart(5, '0');
  const total = (list, f) => list.reduce((s, d) => s + Number(f(d)), 0);

  function calc() {
    const t = Number($('f_qty').value) * Number($('f_price').value);
    $('calc').textContent = `Total: ${money(t)} · Balance: ${money(t - Number($('f_paid_before').value))}`;
  }
  function reset() {
    editing = null; $('form').reset(); $('formTitle').textContent = 'Register a debt';
    $('f_debt_date').value = day(Date.now()); $('f_due_date').value = day(Date.now() + 30 * 864e5); calc();
  }
  const filtered = () => {
    const q = $('q').value.trim().toLowerCase();
    return rows.filter((d) => (!$('from').value || d.debt_date >= $('from').value) && (!$('to').value || d.debt_date <= $('to').value)
      && (!$('st').value || d.status === $('st').value)
      && (!q || [id(d), d.pe, d.driver_name, d.mv_no, d.token_ref].join(' ').toLowerCase().includes(q)));
  };
  const table = (node, head, body) => {
    node.replaceChildren(...[head, ...body].map((cells, n) => {
      const tr = el('tr');
      cells.forEach((c) => { const td = el(n ? 'td' : 'th'); if (c instanceof Node) td.append(c); else td.textContent = c; tr.append(td); });
      return tr;
    }));
  };
  // one action at a time, so a double tap cannot save or pay twice
  async function run(fn) {
    if (busy) return; busy = true;
    try { say('Working…'); await fn(); await load(); say('Done.'); } catch (e) { say(/duplicate/i.test(e.message) ? 'This token/reference is already recorded.' : e.message); } finally { busy = false; }
  }
  // status guard in the URL: if someone else moved the debt first, nothing changes
  async function patch(d, body) {
    const r = await C.api(`debts?id=eq.${d.id}&status=eq.${d.status}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: Object.assign({ by_name: who.name, by_role: who.role }, body) });
    if (!r.length) throw new Error('This debt was changed by someone else. Check it again.');
  }
  function actions(d) {
    const box = el('div'), btn = (t, fn) => { const b = el('button', t); b.type = 'button'; b.onclick = fn; box.append(b); };
    const entry = who.role !== 'manager' && ['draft', 'returned'].includes(d.status);
    const acc = who.role === 'accountant' && d.status === 'submitted', man = who.role === 'manager' && d.status === 'verified';
    if (entry || acc) btn('Edit', () => {
      editing = d; FIELDS.forEach(([k]) => { $('f_' + k).value = d[k]; }); $('formTitle').textContent = 'Edit ' + id(d); $('form').hidden = false; calc(); $('form').scrollIntoView();
    });
    if (entry) btn('Submit', () => run(() => patch(d, { status: 'submitted', return_note: '' })));
    if (acc) btn('Verify and send to Manager', () => run(() => patch(d, { status: 'verified' })));
    if (man) btn('Approve', () => run(() => patch(d, { status: 'approved' })));
    if (acc || man) btn('Return', () => {
      const note = el('input'), ok = el('button', 'Confirm return'); note.placeholder = 'Reason'; ok.type = 'button';
      ok.onclick = () => note.value.trim() ? run(() => patch(d, { status: 'returned', return_note: note.value.trim() })) : say('Write the reason.');
      box.append(note, ok);
    });
    if (d.status === 'approved' && balance(d) > 0 && ['accountant', 'manager'].includes(who.role)) btn('Record payment', () => {
      const amt = el('input'), ref = el('input'), on = el('input'), ok = el('button', 'Save payment');
      amt.type = 'number'; amt.step = '0.01'; amt.placeholder = 'Amount'; ref.placeholder = 'Receipt / reference'; on.type = 'date'; on.value = day(Date.now()); ok.type = 'button';
      ok.onclick = () => Number(amt.value) > 0 && ref.value.trim() && on.value
        ? run(() => C.api('debt_payments', { method: 'POST', body: { debt_id: d.id, amount: Number(amt.value), reference: ref.value.trim(), paid_on: on.value, by_name: who.name } }))
        : say('Enter amount, reference and date.');
      box.append(amt, ref, on, ok);
    });
    if (Number(d.paid) > 0) btn('Payments', async () => {
      try {
        const p = await C.api(`debt_payments?debt_id=eq.${d.id}&order=paid_on`);
        const list = el('ul'); if (Number(d.paid_before)) list.append(el('li', 'Paid at registration: ' + money(d.paid_before)));
        p.forEach((x) => list.append(el('li', `${x.paid_on} · ${money(x.amount)} · ${x.reference} · ${x.by_name}`))); box.append(list);
      } catch (e) { say(e.message); }
    });
    return box;
  }
  function draw() {
    const shown = filtered(), ok = shown.filter((d) => d.status === 'approved'), owing = ok.filter((d) => balance(d) > 0);
    const cards = [['Total debts', money(total(ok, (d) => d.total))], ['Total paid', money(total(ok, (d) => d.paid))], ['Still unpaid', money(total(ok, balance))],
      ['Debtors', new Set(owing.map((d) => d.pe.trim().toUpperCase())).size], ['Fully paid', ok.length - owing.length], ['Partly paid', owing.filter((d) => Number(d.paid) > 0).length],
      ['Unpaid', owing.filter((d) => !Number(d.paid)).length], ['Overdue', `${ok.filter(overdue).length} · ${money(total(ok.filter(overdue), balance))}`], ['Awaiting approval', shown.length - ok.length]];
    $('cards').replaceChildren(...cards.map(([t, v]) => { const c = el('div', t); c.append(el('b', v)); return c; }));
    table($('list'), ['Debt ID', 'Date', 'Institution', 'Driver / vehicle', 'Token', 'Total', 'Paid', 'Balance', 'State', 'Actions'],
      shown.map((d) => [id(d), d.debt_date, d.pe, `${d.driver_name} / ${d.mv_no}`, d.token_ref, money(d.total), money(d.paid), money(balance(d)), state(d) + (d.return_note ? ': ' + d.return_note : ''), actions(d)]));
    const g = new Map();
    ok.forEach((d) => { const k = $('group').value === 'month' ? d.debt_date.slice(0, 7) : d[$('group').value].trim().toUpperCase(); g.set(k, [...(g.get(k) || []), d]); });
    table($('sum'), ['Name', 'Debts', 'Total', 'Paid', 'Balance'], [...g].sort((a, b) => total(b[1], balance) - total(a[1], balance))
      .map(([k, l]) => [k, l.length, money(total(l, (d) => d.total)), money(total(l, (d) => d.paid)), money(total(l, balance))]));
  }
  async function load() {
    const all = [];   // the server returns at most 1000 rows per request
    for (let at = 0; ; at += 1000) { const p = await C.api(`debts?depot_id=eq.${depot}&order=debt_no.desc&limit=1000&offset=${at}`); all.push(...p); if (p.length < 1000) break; }
    rows = all; draw();
  }
  $('form').oninput = calc;
  $('clear').onclick = reset;
  $('form').onsubmit = (e) => {
    e.preventDefault();
    const b = {};
    FIELDS.forEach(([k, , type]) => { const v = $('f_' + k).value.trim(); b[k] = type === 'number' ? Number(v) : v; });
    if (b.paid_before > b.qty * b.price) return say('Amount paid is more than the total.');
    run(async () => {
      if (editing) await patch(editing, b);
      else await C.api('debts', { method: 'POST', body: Object.assign(b, { depot_id: depot, by_name: who.name, by_role: who.role }) });
      reset();
    });
  };
  ['q', 'from', 'to', 'st', 'group'].forEach((k) => { $(k).oninput = draw; });
  $('xls').onclick = () => X.excel('gpsa-debts.xlsx', [['Debt ID', ...FIELDS.map((f) => f[1]), 'Total', 'Paid', 'Balance', 'State'],
    ...filtered().map((d) => [id(d), ...FIELDS.map(([k]) => d[k]), Number(d.total), Number(d.paid), balance(d), state(d)])]);

  (async () => {
    try {
      who = await R.get(); if (!who) return say('Open Record Management and choose your name and role first.');
      if (!await C.me()) await C.refreshMe();
      depot = await C.depotId(); if (!depot) return say('Choose your depot in Record Management first.');
      reset(); $('form').hidden = who.role === 'manager'; await load(); say(`${who.name} · ${R.ROLES[who.role].label}`);
    } catch (e) { say(/debts/.test(e.message) ? 'Debts are not set up yet. Run supabase/debts.sql.' : e.message); }
  })();
})();
