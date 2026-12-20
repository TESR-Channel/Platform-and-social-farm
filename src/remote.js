// รีโมท Android ผ่านเว็บ — โมดูลแยกที่นำไปใช้กับอุปกรณ์ Android อะไรก็ได้ (มือถือ แท็บเล็ต หุ่นยนต์ที่รัน Android ฯลฯ)
// ไม่ผูกกับโซเชียลมีเดีย: เว็บ <-> เซิร์ฟเวอร์ <-> agent (ADB) <-> อุปกรณ์
//
//   เว็บเปิดหน้าจอ  -> POST /api/devices/:id/live      (ขอภาพสด ต่ออายุทุก 10 วิ)
//   agent ถามทุก ~0.4 วิ -> POST /api/agent/sync      (ได้รู้ว่ามีคนดูไหม + คำสั่งที่รออยู่)
//   agent ส่งภาพ      -> POST /api/agent/frame       (PNG/JPEG ล่าสุด)
//   เว็บดึงภาพ        -> GET  /api/devices/:id/frame
//   เว็บสั่ง          -> POST /api/devices/:id/input  (แตะ ปัด พิมพ์ ปุ่ม เปิดแอป ติดตั้ง APK คำสั่ง shell)
//
// ทุกอย่างวิ่งผ่านการเชื่อมต่อขาออกของ agent จึงใช้ได้แม้อุปกรณ์อยู่หลังเราเตอร์/คนละ Wi-Fi โดยไม่ต้องเปิดพอร์ต
const crypto = require('crypto');

const LIVE_MS = 30000;
const live = new Map();      // deviceId -> live until (ms)
const frames = new Map();    // deviceId -> { buf, type, ts, w, h }
const queues = new Map();    // deviceId -> [command]
const logs = new Map();      // deviceId -> [{ts, text}] ผลคำสั่ง shell/ติดตั้ง ย้อนหลัง

const ALLOWED = ['tap', 'swipe', 'text', 'key', 'launch', 'install', 'shell', 'rotate', 'wake'];
const KEYS = { back: 'KEYCODE_BACK', home: 'KEYCODE_HOME', recents: 'KEYCODE_APP_SWITCH', power: 'KEYCODE_POWER', volup: 'KEYCODE_VOLUME_UP', voldown: 'KEYCODE_VOLUME_DOWN', enter: 'KEYCODE_ENTER', del: 'KEYCODE_DEL' };

function touch(deviceId) { live.set(deviceId, Date.now() + LIVE_MS); }
function isLive(deviceId) { return (live.get(deviceId) || 0) > Date.now(); }

function enqueue(deviceId, cmd, user) {
  if (!ALLOWED.includes(cmd.type)) throw new Error('คำสั่งไม่รองรับ');
  if (cmd.type === 'key' && !KEYS[cmd.key]) throw new Error('ปุ่มไม่รองรับ');
  if (cmd.type === 'shell' && user?.role !== 'admin' && process.env.REMOTE_SHELL !== '1') throw new Error('คำสั่ง shell เปิดใช้เฉพาะแอดมิน (หรือตั้ง REMOTE_SHELL=1)');
  const c = { id: crypto.randomBytes(6).toString('hex'), ...cmd, keycode: KEYS[cmd.key], at: Date.now() };
  const q = queues.get(deviceId) || [];
  q.push(c); queues.set(deviceId, q.slice(-50));
  touch(deviceId);
  return c.id;
}

function take(deviceId) { const q = queues.get(deviceId) || []; queues.set(deviceId, []); return q; }
function putFrame(deviceId, buf, type, w, h) { frames.set(deviceId, { buf, type, ts: Date.now(), w, h }); }
function getFrame(deviceId) { return frames.get(deviceId) || null; }
function log(deviceId, text) { const l = logs.get(deviceId) || []; l.push({ ts: Date.now(), text: String(text).slice(0, 4000) }); logs.set(deviceId, l.slice(-30)); }
function getLog(deviceId) { return logs.get(deviceId) || []; }

// ---------- หน้าจอจำลองสำหรับมือถือเดโม ----------
const APPS = { tiktok: ['TikTok', '#111', '#fe2c55'], youtube: ['YouTube', '#fff', '#ff0000'], facebook: ['Facebook', '#f0f2f5', '#1877f2'], instagram: ['Instagram', '#fff', '#c13584'], home: ['หน้าจอหลัก', '#1e2a38', '#6ea8fe'] };
const sim = new Map(); // deviceId -> { app, lastTap, typed, log }

function simApply(deviceId, cmd) {
  const s = sim.get(deviceId) || { app: 'home', typed: '' };
  if (cmd.type === 'tap') s.lastTap = { x: cmd.x, y: cmd.y, at: Date.now() };
  if (cmd.type === 'swipe') s.lastTap = { x: cmd.x2, y: cmd.y2, at: Date.now(), swipe: true };
  if (cmd.type === 'text') s.typed = (s.typed + cmd.text).slice(-60);
  if (cmd.type === 'key' && cmd.key === 'home') s.app = 'home';
  if (cmd.type === 'key' && cmd.key === 'back') s.typed = s.typed.slice(0, -1);
  if (cmd.type === 'launch') s.app = Object.keys(APPS).find(k => (cmd.package || '').includes(k === 'tiktok' ? 'trill' : k)) || 'home';
  if (cmd.type === 'shell' || cmd.type === 'install') log(deviceId, `[จำลอง] ${cmd.type === 'shell' ? `$ ${cmd.command}` : `ติดตั้ง ${cmd.name}`} → OK`);
  sim.set(deviceId, s);
}

function simFrame(device, work) {
  const s = sim.get(device.id) || { app: 'home', typed: '' };
  const appKey = work?.app && work.action !== 'ว่าง' ? work.app : s.app;
  const [name, bg, acc] = APPS[appKey] || APPS.home;
  const dark = bg === '#111' || bg === '#1e2a38';
  const fg = dark ? '#fff' : '#111';
  const t = new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const esc = x => String(x ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const tap = s.lastTap && Date.now() - s.lastTap.at < 1500 ? `<circle cx="${s.lastTap.x * 360}" cy="${s.lastTap.y * 640}" r="22" fill="${acc}" opacity=".45"/>` : '';
  const scroll = (Date.now() / 40) % 640;
  const feed = appKey === 'home'
    ? [0, 1, 2, 3].map(i => `<rect x="${40 + (i % 2) * 150}" y="${200 + Math.floor(i / 2) * 150}" width="110" height="110" rx="24" fill="${Object.values(APPS)[i][2]}"/><text x="${95 + (i % 2) * 150}" y="${335 + Math.floor(i / 2) * 150}" font-size="15" fill="#fff" text-anchor="middle">${Object.values(APPS)[i][0]}</text>`).join('')
    : [0, 1].map(i => `<rect x="20" y="${((i * 330 - scroll + 1280) % 660) - 10}" width="320" height="300" rx="14" fill="${acc}" opacity="${dark ? 0.25 : 0.12}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640" font-family="sans-serif">
<rect width="360" height="640" fill="${bg}"/>${feed}
<rect width="360" height="28" fill="${dark ? '#000' : '#e9ecef'}" opacity=".6"/><text x="14" y="19" font-size="13" fill="${fg}">${t}</text><text x="346" y="19" font-size="13" fill="${fg}" text-anchor="end">${esc(device.name)} · 🔋82%</text>
<text x="180" y="70" font-size="24" font-weight="700" fill="${acc}" text-anchor="middle">${esc(name)}</text>
${work && work.action !== 'ว่าง' ? `<rect x="20" y="540" width="320" height="64" rx="12" fill="#000" opacity=".7"/><text x="180" y="566" font-size="14" fill="#fff" text-anchor="middle">🤖 ${esc(work.action)}</text><text x="180" y="590" font-size="13" fill="#9cc3ff" text-anchor="middle">${esc(work.channel)}</text>` : ''}
${s.typed ? `<rect x="20" y="470" width="320" height="44" rx="10" fill="#fff" stroke="${acc}"/><text x="32" y="498" font-size="15" fill="#111">${esc(s.typed)}</text>` : ''}
${tap}<text x="180" y="632" font-size="10" fill="${fg}" opacity=".5" text-anchor="middle">หน้าจอจำลอง (เดโม)</text></svg>`;
  return { buf: Buffer.from(svg), type: 'image/svg+xml', ts: Date.now() };
}

module.exports = { touch, isLive, enqueue, take, putFrame, getFrame, log, getLog, simApply, simFrame, KEYS };
