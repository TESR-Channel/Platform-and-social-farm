const crypto = require('crypto');
const { db } = require('./db');
const { activeSubscription } = require('./billing');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + 30 * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(token, userId, exp);
  return token;
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function requireAuth(req, res, next) {
  const token = parseCookies(req).sid || (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' });
  const row = db.prepare(`SELECT u.id, u.email, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token = ? AND s.expires_at > ?`).get(token, new Date().toISOString());
  if (!row) return res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
  req.user = row;
  req.sessionToken = token;
  next();
}

// ฟีเจอร์หลักใช้ได้เฉพาะคนที่มี subscription ที่ยังไม่หมดอายุ
function requireSubscription(req, res, next) {
  const sub = activeSubscription(req.user.id);
  if (!sub && req.user.role !== 'admin') {
    return res.status(402).json({ error: 'แพ็กเกจหมดอายุหรือยังไม่ได้สมัคร กรุณาชำระค่าบริการ', code: 'SUBSCRIPTION_REQUIRED' });
  }
  req.subscription = sub;
  next();
}

module.exports = { hashPassword, verifyPassword, createSession, requireAuth, requireSubscription };
