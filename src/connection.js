// ตรวจว่าแต่ละช่อง "เชื่อมต่อได้จริงไหม"
// - YouTube / Facebook / IG: ลองเรียก API ด้วยโทเคนของช่อง ถ้าโทเคนหมดอายุ/ผิด จะรู้ทันที
// - TikTok: มือถือต้องออนไลน์ + agent เปิดแอปเช็กว่าล็อกอินบัญชีนี้อยู่จริง
const { db, now } = require('./db');
const GRAPH = 'https://graph.facebook.com/v21.0';

const LABEL = {
  ok: 'เชื่อมต่อได้',
  unknown: 'ยังไม่ได้ตรวจ',
  checking: 'กำลังตรวจ',
  no_token: 'ยังไม่เชื่อมบัญชี',
  token_invalid: 'โทเคนหมดอายุ/ผิด',
  no_device: 'ยังไม่ผูกมือถือ',
  device_offline: 'มือถือออฟไลน์',
  not_logged_in: 'มือถือไม่ได้ล็อกอินช่องนี้',
};
const BAD = ['no_token', 'token_invalid', 'no_device', 'device_offline', 'not_logged_in'];

// สถานะจริงตอนนี้ (รวมสถานะมือถือแบบสด) ใช้ใน SQL: ต้อง JOIN devices d
const EFFECTIVE_SQL = `CASE
  WHEN c.method = 'api' AND (c.access_token IS NULL OR c.access_token = '') THEN 'no_token'
  WHEN c.method = 'device' AND c.device_id IS NULL THEN 'no_device'
  WHEN c.method = 'device' AND d.status = 'offline' THEN 'device_offline'
  ELSE c.conn_status END`;

function setStatus(id, status, error = null) {
  db.prepare('UPDATE channels SET conn_status=?, conn_error=?, conn_checked_at=? WHERE id=?').run(status, error, now(), id);
}

async function checkApiChannel(ch) {
  const t = ch.access_token;
  if (!t) return setStatus(ch.id, 'no_token');
  if (/^demo/.test(t)) return setStatus(ch.id, 'ok');                       // ข้อมูลเดโม
  if (/^expired/.test(t)) return setStatus(ch.id, 'token_invalid', 'โทเคนหมดอายุ');
  try {
    let r;
    if (ch.platform === 'youtube') {
      r = await fetch('https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true', { headers: { Authorization: `Bearer ${t}` } });
    } else if (ch.platform === 'facebook') {
      r = await fetch(`${GRAPH}/${ch.external_id}?fields=id,name&access_token=${encodeURIComponent(t)}`);
    } else if (ch.platform === 'instagram') {
      r = await fetch(`${GRAPH}/${ch.external_id}?fields=id,username&access_token=${encodeURIComponent(t)}`);
    }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403 || j.error?.code === 190) return setStatus(ch.id, 'token_invalid', j.error?.message || 'โทเคนใช้ไม่ได้');
    if (!r.ok) return setStatus(ch.id, 'token_invalid', j.error?.message || `HTTP ${r.status}`);
    if (ch.platform === 'youtube' && !j.items?.length) return setStatus(ch.id, 'token_invalid', 'โทเคนนี้ไม่มีช่อง YouTube');
    setStatus(ch.id, 'ok');
  } catch (e) {
    setStatus(ch.id, 'unknown', `ตรวจไม่ได้: ${e.message}`);                // เน็ตฝั่งเซิร์ฟเวอร์มีปัญหา ไม่ใช่ความผิดของช่อง
  }
}

// สั่งตรวจหลายช่อง: API ตรวจทันที (ทีละ 10), TikTok ส่งให้ agent ตรวจในรอบถัดไป
async function checkChannels(userId, ids) {
  const where = ids?.length ? `AND id IN (${ids.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`SELECT * FROM channels WHERE user_id=? ${where}`).all(userId, ...(ids || []).map(Number));
  const api = rows.filter(r => r.method === 'api');
  const dev = rows.filter(r => r.method === 'device');
  for (const c of dev) {
    if (!c.device_id) setStatus(c.id, 'no_device');
    else db.prepare("UPDATE channels SET conn_status='checking', conn_error=NULL WHERE id=?").run(c.id);
  }
  (async () => {
    for (let i = 0; i < api.length; i += 10) await Promise.all(api.slice(i, i + 10).map(checkApiChannel));
  })().catch(e => console.error('check', e));
  return { api: api.length, device: dev.length };
}

// ช่อง TikTok ที่รอให้ agent ของกลุ่มนี้ตรวจ
function pendingDeviceChecks(groupId, limit = 30) {
  return db.prepare(`SELECT c.id channelId, c.handle, c.platform, d.serial FROM channels c JOIN devices d ON d.id=c.device_id
    WHERE d.group_id=? AND c.conn_status='checking' AND d.status!='offline' LIMIT ?`).all(groupId, limit);
}

function summary(userId) {
  const rows = db.prepare(`SELECT ${EFFECTIVE_SQL} st, c.platform, COUNT(*) n FROM channels c LEFT JOIN devices d ON d.id=c.device_id
    WHERE c.user_id=? GROUP BY st, c.platform`).all(userId);
  const byStatus = {}; let ok = 0, total = 0;
  rows.forEach(r => { byStatus[r.st] = (byStatus[r.st] || 0) + r.n; total += r.n; if (r.st === 'ok') ok += r.n; });
  return { total, ok, bad: BAD.reduce((a, k) => a + (byStatus[k] || 0), 0), byStatus, rows };
}

module.exports = { LABEL, BAD, EFFECTIVE_SQL, setStatus, checkChannels, pendingDeviceChecks, summary };
