// FarmHub Agent — รันบนคอม/มินิพีซี 1 เครื่องต่อ 1 กลุ่มเน็ต (เช่น Wi-Fi วง A + อุปกรณ์ Android 10 เครื่อง)
// เชื่อมออกไปหาเว็บเอง จึงไม่ต้องเปิดพอร์ตหรือสลับ Wi-Fi ทุกกลุ่มขึ้นรวมกันบนเว็บ
// ใช้: SERVER=https://your-app.com AGENT_TOKEN=grp_xxx node agent/agent.js
//
// มี 3 ส่วน:
//  1) รีโมท: ส่งภาพหน้าจอสดขึ้นเว็บ + รับคำสั่งแตะ/ปัด/พิมพ์/เปิดแอป/ติดตั้ง APK จากเว็บ  (ใช้กับ Android อะไรก็ได้ เช่น หุ่นยนต์)
//  2) เครื่องมือ: Auto Post (TikTok / YouTube / Facebook / IG ผ่านแอปในมือถือ), อุ่นบัญชี, เช็กล็อกอิน
//  3) อัปเดตตัวเองอัตโนมัติจากเว็บ
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AGENT_VERSION = require('./version.json').version;
const SERVER = process.env.SERVER || 'http://localhost:3000';
const TOKEN = process.env.AGENT_TOKEN;
const ADB = process.env.ADB || 'adb';
const SCREEN_EVERY_MS = Number(process.env.SCREEN_EVERY_MS || 15000);   // ภาพนิ่งตอนไม่มีคนดู
const LIVE_FRAME_MS = Number(process.env.LIVE_FRAME_MS || 400);         // ภาพสดตอนมีคนดู
if (!TOKEN) { console.error('ต้องตั้ง AGENT_TOKEN (คัดลอกจากหน้า มือถือ & กลุ่มเน็ต)'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const adb = (serial, args, opts = {}) => new Promise((res, rej) =>
  execFile(ADB, serial ? ['-s', serial, ...args] : args, { maxBuffer: 64 << 20, encoding: opts.binary ? 'buffer' : 'utf8', timeout: opts.timeout || 120000 },
    (e, out, err) => (e ? rej(new Error(String(err || e.message).trim())) : res(out))));
const shell = (s, cmd) => adb(s, ['shell', cmd]);
const flow = platform => JSON.parse(fs.readFileSync(path.join(__dirname, 'flows', `${platform}.json`), 'utf8'));

async function call(p, body, extra = {}) {
  const r = await fetch(`${SERVER}${p}`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...extra.headers }, body: extra.raw || JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j;
}

async function listDevices() {
  const out = await adb(null, ['devices', '-l']);
  return out.split('\n').slice(1).filter(l => /\bdevice\b/.test(l)).map(l => {
    const serial = l.split(/\s+/)[0]; const model = (l.match(/model:(\S+)/) || [])[1] || serial;
    return { serial, model: model.replace(/_/g, ' ') };
  });
}
const screencap = serial => adb(serial, ['exec-out', 'screencap', '-p'], { binary: true, timeout: 15000 });
const sizes = new Map();
async function screenSize(serial) {
  if (!sizes.has(serial)) {
    const m = (await shell(serial, 'wm size')).match(/(\d+)x(\d+)\s*$/m);
    sizes.set(serial, m ? { w: Number(m[1]), h: Number(m[2]) } : { w: 1080, h: 1920 });
  }
  return sizes.get(serial);
}

// ---------- ตัวช่วยกดหน้าจอด้วยข้อความ (uiautomator) ----------
async function dumpUi(s) { await shell(s, 'uiautomator dump /sdcard/ui.xml'); return shell(s, 'cat /sdcard/ui.xml'); }
function findNode(xml, needles) {
  for (const n of xml.match(/<node [^>]+>/g) || []) {
    const text = (n.match(/ text="([^"]*)"/) || [])[1] || '';
    const desc = (n.match(/content-desc="([^"]*)"/) || [])[1] || '';
    const rid = (n.match(/resource-id="([^"]*)"/) || [])[1] || '';
    if (needles.some(k => text === k || desc === k || rid.endsWith(k) || (k.startsWith('~') && (text + desc).includes(k.slice(1))))) {
      const [, x1, y1, x2, y2] = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).map(Number);
      return { x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 };
    }
  }
  return null;
}
async function tap(s, needles, { timeout = 15000, optional = false } = {}) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const p = findNode(await dumpUi(s), needles);
    if (p) { await shell(s, `input tap ${p.x} ${p.y}`); await sleep(1200); return true; }
    await sleep(1000);
  }
  if (optional) return false;
  throw new Error(`หาปุ่มไม่เจอ: ${needles.join(' / ')}`);
}
// พิมพ์ภาษาไทยผ่านแอป ADBKeyboard (https://github.com/senzhk/ADBKeyBoard)
async function typeText(s, text) {
  await shell(s, 'ime set com.android.adbkeyboard/.AdbIME').catch(() => {});
  await shell(s, `am broadcast -a ADB_INPUT_B64 --es msg ${Buffer.from(text, 'utf8').toString('base64')}`);
  await sleep(800);
}
const launch = (s, pkg) => shell(s, `monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`);

// ================= 1) รีโมท =================
async function runCommand(serial, c) {
  const { w, h } = await screenSize(serial);
  const X = v => Math.round(Math.min(1, Math.max(0, v)) * w), Y = v => Math.round(Math.min(1, Math.max(0, v)) * h);
  switch (c.type) {
    case 'tap': return shell(serial, `input tap ${X(c.x)} ${Y(c.y)}`);
    case 'swipe': return shell(serial, `input swipe ${X(c.x)} ${Y(c.y)} ${X(c.x2)} ${Y(c.y2)} ${Math.round(c.ms || 250)}`);
    case 'key': return shell(serial, `input keyevent ${c.keycode}`);
    case 'text': return typeText(serial, c.text);
    case 'wake': return shell(serial, 'input keyevent KEYCODE_WAKEUP');
    case 'rotate': return shell(serial, `settings put system accelerometer_rotation 0 && settings put system user_rotation ${c.rotation ? 1 : 0}`);
    case 'launch': return launch(serial, c.package.replace(/[^\w.]/g, ''));
    case 'install': {
      const f = path.join(os.tmpdir(), `remote_${c.id}.apk`);
      fs.writeFileSync(f, Buffer.from(c.apk.split(',')[1], 'base64'));
      try { const out = await adb(serial, ['install', '-r', f], { timeout: 300000 }); await call('/api/agent/log', { serial, text: `ติดตั้ง ${c.name}: ${out.trim()}` }); }
      finally { fs.unlinkSync(f); }
      return;
    }
    case 'shell': {
      const out = await shell(serial, c.command).catch(e => `ERROR: ${e.message}`);
      return call('/api/agent/log', { serial, text: `$ ${c.command}\n${out}` });
    }
  }
}
// ถามเว็บทุก ~0.4 วิ ว่ามีคนดูเครื่องไหน แล้วส่งภาพสด/ทำตามคำสั่ง
async function liveLoop(getSerials) {
  const lastShot = new Map();
  for (;;) {
    const serials = getSerials();
    try {
      const st = serials.length ? await call('/api/agent/sync', { serials }) : {};
      await Promise.all(serials.map(async serial => {
        const s = st[serial] || {};
        for (const c of s.commands || []) await runCommand(serial, c).catch(e => call('/api/agent/log', { serial, text: `คำสั่ง ${c.type} ไม่สำเร็จ: ${e.message}` }).catch(() => {}));
        const every = s.live ? LIVE_FRAME_MS : SCREEN_EVERY_MS;
        if (Date.now() - (lastShot.get(serial) || 0) < every) return;
        lastShot.set(serial, Date.now());
        const png = await screencap(serial).catch(() => null);
        const { w, h } = await screenSize(serial);
        if (png) await fetch(`${SERVER}/api/agent/frame?serial=${encodeURIComponent(serial)}&w=${w}&h=${h}`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'image/png' }, body: png }).catch(() => {});
      }));
    } catch (e) { console.error('live:', e.message); await sleep(2000); }
    await sleep(LIVE_FRAME_MS);
  }
}

// ================= 2) เครื่องมือ =================
async function switchAccount(serial, f, handle) {
  if (!handle || !f.switchAccount) return;
  for (const st of f.switchAccount) await tap(serial, st.map(x => x.replace('{handle}', handle.replace('@', ''))), { optional: true });
}
async function autoPost(serial, task) {
  const f = flow(task.platform);
  const tmp = path.join(os.tmpdir(), `farm_${task.itemId}.mp4`);
  const r = await fetch(task.video.downloadUrl); if (!r.ok) throw new Error('ดาวน์โหลดวิดีโอไม่ได้');
  fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
  const remote = `/sdcard/DCIM/FarmHub/${task.itemId}.mp4`;
  await shell(serial, 'mkdir -p /sdcard/DCIM/FarmHub');
  await adb(serial, ['push', tmp, remote]);
  await shell(serial, `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${remote}`);
  fs.unlinkSync(tmp);

  const c = task.caption || {};
  const caption = task.platform === 'youtube' ? (c.title || '') : task.platform === 'facebook' ? (c.text || '')
    : `${c.caption || ''} ${(c.hashtags || []).join(' ')}`.trim();
  await launch(serial, f.package); await sleep(5000);
  await switchAccount(serial, f, task.channel.handle);
  for (const step of f.upload) {
    if (step.type === 'caption') { await tap(serial, step.find); await typeText(serial, caption); continue; }
    if (step.type === 'affiliate') { if (!task.channel.affiliate) continue; for (const st of step.steps) await tap(serial, st, { optional: true }); continue; }
    if (step.type === 'aiLabel') { if (!task.video.aiGenerated) continue; for (const st of step.steps) await tap(serial, st, { optional: true }); continue; }
    await tap(serial, step.find, { optional: !!step.optional, timeout: step.timeout || 15000 });
  }
  await shell(serial, `rm ${remote}`);
  return { posted: true, device: serial };
}
// อุ่นบัญชี: เลื่อนดูฟีดแบบคนจริง (ดูคลิปละ 5-25 วิ แล้วปัดขึ้น)
async function warmup(serial, task) {
  const f = flow(task.platform);
  await launch(serial, f.package); await sleep(6000);
  await switchAccount(serial, f, task.channel.handle);
  const { w, h } = await screenSize(serial);
  const end = Date.now() + task.params.minutes * 60000; let n = 0;
  while (Date.now() < end) {
    await sleep(rand(5000, 25000));
    await shell(serial, `input swipe ${Math.round(w / 2 + rand(-60, 60))} ${Math.round(h * 0.78)} ${Math.round(w / 2 + rand(-60, 60))} ${Math.round(h * 0.22)} ${Math.round(rand(180, 400))}`);
    n++;
  }
  await shell(serial, 'input keyevent KEYCODE_HOME');
  return { watched: n };
}
async function checkLogin({ channelId, handle, serial, platform = 'tiktok' }) {
  busy.add(serial);
  try {
    const f = flow(platform), h = (handle || '').replace('@', '');
    await launch(serial, f.package); await sleep(5000);
    await tap(serial, f.profile || f.switchAccount[0], { optional: true });
    let found = !!findNode(await dumpUi(serial), [`~${h}`]);
    if (!found && f.switchAccount && await tap(serial, f.switchAccount[1], { optional: true, timeout: 5000 })) {
      found = !!findNode(await dumpUi(serial), [`~${h}`]);
      await shell(serial, 'input keyevent KEYCODE_BACK');
    }
    await call('/api/agent/check-result', found ? { channelId, ok: true } : { channelId, ok: false, error: `ไม่พบบัญชี @${h} ในแอปของมือถือนี้` });
  } catch (e) {
    await call('/api/agent/check-result', { channelId, ok: false, status: 'unknown', error: `เช็กไม่สำเร็จ: ${e.message}` }).catch(() => {});
  } finally { busy.delete(serial); }
}
const TOOLS = { warmup };   // เพิ่มเครื่องมือใหม่ที่นี่ (ชื่อต้องตรงกับ src/tools.js) — auto_post_* ใช้ autoPost
async function work(serial) {
  busy.add(serial);
  try {
    const { task } = await call('/api/agent/claim', { serial });
    if (!task) return;
    console.log(`[${serial}] ${task.tool} ${task.platform} ช่อง ${task.channel.name}`);
    const fn = TOOLS[task.tool] || (task.tool.startsWith('auto_post') ? autoPost : null);
    try {
      if (!fn) throw new Error(`agent v${AGENT_VERSION} ยังไม่รองรับเครื่องมือ ${task.tool}`);
      await call('/api/agent/report', { itemId: task.itemId, ok: true, result: await fn(serial, task) });
    } catch (e) { console.error(`[${serial}]`, e.message); await call('/api/agent/report', { itemId: task.itemId, ok: false, error: e.message }); }
  } finally { busy.delete(serial); }
}

// ================= 3) อัปเดตตัวเอง =================
let updating = false;
async function selfUpdate(latest) {
  if (updating || busy.size) return;                 // รอให้มือถือทุกเครื่องทำงานเสร็จก่อน
  updating = true;
  console.log(`อัปเดต agent ${AGENT_VERSION} -> ${latest}`);
  try {
    const auth = { Authorization: `Bearer ${TOKEN}` };
    const files = await (await fetch(`${SERVER}/api/agent/files`, { headers: auth })).json();
    const got = [];
    for (const f of files) {
      const r = await fetch(`${SERVER}/api/agent/file?name=${encodeURIComponent(f)}`, { headers: auth });
      if (!r.ok) throw new Error(`ดาวน์โหลด ${f} ไม่ได้`);
      fs.mkdirSync(path.dirname(path.join(__dirname, f)), { recursive: true });
      fs.writeFileSync(path.join(__dirname, `${f}.new`), Buffer.from(await r.arrayBuffer())); got.push(f);
    }
    for (const f of got) fs.renameSync(path.join(__dirname, `${f}.new`), path.join(__dirname, f));
    spawn(process.execPath, [__filename], { stdio: 'inherit', detached: true, env: process.env }).unref();
    process.exit(0);
  } catch (e) { console.error('อัปเดตไม่สำเร็จ:', e.message); updating = false; }
}

// ================= ลูปหลัก =================
const busy = new Set(); let devices = [];
async function heartbeat() {
  devices = await listDevices();
  const r = await call('/api/agent/heartbeat', { devices, agent_version: AGENT_VERSION });
  if (r.update) await selfUpdate(r.latestAgentVersion);
  for (const c of r.checks || []) if (!busy.has(c.serial)) checkLogin(c).catch(e => console.error(e.message));
}
(async function main() {
  console.log(`FarmHub agent v${AGENT_VERSION} -> ${SERVER}`);
  liveLoop(() => devices.map(d => d.serial));
  for (;;) {
    try {
      await heartbeat();
      for (const d of devices) if (!busy.has(d.serial)) work(d.serial).catch(e => console.error(e.message));
    } catch (e) { console.error('heartbeat:', e.message); }
    await sleep(5000);
  }
})();
