// messages.js - Hatua 15 (tafuta taasisi, miamala, email) na 16 (Message Center, Email).
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles;
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('msg').textContent = t; };
  const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
  const btn = (t, fn) => { const b = el('button', t); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { say(e.message); } b.disabled = false; }; return b; };
  const money = (n) => 'TZS ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const DEFAULT = 'Dear {institution},\n\nOur records show an outstanding fuel debt of {balance} for vehicle {vehicle} (driver: {driver}).\nDate: {date}\nLitres: {litres} at {price}\nTotal: {total}\nPaid: {paid}\nReference: {reference}\n\nKindly arrange payment.\n\nGPSA';
  let who, depot, tx = [], emails = [], debts = [], log = [], plan = { first: 7, every: 7, max: 3, paused: [] };
  const day = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });
  const phone = (p) => String(p || '').replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '255');
  const sentFor = (d) => log.filter((m) => m.debt_id === d.id && m.status !== 'failed');
  // one reminder through several channels counts as one day
  function due(d) {
    if (plan.paused.includes(d.id)) return false;
    const days = [...new Set(sentFor(d).map((m) => day(m.at)))].sort();
    if (days.length >= plan.max) return false;
    const from = days.length ? days[days.length - 1] : d.due_date;
    return (Date.parse(day(Date.now())) - Date.parse(from)) / 864e5 >= (days.length ? plan.every : plan.first);
  }
  async function savePlan() {
    await C.api('reminder_settings?on_conflict=depot_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: { depot_id: depot, data: plan } });
    reminders();
  }

  // typing mistakes: edit distance between two words
  function dist(a, b) {
    let row = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
  }
  const matches = (name, q) => {
    const words = norm(name).split(' '), short = words.filter((w) => !['OF', 'THE', 'AND', 'FOR'].includes(w)).map((w) => w[0]).join('');
    return norm(q).split(' ').every((w) => short.startsWith(w) || words.some((x) => x.includes(w) || (w.length > 3 && dist(w, x.slice(0, w.length + 1)) <= (w.length > 6 ? 2 : 1))));
  };
  const names = () => [...new Set([...tx, ...emails].map((x) => x.institution).concat(debts.map((d) => d.pe)).map((s) => s.trim()))].sort();
  // email zote za taasisi moja (jina kamili tu, ili taasisi mbili zisichanganywe)
  function contacts(list) {
    const want = new Set(list.map(norm)), m = new Map();
    const add = (email, name, date, manual) => { if (!email) return; const c = m.get(email) || { email, name, uses: 0, last: '', manual: null }; if (date !== null) { c.uses++; if ((date || '') > c.last) c.last = date; } if (manual) c.manual = manual; m.set(email, c); };
    emails.filter((e) => want.has(norm(e.institution))).forEach((e) => add(e.email.toLowerCase(), e.name, null, e));
    tx.filter((t) => want.has(norm(t.institution))).forEach((t) => add(t.email, t.requester, t.tx_date));
    return [...m.values()].sort((a, b) => !!b.manual - !!a.manual || b.uses - a.uses);
  }
  const table = (node, head, body) => node.replaceChildren(...[head, ...body].map((cells, n) => { const tr = el('tr'); cells.forEach((c) => tr.append(el(n ? 'td' : 'th', c))); return tr; }));

  function open(name) {
    const box = $('inst'); box.replaceChildren(el('h3', name));
    contacts([name]).forEach((c) => {
      const p = el('p', `${c.email} · ${c.name || '-'} · ${c.uses} transaction(s) ${c.last}`);
      if (c.manual) p.append(' ', btn('Remove', async () => { await C.api(`institution_emails?id=eq.${c.manual.id}`, { method: 'DELETE' }); await load(); open(name); }));
      box.append(p);
    });
    if (!contacts([name]).length) box.append(el('p', 'No email found. Add one below, or collect emails from the GIMIS page.'));
    const n = el('input'), m = el('input'); n.placeholder = 'Officer name'; m.placeholder = 'Email address'; m.type = 'email';
    box.append(n, m, btn('Add email', async () => {
      if (!m.value.trim() || !m.checkValidity()) return say('Enter a valid email.');
      await C.api('institution_emails', { method: 'POST', body: { depot_id: depot, institution: name, name: n.value.trim(), email: m.value.trim().toLowerCase(), by_name: who.name } });
      await load(); open(name);
    }));
    const t = el('table'), wrap = el('div'); wrap.className = 'wide'; wrap.append(t); box.append(wrap);
    table(t, ['Date', 'Token', 'Vehicle', 'Product', 'Litres', 'Price', 'Amount', 'Email', 'State'], tx.filter((x) => norm(x.institution) === norm(name))
      .map((x) => [x.tx_date || '-', x.token, x.mv_no, x.product, x.litres, money(x.price), money(x.litres * x.price), x.email, x.state]));
  }
  function search() {
    const q = $('q').value.trim();
    $('found').replaceChildren(...(q.length < 2 ? [] : names().filter((n) => matches(n, q)).slice(0, 20).map((n) => btn(n, () => open(n)))));
  }

  function fill(t, d) {
    const v = { institution: d.pe, driver: d.driver_name, vehicle: d.mv_no, date: d.debt_date, litres: d.qty, price: money(d.price), total: money(d.total), paid: money(d.paid), balance: money(d.total - d.paid), reference: d.token_ref };
    return t.replace(/\{(\w+)\}/g, (all, k) => (k in v ? v[k] : all));
  }
  function reminders() {
    const owing = debts.filter((d) => d.status === 'approved' && d.total - d.paid > 0 && (!$('dueOnly').checked || due(d))
      && norm(d.pe).includes(norm($('who').value)));
    $('debtors').replaceChildren(...(owing.length ? owing : []).map((d) => {
      const box = el('details'), to = el('select'), view = el('pre'), link = tx.find((t) => t.token === d.token_ref.trim());
      box.append(el('summary', `${d.pe} · ${money(d.total - d.paid)} · ${d.mv_no}${due(d) ? ' · DUE NOW' : plan.paused.includes(d.id) ? ' · paused' : ''}`));
      // the token links the typed name to the GIMIS institution
      contacts([d.pe, ...(link ? [link.institution] : [])]).forEach((c) => to.add(new Option(c.email, c.email)));
      if (d.driver_email) to.add(new Option(d.driver_email + ' (driver)', d.driver_email));
      const tel = phone(d.driver_phone);
      box.ontoggle = () => { view.textContent = fill($('subject').value, d) + '\n\n' + fill($('template').value, d); };
      box.append(view);
      if (!to.length) box.append(el('p', 'No email. Add one with the search above, or use SMS / WhatsApp.'));
      const record = async (how) => {
        const byPhone = how === 'sms' || how === 'whatsapp';
        // the balance is read again, so a paid debt is never chased
        const [now] = await C.api(`debts?select=total,paid&id=eq.${d.id}`);
        if (!now || now.total - now.paid !== d.total - d.paid) { await load(); return say('The balance has changed. Check the new message.'); }
        const email = byPhone ? tel : to.value, subject = fill($('subject').value, d), body = fill($('template').value, d);
        const last = log.find((m) => m.debt_id === d.id && m.status !== 'failed' && m.channel === how && Date.now() - Date.parse(m.at) < 3 * 864e5);
        if (last && box.dataset.again !== how) { box.dataset.again = how; return say('A reminder was made in the last 3 days. Press again to send another.'); }
        const e = encodeURIComponent;
        if (how === 'gmail') window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${e(email)}&su=${e(subject)}&body=${e(body)}`, '_blank');
        else if (how === 'app') location.href = `mailto:${e(email)}?subject=${e(subject)}&body=${e(body)}`;
        else if (how === 'whatsapp') window.open(`https://wa.me/${email}?text=${e(body)}`, '_blank');
        else if (how === 'sms') location.href = `sms:+${email}?body=${e(body)}`;
        else await navigator.clipboard.writeText(`To: ${email}\nSubject: ${subject}\n\n${body}`);
        await C.api('debt_messages', { method: 'POST', body: { debt_id: d.id, depot_id: depot, institution: d.pe, email, subject, body, amount: d.total - d.paid, status: 'pending', channel: how, by_name: who.name } });
        await load(); say('Saved as Pending. After sending, mark it Sent in the history.');
      };
      if (R.can(who, 'remind')) {
        if (to.length) box.append(to, btn('Open in Gmail', () => record('gmail')), btn('Open in mail app', () => record('app')), btn('Copy message', () => record('copy')));
        if (tel.length >= 12) box.append(el('p', 'Driver: +' + tel), btn('WhatsApp', () => record('whatsapp')), btn('SMS', () => record('sms')));
        box.append(btn(plan.paused.includes(d.id) ? 'Resume reminders' : 'Pause reminders', () => { plan.paused = plan.paused.includes(d.id) ? plan.paused.filter((x) => x !== d.id) : [...plan.paused, d.id]; return savePlan(); }));
      }
      else box.append(el('p', 'Only the Accountant sends reminders.'));
      return box;
    }));
    if (!owing.length) $('debtors').append(el('p', 'No approved debts with a balance.'));
  }
  function history() {
    table($('log'), ['Date and time', 'Institution', 'Sent to', 'Amount', 'By', 'Status'], log.map((m) => [new Date(m.at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam' }), m.institution, `${m.channel}: ${m.email}`, money(m.amount), m.by_name, m.status]));
    log.forEach((m, i) => {
      if (m.status !== 'pending' || !R.can(who, 'remind')) return;
      const cell = $('log').rows[i + 1].cells[5];
      [['sent', 'Mark sent'], ['failed', 'Mark failed']].forEach(([status, t]) => cell.append(' ', btn(t, async () => { await C.api(`debt_messages?id=eq.${m.id}`, { method: 'PATCH', body: { status } }); await load(); })));
    });
  }
  async function all(path) {
    const out = [];
    for (let at = 0; ; at += 1000) { const p = await C.api(`${path}&depot_id=eq.${depot}&limit=1000&offset=${at}`); out.push(...p); if (p.length < 1000) return out; }
  }
  async function load() {
    [tx, emails, debts, log] = await Promise.all([all('gimis_tx?select=*&order=tx_date.desc,token'), all('institution_emails?select=*&order=id'), all('debts?select=*&order=debt_no'), all('debt_messages?select=*&order=at.desc')]);
    const s = await C.api(`reminder_settings?select=data&depot_id=eq.${depot}`);
    if (s[0]) plan = Object.assign(plan, s[0].data);
    ['first', 'every', 'max'].forEach((k) => { $(k).value = plan[k]; $(k).disabled = !R.can(who, 'remind'); });
    search(); reminders(); history();
  }
  $('subject').value = 'Fuel debt reminder: {reference}';
  $('template').value = DEFAULT;
  $('tags').textContent = 'Fields: {institution} {driver} {vehicle} {date} {litres} {price} {total} {paid} {balance} {reference}';
  $('q').oninput = search;
  $('who').oninput = $('dueOnly').onchange = reminders;
  ['first', 'every', 'max'].forEach((k) => { $(k).onchange = () => { plan[k] = Math.max(1, Math.round(Number($(k).value)) || 1); savePlan().catch((e) => say(e.message)); }; });
  $('template').onchange = $('subject').onchange = reminders;
  (async () => {
    try {
      who = await R.get(); if (!who) return say('Open Record Management and choose your name and role first.');
      if (!await C.me()) await C.refreshMe();
      depot = await C.depotId(); if (!depot) return say('Choose your depot in Record Management first.');
      await load(); say(`${who.name} · ${R.ROLES[who.role].label}`);
    } catch (e) { say(/gimis_tx|institution_emails|debt_messages|reminder_settings|channel/.test(e.message) ? 'Run supabase/contacts.sql, then failures.sql.' : e.message); }
  })();
})();
