// search.js - search.html#archive: Approved Daily Reports (hatua 11); search.html: Global Search (hatua 12).
(() => {
  const C = window.__gpsaCloud, R = window.__gpsaRoles, X = window.__gpsaExport;
  const $ = (id) => document.getElementById(id), form = $('filters');
  const archive = location.hash === '#archive';
  const STATUS = { draft: 'Draft', submitted: 'Submitted', returned: 'Returned for Correction', supplier_approved: 'Approved by Supplier', approved: 'Approved by Manager' };
  const SIZE = 50;
  let depot, data = [], found = [], page = 0;
  const say = (t) => { $('msg').textContent = t; $('msg').hidden = !t; };
  const el = (tag, text) => { const n = document.createElement(tag); if (text != null) n.textContent = text; return n; };
  const button = (label, fn) => { const b = el('button', label); b.type = 'button'; b.onclick = fn; return b; };
  const sum = (list) => list.reduce((s, x) => s + Math.round(x.qty * 1000), 0) / 1000;
  const norm = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function all(path) {
    const out = [];
    for (let off = 0; ; off += 1000) { const rows = await C.api(`${path}&limit=1000&offset=${off}`); out.push(...rows); if (rows.length < 1000) return out; }
  }
  // how alike two words are, 0 to 1 (edit distance)
  function like(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return 1 - prev[b.length] / Math.max(a.length, b.length, 1);
  }
  const best = (q, x) => Math.max(0, ...[x.pe, x.driver_name, x.mv_no, x.token, x.driver_phone].flatMap((v) => [v, ...String(v).split(/\s+/)]).map((v) => like(q, norm(v))));

  const reportOf = (x) => (archive ? x : x.daily_reports);
  function filter() {
    const v = (k) => form.elements[k].value.trim();
    const q = norm(v('q'));
    let list = data.filter((x) => {
      const r = reportOf(x), items = archive ? x.report_entries : [x];
      return (!v('from') || r.report_date >= v('from')) && (!v('to') || r.report_date <= v('to')) &&
        (!v('region') || norm(r.region).includes(norm(v('region')))) && (!v('pump') || norm(r.pump_no) === norm(v('pump'))) &&
        (!v('status') || r.status === v('status')) &&
        items.some((e) => norm(e.pe).includes(norm(v('pe'))) && norm(e.mv_no).includes(norm(v('mv'))));
    });
    let note = '';
    if (!archive && q) {
      // numbers of serial and S/N match exactly, everything else in part
      const exact = list.filter((x) => [x.pe, x.driver_name, x.driver_phone, x.mv_no, x.token, x.id].some((s) => norm(s).includes(q)) || String(x.sn) === q || String(x.daily_reports.serial_no) === q);
      if (exact.length) list = exact;
      else {
        list = list.map((x) => Object.assign({}, x, { score: best(q, x) })).filter((x) => x.score >= 0.65).sort((a, b) => b.score - a.score).slice(0, SIZE);
        note = 'No exact match. Similar records (check before you use them): ';
      }
    }
    found = list; page = 0; draw(note);
  }
  function draw(note = '') {
    const heads = archive ? ['Serial', 'Date', 'Region', 'Pump', 'Customers', 'Total litres', ''] : ['Serial', 'S/N', 'Date', 'PE', 'Driver', 'Phone', 'MV No.', 'Token', 'QTY', 'Region', 'Pump', 'Status', ''];
    const tr = el('tr'); tr.append(...heads.map((h) => el('th', h))); $('th').replaceChildren(tr);
    $('rows').replaceChildren(...found.slice(page * SIZE, (page + 1) * SIZE).map((x) => {
      const r = reportOf(x), row = el('tr');
      const cells = archive ? [r.serial_no, r.report_date, r.region, r.pump_no, x.report_entries.length, sum(x.report_entries)]
        : [r.serial_no, x.sn, r.report_date, x.pe, x.driver_name, x.driver_phone, x.mv_no, x.token, x.qty, r.region, r.pump_no, STATUS[r.status] + (x.score ? ` (${Math.round(x.score * 100)}% match)` : '')];
      row.append(...cells.map((c) => el('td', c)));
      const td = el('td'); td.append(button('View', () => view(r.id, archive ? null : x.id).catch((e) => say(e.message)))); row.append(td);
      return row;
    }));
    const items = archive ? found.flatMap((x) => x.report_entries) : found;
    $('summary').textContent = `${note}${found.length} ${archive ? 'report(s)' : 'record(s)'}, ${items.length} customer(s), ${sum(items)} litres.` + (found.length > SIZE ? ` Page ${page + 1} of ${Math.ceil(found.length / SIZE)}.` : '');
    $('prev').hidden = page === 0; $('next').hidden = (page + 1) * SIZE >= found.length;
  }
  async function view(id, entry) {
    say('');
    const [r] = await C.api(`daily_reports?select=*&id=eq.${id}`);
    const rows = await C.api(`report_entries?select=*&report_id=eq.${id}&order=sn`);
    const log = await C.api(`record_history?select=data,at&report_id=eq.${id}&kind=eq.daily_reports&order=id`);
    const box = $('view'), table = el('table'), wrap = el('div'), history = el('ul');
    wrap.className = 'scroll'; wrap.append(table);
    const line = (cells, tag = 'td') => { const tr = el('tr'); tr.append(...cells.map((c) => el(tag, c))); table.append(tr); return tr; };
    line(['S/N', 'PE', 'MV No.', 'Token', 'QTY', 'Driver', 'Phone', 'Signature'], 'th');
    rows.forEach((x, i) => {
      const tr = line([i + 1, x.pe, x.mv_no, x.token, x.qty, x.driver_name, x.driver_phone]), td = el('td'), img = el('img');
      if (x.signature) { img.src = x.signature; img.alt = 'Signature'; img.className = 'sig'; td.append(img); }
      tr.append(td); if (x.id === entry) tr.style.background = '#fef3c7';
    });
    line(['', '', '', 'TOTAL', sum(rows)], 'th');
    history.append(...log.filter((h, i) => !i || h.data.status !== log[i - 1].data.status).map((h) => el('li', `${new Date(h.at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam' })}: ${STATUS[h.data.status]} by ${h.data.by_name}`)));
    box.replaceChildren(el('h2', `Serial No. ${r.serial_no}: ${STATUS[r.status]}`),
      el('p', `${r.report_date} · ${r.region} · Pump ${r.pump_no} · Tank ${r.tank_no || '—'}`),
      el('p', `Meter ${r.opening_meter ?? '—'} to ${r.closing_meter ?? '—'} · Balance ${r.opening_balance ?? '—'} to ${r.closing_balance ?? '—'} · GIMIS ${r.gimis_balance ?? '—'} · Receipts ${r.receipts ?? '—'}`),
      wrap, el('p', `Prepared by: ${r.prepared_by_name || '—'}. Checked by: ${r.checked_by_name || '—'}.`), el('h3', 'History'), history,
      button('Download PDF', () => X.pdf(r, rows, sum(rows), STATUS[r.status]).catch((e) => say(e.message))),
      button('Close', () => { box.hidden = true; form.hidden = $('results').hidden = false; }));
    form.hidden = $('results').hidden = true; box.hidden = false; box.scrollIntoView();
  }

  form.onsubmit = (e) => { e.preventDefault(); filter(); };
  form.onreset = () => setTimeout(filter);
  let wait; form.elements.q.oninput = () => { clearTimeout(wait); wait = setTimeout(filter, 250); };
  $('prev').onclick = () => { page--; draw(); };
  $('next').onclick = () => { page++; draw(); };
  $('excel').onclick = () => {
    filter();
    const head = ['Serial', 'S/N', 'Date', 'Region', 'Pump', 'PE', 'Driver', 'Phone', 'MV No.', 'Token', 'QTY', 'Status'];
    const rows = found.flatMap((x) => {
      const r = reportOf(x);
      // an archive row holds a whole report; only the customers that pass PE and vehicle go out
      const list = archive ? x.report_entries.filter((e) => norm(e.pe).includes(norm(form.elements.pe.value)) && norm(e.mv_no).includes(norm(form.elements.mv.value))) : [x];
      return list.map((e) => [r.serial_no, e.sn, r.report_date, r.region, r.pump_no, e.pe, e.driver_name, e.driver_phone, e.mv_no, e.token, Number(e.qty), STATUS[r.status]]);
    });
    if (!rows.length) return say('Nothing to download.');
    X.excel(archive ? 'gpsa-approved-reports.xlsx' : 'gpsa-search.xlsx', [head, ...rows]);
  };
  window.onhashchange = () => location.reload();

  (async () => {
    try {
      $('title').textContent = archive ? 'Approved Daily Reports' : 'Global Search';
      $('qBox').hidden = $('statusBox').hidden = archive;
      Object.entries(STATUS).forEach(([k, v]) => form.elements.status.add(new Option(v, k)));
      if (!await R.get()) return say('Set your name and role in Record Management first.');
      await C.refreshMe(); depot = await C.depotId();
      if (!depot) return say('Choose your depot in Record Management first.');
      const ENTRY = 'id,sn,pe,mv_no,token,qty,driver_name,driver_phone';
      data = await all(archive ? `daily_reports?select=id,serial_no,report_date,region,pump_no,status,report_entries(${ENTRY})&depot_id=eq.${depot}&status=eq.approved&order=report_date.desc,id`
        : `report_entries?select=${ENTRY},daily_reports!inner(id,serial_no,report_date,region,pump_no,status,depot_id)&daily_reports.depot_id=eq.${depot}&order=created_at.desc,id`);
      say(''); form.hidden = $('results').hidden = false; filter();
    } catch (e) { say(e.status === 0 ? 'Search needs internet.' : e.message); }
  })();
})();
