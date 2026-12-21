// ฐานข้อมูล SQLite (ในตัว Node 22) — โปรดักชันจริงแนะนำย้ายไป PostgreSQL ได้ทันทีเพราะใช้ SQL มาตรฐาน
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'farm.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',          -- customer | admin
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL,
  status TEXT NOT NULL,                            -- trialing | active | past_due | canceled
  current_period_end TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'mock',           -- mock | stripe
  provider_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sub_user ON subscriptions(user_id);

-- กลุ่มเครือข่าย (เช่น Wi-Fi วง A = มือถือ 10 เครื่อง) แต่ละกลุ่มมี agent 1 ตัว (มินิพีซี/โน้ตบุ๊กเก่า)
-- ที่ต่อเน็ตของกลุ่มนั้น แล้วเชื่อมออกมาหาเว็บนี้เอง ทุกกลุ่มจึงโผล่รวมกันในเว็บเดียว ไม่ต้องสลับ Wi-Fi เอง
CREATE TABLE IF NOT EXISTS network_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  network_label TEXT,                              -- ชื่อ Wi-Fi / ซิมเราเตอร์ เช่น "WiFi-A (AIS)"
  agent_token TEXT UNIQUE NOT NULL,
  agent_status TEXT NOT NULL DEFAULT 'offline',    -- online | offline
  public_ip TEXT,                                  -- IP ที่กลุ่มนี้ออกเน็ต (ใช้ตรวจว่าไม่ซ้ำกับกลุ่มอื่น)
  last_seen TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- มือถือ Android แต่ละเครื่องอยู่ในกลุ่มเครือข่ายหนึ่งกลุ่ม
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id INTEGER REFERENCES network_groups(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  serial TEXT,                                     -- adb serial
  status TEXT NOT NULL DEFAULT 'offline',          -- online | offline | busy
  last_seen TEXT,
  screenshot TEXT,                                 -- data URL ภาพหน้าจอล่าสุด
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_dev_user ON devices(user_id);

-- ช่อง: ไม่จำกัดจำนวนต่อบัญชี
CREATE TABLE IF NOT EXISTS channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,                          -- youtube | facebook | instagram | tiktok
  name TEXT NOT NULL,
  handle TEXT,
  grp TEXT,                                        -- กลุ่ม/ฟาร์ม เช่น "ฟาร์ม A"
  method TEXT NOT NULL,                            -- api | device
  device_id INTEGER REFERENCES devices(id) ON DELETE SET NULL,
  access_token TEXT,                               -- OAuth token (ควรเข้ารหัสในโปรดักชัน)
  external_id TEXT,                                -- page id / ig user id / youtube channel id
  affiliate_enabled INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ch_user ON channels(user_id, platform);
CREATE INDEX IF NOT EXISTS idx_ch_grp ON channels(user_id, grp);

CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  drive_file_id TEXT,
  url TEXT,
  description TEXT,                                -- รายละเอียดสินค้า/เนื้อหา ให้ AI ใช้คิดแคปชัน
  product_url TEXT,                                -- ลิงก์แอฟฟิลิเอต
  ai_generated INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- งาน (task) 1 งาน = วิดีโอ 1 ตัว x หลายช่อง
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  video_id INTEGER REFERENCES videos(id) ON DELETE SET NULL,
  scheduled_at TEXT NOT NULL,
  spread_minutes INTEGER NOT NULL DEFAULT 0,       -- กระจายเวลาโพสต์ ไม่ให้โพสต์พร้อมกันทุกช่อง
  group_mode TEXT NOT NULL DEFAULT 'parallel',     -- parallel = ทุกกลุ่มเน็ตทำพร้อมกัน | sequential = ทีละกลุ่ม เสร็จแล้วกระโดดไปกลุ่มถัดไป
  status TEXT NOT NULL DEFAULT 'scheduled',        -- scheduled | running | done | failed | canceled
  captions TEXT,                                   -- JSON แคปชันแยกแพลตฟอร์ม
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_job_user ON jobs(user_id, status);

-- รายการย่อยของงาน: 1 แถวต่อ 1 ช่อง
CREATE TABLE IF NOT EXISTS job_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  device_id INTEGER,
  group_id INTEGER,
  wave INTEGER NOT NULL DEFAULT 0,                 -- ลำดับกลุ่มในโหมด sequential
  not_before TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',          -- pending | running | done | failed
  attempts INTEGER NOT NULL DEFAULT 0,
  result TEXT,
  error TEXT,
  started_at TEXT,
  finished_at TEXT,
  duration_ms INTEGER
);
CREATE INDEX IF NOT EXISTS idx_item_job ON job_items(job_id, status);
CREATE INDEX IF NOT EXISTS idx_item_pending ON job_items(status, not_before);

CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  drive_folder_id TEXT,
  times TEXT NOT NULL,                             -- เช่น "09:00,12:30,19:00"
  days TEXT NOT NULL DEFAULT '0,1,2,3,4,5,6',
  target TEXT NOT NULL,                            -- JSON {platforms:[], groups:[]}
  enabled INTEGER NOT NULL DEFAULT 1,
  last_run TEXT
);
`);

// การแจ้งชำระเงิน (แนบสลิป) รอแอดมินตรวจ/อนุมัติ — ซิงก์กับ Google Sheet + Google Drive
db.exec(`CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL,
  months INTEGER NOT NULL DEFAULT 1,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'transfer',          -- transfer | promptpay
  transfer_at TEXT,
  note TEXT,
  slip_file TEXT,                                   -- ไฟล์สลิปในเครื่อง (สำรอง)
  slip_url TEXT,                                    -- ลิงก์สลิปใน Google Drive
  status TEXT NOT NULL DEFAULT 'pending',           -- pending | approved | rejected
  reviewed_by TEXT,
  reviewed_at TEXT,
  reject_reason TEXT,
  auto_verified INTEGER NOT NULL DEFAULT 0,         -- อนาคต: ตรวจสลิปอัตโนมัติ
  sheet_row INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pay_status ON payments(status);`);

// อัปเกรดฐานข้อมูลเดิมแบบไม่ลบข้อมูล (เพิ่มคอลัมน์ใหม่ของเวอร์ชันถัดไป)
function addColumn(table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
// v0.2.0: สถานะการเชื่อมต่อรายช่อง + เวอร์ชัน agent
addColumn('channels', 'conn_status', "TEXT NOT NULL DEFAULT 'unknown'");
addColumn('channels', 'conn_error', 'TEXT');
addColumn('channels', 'conn_checked_at', 'TEXT');
addColumn('network_groups', 'agent_version', 'TEXT');
addColumn('network_groups', 'update_requested', 'INTEGER NOT NULL DEFAULT 0');
// v0.3.0: เครื่องมือ (task) หลายแบบ + ตั้งเวลาต่อเครื่องมือ
addColumn('jobs', 'tool', "TEXT NOT NULL DEFAULT 'auto_post_all'");
addColumn('jobs', 'params', 'TEXT');
addColumn('schedules', 'tool', "TEXT NOT NULL DEFAULT 'auto_post_all'");
addColumn('schedules', 'params', 'TEXT');

// v0.5.0: แอปบนคอม — license key จากศูนย์สมาชิก (Google Sheet)
addColumn('users', 'license_key', 'TEXT');

// v0.4.0: ลูกค้าแต่ละคนเลือกค่าย AI + ใส่ API key ของตัวเอง (เก็บแบบเข้ารหัส)
db.exec(`CREATE TABLE IF NOT EXISTS ai_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'anthropic',
  model TEXT,
  base_url TEXT,
  api_key_enc TEXT,
  key_hint TEXT,
  last_test_ok INTEGER,
  last_test_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);

const now = () => new Date().toISOString();
module.exports = { db, now, DATA_DIR };
