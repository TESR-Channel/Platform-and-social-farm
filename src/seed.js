// ข้อมูลเดโม: admin/admin1234 และ demo/demo1234 (แพ็กเกจ Pro, 1,200 ช่อง, 3 กลุ่มเน็ต x 10 มือถือจำลอง)
const { db } = require('./db');
const { hashPassword } = require('./auth');
const billing = require('./billing');

function ensureSeed() {
  if (process.env.NO_SEED === '1' || db.prepare('SELECT COUNT(*) c FROM users').get().c) return;
  db.prepare("INSERT INTO users (email, username, password_hash, role) VALUES ('admin@example.com','admin',?,'admin')").run(hashPassword('admin1234'));
  const uid = Number(db.prepare("INSERT INTO users (email, username, password_hash) VALUES ('demo@example.com','demo',?)").run(hashPassword('demo1234')).lastInsertRowid);
  billing.activate(uid, 'pro', 'manual');
  // ลูกค้าตัวอย่างสำหรับหน้าแอดมิน: 1 คนแนบสลิปรอตรวจ, 1 คนแพ็กเกจหมดอายุ
  const c1 = Number(db.prepare("INSERT INTO users (email, username, password_hash) VALUES ('shop1@example.com','shop1',?)").run(hashPassword('shop12345')).lastInsertRowid);
  const c2 = Number(db.prepare("INSERT INTO users (email, username, password_hash) VALUES ('shop2@example.com','shop2',?)").run(hashPassword('shop12345')).lastInsertRowid);
  db.prepare("INSERT INTO subscriptions (user_id, plan, status, current_period_end) VALUES (?, 'starter', 'active', ?)").run(c2, new Date(Date.now() - 3 * 864e5).toISOString());
  const fs = require('fs'), path = require('path');
  const slipDir = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'slips');
  fs.mkdirSync(slipDir, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'assets', 'demo-slip.png'), path.join(slipDir, 'payment_1_shop1.png'));
  db.prepare("INSERT INTO payments (id, user_id, plan, months, amount, transfer_at, note, slip_file) VALUES (1, ?, 'pro', 1, 2990, ?, 'โอนจาก KBank', 'payment_1_shop1.png')")
    .run(c1, new Date(Date.now() - 3600000).toISOString());

  db.exec('BEGIN');
  const nets = [['กลุ่ม 1', 'WiFi-A (AIS 5G)'], ['กลุ่ม 2', 'WiFi-B (True)'], ['กลุ่ม 3', 'WiFi-C (3BB)']];
  const devIds = [];
  nets.forEach(([name, label], gi) => {
    const gid = Number(db.prepare('INSERT INTO network_groups (user_id, name, network_label, agent_token, public_ip) VALUES (?,?,?,?,?)')
      .run(uid, name, label, `sim_${gi}_${Date.now()}`, `203.0.113.${10 + gi}`).lastInsertRowid);
    for (let i = 1; i <= 10; i++) {
      devIds.push(Number(db.prepare("INSERT INTO devices (user_id, group_id, name, serial, status) VALUES (?,?,?,?, 'online')")
        .run(uid, gid, `มือถือ ${gi * 10 + i}`, `SIM-${gi}-${i}`).lastInsertRowid));
    }
  });
  // กลุ่ม 4 = agent จริงที่ยังไม่ได้เปิด -> มือถือออฟไลน์ ให้เห็นว่าช่องที่ผูกอยู่ "เชื่อมต่อไม่ได้"
  const g4 = Number(db.prepare("INSERT INTO network_groups (user_id, name, network_label, agent_token) VALUES (?, 'กลุ่ม 4', 'WiFi-D (DTAC)', ?)")
    .run(uid, `grp_demo_${Date.now()}`).lastInsertRowid);
  const offDevs = [1, 2].map(i => Number(db.prepare("INSERT INTO devices (user_id, group_id, name, serial, status) VALUES (?,?,?,?, 'offline')")
    .run(uid, g4, `มือถือ ${30 + i}`, `R58M${i}0XYZ`).lastInsertRowid));
  const ins = db.prepare(`INSERT INTO channels (user_id, platform, name, handle, grp, method, device_id, affiliate_enabled, access_token, conn_status)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  // เดโม: ช่อง API ส่วนใหญ่เชื่อมแล้ว บางช่องโทเคนหมดอายุ บางช่องยังไม่เชื่อม
  const tokenFor = i => (i % 53 === 0 ? [null, 'no_token'] : i % 41 === 0 ? ['expired_demo', 'token_invalid'] : ['demo_token', 'ok']);
  const farms = ['ฟาร์ม ความงาม', 'ฟาร์ม ของใช้ในบ้าน', 'ฟาร์ม แกดเจ็ต'];
  for (let i = 1; i <= 300; i++) {
    const f = farms[i % 3];
    const dev = i > 290 ? offDevs[i % 2] : devIds[(i - 1) % devIds.length];
    ins.run(uid, 'tiktok', `TT ช่อง ${i}`, `@tt_shop_${i}`, f, 'device', dev, i % 2, null, i % 37 === 0 ? 'not_logged_in' : 'ok');
    ins.run(uid, 'youtube', `YT ช่อง ${i}`, `@yt_shop_${i}`, f, 'api', null, 0, ...tokenFor(i));
    ins.run(uid, 'facebook', `เพจ ${i}`, `page_${i}`, f, 'api', null, 0, ...tokenFor(i + 7));
    ins.run(uid, 'instagram', `IG ${i}`, `@ig_shop_${i}`, f, 'api', null, 0, ...tokenFor(i + 13));
  }
  const vids = [
    ['ที่ดูดฝุ่นไร้สายจิ๋ว', 'ที่ดูดฝุ่นพกพา แรงดูดสูง ชาร์จ USB-C', 'https://example.com/aff/vacuum'],
    ['เซรั่มหน้าใส 7 วัน', 'เซรั่มวิตามินซี เนื้อบางเบา ซึมไว', 'https://example.com/aff/serum'],
    ['ไฟ LED ติดห้องนอน', 'ไฟเส้น RGB คุมผ่านแอป เปลี่ยนสีตามเพลง', 'https://example.com/aff/led'],
  ];
  vids.forEach(([t, d, u]) => db.prepare('INSERT INTO videos (user_id, title, description, product_url) VALUES (?,?,?,?)').run(uid, t, d, u));
  db.exec('COMMIT');
  console.log('Seeded demo data: demo / demo1234, admin / admin1234, shop1 / shop12345 (มีสลิปรอตรวจ), shop2 / shop12345 (หมดอายุ)');
}
module.exports = { ensureSeed };
