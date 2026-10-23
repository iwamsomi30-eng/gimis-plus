// background.js — Cloud storage (Firebase) kwa GPSA Token Helper.
// Inaendesha kama service worker ili maombi ya mtandao kwenda Firebase yasizuiwe na
// CSP ya ukurasa wa gimis.gpsa.go.tz. content.js inaongea na faili hii kwa chrome.runtime.sendMessage.
//
// Hifadhi mbili tofauti za data:
//  1) Cloud (hapa): Firestore — akaunti moja ya pamoja ya ofisi, inapatikana kompyuta yoyote.
//  2) External backup: JSON export/import iliyokuwepo tayari kwenye content.js (haijabadilika).

try { importScripts('config.js'); } catch (e) {}   // GPSA_DEFAULTS (optional defaults, see config.js)

// Default Firebase project (GPSA FUEL RECORD). User only types email + password.
// (A Firebase web API key is not a secret - access is protected by sign-in and Firestore rules.)
const DEFAULT_FIREBASE = {
  apiKey: 'AIzaSyAYb8gbrGsauq87zXG-zT7WUP6Ni3TZIJ0',
  projectId: 'gpsa-fuel-record'
};
const CFG_KEY = 'gpsaCloudCfg';   // {apiKey, projectId, email}  (hakuna password hapa)
const AUTH_KEY = 'gpsaCloudAuth'; // {idToken, refreshToken, expiresAt, localId}
const COLLECTION = 'gpsaQueue';

const local = {
  get: (k) => new Promise((r) => chrome.storage.local.get(k, (v) => r(v[k]))),
  set: (k, v) => new Promise((r) => chrome.storage.local.set({ [k]: v }, r)),
  remove: (k) => new Promise((r) => chrome.storage.local.remove(k, r))
};

// v2.20.0: device registry, owner block, auto-update (must come after `local` is defined)
try { importScripts('access-bg.js'); } catch (e) { console.warn('access-bg.js not loaded', e); }   // v2.20.0: device registry, owner block, auto-update

// ---------- Firebase Auth (REST, hakuna SDK inayopakuliwa) ----------

async function signIn(apiKey, email, password) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Sign-in to Firebase failed');
  return j; // {idToken, refreshToken, expiresIn, localId, email}
}

async function refreshIdToken(apiKey, refreshToken) {
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Could not renew the Firebase session');
  return { idToken: j.id_token, refreshToken: j.refresh_token, expiresIn: j.expires_in };
}

// Stored values win (advanced override); otherwise the built-in project is used.
async function getCfg() {
  const s = (await local.get(CFG_KEY)) || {};
  return { apiKey: s.apiKey || DEFAULT_FIREBASE.apiKey, projectId: s.projectId || DEFAULT_FIREBASE.projectId, email: s.email || '' };
}

// Plain-English messages for the common Firebase errors
function friendly(m) {
  const s = String(m || '');
  if (/EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_LOGIN_CREDENTIALS/.test(s)) return 'Wrong email or password.';
  if (/OPERATION_NOT_ALLOWED|PASSWORD_LOGIN_DISABLED/.test(s)) return 'Email/Password sign-in is not switched on in Firebase (Authentication > Sign-in method).';
  if (/EMAIL_EXISTS/.test(s)) return 'This email already has an account. Press "I already have an account" and sign in.';
  if (/WEAK_PASSWORD/.test(s)) return 'The password is too weak. Use at least 6 characters.';
  if (/INVALID_EMAIL|MISSING_EMAIL/.test(s)) return 'Enter a valid email address.';
  if (/MISSING_PASSWORD/.test(s)) return 'Enter your password.';
  if (/TOO_MANY_ATTEMPTS/.test(s)) return 'Too many attempts. Wait a few minutes and try again.';
  if (/USER_DISABLED/.test(s)) return 'This account is disabled in Firebase.';
  if (/API key not valid|API_KEY_INVALID|INVALID_API_KEY/i.test(s)) return 'The built-in Firebase API key is not accepted. Check it in Project settings.';
  if (/Missing or insufficient permissions|PERMISSION_DENIED/i.test(s)) return 'Firestore rules do not allow this account to read/write. Allow signed-in users on the gpsaQueue collection.';
  if (/Cloud Firestore API has not been used|SERVICE_DISABLED|database.*does not exist|NOT_FOUND/i.test(s)) return 'Firestore Database is not created yet in this Firebase project (Build > Firestore Database > Create database).';
  if (/^QUOTA$|quota|RESOURCE_EXHAUSTED|daily usage|Firestore \w+ 429/i.test(s)) return 'The cloud storage is full for today (Firebase free daily limit reached). Your work on this computer is NOT lost - it will sync again after the limit resets (about 10:00 am Tanzania time) or when the owner upgrades the Firebase plan.';
  if (/Failed to fetch|NetworkError/i.test(s)) return 'No internet connection to Firebase.';
  return s;
}

// If config.js has a Firebase email + password and this computer is not connected yet, sign in once automatically.
async function autoConnect() {
  const D = (typeof GPSA_DEFAULTS !== 'undefined' && GPSA_DEFAULTS) || {};
  if (!D.firebaseEmail || !D.firebasePassword) return null;
  const cfg = await getCfg();
  const t = await signIn(cfg.apiKey, D.firebaseEmail, D.firebasePassword);
  await local.set(CFG_KEY, { apiKey: cfg.apiKey, projectId: cfg.projectId, email: D.firebaseEmail });
  const auth = { idToken: t.idToken, refreshToken: t.refreshToken, expiresAt: Date.now() + Number(t.expiresIn) * 1000, localId: t.localId };
  await local.set(AUTH_KEY, auth); return auth;
}

async function ensureToken() {
  const cfg = await getCfg();
  if (!cfg.apiKey || !cfg.projectId) throw new Error('NOT_CONFIGURED');
  let auth = await local.get(AUTH_KEY);
  if (!auth || !auth.refreshToken) { try { auth = await autoConnect(); } catch (e) { auth = null; } }
  if (!auth || !auth.refreshToken) throw new Error('NOT_CONNECTED');
  if (!auth.expiresAt || Date.now() > auth.expiresAt - 60000) {
    const t = await refreshIdToken(cfg.apiKey, auth.refreshToken);
    auth = { ...auth, idToken: t.idToken, refreshToken: t.refreshToken, expiresAt: Date.now() + Number(t.expiresIn) * 1000 };
    await local.set(AUTH_KEY, auth);
  }
  return { cfg, auth };
}

// ---------- Firestore REST: JS <-> Firestore value conversion ----------

function toFirestoreValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFirestoreValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFirestoreFields(v) } };
  return { stringValue: String(v) };
}
function toFirestoreFields(obj) {
  const fields = {};
  Object.keys(obj || {}).forEach((k) => { if (obj[k] !== undefined) fields[k] = toFirestoreValue(obj[k]); });
  return fields;
}
function fromFirestoreValue(v) {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFirestoreValue);
  if ('mapValue' in v) return fromFirestoreFields(v.mapValue.fields || {});
  if ('timestampValue' in v) return v.timestampValue;
  if ('referenceValue' in v) return String(v.referenceValue).split('/documents/').pop();
  if ('geoPointValue' in v) return v.geoPointValue;
  return null;
}
function fromFirestoreFields(fields) {
  const out = {};
  Object.keys(fields || {}).forEach((k) => { out[k] = fromFirestoreValue(fields[k]); });
  return out;
}

function sanitizeDocId(s) {
  const c = String(s || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300);
  return 't_' + (c || 'x');
}

// ---------- Firestore operations ----------

async function cloudPush(items) {
  const { cfg, auth } = await ensureToken();
  const base = `projects/${cfg.projectId}/databases/(default)/documents`;
  const chunks = [];
  for (let i = 0; i < items.length; i += 300) chunks.push(items.slice(i, i + 300));
  let count = 0;
  for (const chunk of chunks) {
    const writes = chunk.map((it) => ({
      update: { name: `${base}/${COLLECTION}/${sanitizeDocId(it.token)}`, fields: toFirestoreFields(it) }
    }));
    if (!writes.length) continue;
    const r = await fetch(`https://firestore.googleapis.com/v1/${base}:commit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + auth.idToken },
      body: JSON.stringify({ writes })
    });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || ('Firestore push ' + r.status)); }
    count += chunk.length;
  }
  return count;
}

async function cloudDeleteDocs(tokens) {
  if (!tokens.length) return 0;
  const { cfg, auth } = await ensureToken();
  const base = `projects/${cfg.projectId}/databases/(default)/documents`;
  const writes = tokens.map((t) => ({ delete: `${base}/${COLLECTION}/${sanitizeDocId(t)}` }));
  const r = await fetch(`https://firestore.googleapis.com/v1/${base}:commit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + auth.idToken },
    body: JSON.stringify({ writes })
  });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || ('Firestore delete ' + r.status)); }
  return tokens.length;
}

async function cloudPullAll() {
  const { cfg, auth } = await ensureToken();
  const base = `projects/${cfg.projectId}/databases/(default)/documents`;
  let pageToken = '', out = [];
  do {
    const url = `https://firestore.googleapis.com/v1/${base}/${COLLECTION}?pageSize=300` + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    const r = await fetch(url, { headers: { authorization: 'Bearer ' + auth.idToken } });
    const j = await r.json();
    if (!r.ok) throw new Error((j.error && j.error.message) || ('Firestore pull ' + r.status));
    (j.documents || []).forEach((d) => out.push(fromFirestoreFields(d.fields || {})));
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

// Look up SPECIFIC tokens in Firestore (used before saving, to refuse a token that is already stored in the cloud)
async function cloudHas(tokens) {
  const found = {};
  if (!tokens.length) return found;
  const { cfg, auth } = await ensureToken();
  const base = `projects/${cfg.projectId}/databases/(default)/documents`;
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const r = await fetch(`https://firestore.googleapis.com/v1/${base}:batchGet`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + auth.idToken },
      body: JSON.stringify({
        documents: chunk.map((t) => `${base}/${COLLECTION}/${sanitizeDocId(t)}`),
        mask: { fieldPaths: ['token', 'chassis', 'status', 'permittedBy', 'updatedAt', 'addedAt'] }
      })
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = Array.isArray(j) ? (j[0] && j[0].error) : (j && j.error); throw new Error((e && e.message) || ('Firestore lookup ' + r.status)); }
    (Array.isArray(j) ? j : []).forEach((x) => {
      if (x && x.found) { const f = fromFirestoreFields(x.found.fields || {}); if (f.token) found[f.token] = f; }
    });
  }
  return found;
}

// ---------- AI assistant (Gemini) + generic Firestore collections ----------
// Gemini is called from here (service worker) so the page's CSP cannot block it. The API key lives only in chrome.storage.local.
const GEMINI_BASE = 'https://generativelanguage.googleapis.com';
const AI_COL = 'gpsaAI';   // the ONLY collection the AI side may write to (lessons + learned digest)
const okCol = (c) => /^[A-Za-z0-9_-]{1,60}$/.test(String(c || ''));

// Read documents of any collection (read-only). Used by the AI to learn from the Firebase data (tokens, fuel records ...).
async function colList(collection, max) {
  if (!okCol(collection)) throw new Error('Bad collection name.');
  const { cfg, auth } = await ensureToken();
  const base = `projects/${cfg.projectId}/databases/(default)/documents`;
  let pageToken = '', out = [];
  do {
    const url = `https://firestore.googleapis.com/v1/${base}/${collection}?pageSize=300` + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    const r = await fetch(url, { headers: { authorization: 'Bearer ' + auth.idToken } });
    const j = await r.json();
    if (!r.ok) throw new Error((j.error && j.error.message) || ('Firestore read ' + r.status));
    (j.documents || []).forEach((d) => { const o = fromFirestoreFields(d.fields || {}); o._id = String(d.name || '').split('/').pop(); out.push(o); });
    pageToken = j.nextPageToken || '';
  } while (pageToken && out.length < (max || 3000));
  return out;
}
async function aiPush(items) {
  if (!items.length) return 0;
  const { cfg, auth } = await ensureToken();
  const base = `projects/${cfg.projectId}/databases/(default)/documents`;
  for (let i = 0; i < items.length; i += 200) {
    const writes = items.slice(i, i + 200).map((it) => ({ update: { name: `${base}/${AI_COL}/${sanitizeDocId(it.id)}`, fields: toFirestoreFields(it) } }));
    const r = await fetch(`https://firestore.googleapis.com/v1/${base}:commit`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + auth.idToken }, body: JSON.stringify({ writes }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || ('Firestore push ' + r.status)); }
  }
  return items.length;
}
async function aiDelete(ids) {
  if (!ids.length) return 0;
  const { cfg, auth } = await ensureToken();
  const base = `projects/${cfg.projectId}/databases/(default)/documents`;
  const writes = ids.map((t) => ({ delete: `${base}/${AI_COL}/${sanitizeDocId(t)}` }));
  const r = await fetch(`https://firestore.googleapis.com/v1/${base}:commit`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + auth.idToken }, body: JSON.stringify({ writes }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || ('Firestore delete ' + r.status)); }
  return ids.length;
}

function geminiBase(b) { return String(b || GEMINI_BASE).replace(/\/+$/, ''); }
async function geminiFetch(url, apiKey, init, tries) {
  let last = null;
  for (let n = 0; n < (tries || 3); n++) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 150000);
    try {
      const r = await fetch(url, Object.assign({ signal: ac.signal }, init, { headers: Object.assign({ 'x-goog-api-key': apiKey, 'content-type': 'application/json' }, init && init.headers) }));
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      const msg = (j.error && j.error.message) || ('Gemini ' + r.status);
      last = Object.assign(new Error(msg), { status: r.status });
      if (![429, 500, 503].includes(r.status) || n === (tries || 3) - 1) throw last;
      await new Promise((res) => setTimeout(res, 1500 * (n + 1)));
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('Gemini did not answer in 90 seconds.');
      if (e === last) throw e;
      throw e;
    } finally { clearTimeout(to); }
  }
  throw last || new Error('Gemini failed');
}
function geminiFriendly(e) {
  const m = String((e && e.message) || e), st = e && e.status;
  if (st === 400 && /API key/i.test(m)) return 'The Gemini API key is not valid. Create one at aistudio.google.com/apikey and paste it again.';
  if (st === 403) return 'Gemini refused this key (' + m + '). Check that the key is enabled for the Generative Language API.';
  if (st === 429) return 'Gemini quota/rate limit reached. Wait a minute and ask again (or use a billed key).';
  if (st === 404) return 'MODEL_NOT_FOUND';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'No internet connection to Gemini.';
  return m;
}
async function geminiModels(apiKey, apiBase) {
  const j = await geminiFetch(geminiBase(apiBase) + '/v1beta/models?pageSize=200', apiKey, { method: 'GET' }, 2);
  return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => String(m.name).replace(/^models\//, ''));
}
// Pick a sensible default when the chosen model name no longer exists
function pickModel(list) {
  const flash = list.filter((n) => /flash/i.test(n) && !/lite|image|tts|live|audio|thinking|exp|preview|vision|embedding/i.test(n));
  return flash.find((n) => /latest/.test(n)) || flash.sort().reverse()[0] || list.find((n) => /gemini/i.test(n)) || list[0] || null;
}
async function geminiGenerate(m) {
  const apiKey = String(m.apiKey || '').trim();
  if (!apiKey) throw new Error('Paste your Gemini API key in the AI settings first.');
  const base = geminiBase(m.apiBase);
  let model = String(m.model || 'gemini-flash-latest').replace(/^models\//, '');
  const go = (mm) => geminiFetch(`${base}/v1beta/models/${encodeURIComponent(mm)}:generateContent`, apiKey, { method: 'POST', body: JSON.stringify(m.body) }, 3);
  try { return { json: await go(model), model }; }
  catch (e) {
    if (e && e.status === 404) {
      const alt = pickModel(await geminiModels(apiKey, m.apiBase));
      if (alt && alt !== model) { model = alt; return { json: await go(model), model, switched: true }; }
    }
    throw e;
  }
}

// ---------- Alternative AI providers (OpenAI-compatible): Groq, OpenRouter, Mistral ----------
// ai-core.js speaks the Gemini format; these helpers translate it to/from the OpenAI "chat completions" format so any provider can be plugged in.
const OA = {
  groq: { name: 'Groq', base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'openrouter/free' },
  mistral: { name: 'Mistral', base: 'https://api.mistral.ai/v1', model: 'mistral-small-latest' }
};
const lowTypes = (s) => Array.isArray(s) ? s.map(lowTypes) : (s && typeof s === 'object') ? Object.fromEntries(Object.entries(s).map(([k, v]) => [k, (k === 'type' && typeof v === 'string') ? v.toLowerCase() : lowTypes(v)])) : s;
function g2oBody(body, model) {
  const msgs = [], pending = []; let n = 0;
  const sys = ((body.systemInstruction || {}).parts || []).map((p) => p.text || '').join('\n'); if (sys) msgs.push({ role: 'system', content: sys });
  for (const c of body.contents || []) {
    const parts = c.parts || [];
    if (c.role === 'model') {
      const text = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('');
      const calls = parts.filter((p) => p.functionCall).map((p) => { const id = p.functionCall.id || ('call_' + (++n)); pending.push({ id, name: p.functionCall.name }); return { id, type: 'function', function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args || {}) } }; });
      if (!text && !calls.length) continue;
      const mm = { role: 'assistant', content: text || null }; if (calls.length) mm.tool_calls = calls; msgs.push(mm);
    } else {
      for (const p of parts.filter((x) => x.functionResponse)) {
        const fr = p.functionResponse; let i = pending.findIndex((x) => x.id === fr.id); if (i < 0) i = pending.findIndex((x) => x.name === fr.name);
        const id = i >= 0 ? pending.splice(i, 1)[0].id : (fr.id || 'call_x');
        msgs.push({ role: 'tool', tool_call_id: id, content: JSON.stringify(fr.response || {}).slice(0, 20000) });
      }
      const text = parts.filter((p) => p.text).map((p) => p.text).join(''); if (text) msgs.push({ role: 'user', content: text });
    }
  }
  const out = { model, messages: msgs, temperature: (body.generationConfig || {}).temperature != null ? body.generationConfig.temperature : 0.2, max_tokens: Math.min((body.generationConfig || {}).maxOutputTokens || 4096, 8192) };
  const none = body.toolConfig && body.toolConfig.functionCallingConfig && body.toolConfig.functionCallingConfig.mode === 'NONE';
  const decl = ((body.tools || [])[0] || {}).functionDeclarations || [];
  if (decl.length && !none) { out.tools = decl.map((d) => ({ type: 'function', function: { name: d.name, description: d.description, parameters: lowTypes(d.parameters || { type: 'OBJECT', properties: {} }) } })); out.tool_choice = 'auto'; }
  return out;
}
function o2gJson(j) {
  const ch = (j.choices || [])[0];
  if (!ch || !ch.message) return { candidates: [], promptFeedback: { blockReason: (j.error && j.error.message) || 'EMPTY' } };
  const m = ch.message, parts = [];
  const text = String(m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); if (text) parts.push({ text });
  for (const tc of m.tool_calls || []) { let args = {}; try { args = JSON.parse((tc.function && tc.function.arguments) || '{}'); } catch (e) {} parts.push({ functionCall: { name: tc.function.name, args, id: tc.id } }); }
  return { candidates: [{ content: { role: 'model', parts }, finishReason: ch.finish_reason === 'length' ? 'MAX_TOKENS' : 'STOP' }] };
}
async function oaFetch(p, apiKey, path, init, tries) {
  const cfg = OA[p]; let last = null;
  for (let n = 0; n < (tries || 2); n++) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 150000);
    try {
      const h = { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json' }; if (p === 'openrouter') { h['HTTP-Referer'] = 'https://gimis.gpsa.go.tz'; h['X-Title'] = 'elapsAI'; }
      const r = await fetch(cfg.base + path, Object.assign({ signal: ac.signal }, init, { headers: h }));
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      const msg = (j.error && (j.error.message || (typeof j.error === 'string' && j.error))) || (cfg.name + ' ' + r.status);
      last = Object.assign(new Error(msg), { status: r.status });
      if (![500, 502, 503].includes(r.status) || n === (tries || 2) - 1) throw last;
      await new Promise((res) => setTimeout(res, 1500));
    } catch (e) { if (e && e.name === 'AbortError') throw new Error(cfg.name + ' did not answer in 90 seconds.'); throw e; } finally { clearTimeout(to); }
  }
  throw last || new Error(cfg.name + ' failed');
}
function oaFriendly(e, p) {
  const nm = (OA[p] || {}).name || 'AI', m = String((e && e.message) || e), st = e && e.status;
  if (st === 401 || st === 403) return nm + ': API key is not valid or not allowed (' + m.slice(0, 120) + ').';
  if (st === 429) return nm + ' quota/rate limit reached. Wait a minute and ask again.';
  if (st === 404) return 'MODEL_NOT_FOUND';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'No internet connection to ' + nm + '.';
  return nm + ': ' + m;
}
async function oaModels(p, apiKey) {
  const j = await oaFetch(p, apiKey, '/models', { method: 'GET' }, 2);
  return (j.data || []).map((m) => String(m.id)).filter(Boolean);
}
function oaPick(p, list) {
  const f = list.filter((n) => !/whisper|tts|guard|embed|moderation|vision|ocr|transcri|audio|image|safeguard/i.test(n));
  if (p === 'openrouter') return f.find((n) => n === 'openrouter/free') || f.find((n) => /llama-3\.3-70b.*:free$/.test(n)) || f.find((n) => /:free$/.test(n)) || f[0] || null;
  const rx = p === 'groq' ? /llama-3\.3-70b/i : /mistral-small/i;
  return f.find((n) => rx.test(n)) || f.find((n) => /70b|large|small/i.test(n)) || f[0] || null;
}
async function oaGenerate(m) {
  const p = String(m.provider || ''), cfg = OA[p]; if (!cfg) throw new Error('Unknown AI provider');
  const apiKey = String(m.apiKey || '').trim(); if (!apiKey) throw new Error('Paste the ' + cfg.name + ' API key in the AI settings first.');
  let model = String(m.model || cfg.model);
  const go = (mm) => oaFetch(p, apiKey, '/chat/completions', { method: 'POST', body: JSON.stringify(g2oBody(m.body, mm)) }, 2);
  try { return { json: o2gJson(await go(model)), model }; }
  catch (e) {
    if (e && e.status === 404) { const alt = oaPick(p, await oaModels(p, apiKey)); if (alt && alt !== model) { model = alt; return { json: o2gJson(await go(model)), model, switched: true }; } }
    throw e;
  }
}

// ---------- Message bridge (content.js <-> background.js) ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      // v2.20.0: access control (device registry / block / update) runs first; it also refuses protected operations when access is stopped
      const accessReply = (typeof accessHandle === 'function') ? await accessHandle(msg, sender) : null;
      if (accessReply) return sendResponse(accessReply);
      if (msg.op === 'cloudStatus') {
        let auth = await local.get(AUTH_KEY);
        if (!auth || !auth.refreshToken) { try { auth = await autoConnect(); } catch (e) { auth = null; } }
        const cfg = await getCfg();
        return sendResponse({ ok: true, configured: true, connected: !!(auth && auth.refreshToken), email: cfg.email, projectId: cfg.projectId });
      }
      if (msg.op === 'cloudConnect') {
        const email = String(msg.email || '').trim(), password = msg.password;
        const apiKey = String(msg.apiKey || '').trim() || DEFAULT_FIREBASE.apiKey;
        const projectId = String(msg.projectId || '').trim() || DEFAULT_FIREBASE.projectId;
        if (!email || !password) throw new Error('Enter the email and the password.');
        const t = await signIn(apiKey, email, password);
        await local.set(CFG_KEY, { apiKey, projectId, email });
        // projectId is remembered so later calls use the same project
        await local.set(AUTH_KEY, { idToken: t.idToken, refreshToken: t.refreshToken, expiresAt: Date.now() + Number(t.expiresIn) * 1000, localId: t.localId });
        return sendResponse({ ok: true, email });
      }
      if (msg.op === 'cloudDisconnect') {
        await local.remove(CFG_KEY); await local.remove(AUTH_KEY); await local.remove('gpsaAccessCache');
        return sendResponse({ ok: true });
      }
      if (msg.op === 'cloudPush') {
        const n = await cloudPush(msg.items || []);
        return sendResponse({ ok: true, count: n });
      }
      if (msg.op === 'cloudDelete') {
        const n = await cloudDeleteDocs(msg.tokens || []);
        return sendResponse({ ok: true, count: n });
      }
      if (msg.op === 'cloudHas') {
        const found = await cloudHas((msg.tokens || []).map(String));
        return sendResponse({ ok: true, found });
      }
      if (msg.op === 'cloudPull') {
        const items = await cloudPullAll();
        return sendResponse({ ok: true, items });
      }
      if (msg.op === 'aiGemini') {
        const r = await geminiGenerate(msg);
        return sendResponse({ ok: true, json: r.json, model: r.model, switched: !!r.switched });
      }
      if (msg.op === 'aiModels') {
        const list = await geminiModels(String(msg.apiKey || '').trim(), msg.apiBase);
        return sendResponse({ ok: true, models: list, suggested: pickModel(list) });
      }
      if (msg.op === 'aiChat') {
        const r = await oaGenerate(msg);
        return sendResponse({ ok: true, json: r.json, model: r.model, switched: !!r.switched });
      }
      if (msg.op === 'aiChatModels') {
        const list = await oaModels(String(msg.provider), String(msg.apiKey || '').trim());
        return sendResponse({ ok: true, models: list, suggested: oaPick(String(msg.provider), list) });
      }
      if (msg.op === 'colRead') {
        const items = await colList(msg.collection, Math.min(Number(msg.max) || 1500, 5000));
        return sendResponse({ ok: true, items });
      }
      if (msg.op === 'aiMemPull') { return sendResponse({ ok: true, items: await colList(AI_COL, 1000) }); }
      if (msg.op === 'aiMemPush') { return sendResponse({ ok: true, count: await aiPush(msg.items || []) }); }
      if (msg.op === 'aiMemDelete') { return sendResponse({ ok: true, count: await aiDelete((msg.ids || []).map(String)) }); }
      sendResponse({ ok: false, error: 'Unknown op' });
    } catch (e) {
      const op = String(msg && msg.op), st = e && e.status;
      if (op === 'aiChat' || op === 'aiChatModels') return sendResponse({ ok: false, status: st, error: oaFriendly(e, String(msg.provider)) });
      const isAi = /^ai/.test(op);
      sendResponse({ ok: false, status: st, error: isAi && op !== 'aiMemPull' && op !== 'aiMemPush' && op !== 'aiMemDelete' ? geminiFriendly(e) : friendly(String((e && e.message) || e)) });
    }
  })();
  return true; // async response
});
