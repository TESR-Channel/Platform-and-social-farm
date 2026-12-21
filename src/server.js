const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { db, now } = require('./db');
const { hashPassword, verifyPassword, createSession, requireAuth, requireSubscription } = require('./auth');
const billing = require('./billing');
const worker = require('./worker');
const { generateCaptions } = require('./captions');
const version = require('./version');
const conn = require('./connection');
const payments = require('./payments');
const fs = require('fs');
const remote = require('./remote');
const { TOOLS } = require('./tools');
const ai = require('./ai');
const license = require('./license');

const app = express();
app.use(express.json({ limit: '15mb' }));
app.use(express.text({ type: 'text/csv', limit: '20mb' }));
app.use('/api/agent/frame', express.raw({ type: ['image/*'], limit: '12mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req, res)).catch(e => res.status(400).json({ error: e.message }));
const uid = req => req.user.id;
const token = p => `${p}_${crypto.randomBytes(20).toString('hex')}`;

// ================= บัญชีผู้ใช้ =================
app.post('/api/signup', wrap(async (req, res) => {
  const { email, username, password } = req.body;
  if (!email || !username || !password || password.length < 8) throw new Error('กรอกข้อมูลให้ครบ รหัสผ่านอย่างน้อย 8 ตัว');
  const r = db.prepare('INSERT INTO users (email, username, password_hash) VALUES (?,?,?)').run(email.trim().toLowerCase(), username.trim(), hashPassword(password));
  billing.startTrial(Number(r.lastInsertRowid));      // ทดลองใช้ฟรีถ้าตั้ง TRIAL_DAYS
  // แอปบนคอม: ลงทะเบียนกับศูนย์สมาชิก (Google Sheet) — ออฟไลน์ก็สมัครได้ จะลงทะเบียนให้ตอนเข้าสู่ระบบครั้งถัดไป
  try { await license.register(db.prepare('SELECT * FROM users WHERE id=?').get(Number(r.lastInsertRowid)), password); }
  catch (e) {
    if (!e.offline) { db.prepare('DELETE FROM users WHERE id=?').run(Number(r.lastInsertRowid)); throw e; } // เช่น อีเมลนี้เป็นของคนอื่น
    console.error('license register:', e.message);
  }
  const t = createSession(Number(r.lastInsertRowid));
  res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`);
  res.json({ ok: true });
}));

app.post('/api/login', wrap(async (req, res) => {
  const { username, password } = req.body;
  const u = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(username, (username || '').toLowerCase());
  if (!u || !verifyPassword(password, u.password_hash)) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  await license.ensureKey(u, password);
  res.setHeader('Set-Cookie', `sid=${createSession(u.id)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`);
  res.json({ ok: true });
}));

app.post('/api/logout', requireAuth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  res.json({ ok: true });
});

const lastRefresh = new Map();
app.get('/api/me', requireAuth, wrap(async (req, res) => {
  // แอปบนคอม: มีสลิปรอตรวจ -> ถามศูนย์สมาชิกบ่อยขึ้น (ทุก 30 วิ) ให้เปิดใช้งานทันทีที่แอดมินอนุมัติในชีต
  if (license.enabled() && Date.now() - (lastRefresh.get(uid(req)) || 0) > 30000
      && db.prepare("SELECT 1 FROM payments WHERE user_id=? AND status='pending'").get(uid(req))) {
    lastRefresh.set(uid(req), Date.now());
    await license.refresh(uid(req)).catch(() => {});
  }
  const sub = billing.activeSubscription(uid(req));
  const last = billing.latestSubscription(uid(req));
  const pending = db.prepare("SELECT id, plan, months, amount, created_at FROM payments WHERE user_id=? AND status='pending' ORDER BY id DESC LIMIT 1").get(uid(req));
  res.json({ user: req.user, subscription: sub, lastSubscription: last, pendingPayment: pending || null,
    plan: sub ? { id: sub.plan, ...billing.PLANS[sub.plan] } : null, usage: billing.usage(uid(req)), version: version.current(), license: license.info() });
}));

// ================= เวอร์ชัน + อัปเดต =================
app.get('/api/version', wrap(async (req, res) => res.json(await version.status(req.query.force === '1'))));
app.post('/api/admin/update', requireAuth, wrap(async (req, res) => {
  // แอปบนคอม: เจ้าของเครื่องกดอัปเดตเองได้ / เว็บเซิร์ฟเวอร์: เฉพาะแอดมิน
  if (req.user.role !== 'admin' && !version.desktop()) throw new Error('เฉพาะแอดมิน');
  const s = await version.status(true);
  if (!s.updateAvailable) throw new Error(s.online ? 'เป็นเวอร์ชันล่าสุดแล้ว' : `เช็กเวอร์ชันไม่ได้: ${s.error}`);
  if (s.desktop?.manual) throw new Error('เครื่อง Mac ต้องดาวน์โหลดตัวติดตั้งใหม่จากหน้า Releases');
  await version.selfUpdate();
  res.json({ ok: true, from: s.current, to: s.latest, message: 'อัปเดตแล้ว ระบบกำลังรีสตาร์ต' });
}));

// ================= ชำระเงิน (แนบสลิป -> แอดมินอนุมัติ) =================
app.get('/api/payments/info', requireAuth, (req, res) => {
  const prices = {};
  for (const k of Object.keys(billing.PLANS)) prices[k] = Object.fromEntries(Object.keys(payments.DISCOUNT).map(m => [m, payments.price(k, Number(m))]));
  res.json({ ...payments.bankInfo(), prices });
});
app.get('/api/payments', requireAuth, (req, res) => {
  res.json(db.prepare('SELECT id, plan, months, amount, status, reject_reason, created_at, reviewed_at FROM payments WHERE user_id=? ORDER BY id DESC LIMIT 50').all(uid(req)));
});
app.post('/api/payments', requireAuth, wrap(async (req, res) => res.json(await payments.submit(req.user, req.body))));
app.get('/api/payments/:id/slip', requireAuth, (req, res) => {
  const p = payments.get(Number(req.params.id));
  if (!p || (p.user_id !== uid(req) && req.user.role !== 'admin')) return res.status(404).end();
  const f = payments.slipPath(p);
  if (!f || !fs.existsSync(f)) return p.slip_url ? res.redirect(p.slip_url) : res.status(404).end();
  res.sendFile(f);
});

// ================= แพ็กเกจ / ชำระเงิน =================
app.get('/api/plans', (req, res) => res.json(billing.PLANS));

app.post('/api/billing/checkout', requireAuth, wrap(async (req, res) => {
  const { plan } = req.body;
  if (!billing.PLANS[plan]) throw new Error('ไม่พบแพ็กเกจ');
  // อนาคต: ตัดบัตรอัตโนมัติ (เปิดเมื่อตั้งค่า Stripe) ตอนนี้ใช้การโอน + แนบสลิป
  const r = await billing.createCheckout(req.user, plan, `${req.protocol}://${req.get('host')}`);
  if (r.mode === 'mock') throw new Error('ยังไม่เปิดตัดบัตรอัตโนมัติ กรุณาโอนเงินแล้วแนบสลิป');
  res.json(r);
}));

// Stripe webhook: ต่ออายุอัตโนมัติทุกเดือนเมื่อ Stripe ตัดบัตรสำเร็จ
// (โปรดักชันต้องตรวจลายเซ็น Stripe-Signature ด้วย STRIPE_WEBHOOK_SECRET)
app.post('/api/billing/stripe-webhook', wrap((req, res) => {
  const ev = req.body;
  if (ev.type === 'checkout.session.completed' || ev.type === 'invoice.paid') {
    const o = ev.data.object;
    const userId = Number(o.client_reference_id || o.metadata?.user_id);
    if (userId) billing.activate(userId, o.metadata?.plan || 'starter', 'stripe', o.subscription);
  }
  res.json({ received: true });
}));

// ================= แอดมิน (เจ้าของระบบ) =================
app.get('/api/admin/users', requireAuth, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'เฉพาะแอดมิน' });
  const rows = db.prepare(`SELECT u.id, u.username, u.email, u.created_at,
      (SELECT plan FROM subscriptions s WHERE s.user_id=u.id ORDER BY id DESC LIMIT 1) plan,
      (SELECT current_period_end FROM subscriptions s WHERE s.user_id=u.id ORDER BY id DESC LIMIT 1) sub_end,
      (SELECT COUNT(*) FROM channels c WHERE c.user_id=u.id) channels,
      (SELECT COUNT(*) FROM devices d WHERE d.user_id=u.id) devices
    FROM users u ORDER BY u.id DESC`).all();
  res.json(rows);
});
app.post('/api/admin/grant', requireAuth, wrap((req, res) => {
  if (req.user.role !== 'admin') throw new Error('เฉพาะแอดมิน');
  billing.activate(Number(req.body.user_id), req.body.plan, 'manual', `admin:${req.user.username}`, Number(req.body.months) || 1);
  res.json({ ok: true });
}));
const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'เฉพาะแอดมิน' }));
app.get('/api/admin/payments', requireAuth, adminOnly, (req, res) => {
  const st = req.query.status;
  res.json(db.prepare(`SELECT p.*, u.username, u.email,
      (SELECT substr(current_period_end,1,10) FROM subscriptions s WHERE s.user_id=p.user_id ORDER BY s.id DESC LIMIT 1) sub_end
    FROM payments p JOIN users u ON u.id=p.user_id ${st ? 'WHERE p.status=?' : ''} ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END, p.id DESC LIMIT 200`).all(...(st ? [st] : [])));
});
app.post('/api/admin/payments/:id/approve', requireAuth, adminOnly, wrap(async (req, res) => res.json(await payments.approve(Number(req.params.id), req.user.username))));
app.post('/api/admin/payments/:id/reject', requireAuth, adminOnly, wrap(async (req, res) => res.json(await payments.reject(Number(req.params.id), req.user.username, req.body.reason))));
app.get('/api/admin/summary', requireAuth, adminOnly, (req, res) => {
  const t = new Date().toISOString(), in7 = new Date(Date.now() + 7 * 864e5).toISOString();
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  res.json({
    pending: db.prepare("SELECT COUNT(*) c FROM payments WHERE status='pending'").get().c,
    revenueMonth: db.prepare("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE status='approved' AND reviewed_at>=?").get(month.toISOString()).s,
    activeCustomers: db.prepare("SELECT COUNT(DISTINCT user_id) c FROM subscriptions WHERE status IN ('active','trialing') AND current_period_end>?").get(t).c,
    expiringSoon: db.prepare("SELECT COUNT(DISTINCT user_id) c FROM subscriptions WHERE status='active' AND current_period_end BETWEEN ? AND ?").get(t, in7).c,
    customers: db.prepare("SELECT COUNT(*) c FROM users WHERE role='customer'").get().c,
    googleSheet: require('./google').configured(),
  });
});

// ฟีเจอร์ทั้งหมดด้านล่างต้องมีแพ็กเกจที่ยังใช้งานได้
const guard = [requireAuth, requireSubscription];

// ================= แพลตฟอร์ม (คู่มือแยกตามแพลตฟอร์ม) =================
app.get('/api/platforms', (req, res) => res.json(worker.PLATFORMS));

// ================= ช่อง (ไม่จำกัดจำนวน) =================
app.get('/api/channels', guard, (req, res) => {
  const { platform, grp, q, network_group_id } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(500, Number(req.query.limit) || 50);
  const w = ['c.user_id = ?'], a = [uid(req)];
  if (platform) { w.push('c.platform = ?'); a.push(platform); }
  if (grp) { w.push('c.grp = ?'); a.push(grp); }
  if (network_group_id) { w.push('d.group_id = ?'); a.push(Number(network_group_id)); }
  if (q) { w.push('(c.name LIKE ? OR c.handle LIKE ?)'); a.push(`%${q}%`, `%${q}%`); }
  if (req.query.conn === 'bad') w.push(`(${conn.EFFECTIVE_SQL}) IN (${conn.BAD.map(x => `'${x}'`).join(',')})`);
  else if (req.query.conn) { w.push(`(${conn.EFFECTIVE_SQL}) = ?`); a.push(req.query.conn); }
  const from = `FROM channels c LEFT JOIN devices d ON d.id = c.device_id LEFT JOIN network_groups g ON g.id = d.group_id WHERE ${w.join(' AND ')}`;
  const total = db.prepare(`SELECT COUNT(*) c ${from}`).get(...a).c;
  const rows = db.prepare(`SELECT c.id, c.platform, c.name, c.handle, c.grp, c.method, c.device_id, c.affiliate_enabled, c.status,
      (c.access_token IS NOT NULL) connected, ${conn.EFFECTIVE_SQL} conn, c.conn_error, c.conn_checked_at, d.status device_status, d.name device_name, g.name group_name, g.network_label
      ${from} ORDER BY c.id LIMIT ? OFFSET ?`).all(...a, limit, (page - 1) * limit);
  res.json({ total, page, limit, rows });
});

app.get('/api/channels/stats', guard, (req, res) => {
  res.json({
    byPlatform: db.prepare('SELECT platform, COUNT(*) c FROM channels WHERE user_id=? GROUP BY platform').all(uid(req)),
    byGroup: db.prepare('SELECT grp, COUNT(*) c FROM channels WHERE user_id=? GROUP BY grp ORDER BY grp').all(uid(req)),
  });
});

app.get('/api/channels/connection', guard, (req, res) => res.json({ ...conn.summary(uid(req)), labels: conn.LABEL }));
app.post('/api/channels/check', guard, wrap(async (req, res) => res.json(await conn.checkChannels(uid(req), req.body.ids))));
app.post('/api/channels/:id/connect', guard, wrap(async (req, res) => {
  const id = Number(req.params.id);
  db.prepare("UPDATE channels SET access_token=?, external_id=COALESCE(?, external_id), conn_status='unknown' WHERE id=? AND user_id=?")
    .run(req.body.access_token || null, req.body.external_id || null, id, uid(req));
  await conn.checkChannels(uid(req), [id]);
  await new Promise(r => setTimeout(r, 1500));
  res.json(db.prepare(`SELECT ${conn.EFFECTIVE_SQL} conn, c.conn_error FROM channels c LEFT JOIN devices d ON d.id=c.device_id WHERE c.id=?`).get(id));
}));

const methodFor = p => (worker.PLATFORMS[p] ? worker.PLATFORMS[p].method : null);
function insertChannel(userId, c) {
  if (!methodFor(c.platform)) throw new Error(`แพลตฟอร์มไม่ถูกต้อง: ${c.platform}`);
  if (c.method && !['api', 'device'].includes(c.method)) throw new Error('วิธีโพสต์ต้องเป็น api หรือ device');
  if (c.method === 'device' || (!c.method && methodFor(c.platform) === 'device')) c.method = 'device';
  return db.prepare(`INSERT INTO channels (user_id, platform, name, handle, grp, method, device_id, access_token, external_id, affiliate_enabled)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(userId, c.platform, c.name, c.handle || null, c.grp || null, c.method || methodFor(c.platform),
    c.device_id ? Number(c.device_id) : null, c.access_token || null, c.external_id || null, c.affiliate_enabled ? 1 : 0);
}

app.post('/api/channels', guard, wrap((req, res) => res.json({ id: Number(insertChannel(uid(req), req.body).lastInsertRowid) })));

// นำเข้าทีละเป็นพันช่องด้วย CSV: platform,name,handle,grp,device_serial,external_id,access_token,affiliate
app.post('/api/channels/import', guard, wrap((req, res) => {
  const lines = String(req.body.csv || req.body).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (/^platform/i.test(lines[0])) lines.shift();
  const devBySerial = Object.fromEntries(db.prepare('SELECT serial, id FROM devices WHERE user_id=?').all(uid(req)).map(d => [d.serial, d.id]));
  let ok = 0; const errors = [];
  db.exec('BEGIN');
  lines.forEach((l, i) => {
    const [platform, name, handle, grp, serial, external_id, access_token, aff] = l.split(',').map(s => (s || '').trim());
    try { insertChannel(uid(req), { platform: platform.toLowerCase(), name, handle, grp, device_id: devBySerial[serial], external_id, access_token, affiliate_enabled: aff === '1' }); ok++; }
    catch (e) { errors.push(`แถว ${i + 1}: ${e.message}`); }
  });
  db.exec('COMMIT');
  res.json({ imported: ok, errors: errors.slice(0, 50) });
}));

app.patch('/api/channels/:id', guard, wrap((req, res) => {
  if ('method' in req.body && !['api', 'device'].includes(req.body.method)) throw new Error('วิธีโพสต์ต้องเป็น api หรือ device');
  const f = ['name', 'handle', 'grp', 'method', 'device_id', 'access_token', 'external_id', 'affiliate_enabled', 'status'].filter(k => k in req.body);
  if (!f.length) return res.json({ ok: true });
  db.prepare(`UPDATE channels SET ${f.map(k => `${k}=?`).join(',')} WHERE id=? AND user_id=?`).run(...f.map(k => req.body[k]), Number(req.params.id), uid(req));
  res.json({ ok: true });
}));

app.post('/api/channels/bulk-delete', guard, wrap((req, res) => {
  const ids = (req.body.ids || []).map(Number);
  const r = db.prepare(`DELETE FROM channels WHERE user_id=? AND id IN (${ids.map(() => '?').join(',') || 'NULL'})`).run(uid(req), ...ids);
  res.json({ deleted: r.changes });
}));

// ================= กลุ่มเครือข่าย (Wi-Fi/เราเตอร์) + มือถือ =================
app.get('/api/groups', guard, (req, res) => {
  const rows = db.prepare(`SELECT g.*, (SELECT COUNT(*) FROM devices d WHERE d.group_id=g.id) devices,
      (SELECT COUNT(*) FROM devices d WHERE d.group_id=g.id AND d.status!='offline') devices_online
    FROM network_groups g WHERE g.user_id=? ORDER BY g.id`).all(uid(req));
  // เตือนถ้ามีหลายกลุ่มออกเน็ตด้วย IP เดียวกัน (แปลว่าไม่ได้แยกเน็ตจริง)
  const ipCount = {}; rows.forEach(r => { if (r.public_ip) ipCount[r.public_ip] = (ipCount[r.public_ip] || 0) + 1; });
  rows.forEach(r => { r.ip_shared = r.public_ip && ipCount[r.public_ip] > 1; });
  res.json(rows);
});
app.post('/api/groups', guard, wrap((req, res) => {
  const t = token('grp');
  const r = db.prepare('INSERT INTO network_groups (user_id, name, network_label, agent_token) VALUES (?,?,?,?)').run(uid(req), req.body.name, req.body.network_label || null, t);
  res.json({ id: Number(r.lastInsertRowid), agent_token: t });
}));
app.delete('/api/groups/:id', guard, (req, res) => {
  db.prepare('DELETE FROM network_groups WHERE id=? AND user_id=?').run(Number(req.params.id), uid(req));
  res.json({ ok: true });
});

app.get('/api/devices', guard, (req, res) => {
  const w = ['d.user_id=?'], a = [uid(req)];
  if (req.query.group_id) { w.push('d.group_id=?'); a.push(Number(req.query.group_id)); }
  res.json(db.prepare(`SELECT d.id, d.name, d.serial, d.status, d.last_seen, d.group_id, g.name group_name, g.network_label,
      d.screenshot IS NOT NULL has_screen,
      (SELECT COUNT(*) FROM channels c WHERE c.device_id=d.id) channels,
      (SELECT c.name FROM job_items i JOIN channels c ON c.id=i.channel_id WHERE i.device_id=d.id AND i.status='running' LIMIT 1) working_on
    FROM devices d LEFT JOIN network_groups g ON g.id=d.group_id WHERE ${w.join(' AND ')} ORDER BY d.group_id, d.id`).all(...a));
});
app.get('/api/devices/:id/screen', guard, (req, res) => {
  const d = db.prepare('SELECT screenshot FROM devices WHERE id=? AND user_id=?').get(Number(req.params.id), uid(req));
  res.json({ screenshot: d?.screenshot || null });
});
// ---------- รีโมทหน้าจอ ----------
const ownDevice = (req) => db.prepare(`SELECT d.*, g.agent_token FROM devices d LEFT JOIN network_groups g ON g.id=d.group_id WHERE d.id=? AND d.user_id=?`).get(Number(req.params.id), uid(req));
app.post('/api/devices/:id/live', guard, (req, res) => {
  const d = ownDevice(req); if (!d) return res.status(404).json({ error: 'ไม่พบอุปกรณ์' });
  remote.touch(d.id); res.json({ ok: true, status: d.status });
});
app.get('/api/devices/:id/frame', guard, (req, res) => {
  const d = ownDevice(req); if (!d) return res.status(404).end();
  remote.touch(d.id);
  const f = (d.agent_token || '').startsWith('sim_') ? remote.simFrame(d, worker.simState.get(d.id)) : remote.getFrame(d.id);
  if (!f) return res.status(204).end();
  res.setHeader('Content-Type', f.type); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Frame-Age', String(Date.now() - f.ts));
  res.end(f.buf);
});
app.post('/api/devices/:id/input', guard, wrap((req, res) => {
  const d = ownDevice(req); if (!d) throw new Error('ไม่พบอุปกรณ์');
  if (d.status === 'offline') throw new Error('อุปกรณ์ออฟไลน์');
  const cmd = req.body;
  if (cmd.type === 'install' && !/^data:.*;base64,/.test(cmd.apk || '')) throw new Error('ไฟล์ APK ไม่ถูกต้อง');
  if ((d.agent_token || '').startsWith('sim_')) { remote.simApply(d.id, cmd); return res.json({ ok: true, simulated: true }); }
  res.json({ ok: true, id: remote.enqueue(d.id, cmd, req.user) });
}));
app.get('/api/devices/:id/log', guard, (req, res) => { const d = ownDevice(req); res.json(d ? remote.getLog(d.id) : []); });

app.post('/api/devices', guard, wrap((req, res) => {
  const limit = billing.PLANS[req.subscription?.plan || 'agency'].devices;
  if (billing.usage(uid(req)).devices >= limit) throw new Error(`แพ็กเกจนี้ใช้มือถือได้ ${limit} เครื่อง กรุณาอัปเกรด`);
  const r = db.prepare('INSERT INTO devices (user_id, group_id, name, serial) VALUES (?,?,?,?)').run(uid(req), req.body.group_id || null, req.body.name, req.body.serial || null);
  res.json({ id: Number(r.lastInsertRowid) });
}));

// ================= API สำหรับโปรแกรม agent ของแต่ละกลุ่มเน็ต =================
function agentAuth(req, res, next) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  const g = db.prepare('SELECT * FROM network_groups WHERE agent_token=?').get(t);
  if (!g) return res.status(401).json({ error: 'agent token ไม่ถูกต้อง' });
  req.group = g; next();
}
// agent ส่งรายชื่อมือถือที่เสียบอยู่ + ภาพหน้าจอ ทุก ~10 วิ
app.post('/api/agent/heartbeat', agentAuth, wrap((req, res) => {
  const g = req.group, t = now();
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  db.prepare("UPDATE network_groups SET agent_status='online', last_seen=?, public_ip=?, agent_version=? WHERE id=?").run(t, req.body.public_ip || ip, req.body.agent_version || null, g.id);
  const out = [];
  for (const d of req.body.devices || []) {
    let dev = db.prepare('SELECT * FROM devices WHERE user_id=? AND serial=?').get(g.user_id, d.serial);
    if (!dev) {
      const r = db.prepare('INSERT INTO devices (user_id, group_id, name, serial) VALUES (?,?,?,?)').run(g.user_id, g.id, d.model || d.serial, d.serial);
      dev = { id: Number(r.lastInsertRowid) };
    }
    db.prepare(`UPDATE devices SET group_id=?, last_seen=?, status=CASE WHEN status='busy' THEN 'busy' ELSE 'online' END ${d.screenshot ? ', screenshot=?' : ''} WHERE id=?`)
      .run(...[g.id, t, ...(d.screenshot ? [d.screenshot] : []), dev.id]);
    out.push({ serial: d.serial, deviceId: dev.id });
  }
  const latest = version.agentVersion();
  const update = g.update_requested || (req.body.agent_version && version.newer(latest, req.body.agent_version));
  if (g.update_requested) db.prepare('UPDATE network_groups SET update_requested=0 WHERE id=?').run(g.id);
  res.json({ ok: true, devices: out, checks: conn.pendingDeviceChecks(g.id), latestAgentVersion: latest, update: !!update });
}));
// agent ถามถี่ๆ ว่ามีคนเปิดดูหน้าจอเครื่องไหน + คำสั่งรีโมทที่รอ
app.post('/api/agent/sync', agentAuth, (req, res) => {
  const out = {};
  for (const serial of req.body.serials || []) {
    const d = db.prepare('SELECT id FROM devices WHERE group_id=? AND serial=?').get(req.group.id, serial);
    if (d) out[serial] = { live: remote.isLive(d.id), commands: remote.take(d.id) };
  }
  res.json(out);
});
app.post('/api/agent/frame', agentAuth, (req, res) => {
  const d = db.prepare('SELECT id FROM devices WHERE group_id=? AND serial=?').get(req.group.id, req.query.serial);
  if (d && Buffer.isBuffer(req.body)) remote.putFrame(d.id, req.body, req.headers['content-type'], Number(req.query.w), Number(req.query.h));
  res.json({ ok: true });
});
app.post('/api/agent/log', agentAuth, (req, res) => {
  const d = db.prepare('SELECT id FROM devices WHERE group_id=? AND serial=?').get(req.group.id, req.body.serial);
  if (d) remote.log(d.id, req.body.text);
  res.json({ ok: true });
});

// ผลการเช็กว่ามือถือล็อกอินช่อง TikTok นั้นอยู่จริงไหม
app.post('/api/agent/check-result', agentAuth, wrap((req, res) => {
  const ch = db.prepare('SELECT c.id FROM channels c JOIN devices d ON d.id=c.device_id WHERE c.id=? AND d.group_id=?').get(Number(req.body.channelId), req.group.id);
  if (ch) conn.setStatus(ch.id, req.body.ok ? 'ok' : (req.body.status || 'not_logged_in'), req.body.error || null);
  res.json({ ok: true });
}));
// ไฟล์ agent เวอร์ชันล่าสุด (agent ดาวน์โหลดไปอัปเดตตัวเอง)
const AGENT_FILES = ['agent.js', 'core.js', 'version.json', 'flows/tiktok.json', 'flows/youtube.json', 'flows/facebook.json', 'flows/instagram.json'];
app.get('/api/agent/files', agentAuth, (req, res) => res.json(AGENT_FILES));
app.get('/api/agent/file', agentAuth, (req, res) => {
  if (!AGENT_FILES.includes(req.query.name)) return res.status(404).end();
  res.sendFile(path.join(__dirname, '..', 'agent', req.query.name));
});
app.post('/api/groups/:id/update-agent', guard, (req, res) => {
  db.prepare('UPDATE network_groups SET update_requested=1 WHERE id=? AND user_id=?').run(Number(req.params.id), uid(req));
  res.json({ ok: true });
});
app.post('/api/agent/claim', agentAuth, wrap((req, res) => {
  const dev = db.prepare('SELECT id FROM devices WHERE group_id=? AND serial=?').get(req.group.id, req.body.serial);
  res.json({ task: dev ? worker.claimForDevice(dev.id) : null });
}));
app.post('/api/agent/report', agentAuth, wrap((req, res) => {
  worker.finishItem(Number(req.body.itemId), !!req.body.ok, req.body.result, req.body.error);
  res.json({ ok: true });
}));

// ================= วิดีโอ (จาก Google Drive) =================
app.get('/api/videos', guard, (req, res) => res.json(db.prepare('SELECT * FROM videos WHERE user_id=? ORDER BY id DESC').all(uid(req))));
app.post('/api/videos', guard, wrap((req, res) => {
  const v = req.body;
  const r = db.prepare('INSERT INTO videos (user_id, title, drive_file_id, url, description, product_url, ai_generated) VALUES (?,?,?,?,?,?,?)')
    .run(uid(req), v.title, v.drive_file_id || null, v.url || null, v.description || null, v.product_url || null, v.ai_generated === false ? 0 : 1);
  res.json({ id: Number(r.lastInsertRowid) });
}));
// ดึงรายชื่อวิดีโอทั้งโฟลเดอร์ใน Google Drive (โฟลเดอร์ที่ทีมเจนวิดีโอตรวจแล้ว)
app.post('/api/videos/import-drive', guard, wrap(async (req, res) => {
  const folder = String(req.body.folder || '').replace(/.*folders\//, '').replace(/[?/].*/, '');
  const key = process.env.GOOGLE_API_KEY, tok = process.env.GOOGLE_DRIVE_TOKEN;
  if (!key && !tok) throw new Error('ยังไม่ได้ตั้งค่า GOOGLE_API_KEY หรือ GOOGLE_DRIVE_TOKEN ที่เซิร์ฟเวอร์');
  const q = encodeURIComponent(`'${folder}' in parents and mimeType contains 'video/' and trashed = false`);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,description)&pageSize=1000${tok ? '' : `&key=${key}`}`,
    { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'อ่าน Drive ไม่ได้');
  let added = 0;
  for (const f of j.files) {
    if (db.prepare('SELECT 1 FROM videos WHERE user_id=? AND drive_file_id=?').get(uid(req), f.id)) continue;
    db.prepare('INSERT INTO videos (user_id, title, drive_file_id, description) VALUES (?,?,?,?)').run(uid(req), f.name.replace(/\.\w+$/, ''), f.id, f.description || null);
    added++;
  }
  res.json({ found: j.files.length, added });
}));
// ลิงก์ไฟล์วิดีโอสำหรับให้ Facebook/IG/agent ดาวน์โหลด
app.get('/media/:id', wrap(async (req, res) => {
  const v = db.prepare('SELECT * FROM videos WHERE id=?').get(Number(req.params.id));
  if (!v) return res.status(404).end();
  if (v.url) return res.redirect(v.url);
  if (!v.drive_file_id) return res.status(404).end();
  const key = process.env.GOOGLE_API_KEY, tok = process.env.GOOGLE_DRIVE_TOKEN;
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${v.drive_file_id}?alt=media${tok ? '' : `&key=${key}`}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
  if (!r.ok) return res.status(502).end();
  res.setHeader('Content-Type', r.headers.get('content-type') || 'video/mp4');
  const { Readable } = require('stream');
  Readable.fromWeb(r.body).pipe(res);
}));

app.post('/api/captions/preview', guard, wrap(async (req, res) => {
  const v = db.prepare('SELECT * FROM videos WHERE id=? AND user_id=?').get(Number(req.body.video_id), uid(req));
  if (!v) throw new Error('ไม่พบวิดีโอ');
  res.json(await generateCaptions(v, Number(req.body.variants) || 3, uid(req)));
}));

// ================= ตั้งค่า AI (ลูกค้าเลือกค่าย + ใส่ API key เอง) =================
// ไม่ต้องจ่ายค่าแพ็กเกจก็ตั้งค่าได้ (requireAuth อย่างเดียว) — key ไม่เคยถูกส่งกลับมาที่หน้าเว็บ
app.get('/api/ai/providers', (req, res) => res.json(ai.providerList()));
app.get('/api/ai/settings', requireAuth, (req, res) => res.json(ai.publicSettings(uid(req))));
app.put('/api/ai/settings', requireAuth, wrap((req, res) => res.json(ai.save(uid(req), req.body))));
app.post('/api/ai/test', requireAuth, wrap(async (req, res) => res.json(await ai.test(uid(req)))));

// ================= สถานีมือถือบนเว็บ (WebUSB) =================
// ส่งสมอง agent + ขั้นตอนกดแอปให้หน้าเว็บสถานี (โค้ดชุดเดียวกับโปรแกรม agent บนคอม)
app.get('/agent/core.js', (req, res) => res.type('application/javascript').sendFile(path.join(__dirname, '..', 'agent', 'core.js')));
app.get('/api/station/flows', requireAuth, (req, res) => {
  const dir = path.join(__dirname, '..', 'agent', 'flows');
  res.json(Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => [f.replace('.json', ''), JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))])));
});

// ================= เครื่องมือ (Tools) =================
app.get('/api/tools', (req, res) => res.json(TOOLS));
// กดรันทันที (หรือส่ง scheduled_at มาเพื่อตั้งเวลาครั้งเดียว)
app.post('/api/tools/:tool/run', guard, wrap(async (req, res) => {
  const tool = TOOLS[req.params.tool]; if (!tool) throw new Error('ไม่พบเครื่องมือ');
  if (tool.instant) {
    const ids = req.body.platforms?.length ? db.prepare(`SELECT id FROM channels WHERE user_id=? AND platform IN (${req.body.platforms.map(() => '?').join(',')})`).all(uid(req), ...req.body.platforms).map(r => r.id) : undefined;
    return res.json({ instant: true, ...(await conn.checkChannels(uid(req), ids)) });
  }
  const plan = billing.PLANS[req.subscription?.plan || 'agency'];
  const job = await worker.createJob(uid(req), { skip_unconnected: true, ...req.body, tool: req.params.tool });
  if (tool.needsVideo && billing.usage(uid(req)).posts + job.items > plan.postsPerMonth) {
    db.prepare('DELETE FROM jobs WHERE id=?').run(job.id);
    throw new Error(`เกินโควตาโพสต์ต่อเดือนของแพ็กเกจ (${plan.postsPerMonth.toLocaleString()}) กรุณาอัปเกรด`);
  }
  res.json(job);
}));

// ================= งาน (Task) + ความคืบหน้า =================
app.get('/api/jobs', guard, (req, res) => {
  const ids = db.prepare('SELECT id FROM jobs WHERE user_id=? ORDER BY id DESC LIMIT 50').all(uid(req));
  res.json(ids.map(r => worker.progress(r.id)));
});
app.post('/api/jobs', guard, wrap(async (req, res) => {
  const sub = req.subscription, plan = billing.PLANS[sub?.plan || 'agency'];
  const job = await worker.createJob(uid(req), { skip_unconnected: true, ...req.body });
  if (billing.usage(uid(req)).posts + job.items > plan.postsPerMonth) {
    db.prepare('DELETE FROM jobs WHERE id=?').run(job.id);
    throw new Error(`เกินโควตาโพสต์ต่อเดือนของแพ็กเกจ (${plan.postsPerMonth.toLocaleString()}) กรุณาอัปเกรด`);
  }
  res.json(job);
}));
app.get('/api/jobs/:id', guard, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM jobs WHERE id=? AND user_id=?').get(id, uid(req))) return res.status(404).json({ error: 'ไม่พบงาน' });
  const st = req.query.status;
  const items = db.prepare(`SELECT i.id, i.platform, i.status, i.attempts, i.error, i.result, i.not_before, i.finished_at, c.name channel, d.name device, g.name grp
    FROM job_items i JOIN channels c ON c.id=i.channel_id LEFT JOIN devices d ON d.id=i.device_id LEFT JOIN network_groups g ON g.id=i.group_id
    WHERE i.job_id=? ${st ? 'AND i.status=?' : ''} ORDER BY CASE i.status WHEN 'running' THEN 0 WHEN 'failed' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END, i.id LIMIT 200`)
    .all(...(st ? [id, st] : [id]));
  const job = db.prepare('SELECT captions, params FROM jobs WHERE id=?').get(id);
  res.json({ progress: worker.progress(id), items, captions: job.captions ? JSON.parse(job.captions) : null, params: JSON.parse(job.params || '{}') });
});
app.post('/api/jobs/:id/cancel', guard, (req, res) => {
  const id = Number(req.params.id);
  db.prepare("UPDATE jobs SET status='canceled' WHERE id=? AND user_id=?").run(id, uid(req));
  db.prepare("UPDATE job_items SET status='failed', error='ยกเลิกโดยผู้ใช้' WHERE job_id=? AND status='pending'").run(id);
  res.json({ ok: true });
});
app.post('/api/jobs/:id/retry-failed', guard, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM jobs WHERE id=? AND user_id=?').get(id, uid(req))) return res.status(404).end();
  db.prepare("UPDATE job_items SET status='pending', attempts=0, not_before=? WHERE job_id=? AND status='failed' AND (device_id IS NOT NULL OR platform!='tiktok')").run(now(), id);
  db.prepare("UPDATE jobs SET status='running' WHERE id=?").run(id);
  res.json({ ok: true });
});

// ================= ตารางโพสต์อัตโนมัติ =================
app.get('/api/schedules', guard, (req, res) => res.json(db.prepare('SELECT * FROM schedules WHERE user_id=?').all(uid(req))));
app.post('/api/schedules', guard, wrap((req, res) => {
  const s = req.body;
  if (!TOOLS[s.tool || 'auto_post_all']) throw new Error('ไม่พบเครื่องมือ');
  const r = db.prepare('INSERT INTO schedules (user_id, name, drive_folder_id, times, days, target, tool, params) VALUES (?,?,?,?,?,?,?,?)')
    .run(uid(req), s.name, s.drive_folder_id || null, s.times, s.days || '0,1,2,3,4,5,6', JSON.stringify(s.target || {}), s.tool || 'auto_post_all', JSON.stringify(s.params || {}));
  res.json({ id: Number(r.lastInsertRowid) });
}));
app.delete('/api/schedules/:id', guard, (req, res) => {
  db.prepare('DELETE FROM schedules WHERE id=? AND user_id=?').run(Number(req.params.id), uid(req)); res.json({ ok: true });
});

// ทุกนาที: ถ้าถึงเวลาที่ตั้งไว้ หยิบวิดีโอที่ยังโพสต์น้อยที่สุดมาสร้างงานให้อัตโนมัติ
setInterval(async () => {
  const tz = process.env.TZ_OFFSET_MIN ? Number(process.env.TZ_OFFSET_MIN) : 420; // เวลาไทย
  const local = new Date(Date.now() + tz * 60000);
  const hhmm = local.toISOString().slice(11, 16), day = String(local.getUTCDay()), minuteKey = local.toISOString().slice(0, 16);
  for (const s of db.prepare('SELECT * FROM schedules WHERE enabled=1').all()) {
    if (!s.times.split(',').map(x => x.trim()).includes(hhmm) || !s.days.split(',').includes(day) || s.last_run === minuteKey) continue;
    if (!billing.activeSubscription(s.user_id)) continue;
    db.prepare('UPDATE schedules SET last_run=? WHERE id=?').run(minuteKey, s.id);
    const tool = TOOLS[s.tool] || TOOLS.auto_post_all;
    if (tool.instant) { conn.checkChannels(s.user_id).catch(() => {}); continue; }
    const v = tool.needsVideo ? db.prepare('SELECT v.id FROM videos v WHERE v.user_id=? ORDER BY (SELECT COUNT(*) FROM jobs j WHERE j.video_id=v.id), v.id LIMIT 1').get(s.user_id) : null;
    if (tool.needsVideo && !v) continue;
    try { await worker.createJob(s.user_id, { skip_unconnected: true, ...JSON.parse(s.target), params: JSON.parse(s.params || '{}'), tool: s.tool, video_id: v?.id, name: `${s.name} ${hhmm}` }); }
    catch (e) { console.error('schedule', s.id, e.message); }
  }
}, 20000);

// เริ่มเซิร์ฟเวอร์ (ใช้ทั้งตอนรัน `npm start` และในแอปบนคอม desktop/main.js)
// host: ค่าเริ่มต้นเปิดทุกการ์ดเครือข่าย ตั้ง HOST=127.0.0.1 ให้เข้าได้เฉพาะเครื่องนี้
function start({ port = process.env.PORT || 3000, host = process.env.HOST, seed = true } = {}) {
  if (seed) require('./seed').ensureSeed();
  worker.start();
  payments.start();
  version.startAutoUpdate(() => !db.prepare("SELECT 1 FROM job_items WHERE status='running'").get());
  // ตรวจการเชื่อมต่อของทุกช่องอัตโนมัติทุก 6 ชั่วโมง
  setInterval(() => db.prepare('SELECT DISTINCT user_id FROM channels').all().forEach(u => conn.checkChannels(u.user_id).catch(() => {})), 6 * 3600000);
  return new Promise((resolve, reject) => {
    const srv = app.listen(Number(port), host, () => {
      const p = srv.address().port;
      console.log(`Farm app running on http://${host && host !== '0.0.0.0' ? host : 'localhost'}:${p}`);
      resolve({ server: srv, port: p });
    });
    srv.on('error', reject);
  });
}
if (require.main === module) start();
module.exports = app;
module.exports.start = start;
