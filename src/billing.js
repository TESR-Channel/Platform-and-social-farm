// ระบบแพ็กเกจรายเดือน
// - ทุกแพ็กเกจ "ช่องไม่จำกัด" ตามที่ต้องการ แต่ต่างกันที่จำนวนมือถือ, จำนวนโพสต์ต่อเดือน, จำนวนงานที่รันพร้อมกัน
// - ตอนนี้: ลูกค้าโอนเงิน + แนบสลิป -> แอดมินตรวจแล้วกดอนุมัติ (ดู payments.js)
// - อนาคต: ตัดบัตรอัตโนมัติผ่าน Stripe (ตั้ง STRIPE_SECRET_KEY + STRIPE_PRICE_*) หรือตรวจสลิปอัตโนมัติ
// - ต้องจ่ายก่อนจึงใช้งานได้ (ตั้ง TRIAL_DAYS ถ้าอยากให้ทดลองใช้ฟรี)
const { db } = require('./db');

const PLANS = {
  starter: { name: 'Starter', priceTHB: 990,  devices: 5,   postsPerMonth: 3000,   concurrency: 5,  aiCaptions: true },
  pro:     { name: 'Pro',     priceTHB: 2990, devices: 30,  postsPerMonth: 30000,  concurrency: 20, aiCaptions: true },
  agency:  { name: 'Agency',  priceTHB: 9900, devices: 200, postsPerMonth: 300000, concurrency: 60, aiCaptions: true },
};

// แอปบนคอมที่ยังไม่ได้เชื่อมศูนย์สมาชิก (Google Sheet) = เปิดใช้ได้เต็มที่ไว้ทดสอบ
const UNLOCKED = { id: 0, plan: 'agency', status: 'active', current_period_end: '2099-12-31T00:00:00.000Z', provider: 'unlocked' };
function activeSubscription(userId) {
  if (require('./license').mode() === 'unlocked') return UNLOCKED;
  return db.prepare(`SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active','trialing')
                     AND current_period_end > ? ORDER BY id DESC LIMIT 1`).get(userId, new Date().toISOString()) || null;
}

function startTrial(userId) {
  const days = Number(process.env.TRIAL_DAYS || 0);
  if (!days) return;
  const end = new Date(Date.now() + days * 864e5).toISOString();
  db.prepare(`INSERT INTO subscriptions (user_id, plan, status, current_period_end) VALUES (?, 'starter', 'trialing', ?)`).run(userId, end);
}

// ต่ออายุ: ถ้ายังไม่หมด ต่อจากวันหมดเดิม ถ้าหมดแล้ว นับจากวันนี้
function activate(userId, plan, provider = 'manual', ref = null, months = 1) {
  const cur = activeSubscription(userId);
  const base = cur && cur.status === 'active' ? new Date(cur.current_period_end).getTime() : Date.now();
  const end = new Date(base + 30 * 864e5 * months).toISOString();
  db.prepare(`UPDATE subscriptions SET status = 'canceled' WHERE user_id = ? AND status IN ('active','trialing')`).run(userId);
  db.prepare(`INSERT INTO subscriptions (user_id, plan, status, current_period_end, provider, provider_ref) VALUES (?,?,?,?,?,?)`)
    .run(userId, plan, 'active', end, provider, ref);
}

// สถานะล่าสุด (รวมที่หมดอายุแล้ว) ไว้โชว์ข้อความเตือน
function latestSubscription(userId) {
  return db.prepare('SELECT * FROM subscriptions WHERE user_id=? ORDER BY id DESC LIMIT 1').get(userId) || null;
}

async function createCheckout(user, plan, origin) {
  const key = process.env.STRIPE_SECRET_KEY;
  const price = process.env[`STRIPE_PRICE_${plan.toUpperCase()}`];
  if (!key || !price) return { mode: 'mock' };
  const body = new URLSearchParams({
    mode: 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    customer_email: user.email,
    client_reference_id: String(user.id),
    'metadata[plan]': plan,
    success_url: `${origin}/#billing?paid=1`,
    cancel_url: `${origin}/#billing`,
  });
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'Stripe error');
  return { mode: 'stripe', url: j.url };
}

function usage(userId) {
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const posts = db.prepare(`SELECT COUNT(*) c FROM job_items i JOIN jobs j ON j.id = i.job_id
                            WHERE j.user_id = ? AND i.status = 'done' AND i.finished_at >= ?`).get(userId, monthStart.toISOString()).c;
  const devices = db.prepare('SELECT COUNT(*) c FROM devices WHERE user_id = ?').get(userId).c;
  const channels = db.prepare('SELECT COUNT(*) c FROM channels WHERE user_id = ?').get(userId).c;
  return { posts, devices, channels };
}

module.exports = { PLANS, latestSubscription, activeSubscription, startTrial, activate, createCheckout, usage };
