// ตัวประมวลผลคิวงาน + คำนวณความคืบหน้า/เวลาที่เหลือ
// รองรับช่องจำนวนมาก (หลักพัน): งานถูกแตกเป็น job_items 1 แถวต่อ 1 ช่อง ทำแบบขนานตามโควตาแพ็กเกจ
const { db, now } = require('./db');
const { PLATFORMS, postViaApi, simulate } = require('./platforms');
const { generateCaptions } = require('./captions');
const { activeSubscription, PLANS } = require('./billing');
const conn = require('./connection');
const { TOOLS, estimateSeconds } = require('./tools');

const MAX_ATTEMPTS = 3;
const running = new Map(); // userId -> จำนวน api item ที่กำลังรัน
const PUBLIC_URL = () => process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`;

// ---------- สร้างงาน ----------
async function createJob(userId, opts) {
  const toolId = opts.tool || 'auto_post_all';
  const tool = TOOLS[toolId];
  if (!tool || tool.instant) throw new Error('เครื่องมือนี้สร้างเป็นงานคิวไม่ได้');
  const video = tool.needsVideo ? db.prepare('SELECT * FROM videos WHERE id = ? AND user_id = ?').get(opts.video_id, userId) : null;
  if (tool.needsVideo && !video) throw new Error('กรุณาเลือกวิดีโอ');

  const where = ['c.user_id = ?', "c.status = 'active'"]; const args = [userId];
  const plats = (opts.platforms?.length ? opts.platforms.filter(p => tool.platforms.includes(p)) : tool.platforms);
  if (!plats.length) throw new Error('แพลตฟอร์มที่เลือกใช้กับเครื่องมือนี้ไม่ได้');
  where.push(`c.platform IN (${plats.map(() => '?').join(',')})`); args.push(...plats);
  if (tool.deviceOnly) where.push("c.method = 'device'");
  if (opts.grps?.length) { where.push(`c.grp IN (${opts.grps.map(() => '?').join(',')})`); args.push(...opts.grps); }
  // กรองกลุ่มเน็ตมีผลเฉพาะช่องที่ใช้มือถือ ช่อง API ยังอยู่
  if (opts.network_group_ids?.length) { where.push(`(c.method = 'api' OR d.group_id IN (${opts.network_group_ids.map(() => '?').join(',')}))`); args.push(...opts.network_group_ids.map(Number)); }
  // ข้ามช่องที่รู้แล้วว่าเชื่อมต่อไม่ได้ (โทเคนหมดอายุ, มือถือออฟไลน์, ไม่ได้ล็อกอิน ฯลฯ)
  if (opts.skip_unconnected) where.push(`(${conn.EFFECTIVE_SQL}) NOT IN (${conn.BAD.map(x => `'${x}'`).join(',')})`);
  if (opts.channel_ids?.length) { where.push(`c.id IN (${opts.channel_ids.map(() => '?').join(',')})`); args.push(...opts.channel_ids.map(Number)); }
  const skipped = opts.skip_unconnected ? db.prepare(`SELECT COUNT(*) n FROM channels c LEFT JOIN devices d ON d.id=c.device_id
    WHERE c.user_id=? AND (${conn.EFFECTIVE_SQL}) IN (${conn.BAD.map(x => `'${x}'`).join(',')})`).get(userId).n : 0;
  const channels = db.prepare(`SELECT c.*, d.group_id FROM channels c LEFT JOIN devices d ON d.id = c.device_id WHERE ${where.join(' AND ')}`).all(...args);
  if (!channels.length) throw new Error('ไม่มีช่องที่ตรงกับเงื่อนไข');

  const captions = tool.captions ? (opts.captions || await generateCaptions(video, Math.min(10, Math.max(1, opts.variants || 5)), userId)) : null;
  const params = {};
  for (const [k, d] of Object.entries(tool.params || {})) params[k] = Math.min(d.max, Math.max(d.min, Number(opts.params?.[k]) || d.default));
  const sched = opts.scheduled_at ? new Date(opts.scheduled_at) : new Date();
  const spreadMs = (Number(opts.spread_minutes) || 0) * 60000;
  const mode = opts.group_mode === 'sequential' ? 'sequential' : 'parallel';

  // ลำดับ wave ของกลุ่มเน็ต (โหมดทีละกลุ่ม)
  const groupIds = [...new Set(channels.filter(c => c.group_id).map(c => c.group_id))].sort((a, b) => a - b);
  const waveOf = gid => (mode === 'sequential' && gid ? groupIds.indexOf(gid) : 0);

  db.exec('BEGIN');
  try {
    const job = db.prepare(`INSERT INTO jobs (user_id, name, video_id, scheduled_at, spread_minutes, group_mode, captions, tool, params) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(userId, opts.name || `${tool.label}${video ? ` · ${video.title}` : ''}`, video?.id ?? null, sched.toISOString(), opts.spread_minutes || 0, mode,
        captions ? JSON.stringify(captions) : null, toolId, JSON.stringify(params));
    const jobId = Number(job.lastInsertRowid);
    const ins = db.prepare(`INSERT INTO job_items (job_id, channel_id, platform, device_id, group_id, wave, not_before, status, error) VALUES (?,?,?,?,?,?,?,?,?)`);
    for (const c of channels) {
      const nb = new Date(sched.getTime() + Math.random() * spreadMs).toISOString();
      const needsDevice = c.method === 'device';
      const bad = needsDevice && !c.device_id;
      ins.run(jobId, c.id, c.platform, needsDevice ? c.device_id : null, needsDevice ? c.group_id : null, needsDevice ? waveOf(c.group_id) : 0, nb,
        bad ? 'failed' : 'pending', bad ? 'ช่องนี้ยังไม่ได้ผูกมือถือ' : null);
    }
    db.exec('COMMIT');
    return { id: jobId, items: channels.length, skipped, captionSource: captions?.source || null };
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---------- ส่วนที่มือถือ (agent) ดึงงาน ----------
// มือถือ 1 เครื่องทำทีละ 1 งาน; โหมด sequential จะปล่อยงานเฉพาะกลุ่มเน็ตที่ถึงคิว
function claimForDevice(deviceId) {
  if (db.prepare("SELECT 1 FROM job_items WHERE device_id = ? AND status = 'running'").get(deviceId)) return null;
  const item = db.prepare(`
    SELECT i.* FROM job_items i JOIN jobs j ON j.id = i.job_id
    WHERE i.device_id = ? AND i.status = 'pending' AND i.not_before <= ? AND j.status = 'running'
      AND i.wave = (SELECT MIN(i2.wave) FROM job_items i2 WHERE i2.job_id = i.job_id AND i2.device_id IS NOT NULL AND i2.status IN ('pending','running'))
    ORDER BY i.not_before LIMIT 1`).get(deviceId, now());
  if (!item) return null;
  const ok = db.prepare("UPDATE job_items SET status = 'running', started_at = ?, attempts = attempts + 1 WHERE id = ? AND status = 'pending'").run(now(), item.id);
  if (!ok.changes) return null;
  db.prepare("UPDATE devices SET status = 'busy' WHERE id = ?").run(deviceId);
  return payloadFor(item);
}

function payloadFor(item) {
  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(item.job_id);
  const ch = db.prepare('SELECT * FROM channels WHERE id = ?').get(item.channel_id);
  const video = job.video_id ? db.prepare('SELECT * FROM videos WHERE id = ?').get(job.video_id) : null;
  const caps = job.captions ? JSON.parse(job.captions) : null;
  const variant = caps ? caps.variants[item.id % caps.variants.length] : null;
  return {
    itemId: item.id, tool: job.tool, params: JSON.parse(job.params || '{}'), platform: item.platform,
    channel: { id: ch.id, name: ch.name, handle: ch.handle, affiliate: !!ch.affiliate_enabled },
    video: video ? { id: video.id, title: video.title, downloadUrl: `${PUBLIC_URL()}/media/${video.id}`, aiGenerated: !!video.ai_generated, productUrl: video.product_url } : null,
    caption: variant ? variant[item.platform] : null,
  };
}

function finishItem(itemId, ok, result, error) {
  const item = db.prepare('SELECT * FROM job_items WHERE id = ?').get(itemId);
  if (!item) return;
  const dur = item.started_at ? Date.now() - new Date(item.started_at).getTime() : null;
  if (ok) {
    db.prepare("UPDATE job_items SET status='done', result=?, error=NULL, finished_at=?, duration_ms=? WHERE id=?").run(JSON.stringify(result || {}), now(), dur, itemId);
  } else if (item.attempts < MAX_ATTEMPTS) {
    const retryAt = new Date(Date.now() + 30000 * item.attempts * (Number(process.env.SIM_SPEED) || 1)).toISOString();
    db.prepare("UPDATE job_items SET status='pending', error=?, not_before=? WHERE id=?").run(String(error), retryAt, itemId);
  } else {
    db.prepare("UPDATE job_items SET status='failed', error=?, finished_at=?, duration_ms=? WHERE id=?").run(String(error), now(), dur, itemId);
  }
  if (item.device_id) db.prepare("UPDATE devices SET status='online' WHERE id=? AND status='busy'").run(item.device_id);
}

// ---------- ความคืบหน้า + เวลาที่เหลือ ----------
function progress(jobId) {
  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId);
  if (!job) return null;
  const rows = db.prepare('SELECT status, COUNT(*) c FROM job_items WHERE job_id = ? GROUP BY status').all(jobId);
  const counts = { pending: 0, running: 0, done: 0, failed: 0 };
  rows.forEach(r => { counts[r.status] = r.c; });
  const total = counts.pending + counts.running + counts.done + counts.failed;
  const finished = counts.done + counts.failed;

  // ความเร็วจริงที่วัดได้จากงานนี้ ถ้ายังไม่มีใช้ค่าเฉลี่ยของแพลตฟอร์ม
  const avgOf = (cond, fallback) => db.prepare(`SELECT AVG(duration_ms) a FROM job_items WHERE job_id = ? AND status='done' AND ${cond}`).get(jobId).a || fallback;
  const simF = Number(process.env.SIM_SPEED) || 1;
  const params = JSON.parse(job.params || '{}');
  const avgApi = avgOf('device_id IS NULL', 25000 * simF);
  const avgDev = avgOf('device_id IS NOT NULL', estimateSeconds(job.tool, 'tiktok', 'device', params) * 1000 * simF);

  const sub = activeSubscription(job.user_id);
  const conc = PLANS[sub?.plan || 'starter'].concurrency;
  const apiLeft = db.prepare("SELECT COUNT(*) c FROM job_items WHERE job_id=? AND device_id IS NULL AND status IN ('pending','running')").get(jobId).c;
  const apiEta = Math.ceil(apiLeft / conc) * avgApi;

  const perDev = db.prepare(`SELECT device_id, wave, COUNT(*) c FROM job_items WHERE job_id=? AND device_id IS NOT NULL AND status IN ('pending','running') GROUP BY device_id, wave`).all(jobId);
  const waves = {};
  perDev.forEach(r => { waves[r.wave] = Math.max(waves[r.wave] || 0, r.c * avgDev); });
  const devEta = job.group_mode === 'sequential'
    ? Object.values(waves).reduce((a, b) => a + b, 0)
    : Math.max(0, ...Object.values(waves));

  const lastStart = db.prepare("SELECT MAX(not_before) m FROM job_items WHERE job_id=? AND status='pending'").get(jobId).m;
  const spreadEta = lastStart ? Math.max(0, new Date(lastStart) - Date.now()) : 0;
  const waitStart = Math.max(0, new Date(job.scheduled_at) - Date.now());
  const etaMs = job.status === 'done' ? 0 : waitStart + Math.max(apiEta, devEta, spreadEta);

  // กลุ่มเน็ตที่กำลังทำอยู่ (โหมด sequential)
  let currentGroup = null;
  const groupsTotal = db.prepare('SELECT COUNT(DISTINCT group_id) c FROM job_items WHERE job_id=? AND group_id IS NOT NULL').get(jobId).c;
  const cur = db.prepare(`SELECT i.wave, g.id, g.name, g.network_label FROM job_items i JOIN network_groups g ON g.id = i.group_id
                          WHERE i.job_id=? AND i.status IN ('pending','running') ORDER BY i.wave LIMIT 1`).get(jobId);
  if (cur) currentGroup = { id: cur.id, name: cur.name, network: cur.network_label, index: cur.wave + 1, total: groupsTotal };

  const byPlatform = db.prepare(`SELECT platform, SUM(status='done') done, SUM(status='failed') failed, COUNT(*) total FROM job_items WHERE job_id=? GROUP BY platform`).all(jobId);
  const byGroup = db.prepare(`SELECT g.name, g.network_label network, SUM(i.status='done') done, SUM(i.status='failed') failed, COUNT(*) total
                              FROM job_items i JOIN network_groups g ON g.id = i.group_id WHERE i.job_id=? GROUP BY g.id ORDER BY i.wave`).all(jobId);

  return {
    id: job.id, name: job.name, tool: job.tool, toolLabel: TOOLS[job.tool]?.label, toolIcon: TOOLS[job.tool]?.icon, status: job.status, mode: job.group_mode, scheduled_at: job.scheduled_at,
    total, ...counts, percent: total ? Math.round((finished / total) * 1000) / 10 : 0,
    etaSeconds: Math.round(etaMs / 1000), currentGroup, byPlatform, byGroup,
  };
}

// ---------- ลูปหลัก ----------
async function runApiItem(item, userId) {
  running.set(userId, (running.get(userId) || 0) + 1);
  try {
    const job = db.prepare('SELECT * FROM jobs WHERE id=?').get(item.job_id);
    const ch = db.prepare('SELECT * FROM channels WHERE id=?').get(item.channel_id);
    const video = db.prepare('SELECT * FROM videos WHERE id=?').get(job.video_id);
    const caps = JSON.parse(job.captions || '{"variants":[{}]}');
    const variant = caps.variants[item.id % caps.variants.length];
    const res = await postViaApi(ch, video, variant, `${PUBLIC_URL()}/media/${video.id}`);
    finishItem(item.id, true, res);
  } catch (e) { finishItem(item.id, false, null, e.message); }
  finally { running.set(userId, running.get(userId) - 1); }
}

async function runSimulatedDevice(deviceId) {
  const p = claimForDevice(deviceId);
  if (!p) return;
  simState.set(deviceId, { app: p.platform, action: p.tool === 'warmup' ? 'กำลังดูฟีด' : 'กำลังโพสต์', channel: p.channel.name });
  try {
    if (p.tool === 'warmup') { await new Promise(r => setTimeout(r, p.params.minutes * 60000 * (Number(process.env.SIM_SPEED) || 0.05))); finishItem(p.itemId, true, { watched: true }); }
    else finishItem(p.itemId, true, await simulate(p.platform));
  }
  catch (e) { finishItem(p.itemId, false, null, e.message); }
  finally { simState.set(deviceId, { app: p.platform, action: 'ว่าง' }); }
}
const simState = new Map();   // หน้าจอจำลองของมือถือเดโม

const simBusy = new Set();
function tick() {
  const t = now();
  db.prepare("UPDATE jobs SET status='running', started_at=? WHERE status='scheduled' AND scheduled_at <= ?").run(t, t);

  // งานผ่าน API: ขนานตามโควตาแพ็กเกจของแต่ละผู้ใช้
  const users = db.prepare("SELECT DISTINCT user_id FROM jobs WHERE status='running'").all();
  for (const { user_id } of users) {
    const sub = activeSubscription(user_id);
    if (!sub) continue;
    const free = PLANS[sub.plan].concurrency - (running.get(user_id) || 0);
    if (free <= 0) continue;
    const items = db.prepare(`SELECT i.* FROM job_items i JOIN jobs j ON j.id=i.job_id
      WHERE j.user_id=? AND j.status='running' AND i.device_id IS NULL AND i.status='pending' AND i.not_before <= ?
      ORDER BY i.not_before LIMIT ?`).all(user_id, t, free);
    for (const it of items) {
      const ok = db.prepare("UPDATE job_items SET status='running', started_at=?, attempts=attempts+1 WHERE id=? AND status='pending'").run(t, it.id);
      if (ok.changes) runApiItem(it, user_id);
    }
  }

  // กลุ่มเน็ตจำลอง (สำหรับเดโม) — ทำตัวเหมือน agent จริง
  const sims = db.prepare("SELECT d.id FROM devices d JOIN network_groups g ON g.id=d.group_id WHERE g.agent_token LIKE 'sim_%'").all();
  db.prepare("UPDATE network_groups SET agent_status='online', last_seen=?, agent_version=? WHERE agent_token LIKE 'sim_%'").run(t, require('./version').agentVersion());
  for (const { id } of sims) {
    if (simBusy.has(id)) continue;
    simBusy.add(id);
    runSimulatedDevice(id).finally(() => simBusy.delete(id));
  }

  // กลุ่มจำลอง: ตอบผลเช็กล็อกอิน TikTok (เดโม: บางช่องจะ "ไม่ได้ล็อกอิน")
  for (const c of db.prepare(`SELECT c.id FROM channels c JOIN devices d ON d.id=c.device_id JOIN network_groups g ON g.id=d.group_id
                              WHERE c.conn_status='checking' AND g.agent_token LIKE 'sim_%'`).all()) {
    if (c.id % 37 === 0) conn.setStatus(c.id, 'not_logged_in', 'เปิดแอปแล้วไม่พบบัญชีนี้ในมือถือ');
    else conn.setStatus(c.id, 'ok');
  }

  // agent จริงที่ไม่ส่งสัญญาณเกิน 60 วิ = ออฟไลน์
  const stale = new Date(Date.now() - 60000).toISOString();
  db.prepare("UPDATE network_groups SET agent_status='offline' WHERE agent_token NOT LIKE 'sim_%' AND (last_seen IS NULL OR last_seen < ?)").run(stale);
  db.prepare("UPDATE devices SET status='offline' WHERE group_id IN (SELECT id FROM network_groups WHERE agent_status='offline')").run();

  // ปิดงานที่ทำครบแล้ว
  db.prepare(`UPDATE jobs SET status='done', finished_at=? WHERE status='running'
              AND NOT EXISTS (SELECT 1 FROM job_items i WHERE i.job_id=jobs.id AND i.status IN ('pending','running'))`).run(t);
}

function start() {
  // งานที่ค้าง running ตอนรีสตาร์ตให้กลับไปรอคิวใหม่
  db.prepare("UPDATE job_items SET status='pending' WHERE status='running'").run();
  setInterval(() => { try { tick(); } catch (e) { console.error('worker', e); } }, 1000);
}

module.exports = { start, createJob, progress, claimForDevice, finishItem, PLATFORMS, simState };
