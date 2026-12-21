// เลขเวอร์ชัน + อัปเดตอัตโนมัติ
// - เว็บแอป: เช็กเวอร์ชันล่าสุดจาก GitHub (package.json บน branch main) เมื่อมีอินเทอร์เน็ต
//   แอดมินกดปุ่ม "อัปเดต" -> git pull + npm install แล้วรีสตาร์ตตัวเอง (ต้องรันผ่าน pm2/systemd/docker ที่รีสตาร์ตให้อัตโนมัติ)
//   ตั้ง AUTO_UPDATE=1 ให้อัปเดตเองเมื่อไม่มีงานค้าง
// - agent: ดึงไฟล์เวอร์ชันใหม่จากเว็บนี้เอง (ดู /api/agent/latest) จึงตรงกับเว็บเสมอ
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = path.join(__dirname, '..');
const current = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const agentVersion = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'agent', 'version.json'), 'utf8')).version;
const REPO = process.env.UPDATE_REPO || 'TESR-Channel/Platform-and-social-farm';
const BRANCH = process.env.UPDATE_BRANCH || 'main';

// เปรียบเทียบเวอร์ชันแบบ 1.2.3
function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}

let cache = { latest: null, checkedAt: 0, error: null, notes: null };
async function checkLatest(force = false) {
  if (!force && Date.now() - cache.checkedAt < 10 * 60000) return cache;
  try {
    const headers = { Accept: 'application/vnd.github.raw' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const r = await fetch(`https://api.github.com/repos/${REPO}/contents/package.json?ref=${BRANCH}`, { headers, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error([401, 403, 404].includes(r.status) ? 'เข้าถึง repo ไม่ได้ (ถ้าเป็น private ต้องตั้ง GITHUB_TOKEN)' : `GitHub ${r.status}`);
    cache = { latest: JSON.parse(await r.text()).version, checkedAt: Date.now(), error: null };
    const c = await fetch(`https://api.github.com/repos/${REPO}/contents/CHANGELOG.md?ref=${BRANCH}`, { headers, signal: AbortSignal.timeout(8000) });
    if (c.ok) cache.notes = (await c.text()).split(/\n## /)[1]?.slice(0, 1500) || null;
  } catch (e) {
    cache = { ...cache, checkedAt: Date.now(), error: e.name === 'TimeoutError' ? 'ไม่มีอินเทอร์เน็ต' : e.message };
  }
  return cache;
}

// แอปบนคอม (Electron) ตั้ง global.FARM_DESKTOP ไว้ -> ใช้ระบบอัปเดตของตัวติดตั้งแทน git pull
const desktop = () => global.FARM_DESKTOP || null;

async function status(force) {
  const d = desktop();
  if (d) {
    const u = await d.status(force);
    return {
      current: current(), agent: agentVersion(), latest: u.latest || null,
      updateAvailable: !!u.latest && newer(u.latest, current()),
      online: !u.error, error: u.error || null, notes: u.notes || null, preparing: !!u.preparing, detail: u.error ? (u.detail || null) : null,
      canSelfUpdate: !!u.canInstall, autoUpdate: true,
      desktop: { platform: process.platform, downloaded: !!u.downloaded, progress: u.progress ?? null, downloadUrl: u.downloadUrl || null, manual: !!u.manual, checking: !!u.checking, checkedAt: u.checkedAt || null, dataDir: process.env.DATA_DIR },
    };
  }
  const c = await checkLatest(force);
  return {
    current: current(), agent: agentVersion(), latest: c.latest,
    updateAvailable: !!c.latest && newer(c.latest, current()),
    online: !c.error, error: c.error, notes: c.notes,
    canSelfUpdate: fs.existsSync(path.join(ROOT, '.git')),
    autoUpdate: process.env.AUTO_UPDATE === '1',
  };
}

let updating = false;
function selfUpdate() {
  if (desktop()) return desktop().install();
  if (updating) return Promise.reject(new Error('กำลังอัปเดตอยู่'));
  if (!fs.existsSync(path.join(ROOT, '.git'))) return Promise.reject(new Error('ติดตั้งแบบไม่มี git อัปเดตอัตโนมัติไม่ได้ ให้ดาวน์โหลดเวอร์ชันใหม่แทน'));
  updating = true;
  return new Promise((resolve, reject) => {
    exec(`git pull --ff-only origin ${BRANCH} && npm install --omit=dev --no-audit --no-fund`, { cwd: ROOT, timeout: 300000 }, (err, out, errOut) => {
      updating = false;
      if (err) return reject(new Error(`อัปเดตไม่สำเร็จ: ${(errOut || err.message).slice(0, 400)}`));
      resolve(out);
      // ให้ตอบกลับหน้าเว็บก่อน แล้วค่อยปิดตัว ให้ pm2/systemd เปิดเวอร์ชันใหม่ขึ้นมา
      setTimeout(() => process.exit(0), 1500);
    });
  });
}

// อัปเดตเองอัตโนมัติ (ถ้าเปิด AUTO_UPDATE=1) เมื่อไม่มีงานกำลังโพสต์
function startAutoUpdate(isIdle) {
  if (desktop() || process.env.AUTO_UPDATE !== '1') return;
  setInterval(async () => {
    const s = await status(true);
    if (s.updateAvailable && s.canSelfUpdate && isIdle()) {
      console.log(`Auto-update ${s.current} -> ${s.latest}`);
      selfUpdate().catch(e => console.error(e.message));
    }
  }, 60 * 60000);
}

module.exports = { desktop, current, agentVersion, status, selfUpdate, startAutoUpdate, newer };
