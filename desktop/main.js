// FarmHub แอปบนคอม (Windows / macOS / Linux)
// - รันเซิร์ฟเวอร์ FarmHub ในตัวแอป (เข้าได้เฉพาะเครื่องนี้ 127.0.0.1) ข้อมูลเก็บในโฟลเดอร์ผู้ใช้ของระบบ
// - เปิดหน้าเว็บในหน้าต่างของแอป ต่อมือถือ USB ได้เลย (WebUSB) ไม่ต้องลงโปรแกรมอื่น
// - ปิดหน้าต่าง = ซ่อนไปที่ถาด (tray) งานโพสต์/สถานีมือถือยังทำต่อ
// - อัปเดตอัตโนมัติจาก GitHub Releases (electron-updater)
const { app, BrowserWindow, Tray, Menu, dialog, shell, nativeImage, session } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const REPO = 'TESR-Channel/Platform-and-social-farm';
const RELEASES = `https://github.com/${REPO}/releases/latest`;
let win = null, tray = null, quitting = false, baseUrl = null;

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', () => showWindow());

// ---------- อัปเดตเวอร์ชัน ----------
// Windows (.exe) และ Linux (.AppImage): ดาวน์โหลดเองเบื้องหลัง แล้วกด "รีสตาร์ตและติดตั้ง"
// macOS ที่ยังไม่ได้เซ็นแอป และ Linux .deb: แจ้งเตือน + ปุ่มดาวน์โหลดตัวติดตั้งใหม่
const UPD = { latest: null, notes: null, error: null, downloaded: false, progress: null, checkedAt: 0, checking: false };
const asked = new Set(); // ถามติดตั้งแต่ละเวอร์ชันครั้งเดียว
let updater = null;
const canAutoInstall = () => app.isPackaged && (process.platform === 'win32' || (process.platform === 'linux' && !!process.env.APPIMAGE));

function setupUpdater() {
  try { updater = require('electron-updater').autoUpdater; } catch { return; }
  updater.autoDownload = canAutoInstall();
  updater.autoInstallOnAppQuit = canAutoInstall();
  updater.logger = null;
  updater.on('update-available', i => {
    UPD.latest = i.version; UPD.notes = typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').slice(0, 1500) : null; UPD.error = null; UPD.preparing = false; refreshTray();
    if (!canAutoInstall()) promptUpdate(i.version); // Mac / .deb: ถามว่าจะดาวน์โหลดตัวใหม่ไหม
  });
  updater.on('update-not-available', i => { UPD.latest = i.version; UPD.error = null; UPD.preparing = false; });
  updater.on('download-progress', p => { UPD.progress = p.percent; });
  updater.on('update-downloaded', i => { UPD.downloaded = true; UPD.progress = 100; UPD.latest = i.version; refreshTray(); promptUpdate(i.version); });
  updater.on('error', e => {
    const m = String(e?.message || e);
    UPD.detail = m.slice(0, 300);
    if (/latest(-mac|-linux)?\.yml|HttpError: 404|status 404/i.test(m)) {
      // เวอร์ชันใหม่เพิ่งขึ้นหน้า Releases แต่ไฟล์ติดตั้งยังอัปไม่ครบ -> ไม่ใช่ error รอแล้วเช็กใหม่เอง
      UPD.error = null; UPD.preparing = true;
      clearTimeout(UPD.retryT); UPD.retryT = setTimeout(check, 3 * 60000);
      return;
    }
    UPD.preparing = false;
    UPD.error = /No published versions/.test(m) ? 'ยังไม่มีเวอร์ชันบนหน้า Releases'
      : /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|net::/.test(m) ? 'ไม่มีอินเทอร์เน็ต หรือเชื่อมต่อ GitHub ไม่ได้'
      : /rate limit|403/i.test(m) ? 'GitHub ให้เช็กถี่เกินไป เดี๋ยวระบบเช็กใหม่เอง'
      : 'เช็กไม่สำเร็จชั่วคราว เดี๋ยวระบบเช็กใหม่เอง';
  });
  check();
  setInterval(check, 30 * 60000); // เช็กทุก 30 นาที + ทุกครั้งที่เปิดหน้าต่างขึ้นมา
}
async function check() {
  if (UPD.checking) return;
  UPD.checkedAt = Date.now();
  if (!app.isPackaged || !updater) { UPD.error = 'โหมดนักพัฒนา (ยังไม่ได้ติดตั้งจากตัวติดตั้ง)'; return; }
  UPD.checking = true;
  try { await updater.checkForUpdates(); } catch (e) { updater.emit('error', e); } finally { UPD.checking = false; }
}
// เวอร์ชันใหม่พร้อม -> เด้งถามทันที (ไม่ต้องหาปุ่มเอง)
async function promptUpdate(version) {
  if (asked.has(version) || !win) return;
  asked.add(version);
  const auto = canAutoInstall();
  const r = await dialog.showMessageBox(win, {
    type: 'info', title: 'มีเวอร์ชันใหม่', buttons: [auto ? 'รีสตาร์ตและติดตั้งเลย' : 'ดาวน์โหลดเวอร์ชันใหม่', 'ภายหลัง'], defaultId: 0, cancelId: 1,
    message: `FarmHub v${version} พร้อม${auto ? 'ติดตั้ง' : 'ให้ดาวน์โหลด'}แล้ว (ตอนนี้ v${app.getVersion()})`,
    detail: auto ? 'ใช้เวลาไม่ถึง 1 นาที ข้อมูลและมือถือที่ต่อไว้ไม่หาย แอปจะเปิดขึ้นมาเองหลังติดตั้ง\nเลือก "ภายหลัง" ได้ ระบบจะติดตั้งให้ตอนปิดแอป หรือกดปุ่มอัปเดตในเมนูซ้ายเมื่อพร้อม'
      : 'ดาวน์โหลดตัวติดตั้งใหม่แล้วติดตั้งทับได้เลย ข้อมูลไม่หาย',
  });
  if (r.response !== 0) return;
  if (auto) global.FARM_DESKTOP.install().catch(() => {}); else shell.openExternal(RELEASES);
}

global.FARM_DESKTOP = {
  async status(force) {
    if (force && Date.now() - UPD.checkedAt > 5000) await check();
    return { ...UPD, appVersion: app.getVersion(), checkedAt: UPD.checkedAt ? new Date(UPD.checkedAt).toISOString() : null, canInstall: canAutoInstall() && UPD.downloaded, manual: !canAutoInstall(), downloadUrl: RELEASES };
  },
  async install() {
    if (!canAutoInstall()) throw new Error('ดาวน์โหลดตัวติดตั้งเวอร์ชันใหม่จากหน้า Releases แล้วติดตั้งทับได้เลย ข้อมูลไม่หาย');
    if (!UPD.downloaded) throw new Error(`กำลังดาวน์โหลดเวอร์ชันใหม่${UPD.progress != null ? ` ${Math.round(UPD.progress)}%` : ''} รอสักครู่แล้วกดใหม่`);
    setTimeout(() => { quitting = true; updater.quitAndInstall(false, true); }, 1200);
    return 'กำลังรีสตาร์ตเพื่อติดตั้ง';
  },
};

// ---------- WebUSB: ให้หน้าเว็บของแอปต่อมือถือ Android ผ่าน USB ได้ ----------
const isLocal = origin => { try { const u = new URL(origin); return u.hostname === '127.0.0.1' || u.hostname === 'localhost'; } catch { return false; } };
function setupUsb(ses) {
  ses.setPermissionCheckHandler((wc, permission, origin) => (permission === 'usb' || permission === 'notifications') ? isLocal(origin) : false);
  ses.setDevicePermissionHandler(d => d.deviceType === 'usb' && isLocal(d.origin));
  ses.setUSBProtectedClassesHandler(d => d.protectedClasses.filter(c => !['vendor-specific'].includes(c)));
  ses.on('select-usb-device', async (event, details, callback) => {
    event.preventDefault();
    const list = details.deviceList || [];
    if (!list.length) {
      await dialog.showMessageBox(win, { type: 'warning', title: 'ไม่พบมือถือ', message: 'ไม่พบมือถือ Android ที่เสียบ USB',
        detail: 'เช็ก: เปิด "การแก้ไขข้อบกพร่อง USB" (USB debugging) ในมือถือแล้ว, ใช้สายที่ส่งข้อมูลได้, ปิดโปรแกรม adb อื่นที่เปิดค้าง\nWindows: ติดตั้งไดรเวอร์ USB ของมือถือ (ดูคู่มือในแอป)' });
      return callback();
    }
    if (list.length === 1) return callback(list[0].deviceId);
    const names = list.map(d => `${d.manufacturerName || ''} ${d.productName || 'Android'} (${d.serialNumber || d.deviceId})`.trim());
    const r = await dialog.showMessageBox(win, { type: 'question', title: 'เลือกมือถือ', message: 'เลือกมือถือที่จะเพิ่มเข้าสถานี', buttons: [...names, 'ยกเลิก'], cancelId: names.length });
    callback(r.response < names.length ? list[r.response].deviceId : undefined);
  });
}

// ---------- Linux: สิทธิ์ USB ครั้งแรก (ตัว .deb ลงให้แล้วตอนติดตั้ง ตัว AppImage ถามครั้งเดียว) ----------
const UDEV_RULE = 'SUBSYSTEM=="usb", ENV{DEVTYPE}=="usb_device", ENV{ID_USB_INTERFACES}=="*:ff4201:*", MODE="0666", TAG+="uaccess"';
async function ensureLinuxUsb() {
  if (process.platform !== 'linux') return;
  const known = ['/etc/udev/rules.d/51-farmhub-android.rules', '/etc/udev/rules.d/51-android.rules', '/lib/udev/rules.d/51-android.rules', '/usr/lib/udev/rules.d/51-android.rules'];
  const skipFile = path.join(app.getPath('userData'), 'usb-setup-skipped');
  if (known.some(f => fs.existsSync(f)) || fs.existsSync(skipFile)) return;
  const r = await dialog.showMessageBox({ type: 'question', title: 'ตั้งค่า USB ครั้งแรก', buttons: ['ตั้งค่าเลย', 'ข้าม'], defaultId: 0, cancelId: 1,
    message: 'ให้ FarmHub ต่อมือถือ Android ทาง USB ได้', detail: 'ทำครั้งเดียว ระบบจะถามรหัสผ่านเครื่อง (สิทธิ์ผู้ดูแล) เพื่อเพิ่มสิทธิ์ USB สำหรับมือถือ Android' });
  if (r.response !== 0) { fs.writeFileSync(skipFile, '1'); return; }
  const script = `printf '%s\\n' '# FarmHub by TESR — Android ADB over USB' '${UDEV_RULE}' > /etc/udev/rules.d/51-farmhub-android.rules && udevadm control --reload-rules && udevadm trigger --subsystem-match=usb`;
  await new Promise(res => require('child_process').execFile('pkexec', ['/bin/sh', '-c', script], err => {
    if (err) dialog.showMessageBox({ type: 'warning', title: 'ตั้งค่า USB ไม่สำเร็จ', message: 'ตั้งค่าสิทธิ์ USB ไม่สำเร็จ', detail: 'ปิดแล้วเปิดแอปใหม่เพื่อลองอีกครั้ง หรือติดตั้งด้วยไฟล์ .deb แทน (ตั้งค่าให้เองตอนติดตั้ง)' });
    res();
  }));
}

// ---------- หน้าต่าง + ถาด ----------
function showWindow() {
  if (!win) return createWindow();
  if (Date.now() - UPD.checkedAt > 10 * 60000) check();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, minHeight: 560, title: 'FarmHub by TESR', backgroundColor: '#0B0B0D',
    icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') },
  });
  win.loadURL(`${baseUrl}/`);
  // ลิงก์ออกนอกแอป (เช่น GitHub, Google Drive) เปิดในเบราว์เซอร์ปกติ
  win.webContents.setWindowOpenHandler(({ url }) => { if (!url.startsWith(baseUrl)) shell.openExternal(url); return { action: url.startsWith(baseUrl) ? 'allow' : 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(baseUrl)) { e.preventDefault(); shell.openExternal(url); } });
  win.webContents.on('will-prevent-unload', e => e.preventDefault()); // ไม่ให้หน้าเว็บขวางการออก/รีโหลด
  win.on('close', e => {
    if (quitting) return;
    e.preventDefault(); win.hide();
    if (!global.__trayTip && tray && process.platform === 'win32') { global.__trayTip = 1; tray.displayBalloon({ title: 'FarmHub ยังทำงานอยู่', content: 'งานโพสต์และสถานีมือถือยังทำต่อ คลิกไอคอนที่ถาดเพื่อเปิด หรือคลิกขวา > ออก' }); }
  });
}
function refreshTray() {
  if (!tray) return;
  const upd = UPD.latest && UPD.latest !== app.getVersion() && (UPD.downloaded || !canAutoInstall());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `FarmHub v${app.getVersion()}`, enabled: false },
    { label: 'เปิด FarmHub', click: showWindow },
    { label: 'สถานีมือถือ (USB)', click: () => { showWindow(); win.loadURL(`${baseUrl}/#station`); } },
    ...(upd ? [{ label: canAutoInstall() ? `รีสตาร์ตและติดตั้ง v${UPD.latest}` : `ดาวน์โหลด v${UPD.latest}`, click: () => canAutoInstall() ? global.FARM_DESKTOP.install().catch(() => {}) : shell.openExternal(RELEASES) }] : []),
    { label: 'เช็กอัปเดต', click: () => check() },
    { label: 'เปิดโฟลเดอร์ข้อมูล', click: () => shell.openPath(process.env.DATA_DIR) },
    { type: 'separator' },
    { label: 'ออกจาก FarmHub (หยุดงานทั้งหมด)', click: () => { quitting = true; app.quit(); } },
  ]));
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'build', process.platform === 'darwin' ? 'tray-32.png' : 'tray.png')).resize({ width: process.platform === 'darwin' ? 18 : 24 });
  tray = new Tray(img);
  tray.setToolTip('FarmHub by TESR');
  tray.on('click', showWindow);
  refreshTray();
}

// ---------- เริ่มแอป ----------
app.whenReady().then(async () => {
  process.env.DATA_DIR = process.env.DATA_DIR || path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
  process.env.FARM_DESKTOP = '1';
  setupUsb(session.defaultSession);
  try {
    const { start } = require(path.join(ROOT, 'src', 'server.js'));
    // ข้อมูลตัวอย่าง (demo/admin) ใส่เฉพาะตอนตั้ง FARM_DEMO_SEED=1 เท่านั้น เครื่องลูกค้าจริงเริ่มจากหน้าสมัครสมาชิก
    const { port } = await start({ port: Number(process.env.PORT || 0), host: '127.0.0.1', seed: process.env.FARM_DEMO_SEED === '1' });
    baseUrl = `http://127.0.0.1:${port}`;
  } catch (e) {
    dialog.showErrorBox('FarmHub เปิดไม่ได้', String(e?.stack || e));
    app.exit(1); return;
  }
  createWindow();
  createTray();
  setupUpdater();
  ensureLinuxUsb().catch(() => {});
  app.on('activate', showWindow);
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { /* อยู่ที่ถาดต่อ */ });
