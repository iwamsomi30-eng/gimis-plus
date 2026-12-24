// cloud.js - accounts and the shared depot storage (Supabase). The server (supabase/schema.sql) enforces the rules;
// this file only talks to it and keeps a copy of the depot's tokens on the device so the dashboard can draw them.
(() => {
  if (window.__gpsaCloud) return;
  const cfg = window.__gpsaConfig || {};
  const BASE = String(cfg.url || '').replace(/\/+$/, ''), ANON = cfg.anonKey || '';
  const AUTH = 'gpsaAuth', ME = 'gpsaMe', CACHE = 'gpsaQueue', CUR = 'gpsaCursor', OLD = 'gpsaLegacy', DEPOT = 'gpsaDepot', SESSION = 'gpsaSession';
  const get = (k) => new Promise((r) => chrome.storage.local.get(k, (v) => r(v[k])));
  const set = (o) => new Promise((r) => chrome.storage.local.set(o, r));
  const del = (k) => new Promise((r) => chrome.storage.local.remove(k, r));
  // one change to the local copy at a time
  let chain = Promise.resolve();
  const lock = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };

  class Err extends Error { constructor(m, status, code) { super(m); this.status = status; this.code = code; } }
  async function http(path, {method = 'GET', body, token, headers} = {}) {
    let r;
    try {
      r = await fetch(BASE + path, {method, cache: 'no-store', headers: Object.assign({apikey: ANON, 'content-type': 'application/json'}, token ? {authorization: 'Bearer ' + token} : {}, headers || {}), body: body === undefined ? undefined : JSON.stringify(body)});
    } catch (e) { throw new Err('No connection to the server. Check the internet.', 0); }
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) throw new Err((j && (j.message || j.msg || j.error_description || j.error)) || 'Server error ' + r.status, r.status, j && j.code);
    return j;
  }
  const keep = (s) => set({[AUTH]: {access: s.access_token, refresh: s.refresh_token, exp: Date.now() + (s.expires_in || 3600) * 1000, uid: s.user.id}});
  let refreshing = null;
  async function token() {
    let a = await get(AUTH); if (!a) throw new Err('Sign in first.', 401);
    if (a.exp - Date.now() > 60000) return a.access;
    refreshing = refreshing || http('/auth/v1/token?grant_type=refresh_token', {method: 'POST', body: {refresh_token: a.refresh}})
      .then(keep).finally(() => { refreshing = null; });
    try { await refreshing; } catch (e) {
      const now = await get(AUTH);
      if (now && now.refresh !== a.refresh) return now.access;   // another tab refreshed it first
      if (e.status === 400 || e.status === 401) await signOut();
      throw e;
    }
    return (await get(AUTH)).access;
  }
  const api = async (path, o) => http('/rest/v1/' + path, Object.assign({token: await token()}, o));
  const rpc = (name, args) => api('rpc/' + name, {method: 'POST', body: args || {}});

  // The depot being worked on: a user's own depot; the top admin chooses one.
  const depotId = async () => { const me = await get(ME); if (!me) return null; return me.role === 'superadmin' ? (await get(DEPOT)) || me.depot_id || null : me.depot_id; };
  const wipe = () => lock(async () => {
    const mine = ((await get(CACHE)) || []).filter((i) => i.local);   // not on the server yet: never wiped
    if (mine.length) { await set({[CACHE]: mine}); await del(CUR); } else await del([CACHE, CUR]);
  });
  const putLocal = (item) => lock(async () => {
    const q = (await get(CACHE)) || [], n = q.findIndex((i) => i.local && i.token === item.token);
    if (n >= 0) q[n] = item; else if (!item.local) q.push(Object.assign({}, item, {local: true})); else return;
    await set({[CACHE]: q});
  });
  let flushing = null;
  const flushLocal = () => (flushing = flushing || (async () => {
    if (!await depotId()) return false;
    let changed = false;
    for (const i of ((await get(CACHE)) || []).filter((x) => x.local)) {
      const r = await add(i);
      if (r !== 'added' && r !== 'duplicate') continue;   // stays here and is tried again
      await lock(async () => set({[CACHE]: ((await get(CACHE)) || []).filter((x) => !(x.local && x.token === i.token))}));
      changed = true;
    }
    return changed;
  })().finally(() => { flushing = null; }));

  async function refreshMe() {
    const a = await get(AUTH); if (!a) return null;
    const rows = await api('profiles?select=id,email,full_name,role,depot_id,active,depots(name)&id=eq.' + a.uid);
    const me = rows && rows[0]; if (!me || !me.active) { await signOut(); throw new Err('This account has been disabled. Contact the admin.', 403); }
    const old = await get(ME);
    if (old && (old.id !== me.id || old.depot_id !== me.depot_id)) await wipe();   // never show another depot's copy
    if (JSON.stringify(old) !== JSON.stringify(me)) await set({[ME]: me});
    return me;
  }
  // Tokens saved by the old (single-device) version are put aside once, never thrown away
  const keepOld = () => lock(async () => {
    const q = (await get(CACHE)) || [], old = q.filter((i) => !i.id && !i.local); if (!old.length) return;
    await set({[OLD]: ((await get(OLD)) || []).concat(old), [CACHE]: q.filter((i) => i.id || i.local)});
  });
  async function signIn(email, password) {
    const s = await http('/auth/v1/token?grant_type=password', {method: 'POST', body: {email, password}});
    await keepOld(); await wipe(); await del([ME, DEPOT, 'gpsaWho']);
    await keep(s); await refreshMe();
  }
  const signUp = (email, password, fullName) => http('/auth/v1/signup', {method: 'POST', body: {email, password, data: {full_name: fullName}}});
  // Trial mode: a Supabase anonymous account, created silently (no email, no password)
  async function signInGuest() {
    const s = await http('/auth/v1/signup', {method: 'POST', body: {data: {full_name: 'Guest'}}});
    await keepOld(); await wipe(); await del([ME, DEPOT, 'gpsaWho']);
    await keep(s); await refreshMe();
  }
  async function signOut() {
    const a = await get(AUTH);
    await del([SESSION, AUTH, ME, DEPOT, 'gpsaWho']); await wipe();
    if (a) http('/auth/v1/logout?scope=local', {method: 'POST', token: a.access}).catch(() => {});
  }

  // ---- token records: server row <-> the object the dashboard uses ----
  const OWN = ['local', 'id', 'rev', 'dirty', 'token', 'chassis', 'permittedBy', 'status', 'addedAt', 'addedBy', 'addedByEmail', 'updatedByEmail', 'markedBy', 'markedAt', 'updatedAt'];
  const dataOf = (i) => { const d = {}; Object.keys(i).forEach((k) => { if (!OWN.includes(k)) d[k] = i[k]; }); return d; };
  const fromRow = (r) => Object.assign({}, r.data || {}, {id: r.id, rev: r.rev, token: r.token, chassis: r.chassis, permittedBy: r.permitted_by, status: r.status,
    addedAt: Date.parse(r.added_at), addedBy: r.added_by_name || r.added_by_email, addedByEmail: r.added_by_email,
    updatedByEmail: r.updated_by_email, markedBy: r.issued_by_email, markedAt: r.issued_marked_at ? Date.parse(r.issued_marked_at) : null, updatedAt: Date.parse(r.updated_at)});
  // put server rows into the local copy; returns true when something visible changed
  async function merge(rows, depot) {
    return lock(async () => {
      if (depot !== await depotId()) return false;   // signed out or depot switched while waiting
      const q = (await get(CACHE)) || [], at = new Map(q.map((i, n) => [i.id, n])); let changed = false;
      for (const r of rows) {
        const n = at.get(r.id);
        if (r.deleted_at) { if (n != null && q[n]) { q[n] = null; changed = true; } continue; }
        if (n == null) { at.set(r.id, q.push(fromRow(r)) - 1); changed = true; }
        else if (q[n] && (r.rev > q[n].rev) && !q[n].dirty) { q[n] = fromRow(r); changed = true; }
      }
      if (changed) await set({[CACHE]: q.filter(Boolean)});
      return changed;
    });
  }
  const setLocal = (id, fn) => lock(async () => { const q = (await get(CACHE)) || [], n = q.findIndex((i) => i.id === id); if (n >= 0) { q[n] = fn(q[n]); await set({[CACHE]: q.filter(Boolean)}); } });
  const FIELDS = 'id,rev,token,chassis,permitted_by,status,data,added_by_email,added_by_name,added_at,updated_by_email,updated_at,issued_by_email,issued_marked_at,deleted_at';

  // Send one changed record. If a colleague changed it first, theirs wins - except that "issued" is never lost.
  async function push(item) {
    const depot = await depotId();
    let rows = await api(`tokens?id=eq.${item.id}&rev=eq.${item.rev}&deleted_at=is.null&select=${FIELDS}`, {method: 'PATCH', headers: {prefer: 'return=representation'}, body: {status: item.status, data: dataOf(item)}});
    if (!rows.length) {
      const now = (await api(`tokens?id=eq.${item.id}&select=${FIELDS}`))[0];
      if (now && !now.deleted_at && item.status === 'issued' && now.status !== 'issued')
        rows = await api(`tokens?id=eq.${item.id}&rev=eq.${now.rev}&select=${FIELDS}`, {method: 'PATCH', headers: {prefer: 'return=representation'}, body: {status: 'issued', data: dataOf(item)}});
      if (!rows.length) rows = now ? [now] : [];
    }
    if (rows.length) await setLocal(item.id, () => rows[0].deleted_at ? null : fromRow(rows[0]));
  }
  // New record. Result: 'added' | 'duplicate' | an error message
  async function add(item) {
    const depot = await depotId(); if (!depot) return 'No depot selected.';
    try {
      const rows = await api('tokens?select=' + FIELDS, {method: 'POST', headers: {prefer: 'return=representation'},
        body: {depot_id: depot, token: item.token, chassis: item.chassis, permitted_by: item.permittedBy || '', status: item.status || 'pending', data: dataOf(item)}});
      await merge(rows, depot); return 'added';
    } catch (e) { return e.code === '23505' ? 'duplicate' : e.message; }
  }

  // Rows erased from the server (the automatic clean-up of issued tokens) never come back in a sync, so once a minute
  // compare the local copy with what the server still has and drop the rest.
  async function dropErased(depot) {
    const before = ((await get(CACHE)) || []).filter((i) => i.id).map((i) => i.id); if (!before.length) return false;
    const alive = new Set();
    for (let after = null; ; ) {
      const rows = await api(`tokens?select=id&depot_id=eq.${depot}&deleted_at=is.null&order=id.asc&limit=500` + (after ? `&id=gt.${after}` : ''));
      rows.forEach((r) => alive.add(r.id));
      if (rows.length < 500) break;
      after = rows[rows.length - 1].id;
    }
    const gone = new Set(before.filter((id) => !alive.has(id))); if (!gone.size) return false;
    return lock(async () => {
      if (depot !== await depotId()) return false;
      await set({[CACHE]: ((await get(CACHE)) || []).filter((i) => !gone.has(i.id))});
      return true;
    });
  }

  let syncing = null, lastMe = 0, lastSweep = 0;
  async function pull() {
    if (Date.now() - lastMe > 20000) { await refreshMe(); lastMe = Date.now(); }
    const depot = await depotId(); if (!depot) return false;
    for (const i of ((await get(CACHE)) || []).filter((x) => x.dirty)) await push(i);
    const cur = await get(CUR), since = cur && cur.depot === depot ? new Date(cur.at - 30000).toISOString() : null;
    let max = since ? cur.at : 0, changed = await flushLocal();
    for (let off = 0; ; off += 500) {
      const rows = await api(`tokens?select=${FIELDS}&depot_id=eq.${depot}` + (since ? `&updated_at=gt.${encodeURIComponent(since)}` : '&deleted_at=is.null') + `&order=updated_at.asc,id.asc&limit=500&offset=${off}`);
      if (await merge(rows, depot)) changed = true;
      rows.forEach((r) => { max = Math.max(max, Date.parse(r.updated_at)); });
      if (rows.length < 500) break;
    }
    await lock(async () => { if (depot === await depotId()) await set({[CUR]: {depot, at: max}}); });
    if (Date.now() - lastSweep > 60000) { if (await dropErased(depot)) changed = true; lastSweep = Date.now(); }
    return changed;
  }
  const sync = () => (syncing = syncing || pull().finally(() => { syncing = null; }));

  window.__gpsaCloud = {
    configured: !!(BASE && ANON), signIn, signUp, signInGuest, noLogin: !!cfg.noLogin, signOut, refreshMe, sync, add, push, setLocal, putLocal, flushLocal, api, rpc, depotId,
    me: () => get(ME), keepOld,
    remove: async (ids) => { const n = await rpc('delete_tokens', {ids}); await lock(async () => set({[CACHE]: ((await get(CACHE)) || []).filter((i) => !ids.includes(i.id))})); return n; },
    claim: (id) => rpc('claim_token', {p_id: id}), release: (id) => rpc('release_token', {p_id: id}).catch(() => {}),
    depots: () => api('depots?select=id,name&order=name'),
    chooseDepot: async (id) => { await rpc('choose_depot', {p_depot: id}); await wipe(); await refreshMe(); },
    chooseDepotName: async (name) => { await rpc('choose_depot_by_name', {p_name: name}); await wipe(); await refreshMe(); },
    setDepot: async (id) => { await set({[DEPOT]: id}); await wipe(); await sync(); },
    oldTokens: async () => (await get(OLD)) || [],
    oldDone: (left) => set({[OLD + 'Kept']: true, [OLD]: left})
  };
})();
