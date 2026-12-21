// ระบบสมาชิกรายเดือนของ "แอปบนคอม" — ใช้ Google Sheet ของ TESR เป็นศูนย์กลาง
// แอปทุกเครื่องคุยกับ Google Apps Script (ดู license-server/Code.gs) ที่ผูกกับชีตเดียว:
//   register -> เพิ่มลูกค้าในแท็บ "Customers" ได้ license key กลับมา
//   pay      -> สลิปเก็บใน Google Drive + เพิ่มแถวในแท็บ "Payments" (สถานะ "รอตรวจ")
//   status   -> แอดมินพิมพ์ "อนุมัติ" ในชีตแล้ว แอปจะดึงวันหมดอายุใหม่มาเปิดใช้งานเอง (เช็กทุก 5 นาที)
// ที่อยู่สคริปต์ (URL ลงท้าย /exec) ตั้งได้ที่ env LICENSE_URL หรือไฟล์ desktop/license.json
// ถ้ายังไม่ได้ตั้ง แอปบนคอมจะเปิดใช้งานได้เลย (โหมดทดสอบ) และขึ้นแถบเตือน
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { db, now, DATA_DIR } = require('./db');

const isDesktop = () => process.env.FARM_DESKTOP === '1';
function url() {
  if (process.env.LICENSE_URL) return process.env.LICENSE_URL;
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'desktop', 'license.json'), 'utf8')).url || null; } catch { return null; }
}
const enabled = () => isDesktop() && !!url();
const mode = () => (!isDesktop() ? 'server' : url() ? 'license' : 'unlocked');

// เลขประจำเครื่อง (ไม่ใช่ข้อมูลส่วนตัว) ไว้ให้แอดมินเห็นว่าลูกค้าใช้กี่เครื่อง
const machineId = () => crypto.createHash('sha256').update(`${os.hostname()}|${os.platform()}|${os.arch()}|${os.cpus()[0]?.model || ''}`).digest('hex').slice(0, 16);
const appVersion = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;

// เก็บข้อมูลที่ได้จากศูนย์กลาง (บัญชีธนาคาร ฯลฯ) ไว้ใช้ตอนออฟไลน์
const CACHE = path.join(DATA_DIR, 'license-cache.json');
let cache = (() => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { return {}; } })();
const saveCache = () => { try { fs.writeFileSync(CACHE, JSON.stringify(cache)); } catch {} };

async function call(action, body) {
  const r = await fetch(url(), {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
    body: JSON.stringify({ action, app: 'farmhub', version: appVersion(), machine: machineId(), ...body }),
    signal: AbortSignal.timeout(action === 'pay' ? 60000 : 15000),
  }).catch(e => { throw Object.assign(new Error(e.name === 'TimeoutError' ? 'ศูนย์สมาชิกไม่ตอบ (เน็ตช้าหรือไม่มีอินเทอร์เน็ต)' : 'ต่อศูนย์สมาชิกไม่ได้ (ไม่มีอินเทอร์เน็ต?)'), { offline: true }); });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { throw Object.assign(new Error(`ศูนย์สมาชิกตอบผิดรูปแบบ (HTTP ${r.status}) — เช็กว่า deploy สคริปต์แบบ "ทุกคน" (Anyone) แล้ว`), { offline: true }); }
  if (!j.ok) throw new Error(j.error || 'ศูนย์สมาชิกปฏิเสธคำขอ');
  if (j.bank) { cache.bank = j.bank; saveCache(); }
  return j;
}

// ยืนยันตัวตนกับศูนย์กลางด้วยแฮชของอีเมล+รหัสผ่าน (ไม่ส่งรหัสผ่านจริง) กันคนอื่นสมัครทับอีเมลเรา
const secretOf = (email, password) => crypto.createHash('sha256').update(`farmhub|${String(email).toLowerCase()}|${password}`).digest('hex');

async function register(user, password) {
  if (!enabled()) return null;
  const j = await call('register', { email: user.email, username: user.username, secret: secretOf(user.email, password) });
  db.prepare('UPDATE users SET license_key=? WHERE id=?').run(j.key, user.id);
  applyStatus(user.id, j);
  return j;
}

// เข้าสู่ระบบบนเครื่องใหม่/ลงแอปใหม่ด้วยบัญชีเดิม: ศูนย์กลางเช็กแล้วคืน key เดิม
async function ensureKey(user, password) {
  if (!enabled() || user.license_key) return;
  try { await register(user, password); } catch (e) { console.error('license register:', e.message); }
}

async function submitPayment(user, p, slip) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  if (!u.license_key) throw new Error('ยังลงทะเบียนกับศูนย์สมาชิกไม่สำเร็จ กรุณาต่ออินเทอร์เน็ตแล้วออกจากระบบ-เข้าใหม่');
  const j = await call('pay', {
    key: u.license_key, local_id: p.id, plan: p.plan, plan_name: require('./billing').PLANS[p.plan]?.name || p.plan,
    months: p.months, amount: p.amount, transfer_at: p.transfer_at, note: p.note, slip_name: slip.name, slip_mime: slip.mime, slip_b64: slip.buf.toString('base64'),
  });
  db.prepare('UPDATE payments SET sheet_row=?, slip_url=? WHERE id=?').run(j.payment_id, j.slip_url || null, p.id);
  return j;
}

// นำผลจากศูนย์กลางมาใช้: วันหมดอายุ + สถานะสลิปแต่ละใบ
function applyStatus(userId, j) {
  if (j.expires && j.plan) {
    const cur = db.prepare("SELECT * FROM subscriptions WHERE user_id=? AND status='active' ORDER BY id DESC LIMIT 1").get(userId);
    if (!cur || cur.current_period_end !== j.expires || cur.plan !== j.plan) {
      db.prepare("UPDATE subscriptions SET status='canceled' WHERE user_id=? AND status IN ('active','trialing')").run(userId);
      db.prepare("INSERT INTO subscriptions (user_id, plan, status, current_period_end, provider, provider_ref) VALUES (?,?,'active',?,'license',?)")
        .run(userId, j.plan, j.expires, 'google-sheet');
    }
  }
  for (const r of j.payments || []) {
    if (!['approved', 'rejected'].includes(r.status)) continue;
    db.prepare("UPDATE payments SET status=?, reviewed_by=?, reviewed_at=?, reject_reason=? WHERE user_id=? AND sheet_row=? AND status='pending'")
      .run(r.status, r.by || 'TESR', r.at || now(), r.status === 'rejected' ? (r.reason || 'ไม่พบยอดเงินเข้า') : null, userId, r.id);
  }
}

async function refresh(userId) {
  if (!enabled()) return;
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  if (!u?.license_key) return;
  const j = await call('status', { key: u.license_key });
  applyStatus(userId, j);
  cache.checkedAt = now(); cache.error = null; saveCache();
  return j;
}
async function refreshAll() {
  if (!enabled()) return;
  for (const u of db.prepare('SELECT id FROM users WHERE license_key IS NOT NULL').all()) {
    try { await refresh(u.id); } catch (e) { cache.error = e.message; saveCache(); }
  }
}

function info() {
  return { mode: mode(), checkedAt: cache.checkedAt || null, error: cache.error || null, bank: cache.bank || null, machine: isDesktop() ? machineId() : null };
}

function start() {
  if (!enabled()) return;
  refreshAll();
  setInterval(refreshAll, 5 * 60000);
}

module.exports = { isDesktop, enabled, mode, register, ensureKey, submitPayment, refresh, refreshAll, info, start, secretOf };
