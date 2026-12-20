// FarmHub Agent — รันบนคอม/มินิพีซี 1 เครื่องต่อ 1 กลุ่มเน็ต (เช่น Wi-Fi วง A + มือถือ 10 เครื่อง)
// เชื่อมออกไปหาเว็บเอง จึงไม่ต้องเปิดพอร์ตหรือสลับ Wi-Fi ทุกกลุ่มขึ้นรวมกันบนเว็บ
// ใช้: SERVER=https://your-app.com AGENT_TOKEN=grp_xxx node agent/agent.js
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const FLOW = require('./tiktok-flow.json');
const AGENT_VERSION = require('./version.json').version;

const SERVER = process.env.SERVER || 'http://localhost:3000';
const TOKEN = process.env.AGENT_TOKEN;
const ADB = process.env.ADB || 'adb';
const SCREEN_EVERY_MS = Number(process.env.SCREEN_EVERY_MS || 15000);
if (!TOKEN) { console.error('ต้องตั้ง AGENT_TOKEN (คัดลอกจากหน้า มือถือ & กลุ่มเน็ต)'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const adb = (serial, args, opts = {}) => new Promise((res, rej) =>
  execFile(ADB, serial ? ['-s', serial, ...args] : args, { maxBuffer: 64 << 20, encoding: opts.binary ? 'buffer' : 'utf8', timeout: 120000 },
    (e, out) => (e ? rej(e) : res(out))));
const shell = (s, cmd) => adb(s, ['shell', cmd]);

async function call(p, body) {
  const r = await fetch(`${SERVER}${p}`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
}

async function listDevices() {
  const out = await adb(null, ['devices', '-l']);
  return out.split('\n').slice(1).filter(l => /\bdevice\b/.test(l)).map(l => {
    const serial = l.split(/\s+/)[0]; const model = (l.match(/model:(\S+)/) || [])[1] || serial;
    return { serial, model: model.replace(/_/g, ' ') };
  });
}
async function screenshot(serial) {
  const png = await adb(serial, ['exec-out', 'screencap', '-p'], { binary: true });
  return `data:image/png;base64,${png.toString('base64')}`;
}

// ---------- ตัวช่วยกดหน้าจอด้วยข้อความ (uiautomator) ----------
async function dumpUi(s) {
  await shell(s, 'uiautomator dump /sdcard/ui.xml');
  return shell(s, 'cat /sdcard/ui.xml');
}
function findNode(xml, needles) {
  const nodes = xml.match(/<node [^>]+>/g) || [];
  for (const n of nodes) {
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
  await shell(s, 'ime set com.android.adbkeyboard/.AdbIME');
  await shell(s, `am broadcast -a ADB_INPUT_B64 --es msg ${Buffer.from(text, 'utf8').toString('base64')}`);
  await sleep(800);
}

// ---------- ขั้นตอนโพสต์ TikTok (แก้ปุ่ม/ข้อความได้ใน tiktok-flow.json) ----------
async function postTikTok(serial, task) {
  const tmp = path.join(os.tmpdir(), `farm_${task.itemId}.mp4`);
  const r = await fetch(task.video.downloadUrl); if (!r.ok) throw new Error('ดาวน์โหลดวิดีโอไม่ได้');
  fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
  const remote = `/sdcard/DCIM/FarmHub/${task.itemId}.mp4`;
  await shell(serial, 'mkdir -p /sdcard/DCIM/FarmHub');
  await adb(serial, ['push', tmp, remote]);
  await shell(serial, `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${remote}`);
  fs.unlinkSync(tmp);

  const caption = `${task.caption.caption} ${(task.caption.hashtags || []).join(' ')}`.trim();
  await shell(serial, `monkey -p ${FLOW.package} -c android.intent.category.LAUNCHER 1`);
  await sleep(5000);
  if (task.channel.handle && FLOW.switchAccount) {           // มือถือ 1 เครื่องมีหลายบัญชี: สลับบัญชีก่อนโพสต์
    for (const st of FLOW.switchAccount) await tap(serial, st.map(x => x.replace('{handle}', task.channel.handle.replace('@', ''))), { optional: true });
  }
  for (const step of FLOW.upload) {
    if (step.type === 'caption') { await tap(serial, step.find); await typeText(serial, caption); continue; }
    if (step.type === 'affiliate') { if (!task.channel.affiliate) continue; for (const st of step.steps) await tap(serial, st, { optional: true }); continue; }
    if (step.type === 'aiLabel') { if (!task.video.aiGenerated) continue; for (const st of step.steps) await tap(serial, st, { optional: true }); continue; }
    await tap(serial, step.find, { optional: !!step.optional, timeout: step.timeout || 15000 });
  }
  await shell(serial, `rm ${remote}`);
  return { posted: true, device: serial };
}

// ---------- ลูปหลัก ----------
const busy = new Set(); let lastShot = 0;
async function heartbeat() {
  const devs = await listDevices();
  const withShots = Date.now() - lastShot > SCREEN_EVERY_MS;
  if (withShots) lastShot = Date.now();
  const payload = await Promise.all(devs.map(async d => ({ ...d, screenshot: withShots ? await screenshot(d.serial).catch(() => null) : null })));
  const r = await call('/api/agent/heartbeat', { devices: payload, agent_version: AGENT_VERSION });
  if (r.update) await selfUpdate(r.latestAgentVersion);
  for (const c of r.checks || []) if (!busy.has(c.serial)) checkLogin(c).catch(e => console.error(e.message));
  return devs;
}

// ---------- อัปเดตตัวเองอัตโนมัติ: ดึงไฟล์ล่าสุดจากเว็บ แล้วเปิดตัวเองใหม่ ----------
let updating = false;
async function selfUpdate(latest) {
  if (updating || busy.size) return;                 // รอให้มือถือทุกเครื่องโพสต์เสร็จก่อน
  updating = true;
  console.log(`อัปเดต agent ${AGENT_VERSION} -> ${latest}`);
  try {
    for (const f of ['agent.js', 'tiktok-flow.json', 'version.json']) {
      const r = await fetch(`${SERVER}/api/agent/files/${f}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
      if (!r.ok) throw new Error(`ดาวน์โหลด ${f} ไม่ได้`);
      fs.writeFileSync(path.join(__dirname, `${f}.new`), Buffer.from(await r.arrayBuffer()));
    }
    for (const f of ['agent.js', 'tiktok-flow.json', 'version.json']) fs.renameSync(path.join(__dirname, `${f}.new`), path.join(__dirname, f));
    spawn(process.execPath, [__filename], { stdio: 'inherit', detached: true, env: process.env }).unref();
    process.exit(0);
  } catch (e) { console.error('อัปเดตไม่สำเร็จ:', e.message); updating = false; }
}

// ---------- เช็กว่ามือถือเครื่องนี้ล็อกอินช่อง TikTok นี้อยู่จริงไหม ----------
async function checkLogin({ channelId, handle, serial }) {
  busy.add(serial);
  try {
    const h = (handle || '').replace('@', '');
    await shell(serial, `monkey -p ${FLOW.package} -c android.intent.category.LAUNCHER 1`);
    await sleep(5000);
    await tap(serial, FLOW.switchAccount[0], { optional: true });         // เข้าหน้าโปรไฟล์
    let found = !!findNode(await dumpUi(serial), [`~${h}`]);
    if (!found && await tap(serial, FLOW.switchAccount[1], { optional: true, timeout: 5000 })) {
      found = !!findNode(await dumpUi(serial), [`~${h}`]);                 // ดูในรายการสลับบัญชี
      await shell(serial, 'input keyevent KEYCODE_BACK');
    }
    await call('/api/agent/check-result', found ? { channelId, ok: true } : { channelId, ok: false, error: `ไม่พบบัญชี @${h} ในแอป TikTok ของมือถือนี้` });
  } catch (e) {
    await call('/api/agent/check-result', { channelId, ok: false, status: 'unknown', error: `เช็กไม่สำเร็จ: ${e.message}` }).catch(() => {});
  } finally { busy.delete(serial); }
}
async function work(serial) {
  busy.add(serial);
  try {
    const { task } = await call('/api/agent/claim', { serial });
    if (!task) return;
    console.log(`[${serial}] โพสต์ ${task.platform} ช่อง ${task.channel.name}`);
    try { await call('/api/agent/report', { itemId: task.itemId, ok: true, result: await postTikTok(serial, task) }); }
    catch (e) { console.error(`[${serial}]`, e.message); await call('/api/agent/report', { itemId: task.itemId, ok: false, error: e.message }); }
  } finally { busy.delete(serial); }
}
(async function main() {
  console.log(`FarmHub agent v${AGENT_VERSION} -> ${SERVER}`);
  for (;;) {
    try {
      const devs = await heartbeat();
      for (const d of devs) if (!busy.has(d.serial)) work(d.serial).catch(e => console.error(e.message));
    } catch (e) { console.error('heartbeat:', e.message); }
    await sleep(5000);
  }
})();
