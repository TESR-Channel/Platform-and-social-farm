// หลังบ้านการชำระเงินรายเดือน
// ลำดับ: ลูกค้าโอน -> แนบสลิปในเว็บ -> สลิปเก็บใน Google Drive + เพิ่มแถวใน Google Sheet (สถานะ "รอตรวจ")
//        -> แอดมินตรวจยอดเข้าบัญชีจริง -> กด "อนุมัติ" (ในเว็บ หรือพิมพ์ "อนุมัติ" ในคอลัมน์สถานะของ Sheet ก็ได้)
//        -> ระบบต่ออายุแพ็กเกจให้ลูกค้าทันที
// อนาคต: ใส่ตัวตรวจสลิปอัตโนมัติใน AUTO_VERIFIERS แล้วตั้ง AUTO_APPROVE=1 ระบบจะอนุมัติเองโดยไม่ต้องมีคน
const fs = require('fs');
const path = require('path');
const { db, now } = require('./db');
const billing = require('./billing');
const google = require('./google');
const license = require('./license');

const SLIP_DIR = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'slips');
fs.mkdirSync(SLIP_DIR, { recursive: true });

const STATUS_TH = { pending: 'รอตรวจ', approved: 'อนุมัติ', rejected: 'ปฏิเสธ' };
const TH_STATUS = { 'รอตรวจ': 'pending', 'อนุมัติ': 'approved', 'ปฏิเสธ': 'rejected', pending: 'pending', approved: 'approved', rejected: 'rejected' };
const DISCOUNT = { 1: 0, 3: 0.05, 6: 0.1, 12: 0.15 };    // จ่ายล่วงหน้าหลายเดือนได้ส่วนลด

function price(plan, months) {
  const p = billing.PLANS[plan];
  if (!p || !DISCOUNT.hasOwnProperty(months)) throw new Error('แพ็กเกจหรือจำนวนเดือนไม่ถูกต้อง');
  return Math.round(p.priceTHB * months * (1 - DISCOUNT[months]));
}

function bankInfo() {
  const b = license.enabled() ? license.info().bank : null; // แอปบนคอม: บัญชีรับเงินมาจากแท็บ Settings ในชีตกลาง
  if (b) return { bankName: b.bankName, accountName: b.accountName, accountNo: b.accountNo, promptpay: b.promptpay || null, discounts: DISCOUNT };
  return {
    bankName: process.env.BANK_NAME || 'ธนาคาร (ตั้งค่า BANK_NAME)',
    accountName: process.env.BANK_ACCOUNT_NAME || 'ชื่อบัญชี (ตั้งค่า BANK_ACCOUNT_NAME)',
    accountNo: process.env.BANK_ACCOUNT_NO || 'xxx-x-xxxxx-x',
    promptpay: process.env.PROMPTPAY_ID || null,
    discounts: DISCOUNT,
  };
}

const fmtTH = t => (t ? new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : '');

// ---------- ลูกค้าแจ้งชำระ ----------
async function submit(user, { plan, months, transfer_at, note, slip }) {
  months = Number(months) || 1;
  const amount = price(plan, months);
  const m = /^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,(.+)$/.exec(slip || '');
  if (!m) throw new Error('กรุณาแนบรูปสลิป (PNG/JPG/PDF)');
  const buf = Buffer.from(m[3], 'base64');
  if (buf.length > 8 * 1024 * 1024) throw new Error('ไฟล์สลิปใหญ่เกิน 8MB');
  if (db.prepare("SELECT 1 FROM payments WHERE user_id=? AND status='pending'").get(user.id)) throw new Error('มีรายการรอตรวจอยู่แล้ว กรุณารอแอดมินตรวจสอบ');

  const r = db.prepare('INSERT INTO payments (user_id, plan, months, amount, transfer_at, note) VALUES (?,?,?,?,?,?)')
    .run(user.id, plan, months, amount, transfer_at || null, note || null);
  const id = Number(r.lastInsertRowid);
  const ext = m[1] === 'application/pdf' ? 'pdf' : m[2].replace('jpeg', 'jpg');
  const file = `payment_${id}_${user.username}.${ext}`;
  fs.writeFileSync(path.join(SLIP_DIR, file), buf);
  db.prepare('UPDATE payments SET slip_file=? WHERE id=?').run(file, id);

  // แอปบนคอม: ส่งสลิปไปศูนย์สมาชิก (Google Drive + Sheet ของ TESR) ถ้าส่งไม่ได้ให้ลูกค้าลองใหม่
  if (license.enabled()) {
    try { await license.submitPayment(user, get(id), { buf, name: file, mime: m[1] }); }
    catch (e) { db.prepare('DELETE FROM payments WHERE id=?').run(id); try { fs.unlinkSync(path.join(SLIP_DIR, file)); } catch {} throw e; }
    return get(id);
  }
  // ส่งไป Google Drive + Sheet (ถ้าตั้งค่าไว้) — ล้มเหลวก็ไม่กระทบลูกค้า แอดมินยังตรวจในเว็บได้
  if (google.configured()) {
    try {
      const up = await google.uploadSlip(buf, file, m[1]);
      db.prepare('UPDATE payments SET slip_url=? WHERE id=?').run(up.url, id);
      const row = await google.appendRow([
        id, fmtTH(now()), user.username, user.email, billing.PLANS[plan].name, months, amount,
        'โอนเงิน/พร้อมเพย์', fmtTH(transfer_at), up.url ? `=HYPERLINK("${up.url}","ดูสลิป")` : '', STATUS_TH.pending, '', '', note || '',
      ]);
      db.prepare('UPDATE payments SET sheet_row=? WHERE id=?').run(row, id);
    } catch (e) { console.error('Google sync (submit):', e.message); }
  }

  await tryAutoApprove(id);
  return get(id);
}

// ---------- แอดมินตรวจ ----------
function get(id) { return db.prepare('SELECT p.*, u.username, u.email FROM payments p JOIN users u ON u.id=p.user_id WHERE p.id=?').get(id); }

async function approve(id, adminName, { auto = false } = {}) {
  const p = get(id);
  if (!p) throw new Error('ไม่พบรายการ');
  if (p.status !== 'pending') throw new Error(`รายการนี้${STATUS_TH[p.status]}ไปแล้ว`);
  const ok = db.prepare("UPDATE payments SET status='approved', reviewed_by=?, reviewed_at=?, auto_verified=? WHERE id=? AND status='pending'")
    .run(adminName, now(), auto ? 1 : 0, id);
  if (!ok.changes) throw new Error('รายการถูกตรวจไปแล้ว');
  billing.activate(p.user_id, p.plan, auto ? 'auto' : 'manual', `payment:${id}`, p.months);
  await pushStatus(id);
  return get(id);
}

async function reject(id, adminName, reason) {
  const p = get(id);
  if (!p || p.status !== 'pending') throw new Error('รายการนี้ตรวจไปแล้วหรือไม่พบ');
  db.prepare("UPDATE payments SET status='rejected', reviewed_by=?, reviewed_at=?, reject_reason=? WHERE id=?").run(adminName, now(), reason || 'ไม่พบยอดเงินเข้า', id);
  await pushStatus(id);
  return get(id);
}

async function pushStatus(id) {
  const p = get(id);
  if (!google.configured() || !p.sheet_row) return;
  try { await google.updateCells(`K${p.sheet_row}:N${p.sheet_row}`, [[STATUS_TH[p.status], p.reviewed_by || '', fmtTH(p.reviewed_at), p.reject_reason || p.note || '']]); }
  catch (e) { console.error('Google sync (status):', e.message); }
}

// แอดมินแก้สถานะในชีตเป็น "อนุมัติ"/"ปฏิเสธ" เอง -> ระบบอ่านแล้วทำตามทุก 1 นาที
async function syncFromSheet() {
  if (!google.configured()) return;
  const rows = await google.readRows();
  for (const r of rows) {
    const id = Number(r[0]); const st = TH_STATUS[(r[10] || '').trim()];
    if (!id || !st || st === 'pending') continue;
    const p = get(id);
    if (!p || p.status !== 'pending') continue;
    const who = r[11] || 'แอดมิน (Google Sheet)';
    if (st === 'approved') await approve(id, who).catch(e => console.error(e.message));
    if (st === 'rejected') await reject(id, who, r[13]).catch(e => console.error(e.message));
  }
}

// ---------- อนาคต: อนุมัติอัตโนมัติ ----------
// ใส่ตัวตรวจสลิป เช่น บริการตรวจสลิปผ่าน QR, API ธนาคาร (แจ้งเงินเข้า), หรือ payment gateway
// แต่ละตัวต้องคืน { verified: true/false, amount, ref }
const AUTO_VERIFIERS = [
  // async (payment, slipBuffer) => { ...เรียก API ตรวจสลิป... return { verified, amount, ref } },
];
async function tryAutoApprove(id) {
  if (process.env.AUTO_APPROVE !== '1' || !AUTO_VERIFIERS.length) return;
  const p = get(id);
  const buf = fs.readFileSync(path.join(SLIP_DIR, p.slip_file));
  for (const v of AUTO_VERIFIERS) {
    try {
      const r = await v(p, buf);
      if (r.verified && Number(r.amount) >= p.amount) return approve(id, 'ระบบอัตโนมัติ', { auto: true });
    } catch (e) { console.error('auto verify:', e.message); }
  }
}

function slipPath(p) { return p.slip_file ? path.join(SLIP_DIR, p.slip_file) : null; }

function start() {
  if (license.isDesktop()) return license.start(); // แอปบนคอม: ดึงผลอนุมัติจากศูนย์สมาชิกแทน
  setInterval(() => syncFromSheet().catch(e => console.error('Google sync (read):', e.message)), 60000);
}

module.exports = { price, bankInfo, submit, approve, reject, get, slipPath, start, STATUS_TH, DISCOUNT };
