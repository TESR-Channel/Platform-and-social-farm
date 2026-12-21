// เชื่อม Google Drive + Google Sheets สำหรับหลังบ้านการชำระเงิน (ไม่ต้องลงไลบรารีเพิ่ม)
// วิธีให้สิทธิ์ (เลือก 1 แบบ):
//  A) บัญชี Gmail ของแอดมิน: GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN
//  B) Service account (ต้องใช้ Shared Drive): GOOGLE_SERVICE_ACCOUNT_JSON='{"client_email":..,"private_key":..}'
// แล้วตั้ง PAYMENT_SHEET_ID (ไอดี Google Sheet) และ PAYMENT_DRIVE_FOLDER_ID (โฟลเดอร์เก็บสลิป)
const crypto = require('crypto');

const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive';
let tok = { value: null, exp: 0 };

const configured = () => !!(process.env.PAYMENT_SHEET_ID && (process.env.GOOGLE_OAUTH_REFRESH_TOKEN || process.env.GOOGLE_SERVICE_ACCOUNT_JSON));

async function accessToken() {
  if (tok.value && Date.now() < tok.exp - 60000) return tok.value;
  let body;
  if (process.env.GOOGLE_OAUTH_REFRESH_TOKEN) {
    body = new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID, client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN, grant_type: 'refresh_token',
    });
  } else {
    const sa = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const iat = Math.floor(Date.now() / 1000);
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: SCOPES, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 })}`;
    const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
    body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` });
  }
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google auth: ${j.error_description || j.error}`);
  tok = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return tok.value;
}

async function g(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${await accessToken()}`, ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Google: ${j.error?.message || r.status}`);
  return j;
}

// อัปโหลดสลิปเข้าโฟลเดอร์ Drive แล้วคืนลิงก์เปิดดู
async function uploadSlip(buffer, name, mime) {
  const boundary = `fh${crypto.randomBytes(8).toString('hex')}`;
  const meta = { name, parents: process.env.PAYMENT_DRIVE_FOLDER_ID ? [process.env.PAYMENT_DRIVE_FOLDER_ID] : undefined };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
    buffer, Buffer.from(`\r\n--${boundary}--`),
  ]);
  const j = await g('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
  });
  return { id: j.id, url: j.webViewLink };
}

const SHEET = () => process.env.PAYMENT_SHEET_ID;
const TAB = () => process.env.PAYMENT_SHEET_TAB || 'Payments';
const enc = encodeURIComponent;

async function appendRow(values) {
  const j = await g(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET()}/values/${enc(`${TAB()}!A:A`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [values] }),
  });
  const m = (j.updates?.updatedRange || '').match(/!A(\d+)/);
  return m ? Number(m[1]) : null;
}
async function updateCells(range, values) {
  return g(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET()}/values/${enc(`${TAB()}!${range}`)}?valueInputOption=USER_ENTERED`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values }),
  });
}
async function readRows() {
  const j = await g(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET()}/values/${enc(`${TAB()}!A2:N`)}`);
  return j.values || [];
}

module.exports = { configured, uploadSlip, appendRow, updateCells, readRows };
