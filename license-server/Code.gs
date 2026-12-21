/**
 * FarmHub ศูนย์สมาชิก (License server) — Google Apps Script ผูกกับ Google Sheet ของ TESR
 * วิธีติดตั้ง: ดู license-server/README.md
 *
 * แท็บในชีต (สคริปต์สร้างให้เองครั้งแรก):
 *  - Customers : ลูกค้า 1 แถว/บัญชี  (H = วันหมดอายุที่ระบบคำนวณ, I = วันหมดอายุที่แอดมินกำหนดเอง ถ้าใส่จะใช้ค่าที่มากกว่า)
 *  - Payments  : สลิป 1 แถว/ครั้ง    (K = สถานะ: พิมพ์ "อนุมัติ" หรือ "ปฏิเสธ" แล้วแอปลูกค้าเปิดใช้/แจ้งเตือนเองภายใน 5 นาที)
 *  - Settings  : บัญชีรับเงินที่แสดงในแอป
 * อนาคต (อนุมัติอัตโนมัติ): ใส่ตัวตรวจสลิปใน autoVerify_() แล้วตั้ง Settings > auto_approve = 1
 */
var SLIP_FOLDER = 'FarmHub Slips';
var DAY = 24 * 3600 * 1000;
var C = { KEY: 1, CREATED: 2, EMAIL: 3, USERNAME: 4, MACHINES: 5, SECRET: 6, PLAN: 7, EXPIRES: 8, OVERRIDE: 9, NOTE: 10, SEEN: 11, VERSION: 12 };
var P = { ID: 1, AT: 2, USERNAME: 3, EMAIL: 4, PLAN_NAME: 5, MONTHS: 6, AMOUNT: 7, METHOD: 8, TRANSFER: 9, SLIP: 10, STATUS: 11, BY: 12, REVIEWED: 13, NOTE: 14, KEY: 15, PLAN: 16 };
var HEAD = {
  Customers: ['License key', 'สมัครเมื่อ', 'อีเมล', 'ชื่อผู้ใช้', 'เครื่อง (machine id)', 'secret (ห้ามแก้)', 'แพ็กเกจ', 'หมดอายุ (ระบบคำนวณ)', 'หมดอายุ (แอดมินกำหนดเอง)', 'หมายเหตุ', 'ใช้งานล่าสุด', 'เวอร์ชันแอป'],
  Payments: ['เลขที่', 'แจ้งเมื่อ', 'ชื่อผู้ใช้', 'อีเมล', 'แพ็กเกจ', 'เดือน', 'ยอด (บาท)', 'ช่องทาง', 'เวลาโอน', 'สลิป', 'สถานะ', 'ตรวจโดย', 'ตรวจเมื่อ', 'หมายเหตุ', 'License key', 'plan id'],
  Settings: ['ค่า', 'ข้อมูล'],
};
var STATUS = { 'รอตรวจ': 'pending', 'อนุมัติ': 'approved', 'ปฏิเสธ': 'rejected', pending: 'pending', approved: 'approved', rejected: 'rejected' };

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var b = JSON.parse(e.postData.contents);
    if (b.app !== 'farmhub') throw new Error('คำขอไม่ถูกต้อง');
    var out;
    if (b.action === 'register') out = register_(b);
    else if (b.action === 'pay') out = pay_(b);
    else if (b.action === 'status') out = status_(b);
    else throw new Error('ไม่รู้จักคำสั่ง');
    out.ok = true; out.bank = bank_();
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally { lock.releaseLock(); }
}
function doGet() { return json_({ ok: true, service: 'FarmHub license server' }); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(HEAD[name]); sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEAD[name].length).setFontWeight('bold').setBackground('#0B0B0D').setFontColor('#C9A84C');
    if (name === 'Settings') {
      [['bank_name', 'ธนาคาร...'], ['account_name', 'ชื่อบัญชี...'], ['account_no', 'xxx-x-xxxxx-x'], ['promptpay', ''], ['auto_approve', '0']].forEach(function (r) { sh.appendRow(r); });
    }
    if (name === 'Payments') {
      var rule = SpreadsheetApp.newDataValidation().requireValueInList(['รอตรวจ', 'อนุมัติ', 'ปฏิเสธ'], true).setAllowInvalid(false).build();
      sh.getRange('K2:K').setDataValidation(rule);
    }
  }
  return sh;
}
function rows_(name) { var sh = sheet_(name); var n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues(); }
function settings_() { var o = {}; rows_('Settings').forEach(function (r) { o[String(r[0]).trim()] = String(r[1]).trim(); }); return o; }
function bank_() { var s = settings_(); return { bankName: s.bank_name, accountName: s.account_name, accountNo: s.account_no, promptpay: s.promptpay || null }; }

function findCustomer_(field, value) {
  var rs = rows_('Customers');
  for (var i = 0; i < rs.length; i++) if (String(rs[i][field - 1]).toLowerCase() === String(value).toLowerCase()) return { row: i + 2, v: rs[i] };
  return null;
}

function register_(b) {
  if (!b.email || !b.username || !b.secret) throw new Error('ข้อมูลไม่ครบ');
  var sh = sheet_('Customers');
  var c = findCustomer_(C.EMAIL, b.email);
  if (c) {
    if (c.v[C.SECRET - 1] !== b.secret) throw new Error('อีเมลนี้สมัครไว้แล้ว — ใช้รหัสผ่านเดิมของบัญชีนี้');
    addMachine_(sh, c, b);
    return status_({ key: c.v[C.KEY - 1], machine: b.machine, version: b.version });
  }
  var key = 'FH-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20).toUpperCase();
  sh.appendRow([key, new Date(), b.email, b.username, b.machine || '', b.secret, '', '', '', '', new Date(), b.version || '']);
  return { key: key, plan: null, expires: null, payments: [] };
}
function addMachine_(sh, c, b) {
  var m = String(c.v[C.MACHINES - 1] || '');
  if (b.machine && m.indexOf(b.machine) < 0) sh.getRange(c.row, C.MACHINES).setValue(m ? m + ', ' + b.machine : b.machine);
  sh.getRange(c.row, C.SEEN).setValue(new Date());
  if (b.version) sh.getRange(c.row, C.VERSION).setValue(b.version);
}

function pay_(b) {
  var c = findCustomer_(C.KEY, b.key);
  if (!c) throw new Error('ไม่พบบัญชีสมาชิก');
  var pend = rows_('Payments').filter(function (r) { return r[P.KEY - 1] === b.key && STATUS[String(r[P.STATUS - 1]).trim()] === 'pending'; });
  if (pend.length) throw new Error('มีสลิปรอตรวจอยู่แล้ว กรุณารอแอดมินตรวจสอบ');
  if (!b.slip_b64) throw new Error('ไม่มีไฟล์สลิป');
  var sh = sheet_('Payments');
  var id = Math.max(0, sh.getLastRow() - 1) + 1;
  var blob = Utilities.newBlob(Utilities.base64Decode(b.slip_b64), b.slip_mime || 'image/png', 'payment_' + id + '_' + c.v[C.USERNAME - 1] + '.' + String(b.slip_name || 'png').split('.').pop());
  var f = slipFolder_().createFile(blob);
  var url = f.getUrl();
  sh.appendRow([id, new Date(), c.v[C.USERNAME - 1], c.v[C.EMAIL - 1], b.plan_name || b.plan, Number(b.months) || 1, Number(b.amount) || 0,
    'โอนเงิน/พร้อมเพย์', b.transfer_at ? new Date(b.transfer_at) : '', '=HYPERLINK("' + url + '","ดูสลิป")', 'รอตรวจ', '', '', b.note || '', b.key, b.plan]);
  if (settings_().auto_approve === '1' && autoVerify_(b, f)) {
    var row = sh.getLastRow();
    sh.getRange(row, P.STATUS, 1, 3).setValues([['อนุมัติ', 'ระบบอัตโนมัติ', new Date()]]);
  }
  notify_(c, b, url);
  var st = status_({ key: b.key });
  st.payment_id = id; st.slip_url = url;
  return st;
}
function slipFolder_() { var it = DriveApp.getFoldersByName(SLIP_FOLDER); return it.hasNext() ? it.next() : DriveApp.createFolder(SLIP_FOLDER); }
// อนาคต: เรียกบริการตรวจสลิป/API ธนาคาร แล้วคืน true เมื่อยอดตรงและเงินเข้าจริง
function autoVerify_(b, file) { return false; }
// แจ้งอีเมลแอดมินทุกครั้งที่มีสลิปใหม่ (ปิดได้: Settings > notify_email = 0)
function notify_(c, b, url) {
  var s = settings_();
  if (s.notify_email === '0') return;
  try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'FarmHub: สลิปใหม่ ' + c.v[C.USERNAME - 1] + ' ' + b.amount + ' บาท',
    'ลูกค้า ' + c.v[C.USERNAME - 1] + ' (' + c.v[C.EMAIL - 1] + ')\nแพ็กเกจ ' + (b.plan_name || b.plan) + ' ' + b.months + ' เดือน ยอด ' + b.amount + ' บาท\nสลิป: ' + url +
    '\n\nตรวจยอดเข้าบัญชีแล้ว พิมพ์ "อนุมัติ" ในคอลัมน์ K ของแท็บ Payments\n' + SpreadsheetApp.getActiveSpreadsheet().getUrl()); } catch (e) {}
}

// วันหมดอายุ = ต่ออายุตามสลิปที่อนุมัติเรียงตามเวลาที่อนุมัติ (ยังไม่หมด ต่อจากวันหมดเดิม / หมดแล้ว นับจากวันอนุมัติ)
function status_(b) {
  var c = findCustomer_(C.KEY, b.key);
  if (!c) throw new Error('ไม่พบบัญชีสมาชิก (license key ไม่ถูกต้อง)');
  var pays = rows_('Payments').filter(function (r) { return r[P.KEY - 1] === b.key; });
  var approved = pays.filter(function (r) { return STATUS[String(r[P.STATUS - 1]).trim()] === 'approved'; })
    .sort(function (a, z) { return when_(a) - when_(z); });
  var end = 0, plan = null;
  approved.forEach(function (r) {
    var base = Math.max(end, when_(r));
    end = base + 30 * DAY * (Number(r[P.MONTHS - 1]) || 1);
    plan = r[P.PLAN - 1] || plan;
  });
  var override = c.v[C.OVERRIDE - 1] ? new Date(c.v[C.OVERRIDE - 1]).getTime() : 0;
  if (override > end) { end = override; plan = plan || 'pro'; }
  var sh = sheet_('Customers');
  sh.getRange(c.row, C.PLAN, 1, 2).setValues([[plan || '', end ? new Date(end) : '']]);
  if (b.machine) addMachine_(sh, c, b);
  return {
    key: b.key, plan: plan, expires: end ? new Date(end).toISOString() : null,
    payments: pays.map(function (r) {
      return { id: r[P.ID - 1], status: STATUS[String(r[P.STATUS - 1]).trim()] || 'pending', by: String(r[P.BY - 1]) === 'ระบบอัตโนมัติ' ? 'ระบบอัตโนมัติ' : 'แอดมิน TESR', at: r[P.REVIEWED - 1] ? new Date(r[P.REVIEWED - 1]).toISOString() : null, reason: String(r[P.NOTE - 1] || '') };
    }),
  };
}
function when_(r) { var t = r[P.REVIEWED - 1] || r[P.AT - 1]; return t ? new Date(t).getTime() : Date.now(); }

// แอดมินเปลี่ยนสถานะในคอลัมน์ K -> ลงชื่อ/เวลาที่ตรวจให้อัตโนมัติ (ใช้คำนวณวันเริ่มนับ)
function onEdit(e) {
  var sh = e.range.getSheet();
  if (sh.getName() !== 'Payments' || e.range.getColumn() !== P.STATUS || e.range.getRow() < 2) return;
  var st = STATUS[String(e.value || '').trim()];
  var row = e.range.getRow();
  if (st === 'approved' || st === 'rejected') {
    if (!sh.getRange(row, P.REVIEWED).getValue()) sh.getRange(row, P.REVIEWED).setValue(new Date());
    if (!sh.getRange(row, P.BY).getValue()) sh.getRange(row, P.BY).setValue((Session.getActiveUser().getEmail() || 'แอดมิน'));
  } else if (st === 'pending') {
    sh.getRange(row, P.BY, 1, 2).clearContent();
  }
}

// รันครั้งแรกจากเมนู Run เพื่อสร้างแท็บ + อนุญาตสิทธิ์ Drive/Gmail
function setup() { ['Customers', 'Payments', 'Settings'].forEach(sheet_); slipFolder_(); }
