// FarmHub Agent (แบบโปรแกรมบนคอม) — ใช้เมื่อไม่อยากเปิดหน้าเว็บค้างไว้ หรือคอมไม่มีจอ/รันเป็น service
// ถ้าไม่อยากติดตั้งอะไรเลย ใช้ "สถานีมือถือบนเว็บ" แทน (เปิดหน้าเว็บใน Chrome/Edge แล้วเสียบ USB)
// ใช้: SERVER=https://your-app.com AGENT_TOKEN=grp_xxx node agent/agent.js
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAgent } = require('./core');

const VERSION = require('./version.json').version;
const SERVER = process.env.SERVER || 'http://localhost:3000';
const TOKEN = process.env.AGENT_TOKEN;
const ADB = process.env.ADB || 'adb';
if (!TOKEN) { console.error('ต้องตั้ง AGENT_TOKEN (คัดลอกจากหน้า มือถือ & รีโมทหน้าจอ)'); process.exit(1); }

const adb = (serial, args, opts = {}) => new Promise((res, rej) =>
  execFile(ADB, serial ? ['-s', serial, ...args] : args, { maxBuffer: 64 << 20, encoding: opts.binary ? 'buffer' : 'utf8', timeout: opts.timeout || 120000 },
    (e, out, err) => (e ? rej(new Error(String(err || e.message).trim())) : res(out))));
const tmpFile = (name, bytes) => { const f = path.join(os.tmpdir(), name); fs.writeFileSync(f, bytes); return f; };

// driver: คุยกับมือถือผ่านโปรแกรม adb ที่ติดตั้งในคอม
const driver = {
  async list() {
    const out = await adb(null, ['devices', '-l']);
    return out.split('\n').slice(1).filter(l => /\bdevice\b/.test(l)).map(l => {
      const serial = l.split(/\s+/)[0]; const model = (l.match(/model:(\S+)/) || [])[1] || serial;
      return { serial, model: model.replace(/_/g, ' ') };
    });
  },
  shell: (s, cmd) => adb(s, ['shell', cmd]),
  screencap: async s => new Uint8Array(await adb(s, ['exec-out', 'screencap', '-p'], { binary: true, timeout: 15000 })),
  async push(s, remote, bytes) { const f = tmpFile(`farm_${Date.now()}`, bytes); try { await adb(s, ['push', f, remote]); } finally { fs.unlinkSync(f); } },
  async install(s, bytes) { const f = tmpFile(`farm_${Date.now()}.apk`, bytes); try { return await adb(s, ['install', '-r', f], { timeout: 300000 }); } finally { fs.unlinkSync(f); } },
};

const flows = Object.fromEntries(fs.readdirSync(path.join(__dirname, 'flows')).filter(f => f.endsWith('.json'))
  .map(f => [f.replace('.json', ''), JSON.parse(fs.readFileSync(path.join(__dirname, 'flows', f), 'utf8'))]));

// อัปเดตตัวเอง: ดึงไฟล์ล่าสุดจากเว็บ แล้วเปิดตัวเองใหม่
let updating = false;
async function selfUpdate(latest) {
  if (updating) return; updating = true;
  console.log(`อัปเดต agent ${VERSION} -> ${latest}`);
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

createAgent({
  server: SERVER, token: TOKEN, driver, flows, version: VERSION,
  liveFrameMs: Number(process.env.LIVE_FRAME_MS || 150), idleFrameMs: Number(process.env.SCREEN_EVERY_MS || 15000),
  onUpdate: selfUpdate,
}).start();
