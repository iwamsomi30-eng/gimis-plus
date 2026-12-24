// team.js - History (who did what, when) and, for the top admin, users / roles / depots.
(() => {
  if (window.__gpsaTeam) return;
  const C = window.__gpsaCloud;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;z-index:2147483647;font-family:Arial,sans-serif';
  document.documentElement.appendChild(host);
  const R = host.attachShadow({mode: 'closed'});
  R.innerHTML = `<style>*{box-sizing:border-box}[hidden]{display:none!important}
    #m{position:fixed;inset:0;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:12px}
    .c{background:#fff;color:#1f2937;border-radius:12px;width:min(1000px,100%);max-height:92vh;display:flex;flex-direction:column;padding:16px}
    .h{display:flex;gap:8px;align-items:center;flex-wrap:wrap} h2{margin:0;font-size:19px;margin-right:auto}
    button{padding:7px 12px;border:0;border-radius:6px;background:#16a34a;color:#fff;cursor:pointer}.g{background:#6b7280}
    input,select{padding:6px;border:1px solid #9ca3af;border-radius:6px;font-size:14px}
    #b{overflow:auto;margin-top:10px} table{width:100%;border-collapse:collapse;font-size:14px}
    td,th{border-bottom:1px solid #eee;padding:5px 6px;text-align:left} th{position:sticky;top:0;background:#f3f4f6}
    #er{color:#b91c1c;margin-top:6px}</style>
    <div id="m" hidden><div class="c"><div class="h"><h2 id="t"></h2><span id="x" class="h"></span><button class="g" id="no">Close</button></div><div id="er"></div><div id="b"></div></div></div>`;
  const $ = (id) => R.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const when = (s) => new Date(s).toLocaleString('en-GB', {day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false});
  const show = (title) => { $('t').textContent = title; $('x').innerHTML = ''; $('b').innerHTML = 'Loading…'; $('er').textContent = ''; document.documentElement.appendChild(host); $('m').hidden = false; };
  const close = () => { $('m').hidden = true; $('b').innerHTML = ''; };
  const guard = async (fn) => { try { $('er').textContent = ''; await fn(); } catch (e) { $('er').textContent = e.message; } };
  $('no').onclick = close;

  async function history() {
    show('History');
    await guard(async () => {
      const depot = await C.depotId();
      const rows = depot ? await C.api(`history?select=token,chassis,action,by_name,by_email,at&depot_id=eq.${depot}&order=id.desc&limit=1000`) : [];
      $('x').innerHTML = '<input id="f" placeholder="Search token, name, email, date…">';
      const draw = () => {
        const f = $('f').value.trim().toLowerCase();
        const list = rows.filter((r) => !f || [r.token, r.chassis, r.action, r.by_name, r.by_email, when(r.at)].join(' ').toLowerCase().includes(f));
        $('b').innerHTML = '<table><tr><th>Date and time</th><th>Name</th><th>Email</th><th>Action</th><th>Token</th><th>Chassis</th></tr>' +
          list.map((r) => `<tr><td>${esc(when(r.at))}</td><td>${esc(r.by_name)}</td><td>${esc(r.by_email)}</td><td>${esc(r.action)}</td><td>${esc(r.token)}</td><td>${esc(r.chassis)}</td></tr>`).join('') + '</table>';
      };
      $('f').oninput = draw; draw();
    });
  }

  async function users() {
    show('Users, roles and depots');
    await guard(async () => {
      const [depots, list] = await Promise.all([C.depots(), C.api('profiles?select=id,email,full_name,role,depot_id,active&order=created_at.desc')]);
      $('x').innerHTML = '<input id="nd" placeholder="New depot, e.g. GPSA Morogoro"><button id="ad">Add depot</button>';
      $('ad').onclick = () => guard(async () => { const name = $('nd').value.trim(); if (!name) return; await C.api('depots', {method: 'POST', body: {name}}); await users(); window.dispatchEvent(new Event('gpsa-depots')); });
      const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
      $('b').innerHTML = '<table><tr><th>Name</th><th>Email</th><th>Depot</th><th>Role</th><th>Active</th><th></th></tr>' + list.map((u) => u.role === 'superadmin'
        ? `<tr><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td>All depots</td><td>TOP ADMIN</td><td>yes</td><td></td></tr>`
        : `<tr data-u="${u.id}"><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td><select class="d">${opt('', '— not assigned —', u.depot_id || '')}${depots.map((d) => opt(d.id, d.name, u.depot_id)).join('')}</select></td>` +
          `<td><select class="r">${opt('user', 'user', u.role)}${opt('admin', 'admin', u.role)}</select></td><td><input type="checkbox" class="a" ${u.active ? 'checked' : ''}></td><td><button class="sv">Save</button></td></tr>`).join('') + '</table>';
      $('b').querySelectorAll('.sv').forEach((btn) => { btn.onclick = () => guard(async () => {
        const tr = btn.closest('tr'), q = (s) => tr.querySelector(s);
        await C.rpc('set_user', {p_user: tr.dataset.u, p_role: q('.r').value, p_depot: q('.d').value || null, p_active: q('.a').checked});
        btn.textContent = 'Saved ✓'; setTimeout(() => { btn.textContent = 'Save'; }, 1500);
      }); });
    });
  }
  window.__gpsaTeam = {history, users, close};
})();
