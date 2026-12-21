// สร้างเดโมออนไลน์ไฟล์เดียว (demo/dist/index.html) จากหน้าเว็บจริง + เซิร์ฟเวอร์จำลองในเบราว์เซอร์
// ใช้: npm run build:demo   แล้วเปิด demo/dist/index.html หรืออัปโหลดขึ้นโฮสต์ static ใดก็ได้
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'farm-demo-'));   // ไม่แตะฐานข้อมูลจริง
const root = path.join(__dirname, '..');
const { PLATFORMS } = require('../src/platforms');
const { TOOLS } = require('../src/tools');
const { PLANS } = require('../src/billing');
const VERSION = require('../package.json').version;
const AI_PROVIDERS = require('../src/ai').providerList();

const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const safe = s => s.replace(/<\/script/gi, '<\\/script');
let html = read('public/index.html');
html = html.replace('<title>FarmHub — ฟาร์มช่องอัตโนมัติ</title>', `<title>FarmHub เดโม</title>
<meta name="claude:search" content="เดโมออนไลน์ของ FarmHub เว็บแอปฟาร์มช่อง TikTok YouTube Facebook Instagram แบบสมาชิกรายเดือน ทดลองสั่งงาน Auto Post ดูหน้าจอมือถือและรีโมท ดูความคืบหน้าและหลังบ้านตรวจสลิป ข้อมูลทั้งหมดเป็นข้อมูลจำลอง">`);
html = html.replace('<link rel="stylesheet" href="/style.css">', `<style>\n${read('public/style.css')}\n.demo-ribbon{position:fixed;right:12px;bottom:12px;z-index:50;background:#8B0000;color:#fff;border:1px solid #C9A84C;font-size:12px;padding:4px 10px;border-radius:99px}\n</style>`);
html = html.replace('<p class="hint">ทดลอง: demo / demo1234</p>', '<p class="hint">เดโมออนไลน์ (ข้อมูลจำลอง)<br>ลูกค้า: demo / demo1234 · แอดมิน: admin / admin1234<br>ลูกค้าหมดอายุ: shop2 / shop12345</p>');
html = html.replace('<input name="username" required>', '<input name="username" value="demo" required>').replace('<input name="password" type="password" required>', '<input name="password" type="password" value="demo1234" required>');
html = html.replace('<script src="/app.js"></script>', `<div class="demo-ribbon">เดโม · ข้อมูลจำลอง</div>
<script>window.FARM_DATA = ${safe(JSON.stringify({ PLATFORMS, TOOLS, PLANS, VERSION, AI_PROVIDERS }))};</script>
<script>\n${safe(read('demo/mock-api.js'))}\n</script>
<script>\n${safe(read('public/app.js'))}\n</script>\n<script>\n${safe(read('public/station.js'))}\n</script>\n<script>\n${safe(read('public/live.js'))}\n</script>\n<script>\n${safe(read('public/ai.js'))}\n</script>\n<script>\n${safe(read('public/manual.js'))}\n</script>\n<script>\n${safe(read('public/settings.js'))}\n</script>`);
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), html);
// ไฟล์ประกอบคู่มือ (แผนภาพ + วิดีโอ) วางคู่กับ index.html
fs.mkdirSync(path.join(__dirname, 'dist', 'manual'), { recursive: true });
fs.mkdirSync(path.join(__dirname, 'dist', 'brand'), { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'public', 'brand'))) fs.copyFileSync(path.join(root, 'public', 'brand', f), path.join(__dirname, 'dist', 'brand', f));
for (const f of fs.readdirSync(path.join(root, 'public', 'manual'))) fs.copyFileSync(path.join(root, 'public', 'manual', f), path.join(__dirname, 'dist', 'manual', f));
console.log(`demo/dist/index.html (${(html.length / 1024).toFixed(0)} KB) v${VERSION}`);
