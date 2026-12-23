// background.js - v3.0.0: AI requests only. Tokens stay in chrome.storage.local (no cloud storage).

// Gemini is called from here (service worker) so the page's CSP cannot block it. The API key lives only in chrome.storage.local.
const GEMINI_BASE = 'https://generativelanguage.googleapis.com';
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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !/^ai(Gemini|Models|Chat|ChatModels)$/.test(msg.op)) return false;
  (async () => {
    try {
      if (msg.op === 'aiGemini') { const r = await geminiGenerate(msg); return sendResponse({ ok: true, json: r.json, model: r.model, switched: !!r.switched }); }
      if (msg.op === 'aiModels') { const list = await geminiModels(String(msg.apiKey || '').trim(), msg.apiBase); return sendResponse({ ok: true, models: list, suggested: pickModel(list) }); }
      if (msg.op === 'aiChat') { const r = await oaGenerate(msg); return sendResponse({ ok: true, json: r.json, model: r.model, switched: !!r.switched }); }
      const list = await oaModels(String(msg.provider), String(msg.apiKey || '').trim());
      sendResponse({ ok: true, models: list, suggested: oaPick(String(msg.provider), list) });
    } catch (e) {
      sendResponse({ ok: false, status: e && e.status, error: /^aiChat/.test(msg.op) ? oaFriendly(e, String(msg.provider)) : geminiFriendly(e) });
    }
  })();
  return true;
});
