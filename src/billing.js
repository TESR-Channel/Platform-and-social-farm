// ระบบแพ็กเกจรายเดือน
// - ทุกแพ็กเกจ "ช่องไม่จำกัด" ตามที่ต้องการ แต่ต่างกันที่จำนวนมือถือ, จำนวนโพสต์ต่อเดือน, จำนวนงานที่รันพร้อมกัน
// - โหมด mock: กดชำระแล้วเปิดใช้ทันที (ไว้ทดสอบ)
// - โหมด stripe: ตั้ง STRIPE_SECRET_KEY + STRIPE_PRICE_* แล้วจะสร้างหน้า Checkout จริง (รองรับบัตร/PromptPay)
const { db } = require('./db');

const PLANS = {
  starter: { name: 'Starter', priceTHB: 990,  devices: 5,   postsPerMonth: 3000,   concurrency: 5,  aiCaptions: true },
  pro:     { name: 'Pro',     priceTHB: 2990, devices: 30,  postsPerMonth: 30000,  concurrency: 20, aiCaptions: true },
  agency:  { name: 'Agency',  priceTHB: 9900, devices: 200, postsPerMonth: 300000, concurrency: 60, aiCaptions: true },
};

function activeSubscription(userId) {
  return db.prepare(`SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active','trialing')
                     AND current_period_end > ? ORDER BY id DESC LIMIT 1`).get(userId, new Date().toISOString()) || null;
}

function startTrial(userId) {
  const end = new Date(Date.now() + 7 * 864e5).toISOString();
  db.prepare(`INSERT INTO subscriptions (user_id, plan, status, current_period_end) VALUES (?, 'starter', 'trialing', ?)`).run(userId, end);
}

function activate(userId, plan, provider = 'mock', ref = null) {
  const cur = activeSubscription(userId);
  const base = cur && cur.status === 'active' ? new Date(cur.current_period_end).getTime() : Date.now();
  const end = new Date(base + 30 * 864e5).toISOString();
  db.prepare(`UPDATE subscriptions SET status = 'canceled' WHERE user_id = ? AND status IN ('active','trialing')`).run(userId);
  db.prepare(`INSERT INTO subscriptions (user_id, plan, status, current_period_end, provider, provider_ref) VALUES (?,?,?,?,?,?)`)
    .run(userId, plan, 'active', end, provider, ref);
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

module.exports = { PLANS, activeSubscription, startTrial, activate, createCheckout, usage };
