// failures.js - Hatua 18: token zilizoshindwa ku-issue, hadi Resolved.
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles, X = window.__gpsaExport;
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('msg').textContent = t; };
  const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
  const btn = (t, fn) => { const b = el('button', t); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { say(e.message); } b.disabled = false; }; return b; };
  const S = { new: 'New Failure', pending_review: 'Pending Review', notified: 'Notification Sent', awaiting: 'Awaiting Replacement Token', replacement_received: 'Replacement Token Received', reprocessing: 'Reprocessing', issued: 'Successfully Issued', resolved: 'Resolved', escalated: 'Escalated' };
  const TEMPLATES = {
    'Default (English)': ['Notification of Failed Fuel Token Issuance', 'Dear {institution},\n\nThe fuel token submitted by your institution has failed the issuance process.\nToken Number: {token}\nVehicle: {vehicle}\nDate: {date}\nReason: {reason}\n\nKindly review it and provide a valid replacement token.\n\nGovernment Procurement Services Agency (GPSA)'],
    'Default (Kiswahili)': ['Taarifa ya token iliyoshindikana', 'Ndugu {institution},\n\nToken ya mafuta iliyowasilishwa na taasisi yenu imeshindikana kutolewa.\nNamba ya token: {token}\nGari: {vehicle}\nTarehe: {date}\nSababu: {reason}\n\nTafadhali ihakikini na mlete token nyingine sahihi.\n\nWakala wa Huduma za Ununuzi Serikalini (GPSA)']
  };
  let who, depot, rows = [], tx = [], emails = [];
  const day = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Dar_es_Salaam' });
  const norm = (s) => String(s || '').trim().toUpperCase();

  async function all(path) {
    const out = [];
    for (let at = 0; ; at += 1000) { const p = await C.api(`${path}&depot_id=eq.${depot}&limit=1000&offset=${at}`); out.push(...p); if (p.length < 1000) return out; }
  }
  const patch = (f, body) => C.api(`token_failures?depot_id=eq.${depot}&token=eq.${encodeURIComponent(f.token)}`, { method: 'PATCH', body: Object.assign({ by_name: who.name }, body) });

  // bring in new failures from the token list, and close the ones GIMIS has since issued
  async function sync() {
    const tokens = await all('tokens?select=token,chassis,status,data,deleted_at&order=added_at');
    const known = new Map((await all('token_failures?select=*&order=token')).map((f) => [f.token, f]));
    const issued = new Set(tokens.filter((t) => t.status === 'issued').map((t) => t.token));
    const fresh = new Map();
    tokens.forEach((t) => {
      const d = t.data || {};
      if (t.deleted_at || known.has(t.token) || issued.has(t.token) || !(t.status === 'failed' || (t.status === 'pending' && d.error))) return;
      const g = tx.find((x) => x.token === t.token);
      fresh.set(t.token, { depot_id: depot, token: t.token, mv_no: t.chassis, reason: String(d.error || d.reason || 'Failed issuance'), institution: g ? g.institution : '' });
    });
    if (fresh.size) await C.api('token_failures?on_conflict=depot_id,token', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: [...fresh.values()] });
    for (const f of known.values()) {
      if (f.status !== 'resolved' && (issued.has(f.token) || (f.replacement && issued.has(f.replacement)))) await patch(f, { status: 'resolved' });
    }
    rows = await all('token_failures?select=*&order=failed_at.desc,token');
  }
  const filtered = () => {
    const q = $('q').value.trim().toLowerCase();
    return rows.filter((f) => (!$('st').value || f.status === $('st').value) && (!q || [f.institution, f.region, f.token, f.replacement, f.mv_no, f.email, day(f.failed_at)].join(' ').toLowerCase().includes(q)));
  };
  const fill = (t, f) => { const v = { institution: f.institution || 'Sir/Madam', token: f.token, vehicle: f.mv_no, date: day(f.failed_at), reason: f.reason }; return t.replace(/\{(\w+)\}/g, (a, k) => (k in v ? v[k] : a)); };

  function card(f) {
    const box = el('details');
    box.append(el('summary', `${f.token} · ${f.mv_no} · ${f.institution || 'institution not set'} · ${S[f.status]}`), el('p', `${day(f.failed_at)} · ${f.reason}`));
    const field = (label, value) => { const l = el('label', label), i = el('input'); i.value = value; l.append(i); box.append(l); return i; };
    const inst = field('Institution', f.institution), region = field('Region', f.region), rep = field('Replacement token', f.replacement), note = field('Note', f.note);
    inst.setAttribute('list', 'insts');
    const st = el('select'); Object.entries(S).forEach(([k, v]) => st.add(new Option(v, k))); st.value = f.status;
    box.append(st, btn('Save', async () => {
      let status = st.value;
      if (rep.value.trim() && rep.value.trim() !== f.replacement && status === f.status) status = 'replacement_received';
      await patch(f, { institution: inst.value.trim(), region: region.value.trim(), replacement: rep.value.trim(), note: note.value.trim(), status });
      await load();
    }));
    const to = el('select');
    [...new Set([...emails, ...tx].filter((x) => f.institution && norm(x.institution) === norm(f.institution) && x.email).map((x) => x.email.toLowerCase()))].forEach((m) => to.add(new Option(m, m)));
    if (!to.length) { box.append(el('p', 'No email for this institution. Choose the institution and Save, or add an email in Message Center.')); }
    else {
      const view = el('pre'); view.style.whiteSpace = 'pre-wrap';
      const show = () => { view.textContent = `To: ${to.value}\n${fill($('subject').value, f)}\n\n${fill($('body').value, f)}`; };
      box.ontoggle = show; to.onchange = show;
      box.append(el('p', 'Email'), to, view, btn('Open in Gmail', async () => {
        show(); const e = encodeURIComponent;
        window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${e(to.value)}&su=${e(fill($('subject').value, f))}&body=${e(fill($('body').value, f))}`, '_blank');
        say('Send it in Gmail, then press Mark notification sent.');
      }), btn('Mark notification sent', async () => { await patch(f, { status: 'notified', email: to.value }); await load(); }));
    }
    box.append(btn('History', async () => {
      const h = await C.api(`failure_log?depot_id=eq.${depot}&token=eq.${encodeURIComponent(f.token)}&order=id`);
      const list = el('ul'); h.forEach((x) => list.append(el('li', `${new Date(x.at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam' })} · ${S[x.data.status]} · ${x.data.by_name || 'system'} ${x.data.note || ''}`))); box.append(list);
    }));
    return box;
  }
  function draw() {
    const count = (...k) => rows.filter((f) => k.includes(f.status)).length;
    $('cards').replaceChildren(...[['Total failed', rows.length], ['New', count('new')], ['Pending notification', count('new', 'pending_review')], ['Notification sent', rows.filter((f) => f.email).length], ['Awaiting replacement', count('awaiting')], ['Escalated', count('escalated')], ['Resolved', count('resolved')]]
      .map(([t, n]) => { const c = el('div', t + ': '); c.append(el('b', n)); return c; }));
    $('list').replaceChildren(...filtered().map(card));
  }
  async function loadTemplates() {
    const saved = await all('message_templates?select=name,subject,body&order=name');
    saved.forEach((t) => { TEMPLATES[t.name] = [t.subject, t.body]; });
    $('tpl').replaceChildren(...Object.keys(TEMPLATES).map((n) => new Option(n, n)));
  }
  const pick = () => { [$('subject').value, $('body').value] = TEMPLATES[$('tpl').value]; draw(); };
  async function load() {
    [tx, emails] = await Promise.all([all('gimis_tx?select=token,institution,email&order=token'), all('institution_emails?select=institution,email&order=id')]);
    await sync();
    $('insts').replaceChildren(...[...new Set([...tx, ...emails].map((x) => x.institution))].sort().map((n) => new Option(n, n)));
    draw(); say(`${who.name} · ${R.ROLES[who.role].label}`);
  }
  $('st').add(new Option('All statuses', '')); Object.entries(S).forEach(([k, v]) => $('st').add(new Option(v, k)));
  $('q').oninput = $('st').onchange = draw;
  $('tpl').onchange = pick;
  $('saveTpl').onclick = async () => {
    const name = $('tname').value.trim(); if (!name || /^Default/.test(name)) return say('Give the template its own name.');
    try {
      await C.api('message_templates?on_conflict=depot_id,name', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: { depot_id: depot, name, subject: $('subject').value, body: $('body').value } });
      await loadTemplates(); $('tpl').value = name; say('Template saved.');
    } catch (e) { say(e.message); }
  };
  $('xls').onclick = () => X.excel('gpsa-failed-tokens.xlsx', [['Date', 'Token', 'Vehicle', 'Institution', 'Region', 'Reason', 'Status', 'Replacement', 'Email', 'Note'],
    ...filtered().map((f) => [day(f.failed_at), f.token, f.mv_no, f.institution, f.region, f.reason, S[f.status], f.replacement, f.email, f.note])]);
  (async () => {
    try {
      who = await R.get(); if (!who) return say('Open Record Management and choose your name and role first.');
      if (!await C.me()) await C.refreshMe();
      depot = await C.depotId(); if (!depot) return say('Choose your depot in Record Management first.');
      await loadTemplates(); [$('subject').value, $('body').value] = TEMPLATES[$('tpl').value]; await load();
    } catch (e) { say(/token_failures|message_templates|gimis_tx|failure_log/.test(e.message) ? 'Run supabase/contacts.sql, then failures.sql.' : e.message); }
  })();
})();
