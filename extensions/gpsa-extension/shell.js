// shell.js - muonekano mpya (sidebar, header, banner). Hau badilishi logic ya kurasa.
(() => {
  const page = location.pathname.split('/').pop(), arch = location.hash === '#archive';
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  const link = (href, c, ...kids) => { const a = el('a', c); a.href = href; a.append(...kids); return a; };
  const MENU = [['records.html', '🏠', 'Main Dashboard'], ['daily.html', '⛽', 'Daily Fuel Records'], ['debts.html', '🪙', 'Debt Management'],
    ['messages.html', '✉️', 'Message Center'], ['search.html', '🔍', 'Global Search'], ['search.html#archive', '✅', 'Approved Reports'],
    ['failures.html', '⚠️', 'Failed Tokens'], ['staff.html', '⚙️', 'Administration'], ['home.html', '↩️', 'Home']];
  const HEAD = {
    'records.html': ['🏠', 'Welcome to Record Management', 'Efficient Records, Better Service'],
    'debts.html': ['🪙', 'Debt Management', 'Track and manage outstanding debts'],
    'failures.html': ['⚠️', 'Failed Token Management', 'View and manage failed tokens'],
    'messages.html': ['✉️', 'Message Center', 'View, manage and send official messages'],
    'search.html': arch ? ['✅', 'Approved Daily Reports', 'View approved daily reports'] : ['🔍', 'Global Search Engine', 'Search and find any report, record or transaction']
  }[page];
  const crest = el('img'); crest.src = 'crest.png'; crest.alt = 'Nembo ya Taifa';
  const side = el('aside', 'side'), menu = el('div', 'menu'), user = el('div', 'user', '');
  MENU.forEach(([h, i, t]) => menu.append(link(h, h === page + (arch ? '#archive' : '') ? 'on' : '', el('i', '', i), t)));
  side.append(link('records.html', 'brand', crest, el('b', '', 'GPSA'), el('strong', '', 'GIMIS CHAMS'), el('em', '', 'RECORD MANAGEMENT')), menu, user);
  const top = el('header', 'top'), name = el('div');
  name.append(el('b', '', 'GPSA – GIMIS CHAMS'), el('span', '', 'Record Management System'));
  top.append(name, el('time', '', new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Dar_es_Salaam' })));
  const banner = el('div', 'banner'), words = el('div');
  words.append(el('h1', '', HEAD[1]), el('p', '', HEAD[2])); banner.append(el('i', '', HEAD[0]), words);
  const main = document.querySelector('main'), h1 = main.querySelector('h1');
  if (h1) h1.hidden = true; // search.js bado inaandika kwenye #title
  main.prepend(banner);
  document.body.prepend(side, top);
  main.after(el('footer', 'foot', 'Together for Efficient Public Service'));
  document.body.classList.add('shell', page.replace('.html', ''));

  const R = window.__gpsaRoles, C = window.__gpsaCloud;
  (async () => {
    const w = await R.get();
    if (w) user.append(el('b', '', w.name), el('span', '', (R.ROLES[w.role] || {}).label || ''));
    if (page !== 'records.html') return;
    // Quick Overview: hesabu halisi kutoka database
    const box = document.getElementById('quick');
    if (!w || !box) return;
    const depot = await C.depotId();
    for (const [table, label] of [['daily_reports', 'Daily Reports'], ['debts', 'Debts'], ['token_failures', 'Failed Tokens'], ['debt_messages', 'Messages']]) {
      const cell = el('div'), num = el('b', '', '…'); cell.append(num, el('span', '', label)); box.append(cell);
      C.api(`${table}?select=depot_id&depot_id=eq.${depot}&limit=1000`).then((r) => { num.textContent = r.length >= 1000 ? '1000+' : r.length; }, () => { num.textContent = '—'; });
    }
  })().catch(() => {});
  if (page === 'search.html') addEventListener('hashchange', () => location.reload());
})();
