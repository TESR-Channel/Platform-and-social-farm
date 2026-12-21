// สถานีมือถือบนเว็บ (Web Station) — ต่อมือถือผ่าน USB เข้ากับคอม แล้วสั่งงานจากหน้าเว็บนี้ได้เลย ไม่ต้องติดตั้งโปรแกรม
// ใช้ WebUSB (มีใน Chrome / Edge บนคอม) + ไลบรารี Tango (ya-webadb, MIT) ที่ public/vendor/webadb.js
// สมองของ agent ใช้ไฟล์เดียวกับโปรแกรมบนคอม (agent/core.js) งานทุกอย่างจึงทำได้เหมือนกัน: รีโมทหน้าจอ, Auto Post, อุ่นบัญชี, เช็กล็อกอิน
const STATION = window.STATION = {
  W: null, core: null, flows: null,
  phones: new Map(),        // serial -> { adb, model, usb, connectedAt }
  agent: null, group: null, logs: [], wakeLock: null, connecting: new Set(),
};
const stationSupported = () => !!navigator.usb && window.isSecureContext;
function slog(text) {
  STATION.logs.unshift(`${new Date().toLocaleTimeString('th-TH')}  ${text}`);
  STATION.logs.length = Math.min(STATION.logs.length, 200);
  const el = document.getElementById('stLog'); if (el) el.textContent = STATION.logs.join('\n');
}

async function stationLoad() {
  if (!STATION.W) STATION.W = await import('/vendor/webadb.js');
  if (!STATION.core) {
    await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = '/agent/core.js'; s.onload = ok; s.onerror = () => bad(new Error('โหลด agent core ไม่ได้')); document.head.appendChild(s); });
    STATION.core = window.FarmAgentCore;
  }
  if (!STATION.flows) STATION.flows = await api('/api/station/flows');
}

// ---------- driver: คุยกับมือถือผ่าน WebUSB ----------
const stationDriver = {
  async list() { return [...STATION.phones.entries()].map(([serial, p]) => ({ serial, model: p.model })); },
  async shell(serial, cmd) { return phone(serial).adb.subprocess.noneProtocol.spawnWaitText(cmd); },
  async screencap(serial) { return phone(serial).adb.subprocess.noneProtocol.spawnWait('screencap -p'); },
  async push(serial, remotePath, bytes) {
    const sync = await phone(serial).adb.sync();
    try {
      await sync.write({ filename: remotePath, file: new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 64 * 1024) c.enqueue(bytes.subarray(i, i + 64 * 1024)); c.close(); } }) });
    } finally { await sync.dispose(); }
  },
  async install(serial, bytes) {
    const tmp = `/data/local/tmp/farmhub_${Date.now()}.apk`;
    await stationDriver.push(serial, tmp, bytes);
    try { return await stationDriver.shell(serial, `pm install -r "${tmp}"`); } finally { await stationDriver.shell(serial, `rm -f "${tmp}"`).catch(() => {}); }
  },
};
function phone(serial) { const p = STATION.phones.get(serial); if (!p) throw new Error(`มือถือ ${serial} หลุดการเชื่อมต่อ`); return p; }

// ---------- เชื่อมมือถือ 1 เครื่อง ----------
async function stationConnect(usbDev) {
  const { AdbDaemonTransport, AdbWebCredentialStore, Adb } = STATION.W;
  const serial = usbDev.serial;
  if (STATION.phones.has(serial) || STATION.connecting.has(serial)) return;
  STATION.connecting.add(serial); stationDraw();
  try {
    slog(`กำลังเชื่อม ${usbDev.name || serial} … ถ้ามือถือถาม "อนุญาตการแก้ไขข้อบกพร่อง USB?" ให้ติ๊ก "อนุญาตเสมอ" แล้วกดอนุญาต`);
    const connection = await usbDev.connect();
    const transport = await AdbDaemonTransport.authenticate({ serial, connection, credentialStore: new AdbWebCredentialStore('FarmHub') });
    const adb = new Adb(transport);
    const model = (await adb.getProp('ro.product.model').catch(() => '')).trim() || usbDev.name || serial;
    STATION.phones.set(serial, { adb, model, usb: usbDev, connectedAt: Date.now() });
    slog(`✅ เชื่อมแล้ว: ${model} (${serial})`);
    adb.disconnected.then(() => { STATION.phones.delete(serial); slog(`⚠️ ${model} หลุดการเชื่อมต่อ (สาย USB หลวม / ฮับไฟไม่พอ / มือถือรีสตาร์ต)`); stationDraw(); });
  } catch (e) {
    const m = String(e.message || e);
    slog(`❌ เชื่อม ${serial} ไม่ได้: ${/claim|busy|Unable to claim|in use/i.test(m) ? 'มีโปรแกรมอื่นจับมือถือไว้ (ปิด adb / Android Studio / scrcpy ก่อน: สั่ง "adb kill-server")' : /Access denied|SecurityError/i.test(m) ? 'Windows ยังไม่มีไดรเวอร์ WinUSB สำหรับมือถือ (ดูคู่มือ ข้อติดตั้งไดรเวอร์)' : m}`);
  } finally { STATION.connecting.delete(serial); stationDraw(); }
}
async function stationAddPhone() {
  await stationLoad();
  const dev = await STATION.W.AdbDaemonWebUsbDeviceManager.BROWSER.requestDevice().catch(e => { slog(`ยกเลิก: ${e.message}`); });
  if (dev) await stationConnect(dev);
}
// มือถือที่เคยอนุญาตแล้ว เสียบปุ๊บเชื่อมเอง
async function stationReconnectAll() {
  await stationLoad();
  const list = await STATION.W.AdbDaemonWebUsbDeviceManager.BROWSER.getDevices();
  for (const d of list) await stationConnect(d);
}
if (navigator.usb) navigator.usb.addEventListener('connect', () => { if (STATION.W) setTimeout(stationReconnectAll, 1500); });

// ---------- เริ่ม/หยุดสถานี ----------
async function stationStart(groupId) {
  await stationLoad();
  const g = (await api('/api/groups')).find(x => x.id === Number(groupId));
  if (!g) throw new Error('เลือกกลุ่มมือถือก่อน');
  STATION.agent?.stop();
  STATION.group = g; localStorage.setItem('farm_station_group', g.id);
  STATION.agent = STATION.core.createAgent({
    server: location.origin, token: g.agent_token, driver: stationDriver, flows: STATION.flows, version: ME.version,
    log: slog, liveFrameMs: 350, idleFrameMs: 15000,
    onUpdate: async () => { slog('มีเวอร์ชันใหม่ — รีโหลดหน้าเว็บเพื่ออัปเดตสถานี'); setTimeout(() => location.reload(), 3000); },
  });
  STATION.agent.start();
  try { STATION.wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* ไม่รองรับก็ไม่เป็นไร */ }
  slog(`▶️ เริ่มสถานีกลุ่ม "${g.name}" — มือถือที่เสียบอยู่จะออนไลน์ในหน้า มือถือ & รีโมทหน้าจอ`);
  stationDraw();
}
function stationStop() {
  STATION.agent?.stop(); STATION.agent = null; STATION.wakeLock?.release?.().catch(() => {}); STATION.wakeLock = null;
  slog('⏹ หยุดสถานีแล้ว (มือถือยังเสียบอยู่ แต่จะไม่รับงาน)'); stationDraw();
}
window.addEventListener('beforeunload', e => { if (STATION.agent && !window.FARM_APP?.desktop) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', async () => { if (STATION.agent && document.visibilityState === 'visible' && !STATION.wakeLock) { try { STATION.wakeLock = await navigator.wakeLock?.request('screen'); } catch {} } });

// ---------- หน้าเว็บ ----------
function stationDraw() {
  const t = document.getElementById('stPhones'); if (!t) return;
  const st = STATION.agent?.status || new Map();
  const rows = [...STATION.phones.entries()].map(([serial, p]) => `<tr><td>📱 <b>${esc(p.model)}</b><div class="small muted">${esc(serial)}</div></td>
      <td>${pill('s-online', 'เชื่อมแล้ว (USB)')}</td><td>${esc(st.get(serial)?.text || (STATION.agent ? 'ว่าง' : 'ยังไม่เริ่มสถานี'))}</td></tr>`)
    .concat([...STATION.connecting].map(s => `<tr><td>${esc(s)}</td><td>${pill('s-pending', 'กำลังเชื่อม… ดูที่จอมือถือ')}</td><td></td></tr>`));
  t.innerHTML = rows.length ? rows.join('') : '<tr><td colspan="3" class="muted">ยังไม่มีมือถือ — เสียบสาย USB แล้วกด "+ เพิ่มมือถือ (USB)"</td></tr>';
  const s = document.getElementById('stState');
  if (s) s.innerHTML = STATION.agent ? `${pill('s-done', 'กำลังทำงาน')} กลุ่ม <b>${esc(STATION.group.name)}</b> · ${STATION.phones.size} เครื่อง · <span class="muted">อย่าปิดแท็บนี้</span>` : pill('s-canceled', 'ยังไม่เริ่ม');
  const b = document.getElementById('stStart'); if (b) { b.textContent = STATION.agent ? '⏹ หยุดสถานี' : '▶️ เริ่มสถานี'; b.classList.toggle('primary', !STATION.agent); }
}

PAGES.station = async () => {
  const demo = !!window.FARM_DEMO;
  const groups = await api('/api/groups');
  const saved = Number(localStorage.getItem('farm_station_group')) || groups.find(g => !String(g.agent_token).startsWith('sim_'))?.id || groups[0]?.id;
  const ok = stationSupported() && !demo;
  const chk = (good, text) => `<li>${good ? '✅' : '❌'} ${text}</li>`;
  const APP = window.FARM_APP?.desktop; // รันในแอป FarmHub บนคอม
  view(`<h1>สถานีมือถือ${APP ? '' : 'บนเว็บ'} <span class="small muted">(USB${APP ? ' · แอปบนคอม' : ' · ไม่ต้องติดตั้งโปรแกรม'})</span></h1>
    <div class="card"><div class="diagram-mini">💻 คอมเครื่องนี้ (${APP ? 'แอป FarmHub' : 'Chrome/Edge'}) <span>──USB──▶</span> 🔌 USB Hub มีไฟเลี้ยง (ชาร์จ+สั่งงาน) <span>──USB──▶</span> 📱📱📱 มือถือหลายเครื่อง <span class="muted">· มือถือออกเน็ตเองผ่าน Wi-Fi/ซิม</span> <a href="#manual?s=usb">ดูแผนภาพเต็ม</a></div></div>
    ${demo ? `<div class="banner info">นี่คือเดโมออนไลน์ เบราว์เซอร์ไม่ยอมให้หน้าเดโมแตะพอร์ต USB — ใช้งานจริงให้เปิดเว็บ FarmHub ของคุณใน Chrome/Edge บนคอมที่เสียบ USB Hub ไว้ (ด้านล่างเป็นหน้าตาจริงของหน้านี้)</div>` : ''}
    <div class="grid2">
      <div class="card"><h2>เช็กความพร้อม</h2><ul class="readiness">
        ${APP ? chk(!!navigator.usb, 'แอป FarmHub บนคอม ต่อ USB ได้ในตัว') : `${chk(!!navigator.usb, 'เบราว์เซอร์รองรับ WebUSB (Chrome / Edge บนคอม Windows, Mac, Linux, ChromeOS)')}
        ${chk(window.isSecureContext, 'เว็บเปิดผ่าน https:// (หรือ localhost)')}`}
        ${APP && window.FARM_APP.platform === 'win32' ? '<li>☑️ Windows: มือถือ Android 10 ขึ้นไปใช้ได้เลย รุ่นเก่ากว่าต้องลงไดรเวอร์ USB ก่อน <a href="#manual?s=install">ดูวิธี</a></li>' : ''}
        ${APP && window.FARM_APP.platform === 'linux' ? '<li>☑️ Linux: สิทธิ์ USB ตั้งให้แล้วตอนติดตั้ง (.deb) หรือตอนเปิดแอปครั้งแรก (.AppImage)</li>' : ''}
        <li>☑️ เปิด "USB debugging" ในมือถือทุกเครื่อง</li>
        <li>☑️ ปิดโปรแกรมอื่นที่จับมือถือ เช่น adb, Android Studio, scrcpy</li>
        <li>☑️ ${APP ? 'ปิดหน้าต่างได้ แอปยังทำงานต่อที่ถาด (ไอคอนมุมจอ) — คลิกขวา > ออก เมื่อต้องการหยุด' : 'เปิดแท็บนี้ค้างไว้ ไม่ย่อหน้าต่าง (เปิดเป็นหน้าต่างแยกได้)'}</li></ul>
        <a href="#manual?s=station">📖 วิธีใช้ทีละขั้น + วิดีโอ</a></div>
      <div class="card"><h2>ตั้งค่าสถานี</h2>
        <label>สถานีนี้คือกลุ่มมือถือ<select id="stGroup">${groups.map(g => `<option value="${g.id}" ${g.id === saved ? 'selected' : ''}>${esc(g.name)} · ${esc(g.network_label || '')}</option>`).join('')}</select></label>
        <p class="small muted">1 คอม = 1 กลุ่ม (เช่น ฮับ 1 ตัว 10 เครื่อง) ยังไม่มีกลุ่ม? สร้างที่หน้า <a href="#devices">มือถือ & รีโมทหน้าจอ</a></p>
        <div class="row"><button id="stAdd" ${ok ? '' : 'disabled'}>+ เพิ่มมือถือ (USB)</button><button id="stStart" class="primary" ${ok ? '' : 'disabled'}>▶️ เริ่มสถานี</button></div>
        <p id="stState" style="margin-top:10px"></p></div>
    </div>
    <div class="card"><h2>มือถือที่ต่อกับคอมนี้</h2><table><thead><tr><th>เครื่อง</th><th>USB</th><th>กำลังทำ</th></tr></thead><tbody id="stPhones"></tbody></table></div>
    <div class="card"><h2>บันทึกการทำงาน</h2><pre id="stLog" class="log">${esc(STATION.logs.join('\n') || 'ยังไม่มี')}</pre></div>`);
  stationDraw();
  if (!ok) return;
  $('#stAdd').onclick = () => stationAddPhone().catch(e => toast(e.message));
  $('#stStart').onclick = () => (STATION.agent ? stationStop() : stationStart($('#stGroup').value)).catch?.(e => toast(e.message));
  $('#stGroup').onchange = () => { if (STATION.agent) stationStart($('#stGroup').value).catch(e => toast(e.message)); };
  stationReconnectAll().catch(e => slog(e.message));
  poll(async () => stationDraw(), 1500);
};
