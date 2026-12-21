// คู่มือบนเว็บ (หน้า #manual) — อธิบายทีละขั้น "คลิกตรงนี้ แล้วกดตรงนั้น"
// แต่ละหัวข้อมี 2 แบบให้ดู:
//   ▶ เล่นสาธิต  : ระบบขยับเมาส์จำลองไปกดบนหน้าจริงให้ดูเอง (เหมือนวิดีโอ แต่ตรงกับเวอร์ชันปัจจุบันเสมอ)
//   👣 ทำตามทีละขั้น : ไฮไลต์จุดที่ต้องกด แล้วให้ผู้ใช้กดเองทีละขั้น
// และถ้ามีไฟล์วิดีโอที่อัดไว้ (public/manual/<id>.mp4) จะแสดงวิดีโอด้วย
const NAV = h => `aside nav a[href="${h}"]`;
const MANUAL = [
  { id: 'start', icon: '🚀', title: 'เริ่มต้นใช้งานใน 5 นาที', who: 'ทุกคน',
    intro: 'ภาพรวมว่าต้องทำอะไรบ้างตามลำดับ ตั้งแต่สมัครจนโพสต์ได้',
    steps: [
      { say: 'ติดตั้งแอป FarmHub บนคอม (หรือเปิดเว็บ FarmHub) แล้วสมัครสมาชิก — ดูหัวข้อ "ติดตั้งแอป" · เลขเวอร์ชันอยู่ตรงนี้ กดเพื่อเช็ก/อัปเดต', el: '#verBtn' },
      { say: 'ชำระค่าแพ็กเกจที่เมนู "แพ็กเกจ & ชำระเงิน" (แนบสลิป แอดมินอนุมัติแล้วใช้ได้ทันที)', go: '#billing', el: NAV('#billing') },
      { say: 'ใส่ API key ของ AI ที่เมนู "ตั้งค่า AI" (ไม่ใส่ก็ได้ ระบบใช้แคปชันสำเร็จรูปแทน)', go: '#ai', el: NAV('#ai') },
      { say: 'เพิ่มช่องของคุณที่เมนู "ช่องทั้งหมด" (เพิ่มทีละช่อง หรือนำเข้า CSV ทีละพันช่อง)', go: '#channels', el: NAV('#channels') },
      { say: 'ต่อมือถือผ่าน USB Hub ที่เมนู "สถานีมือถือ (USB)"', go: '#station', el: NAV('#station') },
      { say: 'สั่งงานที่เมนู "เครื่องมือ" แล้วดูความคืบหน้า + เวลาที่เหลือที่ "งานที่สั่ง"', go: '#tools', el: NAV('#tools') },
    ] },
  { id: 'install', icon: '💾', title: 'ติดตั้งแอป FarmHub บนคอม (Windows / Mac / Linux)', who: 'ทุกคน',
    intro: 'ดาวน์โหลดตัวติดตั้งจากหน้า Releases บน GitHub ลงครั้งเดียว เปิดแล้วใช้ได้เลย ต่อมือถือ USB ได้ในตัว แอปแจ้งเตือนและอัปเดตเวอร์ชันใหม่ให้เอง',
    list: ['ดาวน์โหลด: <a href="https://github.com/TESR-Channel/Platform-and-social-farm/releases/latest" target="_blank" rel="noopener">github.com/TESR-Channel/Platform-and-social-farm/releases</a>',
      'Windows 10/11: ไฟล์ FarmHub-Setup-…-Windows.exe → ดับเบิลคลิก → ติดตั้งเองแล้วเปิดแอปให้เลย (ไม่มีหน้าให้กดถัดไป) ถ้าขึ้น "Windows protected your PC" กด More info → Run anyway (ยังไม่ได้ซื้อใบรับรองเซ็นแอป)',
      'ไดรเวอร์มือถือบน Windows: Android 10 ขึ้นไป Windows ลงให้เองตอนเสียบครั้งแรก ไม่ต้องทำอะไร · Android 9 หรือเก่ากว่า ลง "Google USB Driver" หรือไดรเวอร์ของยี่ห้อมือถือ',
      'Mac: ไฟล์ …-Mac-arm64.dmg (ชิป M1–M4) หรือ …-Mac-x64.dmg (Intel) → ดับเบิลคลิก → ลากไอคอน FarmHub ใส่ Applications → ครั้งแรกถ้าขึ้นว่าเปิดไม่ได้ ไปที่ System Settings > Privacy & Security > กด "Open Anyway" (ยังไม่ได้เซ็นกับ Apple)',
      'Linux: ไฟล์ .deb ดับเบิลคลิกเปิดด้วยตัวติดตั้งแอป (หรือ sudo apt install ./ไฟล์.deb) ตั้งสิทธิ์ USB ให้เองตอนติดตั้ง · ไฟล์ .AppImage คลิกขวา > Properties > อนุญาตให้รัน แล้วดับเบิลคลิก ครั้งแรกแอปจะขอรหัสผ่านเพื่อตั้งสิทธิ์ USB ให้',
      'เปิดแอป → สมัครสมาชิก → ชำระเงิน/แนบสลิป → TESR อนุมัติแล้วแอปเปิดใช้งานเอง',
      'ปิดหน้าต่าง = แอปยังทำงานที่ถาดมุมจอ (งานโพสต์/สถานีมือถือไม่หยุด) จะออกจริงให้คลิกขวาไอคอน > ออกจาก FarmHub',
      'อัปเดต: กดเลขเวอร์ชันข้างโลโก้ — Windows / Linux AppImage ดาวน์โหลดเองเบื้องหลังแล้วกด "รีสตาร์ตและติดตั้ง" · Mac / .deb กด "ดาวน์โหลด" แล้วติดตั้งทับ ข้อมูลไม่หาย',
      'ข้อมูลทั้งหมดเก็บในเครื่องคุณ (เมนูถาด > เปิดโฟลเดอร์ข้อมูล) ถอนการติดตั้งแล้วข้อมูลยังอยู่'] },
  { id: 'usb', icon: '🔌', title: 'ระบบต่อมือถือผ่าน USB Hub (System Diagram)', who: 'คนติดตั้งเครื่อง',
    intro: 'คอม 1 เครื่อง + USB Hub ที่มีไฟเลี้ยง 1 ตัว = 1 กลุ่ม (ประมาณ 10 เครื่อง) คอมสั่งงานมือถือผ่านสาย USB ฮับชาร์จไฟให้มือถือไปด้วย ส่วนมือถือต่อ Wi-Fi/ซิมแค่เพื่อออกอินเทอร์เน็ต จึงไม่ต้องกังวลว่าเราเตอร์รับไม่ไหว',
    diagram: true,
    list: ['คอม: Windows / Mac / Linux / ChromeOS ที่ลง Chrome หรือ Edge ได้ (มินิพีซีราคาถูกก็พอ)',
      'USB Hub แบบมีอะแดปเตอร์ไฟแยก (Powered Hub) จ่ายไฟ ≥ 2.4A ต่อพอร์ต — ฮับไม่มีไฟเลี้ยงจะทำให้มือถือหลุดบ่อย',
      'สาย USB ที่ "ส่งข้อมูลได้" (สายชาร์จอย่างเดียวจะมองไม่เห็นมือถือ)',
      'มือถือ Android เปิด USB debugging ทุกเครื่อง (ดูหัวข้อ "เตรียมมือถือ")',
      'อยากได้ 1,000 ช่อง? ช่อง YouTube/Facebook/IG ใช้ API ไม่ต้องใช้มือถือ ส่วน TikTok 1 มือถือดูแลได้หลายบัญชี'] },
  { id: 'phone', icon: '📱', title: 'เตรียมมือถือ (ทำครั้งเดียวต่อเครื่อง)', who: 'คนติดตั้งเครื่อง',
    intro: 'ทำที่ตัวมือถือ ไม่ต้องใช้คอม',
    list: ['ตั้งค่า → เกี่ยวกับโทรศัพท์ → แตะ "หมายเลขบิลด์" 7 ครั้ง จนขึ้นว่า "คุณเป็นนักพัฒนาแล้ว"',
      'ตั้งค่า → ตัวเลือกสำหรับนักพัฒนา → เปิด "การแก้ไขข้อบกพร่อง USB" (USB debugging)',
      'Xiaomi/Redmi: เปิด "USB debugging (Security settings)" ด้วย · OPPO/vivo: ปิด "ตรวจสอบแอปผ่าน USB"',
      'ติดตั้งแอป ADBKeyboard (สำหรับพิมพ์ภาษาไทย) — ติดตั้งจากหน้ารีโมทหน้าจอก็ได้ (ปุ่ม "ติดตั้งแอป APK")',
      'ล็อกอินบัญชี TikTok / YouTube / Facebook / IG ในแอปของมือถือนั้นให้เรียบร้อย',
      'เสียบเข้า USB Hub → บนจอมือถือจะถาม "อนุญาตการแก้ไขข้อบกพร่อง USB?" → ติ๊ก "อนุญาตจากคอมนี้เสมอ" → กดอนุญาต'] },
  { id: 'station', icon: '🖥️', title: 'สถานีมือถือบนเว็บ (ไม่ต้องติดตั้งโปรแกรม)', who: 'คนติดตั้งเครื่อง',
    intro: 'เปิดหน้านี้ใน Chrome/Edge บนคอมที่เสียบ USB Hub แล้วกดเชื่อมมือถือ จบ ไม่ต้องลงโปรแกรม ไม่ต้องอัปเดต (รีโหลดหน้าเว็บ = ได้เวอร์ชันล่าสุด)',
    steps: [
      { say: 'ถ้ายังไม่มีกลุ่ม ไปที่ "มือถือ & รีโมทหน้าจอ" แล้วกด "+ เพิ่มกลุ่มเน็ต" ตั้งชื่อกลุ่ม (เช่น ฮับ 1)', go: '#devices', el: '#addG' },
      { say: 'ไปที่เมนู "สถานีมือถือ (USB)"', go: '#station', el: NAV('#station'), click: true },
      { say: 'เลือกว่าคอมเครื่องนี้คือกลุ่มไหน', el: '#stGroup' },
      { say: 'กด "+ เพิ่มมือถือ (USB)" → เบราว์เซอร์จะแสดงรายชื่อมือถือ → เลือกเครื่อง → กด "เชื่อมต่อ" (ทำทีละเครื่อง ครั้งแรกครั้งเดียว ครั้งต่อไปเสียบแล้วเชื่อมเอง)', el: '#stAdd' },
      { say: 'กด "เริ่มสถานี" → มือถือจะออนไลน์ในหน้า "มือถือ & รีโมทหน้าจอ" ทันที เปิดแท็บนี้ค้างไว้ (ไม่ย่อหน้าต่าง)', el: '#stStart' },
    ],
    list: ['❌ "Unable to claim interface" = มีโปรแกรมอื่นจับมือถืออยู่ ปิด Android Studio / scrcpy และสั่ง adb kill-server',
      '❌ Windows มองไม่เห็นมือถือ = ติดตั้งไดรเวอร์ "Google USB Driver" (หรือใช้ Zadig เลือก WinUSB)',
      '❌ มือถือหลุดบ่อย = ฮับไฟไม่พอ / สาย USB หลวม / ตั้งค่ามือถือให้ "ไม่พักหน้าจอขณะชาร์จ"',
      'อยากให้รัน 24 ชม. แบบไม่ต้องเปิดเบราว์เซอร์: ใช้โปรแกรม agent (ดูหัวข้อสุดท้าย)'] },
  { id: 'remote', icon: '🕹️', title: 'ดูหน้าจอสด + รีโมทมือถือ', who: 'ทุกคน',
    intro: 'เห็นจอมือถือทุกเครื่องบนเว็บ คลิกเครื่องไหนก็ควบคุมเครื่องนั้นได้จากที่ไหนก็ได้ (ใช้กับ Android ในหุ่นยนต์ได้ด้วย)',
    steps: [
      { say: 'ไปที่เมนู "มือถือ & รีโมทหน้าจอ"', go: '#devices', el: NAV('#devices'), click: true },
      { say: 'คลิกที่จอมือถือเครื่องที่ต้องการ', el: '.phone.online, .phone.busy', click: true, wait: 1500 },
      { say: 'คลิกบนภาพจอ = แตะ · ลากเมาส์ = ปัด · ล้อเมาส์ = เลื่อน', el: '#rScr', tap: [0.5, 0.45] },
      { say: 'มือถือที่เสียบ USB กับคอมเครื่องนี้ จะเปิดเป็น "🎬 จอสด" วิดีโอลื่น 30–60 fps ให้อัตโนมัติ (คลิกขวา = กลับ, คลิกที่จอแล้วพิมพ์จากคีย์บอร์ดได้) · ถ้าดูจากคอมเครื่องอื่นจะเป็น "📷 ภาพนิ่ง"', el: '#rMode' },
      { say: 'ปุ่มด้านล่าง = กลับ / หน้าหลัก / แอปล่าสุด / เปิดปิดจอ / เสียง', el: '.keys' },
      { say: 'พิมพ์ข้อความภาษาไทยส่งเข้ามือถือได้ที่ช่องนี้', el: '#rText input', type: 'สวัสดีจาก FarmHub' },
      { say: 'กดเปิดแอปได้ทันที หรือใส่ชื่อแพ็กเกจแอปของคุณเอง (เช่นแอปหุ่นยนต์)', el: '[data-app]' },
      { say: 'ติดตั้งแอป APK ลงมือถือจากคอมได้เลย', el: '#rApk' },
    ] },
  { id: 'tools', icon: '🧰', title: 'สั่งงาน: Auto Post / อุ่นบัญชี / เช็กการเชื่อมต่อ', who: 'ทุกคน',
    intro: 'เลือกเครื่องมือ → เลือกวิดีโอ/ช่อง → กดรันเลย หรือตั้งเวลา',
    steps: [
      { say: 'ไปที่เมนู "เครื่องมือ (สั่งงาน)"', go: '#tools', el: NAV('#tools'), click: true },
      { say: 'เลือกเครื่องมือ เช่น Auto Post TikTok', el: '[data-tool="auto_post_tiktok"]', click: true },
      { say: 'เลือกวิดีโอที่จะโพสต์', el: '#tForm select[name=video_id]' },
      { say: 'เลือกกลุ่มช่อง / กลุ่มมือถือ (ไม่เลือก = ทุกกลุ่ม)', el: '#tForm .checks' },
      { say: 'เลือกว่าจะทำทุกกลุ่มพร้อมกัน หรือทีละกลุ่มแล้วกระโดดไปกลุ่มถัดไป', el: '#tForm select[name=group_mode]' },
      { say: 'เลือก "รันเลย" / "ตั้งเวลาครั้งเดียว" / "ทำซ้ำตามเวลา"', el: '.mode-tabs' },
      { say: 'กดปุ่มนี้เพื่อสั่งงาน แล้วระบบพาไปหน้าความคืบหน้าให้เอง', el: '#tForm button.primary', click: 'demo', wait: 2500 },
    ] },
  { id: 'jobs', icon: '📊', title: 'ดูความคืบหน้า + เวลาที่เหลือ', who: 'ทุกคน',
    steps: [
      { say: 'ไปที่เมนู "งานที่สั่ง & ความคืบหน้า"', go: '#jobs', el: NAV('#jobs'), click: true },
      { say: 'แต่ละงานบอก % ที่ทำไป, จำนวนสำเร็จ/ล้มเหลว และ "อีกประมาณกี่นาทีเสร็จ"', el: '.job' },
      { say: 'ถ้าเลือกทำทีละกลุ่ม จะเห็นว่ากำลังทำกลุ่มไหนอยู่ และกระโดดไปกลุ่มไหนต่อ', el: '.job .netflow' },
      { say: 'คลิกงานเพื่อดูรายละเอียดรายช่อง + แคปชันที่ AI เขียน', el: '.job', click: true, wait: 1500 },
    ] },
  { id: 'schedules', icon: '🗓️', title: 'ตั้งเวลาโพสต์อัตโนมัติทุกวัน', who: 'ทุกคน',
    steps: [
      { say: 'ไปที่ "เครื่องมือ" เลือกเครื่องมือที่ต้องการ', go: '#tools', el: '[data-tool="auto_post_all"]', click: true },
      { say: 'กดแท็บ "ทำซ้ำตามเวลา"', el: '[data-mode="repeat"]', click: true },
      { say: 'ใส่เวลา (คั่นด้วย ,) และติ๊กวันที่ต้องการ', el: '#tForm input[name=times]' },
      { say: 'กดบันทึก ระบบจะสั่งงานเองทุกวันตามเวลาไทย ดู/ลบได้ที่เมนู "ตารางเวลาอัตโนมัติ"', el: '#tForm button.primary' },
    ] },
  { id: 'channels', icon: '📺', title: 'เพิ่มช่อง + เช็กว่าช่องเชื่อมต่อได้', who: 'ทุกคน',
    steps: [
      { say: 'ไปที่เมนู "ช่องทั้งหมด"', go: '#channels', el: NAV('#channels'), click: true },
      { say: 'นำเข้าช่องทีละมากๆ ด้วยไฟล์ CSV หรือกด "+ เพิ่มช่อง" ทีละช่อง', el: '#impCh' },
      { say: 'สรุปสถานะ: 🟢 พร้อมโพสต์ / 🔴 มีปัญหา (โทเคนหมดอายุ, มือถือออฟไลน์, ไม่ได้ล็อกอิน) คลิกเพื่อกรองดู', el: '#connChips' },
      { say: 'กดตรวจการเชื่อมต่อใหม่ได้ทุกเมื่อ (ระบบตรวจเองทุก 6 ชั่วโมง)', el: '#chkAll' },
    ] },
  { id: 'ai', icon: '✨', title: 'ตั้งค่า AI (Claude / ChatGPT / Gemini / DeepSeek)', who: 'ทุกคน',
    intro: 'เลือกค่าย AI ที่คุณมีบัญชี แล้วใส่ API key ของคุณเอง ค่าใช้ AI จะคิดกับบัญชีของคุณโดยตรง · key เก็บแบบเข้ารหัส · อย่าส่ง key ทางแชต',
    steps: [
      { say: 'ไปที่เมนู "ตั้งค่า AI"', go: '#ai', el: NAV('#ai'), click: true },
      { say: 'เลือกค่าย AI เช่น DeepSeek', el: '[data-prov="deepseek"]', click: true },
      { say: 'กดลิงก์ไปสร้าง API key ที่เว็บของค่ายนั้น แล้วคัดลอกมาวางที่ช่องนี้', el: 'input[name=api_key]' },
      { say: 'กด "บันทึก" ระบบจะทดสอบ key ให้ทันที', el: '#aiForm button.primary' },
      { say: 'ลองให้ AI เขียนแคปชันจากวิดีโอจริงได้ที่นี่', el: '#aiTry' },
    ] },
  { id: 'billing', icon: '💳', title: 'ชำระเงินรายเดือน (แนบสลิป)', who: 'ลูกค้า',
    steps: [
      { say: 'ไปที่เมนู "แพ็กเกจ & ชำระเงิน"', go: '#billing', el: NAV('#billing'), click: true },
      { say: 'เลือกแพ็กเกจและจำนวนเดือน (3/6/12 เดือนมีส่วนลด) ยอดที่ต้องโอนจะขึ้นในกล่องสีเข้ม', el: '#pPlan' },
      { say: 'โอนเงิน แล้วแนบรูปสลิป + วันเวลาที่โอน', el: '#slip' },
      { say: 'กดส่ง รอแอดมินอนุมัติ แล้วใช้งานได้ทันที', el: '#payForm button.primary' },
    ] },
  { id: 'admin', icon: '🛡️', title: 'แอดมิน: ตรวจสลิป + อนุมัติ', who: 'แอดมิน', admin: true,
    steps: [
      { say: 'ไปที่เมนู "หลังบ้าน (แอดมิน)"', go: '#admin', el: NAV('#admin'), click: true },
      { say: 'ดูสลิปที่รอตรวจ เทียบยอดกับบัญชีธนาคาร แล้วกดอนุมัติ (หรือพิมพ์ "อนุมัติ" ในคอลัมน์ K ของ Google Sheet ก็ได้)', el: '[data-ok]' },
    ] },
  { id: 'robot', icon: '🤖', title: 'ใช้กับหุ่นยนต์ที่มี Android', who: 'ทีมพัฒนาหุ่นยนต์',
    intro: 'ระบบรีโมทชุดเดียวกันใช้กับบอร์ด/แท็บเล็ต Android ในหุ่นยนต์ได้เลย',
    list: ['ต่อหุ่นยนต์เข้ากับคอมสถานีด้วย USB (หรือสร้างกลุ่ม "หุ่นยนต์" แยก)',
      'ดูจอหุ่นยนต์สด + แตะ/ปัด/พิมพ์ จากหน้า "มือถือ & รีโมทหน้าจอ" ได้จากทุกที่',
      'ติดตั้งแอปเวอร์ชันใหม่ที่เขียนเสร็จ ด้วยปุ่ม "ติดตั้งแอป (APK)" แล้วกดเปิดแอปด้วยชื่อแพ็กเกจ',
      'แอดมินสั่ง adb shell ได้ (เช่น logcat, dumpsys) เพื่อดีบักโดยไม่ต้องยืนหน้าหุ่น'] },
  { id: 'agent', icon: '⚙️', title: 'ทางเลือก: โปรแกรม agent รัน 24 ชม.', who: 'คนติดตั้งเครื่อง',
    intro: 'ใช้แทน "สถานีบนเว็บ" เมื่ออยากให้คอมทำงานเองโดยไม่ต้องเปิดเบราว์เซอร์ค้าง (เช่นมินิพีซีไม่มีจอ) — ใช้สมองชุดเดียวกัน อัปเดตตัวเองตามเว็บอัตโนมัติ',
    list: ['ติดตั้ง Node.js 22 และ Android platform-tools (adb)', 'ที่หน้า "มือถือ & รีโมทหน้าจอ" กด "วิธีต่อ agent" ของกลุ่ม แล้วคัดลอกคำสั่งไปรัน', 'ห้ามเปิดสถานีบนเว็บกับ agent พร้อมกันบนคอมเดียว (แย่งสาย USB กัน)'] },
];

PAGES.manual = async () => {
  const q = new URLSearchParams(location.hash.split('?')[1]);
  const cur = MANUAL.find(m => m.id === q.get('s')) || MANUAL[0];
  const vids = window.FARM_MANUAL_VIDEOS || await fetch('manual/videos.json').then(r => (r.ok ? r.json() : [])).catch(() => []);
  window.FARM_MANUAL_VIDEOS = vids;
  const items = MANUAL.filter(m => !m.admin || ME.user.role === 'admin');
  view(`<h1>คู่มือการใช้งาน <span class="small muted">FarmHub v${esc(ME.version)}</span></h1>
    <p class="sub">อ่านทีละขั้น หรือกด <b>▶ เล่นสาธิต</b> ให้ระบบพากดบนหน้าจริงให้ดู · ไม่เข้าใจตรงไหน กด <b>👣 ทำตามทีละขั้น</b> แล้วกดตามจุดที่กระพริบได้เลย</p>
    <div class="manual"><nav class="mtoc">${items.map(m => `<a href="#manual?s=${m.id}" class="${m === cur ? 'on' : ''}">${m.icon} ${esc(m.title)}</a>`).join('')}</nav>
    <article class="card"><h2>${cur.icon} ${esc(cur.title)}</h2><p class="small muted">สำหรับ: ${esc(cur.who)}</p>
      ${cur.intro ? `<p>${esc(cur.intro)}</p>` : ''}
      ${cur.diagram ? '<a href="manual/system-diagram.svg" target="_blank"><img src="manual/system-diagram.svg" class="diagram" alt="System Diagram: PC → USB Hub → มือถือ"></a>' : ''}
      ${vids.includes(cur.id) ? `<video class="mvideo" src="manual/${cur.id}.mp4" controls playsinline preload="metadata"></video>` : ''}
      ${cur.steps ? `<div class="row" style="margin:10px 0"><button class="primary" id="mPlay">▶ เล่นสาธิต (ระบบกดให้ดู)</button><button id="mWalk">👣 ทำตามทีละขั้น</button></div>
        <ol class="msteps">${cur.steps.map(s => `<li>${esc(s.say)}</li>`).join('')}</ol>` : ''}
      ${cur.list ? `<ul class="mlist">${cur.list.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}
      <div class="row" style="margin-top:16px">${(() => { const i = items.indexOf(cur); return `${i > 0 ? `<a href="#manual?s=${items[i - 1].id}"><button>← ${esc(items[i - 1].title)}</button></a>` : ''}<span class="spacer"></span>${items[i + 1] ? `<a href="#manual?s=${items[i + 1].id}"><button>${esc(items[i + 1].title)} →</button></a>` : ''}`; })()}</div>
    </article></div>`);
  if (cur.steps) { $('#mPlay').onclick = () => tour(cur, true); $('#mWalk').onclick = () => tour(cur, false); }
};

// ---------------- ตัวพาทัวร์ (ใช้ได้ทั้งเล่นอัตโนมัติ และให้ผู้ใช้กดเอง) ----------------
const tsleep = ms => new Promise(r => setTimeout(r, ms));
async function waitEl(sel, ms = 6000) { const end = Date.now() + ms; while (Date.now() < end) { const el = [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null); if (el) return el; await tsleep(150); } return null; }
async function tour(sec, auto) {
  closeModal();
  const ov = document.createElement('div'); ov.className = 'tour';
  ov.innerHTML = '<div class="tour-ring"></div><div class="tour-cursor">🖱️</div><div class="tour-bubble"><div class="tb-n"></div><div class="tb-t"></div><div class="row"><button class="small" data-tb="stop">ปิด</button><span class="spacer"></span><button class="small primary" data-tb="next">ถัดไป →</button></div></div>';
  document.body.appendChild(ov);
  const ring = ov.querySelector('.tour-ring'), cur = ov.querySelector('.tour-cursor'), bub = ov.querySelector('.tour-bubble');
  let stop = false, nextR = null;
  ov.querySelector('[data-tb=stop]').onclick = () => { stop = true; nextR?.(); };
  ov.querySelector('[data-tb=next]').onclick = () => nextR?.();
  window.__tourStop = () => { stop = true; nextR?.(); };
  cur.style.left = `${innerWidth / 2}px`; cur.style.top = `${innerHeight / 2}px`;
  try {
    for (let i = 0; i < sec.steps.length && !stop; i++) {
      const s = sec.steps[i];
      if (s.go && !location.hash.startsWith(s.go) && !(auto && s.click && s.el.startsWith('aside'))) { location.hash = s.go; await tsleep(700); }
      const inNav = s.el.startsWith('aside') && innerWidth <= 1000;
      if (inNav) { setNav(true); await tsleep(350); }
      const el = await waitEl(s.el);
      bub.querySelector('.tb-n').textContent = `ขั้นที่ ${i + 1}/${sec.steps.length}`;
      bub.querySelector('.tb-t').textContent = s.say + (el ? '' : ' (ส่วนนี้ยังไม่มีข้อมูลในบัญชีของคุณ)');
      ov.querySelector('[data-tb=next]').textContent = i === sec.steps.length - 1 ? 'จบ ✓' : 'ถัดไป →';
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' }); await tsleep(400);
        const r = el.getBoundingClientRect();
        Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px`, opacity: 1 });
        const by = r.bottom + 170 > innerHeight ? Math.max(8, r.top - 150) : r.bottom + 16;
        Object.assign(bub.style, { left: `${Math.min(innerWidth - 340, Math.max(8, r.left))}px`, top: `${by}px` });
        if (auto) {
          const tx = s.tap ? r.left + r.width * s.tap[0] : r.left + Math.min(r.width / 2, 60), ty = s.tap ? r.top + r.height * s.tap[1] : r.top + r.height / 2;
          cur.style.left = `${tx}px`; cur.style.top = `${ty}px`; await tsleep(900);
          if (s.type && el.tagName === 'INPUT') { for (const ch of s.type) { el.value += ch; await tsleep(70); } }
          if (s.click === true || (s.click === 'demo' && window.FARM_DEMO)) {
            const rip = document.createElement('div'); rip.className = 'tour-ripple'; rip.style.left = `${tx}px`; rip.style.top = `${ty}px`; ov.appendChild(rip); setTimeout(() => rip.remove(), 700);
            await tsleep(250); el.click(); ring.style.opacity = 0;
          }
          await tsleep(s.wait || 1700);
        }
      } else { ring.style.opacity = 0; Object.assign(bub.style, { left: `${innerWidth / 2 - 160}px`, top: '120px' }); if (auto) await tsleep(1800); }
      if (!auto) await new Promise(r => { nextR = r; });
      if (inNav) setNav(false);
    }
    if (auto && !stop) { bub.querySelector('.tb-t').textContent = 'จบการสาธิต ✓ ลองทำเองได้เลย หรือกด "ทำตามทีละขั้น"'; ring.style.opacity = 0; await new Promise(r => { nextR = r; setTimeout(r, 2500); }); }
  } finally { ov.remove(); window.__tourStop = null; }
}
window.tour = tour;
