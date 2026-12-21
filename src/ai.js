// AI หลายค่าย — ลูกค้าแต่ละคนเลือกค่ายเองและใส่ API key ของตัวเองในหน้า "ตั้งค่า AI"
// ลำดับที่ใช้: key ของลูกค้า -> key กลางของเซิร์ฟเวอร์ (env) -> เทมเพลตในตัว (ไม่ใช้ AI)
// API key เก็บในฐานข้อมูลแบบเข้ารหัส AES-256-GCM และไม่เคยส่งกลับไปที่หน้าเว็บ (แสดงแค่ 4 ตัวท้าย)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, DATA_DIR } = require('./db');

// รายชื่อค่าย: OpenAI-compatible = ใช้รูปแบบ /chat/completions เดียวกัน
const PROVIDERS = {
  anthropic: { label: 'Claude (Anthropic)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5', models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'], keyUrl: 'https://console.anthropic.com/settings/keys', keyPrefix: 'sk-ant-', env: 'ANTHROPIC_API_KEY' },
  openai: { label: 'ChatGPT (OpenAI)', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-6-luna', models: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'], keyUrl: 'https://platform.openai.com/api-keys', keyPrefix: 'sk-', env: 'OPENAI_API_KEY' },
  gemini: { label: 'Gemini (Google)', kind: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', models: ['gemini-3.8-flash'], keyUrl: 'https://aistudio.google.com/apikey', env: 'GEMINI_API_KEY' },
  deepseek: { label: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', models: ['deepseek-flash', 'deepseek-v4-pro'], keyUrl: 'https://platform.deepseek.com/api_keys', keyPrefix: 'sk-', env: 'DEEPSEEK_API_KEY' },
  custom: { label: 'อื่นๆ (OpenAI-compatible เช่น OpenRouter, Groq, Qwen, Ollama)', kind: 'openai', baseUrl: '', model: '', models: [], keyUrl: '', env: null },
};

// ---------- เข้ารหัส key ----------
function secret() {
  if (process.env.SECRET_KEY) return crypto.createHash('sha256').update(process.env.SECRET_KEY).digest();
  const f = path.join(DATA_DIR, 'secret.key');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'hex');
}
function encrypt(text) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', secret(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}
function decrypt(s) {
  const [iv, tag, enc] = s.split('.').map(x => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', secret(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

// ---------- ตั้งค่าของลูกค้า ----------
function publicSettings(userId) {
  const r = db.prepare('SELECT * FROM ai_settings WHERE user_id=?').get(userId);
  const serverDefault = Object.entries(PROVIDERS).find(([, p]) => p.env && process.env[p.env]);
  return {
    provider: r?.provider || 'anthropic', model: r?.model || '', base_url: r?.base_url || '',
    hasKey: !!r?.api_key_enc, keyHint: r?.key_hint || null,
    lastTestOk: r?.last_test_ok == null ? null : !!r.last_test_ok, lastTestAt: r?.last_test_at || null,
    serverFallback: serverDefault ? PROVIDERS[serverDefault[0]].label : null,
  };
}
function save(userId, { provider, model, base_url, api_key, clear_key }) {
  if (!PROVIDERS[provider]) throw new Error('ไม่รู้จักค่าย AI นี้');
  if (provider === 'custom' && !/^https?:\/\//.test(base_url || '')) throw new Error('ค่าย "อื่นๆ" ต้องใส่ Base URL (เช่น https://openrouter.ai/api/v1)');
  if (provider === 'custom' && !model) throw new Error('ค่าย "อื่นๆ" ต้องใส่ชื่อโมเดล');
  const cur = db.prepare('SELECT * FROM ai_settings WHERE user_id=?').get(userId);
  let enc = cur?.api_key_enc || null, hint = cur?.key_hint || null;
  const key = String(api_key || '').trim();
  if (key) { if (key.length < 8 || /\s/.test(key)) throw new Error('API key ดูไม่ถูกต้อง'); enc = encrypt(key); hint = `…${key.slice(-4)}`; }
  if (clear_key) { enc = null; hint = null; }
  db.prepare(`INSERT INTO ai_settings (user_id, provider, model, base_url, api_key_enc, key_hint, last_test_ok, updated_at) VALUES (?,?,?,?,?,?,NULL,datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET provider=excluded.provider, model=excluded.model, base_url=excluded.base_url, api_key_enc=excluded.api_key_enc, key_hint=excluded.key_hint, last_test_ok=NULL, updated_at=excluded.updated_at`)
    .run(userId, provider, String(model || '').trim() || null, provider === 'custom' ? base_url.trim().replace(/\/+$/, '') : null, enc, hint);
  return publicSettings(userId);
}
// ค่าที่ใช้จริงตอนเรียก AI (มี key แบบถอดรหัสแล้ว — ใช้ฝั่งเซิร์ฟเวอร์เท่านั้น)
function resolve(userId) {
  const r = userId ? db.prepare('SELECT * FROM ai_settings WHERE user_id=?').get(userId) : null;
  if (r?.api_key_enc) {
    const p = PROVIDERS[r.provider];
    return { provider: r.provider, kind: p.kind, baseUrl: r.base_url || p.baseUrl, model: r.model || p.model, key: decrypt(r.api_key_enc), owner: 'user' };
  }
  for (const [id, p] of Object.entries(PROVIDERS)) {
    if (p.env && process.env[p.env]) return { provider: id, kind: p.kind, baseUrl: p.baseUrl, model: (id === 'anthropic' && process.env.CAPTION_MODEL) || p.model, key: process.env[p.env], owner: 'server' };
  }
  return null;
}

// ---------- เรียก AI ----------
async function chat(cfg, prompt, opts = {}) {
  try { return await chatRaw(cfg, prompt, opts); }
  catch (e) {
    if (e.name === 'TimeoutError') throw new Error('AI ตอบช้าเกินไป (หมดเวลา) ลองใหม่อีกครั้ง');
    if (e.message === 'fetch failed') throw new Error(`เชื่อมต่อ ${cfg.baseUrl} ไม่ได้ (เช็ก Base URL / อินเทอร์เน็ตของเซิร์ฟเวอร์)`);
    throw e;
  }
}
async function chatRaw(cfg, prompt, { maxTokens = 4000, timeoutMs = 90000 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  if (cfg.kind === 'anthropic') {
    const r = await fetch(`${cfg.baseUrl}/messages`, {
      method: 'POST', signal,
      headers: { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(explain(r.status, j.error?.message));
    return (j.content || []).map(c => c.text || '').join('');
  }
  const r = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST', signal,
    headers: { Authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
  });
  const j = await r.json().catch(() => ({}));
  const e = Array.isArray(j) ? j[0]?.error : j.error;
  if (!r.ok) throw new Error(explain(r.status, e?.message || (typeof e === 'string' ? e : '')));
  return j.choices?.[0]?.message?.content || '';
}
function explain(status, msg) {
  const th = { 401: 'API key ไม่ถูกต้องหรือถูกยกเลิกแล้ว', 403: 'key นี้ไม่มีสิทธิ์ใช้โมเดลนี้', 404: 'ไม่พบโมเดลนี้ (เช็กชื่อโมเดล / Base URL)', 402: 'เครดิตในบัญชี AI หมด กรุณาเติมเงินที่เว็บของค่ายนั้น', 429: 'เรียกถี่เกินไปหรือเครดิตหมด ลองใหม่ภายหลัง' }[status];
  return `${th || `AI ตอบกลับผิดพลาด (HTTP ${status})`}${msg ? ` — ${String(msg).slice(0, 200)}` : ''}`;
}
async function test(userId) {
  const cfg = resolve(userId);
  if (!cfg || cfg.owner !== 'user') throw new Error('ยังไม่ได้ใส่ API key');
  const t0 = Date.now();
  try {
    const out = await chat(cfg, 'ตอบคำว่า "พร้อมใช้งาน" เท่านั้น', { maxTokens: 20, timeoutMs: 30000 });
    db.prepare("UPDATE ai_settings SET last_test_ok=1, last_test_at=datetime('now') WHERE user_id=?").run(userId);
    return { ok: true, ms: Date.now() - t0, reply: out.trim().slice(0, 60), model: cfg.model };
  } catch (e) {
    db.prepare("UPDATE ai_settings SET last_test_ok=0, last_test_at=datetime('now') WHERE user_id=?").run(userId);
    throw e;
  }
}
const providerList = () => Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, model: p.model, models: p.models, keyUrl: p.keyUrl, needsBaseUrl: id === 'custom' }));

module.exports = { PROVIDERS, providerList, publicSettings, save, resolve, chat, test };
