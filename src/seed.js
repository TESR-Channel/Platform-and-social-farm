// ข้อมูลเดโม: admin/admin1234 และ demo/demo1234 (แพ็กเกจ Pro, 1,200 ช่อง, 3 กลุ่มเน็ต x 10 มือถือจำลอง)
const { db } = require('./db');
const { hashPassword } = require('./auth');
const billing = require('./billing');

function ensureSeed() {
  if (process.env.NO_SEED === '1' || db.prepare('SELECT COUNT(*) c FROM users').get().c) return;
  db.prepare("INSERT INTO users (email, username, password_hash, role) VALUES ('admin@example.com','admin',?,'admin')").run(hashPassword('admin1234'));
  const uid = Number(db.prepare("INSERT INTO users (email, username, password_hash) VALUES ('demo@example.com','demo',?)").run(hashPassword('demo1234')).lastInsertRowid);
  billing.activate(uid, 'pro', 'mock');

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
  const ins = db.prepare('INSERT INTO channels (user_id, platform, name, handle, grp, method, device_id, affiliate_enabled) VALUES (?,?,?,?,?,?,?,?)');
  const farms = ['ฟาร์ม ความงาม', 'ฟาร์ม ของใช้ในบ้าน', 'ฟาร์ม แกดเจ็ต'];
  for (let i = 1; i <= 300; i++) {
    const f = farms[i % 3];
    ins.run(uid, 'tiktok', `TT ช่อง ${i}`, `@tt_shop_${i}`, f, 'device', devIds[(i - 1) % devIds.length], i % 2);
    ins.run(uid, 'youtube', `YT ช่อง ${i}`, `@yt_shop_${i}`, f, 'api', null, 0);
    ins.run(uid, 'facebook', `เพจ ${i}`, `page_${i}`, f, 'api', null, 0);
    ins.run(uid, 'instagram', `IG ${i}`, `@ig_shop_${i}`, f, 'api', null, 0);
  }
  const vids = [
    ['ที่ดูดฝุ่นไร้สายจิ๋ว', 'ที่ดูดฝุ่นพกพา แรงดูดสูง ชาร์จ USB-C', 'https://example.com/aff/vacuum'],
    ['เซรั่มหน้าใส 7 วัน', 'เซรั่มวิตามินซี เนื้อบางเบา ซึมไว', 'https://example.com/aff/serum'],
    ['ไฟ LED ติดห้องนอน', 'ไฟเส้น RGB คุมผ่านแอป เปลี่ยนสีตามเพลง', 'https://example.com/aff/led'],
  ];
  vids.forEach(([t, d, u]) => db.prepare('INSERT INTO videos (user_id, title, description, product_url) VALUES (?,?,?,?)').run(uid, t, d, u));
  db.exec('COMMIT');
  console.log('Seeded demo data: demo / demo1234, admin / admin1234');
}
module.exports = { ensureSeed };
