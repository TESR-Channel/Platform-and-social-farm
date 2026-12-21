// FarmHub frontend (vanilla JS, ไม่ต้อง build)
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PL = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
const ST = { pending: 'รอคิว', running: 'กำลังทำ', done: 'สำเร็จ', failed: 'ล้มเหลว', scheduled: 'ตั้งเวลาไว้', canceled: 'ยกเลิก', online: 'ออนไลน์', offline: 'ออฟไลน์', busy: 'กำลังโพสต์', active: 'ใช้งานอยู่', trialing: 'ทดลองใช้' };
const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;
const plat = p => pill(`p-${p}`, PL[p] || p);
const stat = s => pill(`s-${s}`, ST[s] || s);
const CONN_CLS = { ok: 'c-ok', unknown: 'c-mid', checking: 'c-checking' };
const CONN_TH = { ok: 'เชื่อมต่อได้', unknown: 'ยังไม่ได้ตรวจ', checking: 'กำลังตรวจ...', no_token: 'ยังไม่เชื่อมบัญชี', token_invalid: 'โทเคนหมดอายุ/ผิด', no_device: 'ยังไม่ผูกมือถือ', device_offline: 'มือถือออฟไลน์', not_logged_in: 'มือถือไม่ได้ล็อกอินช่องนี้' };
const connPill = (c, err) => `<span class="pill ${CONN_CLS[c] || 'c-bad'}" title="${esc(err || '')}">${c === 'ok' ? '🟢' : CONN_CLS[c] ? '⚪' : '🔴'} ${esc(CONN_TH[c] || c)}</span>`;
const fmt = n => Number(n || 0).toLocaleString('th-TH');
const fmtTime = t => t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-';
function fmtEta(sec) {
  if (sec <= 0) return 'เสร็จแล้ว';
  if (sec < 60) return `อีกประมาณ ${sec} วินาที`;
  const m = Math.round(sec / 60);
  if (m < 60) return `อีกประมาณ ${m} นาที`;
  return `อีกประมาณ ${Math.floor(m / 60)} ชม. ${m % 60} นาที`;
}

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { showAuth(); throw new Error(j.error); }
  if (r.status === 402) { if (!location.hash.startsWith('#billing')) location.hash = '#billing'; throw new Error(j.error); }
  if (!r.ok) throw new Error(j.error || 'เกิดข้อผิดพลาด');
  return j;
}
// แจ้งเตือนในหน้าเว็บ (ไม่ใช้ alert ของเบราว์เซอร์)
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 5000);
}
// ลิงก์ไฟล์จากเซิร์ฟเวอร์ (ภาพหน้าจอ สลิป) — โหมดเดโมออนไลน์จะแทนด้วยข้อมูลในเบราว์เซอร์
const media = p => (window.FARM_DEMO?.media ? window.FARM_DEMO.media(p) : p);
let ME = null, timer = null;

// ---------------- auth ----------------
function showAuth() { $('#auth').classList.remove('hidden'); $('#app').classList.add('hidden'); }
document.querySelectorAll('[data-auth]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-auth]').forEach(x => x.classList.toggle('active', x === b));
  $('#loginForm').classList.toggle('hidden', b.dataset.auth !== 'login');
  $('#signupForm').classList.toggle('hidden', b.dataset.auth !== 'signup');
});
const formData = f => Object.fromEntries(new FormData(f).entries());
$('#loginForm').onsubmit = async e => { e.preventDefault(); try { await api('/api/login', { method: 'POST', body: formData(e.target) }); boot(); } catch (x) { $('#authErr').textContent = x.message; } };
$('#signupForm').onsubmit = async e => { e.preventDefault(); try { await api('/api/signup', { method: 'POST', body: formData(e.target) }); boot(); } catch (x) { $('#authErr').textContent = x.message; } };
$('#logout').onclick = async () => { await api('/api/logout', { method: 'POST' }); showAuth(); };

async function boot() {
  try { ME = await api('/api/me'); } catch { return; }
  $('#auth').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#meName').textContent = ME.user.username;
  $('#mePlan').textContent = ME.user.role === 'admin' ? 'ผู้ดูแลระบบ' : ME.plan ? `${ME.plan.name} · ใช้ได้ถึง ${fmtTime(ME.subscription.current_period_end)}` : 'ยังไม่มีแพ็กเกจที่ใช้งานได้';
  $('#adminLink').classList.toggle('hidden', ME.user.role !== 'admin');
  $('#verBtn').textContent = `v${ME.version}`;
  drawBanner(); checkVersion();
  route();
}

// ---------- แถบแจ้งเตือนแพ็กเกจ ----------
function drawBanner() {
  let h = '';
  const daysLeft = ME.subscription ? Math.ceil((new Date(ME.subscription.current_period_end) - Date.now()) / 864e5) : 0;
  const L = ME.license || {};
  if (L.mode === 'unlocked') h = `<div class="banner info">🧪 แอปบนคอมโหมดทดสอบ: ยังไม่ได้เชื่อมศูนย์สมาชิก (Google Sheet) จึงเปิดใช้งานได้ทุกฟีเจอร์</div>`;
  else if (ME.user.role === 'admin') h = '';
  else if (ME.pendingPayment) h = `<div class="banner info">⏳ ได้รับสลิปชำระเงิน ฿${fmt(ME.pendingPayment.amount)} แล้ว กำลังรอแอดมินตรวจสอบ เมื่ออนุมัติแล้วจะใช้งานได้ทันที</div>`;
  else if (!ME.subscription) h = `<div class="banner bad">🔒 ${ME.lastSubscription ? `แพ็กเกจหมดอายุเมื่อ ${fmtTime(ME.lastSubscription.current_period_end)}` : 'ยังไม่ได้ชำระค่าบริการ'} — ต้องชำระเงินก่อนจึงจะใช้งานโปรแกรมได้ <span class="spacer"></span><a href="#billing"><button class="primary small">ชำระเงิน / แนบสลิป</button></a></div>`;
  else if (daysLeft <= 5) h = `<div class="banner warn">⚠️ แพ็กเกจจะหมดอายุในอีก ${daysLeft} วัน (${fmtTime(ME.subscription.current_period_end)}) <span class="spacer"></span><a href="#billing"><button class="small">ต่ออายุ</button></a></div>`;
  if (VER?.updateAvailable) h += `<div class="banner warn">⬆️ มีเวอร์ชันใหม่ v${esc(VER.latest)} (ตอนนี้ v${esc(VER.current)}) <span class="spacer"></span><a href="#settings"><button class="primary small">อัปเดตเลย</button></a></div>`;
  $('#banner').innerHTML = h;
}

// ---------- เลขเวอร์ชัน + ปุ่มอัปเดต ----------
let VER = null;
let PSIZE = localStorage.getItem('farmPsize') || 'm'; // ขนาดหน้าจอมือถือในหน้า มือถือ & รีโมท
async function checkVersion(force) {
  try { VER = await api(`/api/version${force ? '?force=1' : ''}`); } catch { return; }
  $('#verBtn').classList.toggle('has-update', VER.updateAvailable);
  const u = $('#updBtn');
  if (u) { u.classList.toggle('has-update', !!VER.updateAvailable); u.textContent = VER.updateAvailable ? `⬆️ อัปเดตเป็น v${VER.latest}` : '🔄 เช็กอัปเดต'; }
  drawBanner();
}
setInterval(() => ME && checkVersion(), 2 * 60000);
setTimeout(() => ME && checkVersion(), 20000); // แอปบนคอมเช็กกับ GitHub ตอนเปิด รอผลแล้วอัปเดตปุ่ม
// มีสลิปรอตรวจ -> เช็กผลทุก 30 วิ พออนุมัติแล้วเปิดใช้งานให้ทันทีโดยไม่ต้องรีเฟรชเอง
setInterval(async () => {
  if (!ME?.pendingPayment) return;
  try { const m = await api('/api/me'); if (!m.pendingPayment) { ME = m; boot(); toast(m.subscription ? 'อนุมัติการชำระเงินแล้ว ใช้งานได้เลย' : 'สลิปไม่ผ่านการตรวจ ดูรายละเอียดที่หน้าชำระเงิน'); } } catch {}
}, 30000);
$('#updBtn').onclick = () => { location.hash = '#settings'; };
$('#verBtn').onclick = () => { location.hash = '#settings'; };
const oldVersionModal = async () => {
  modal('<p class="muted">กำลังเช็กเวอร์ชันล่าสุด...</p>');
  await checkVersion(true);
  const v = VER || {};
  const D = v.desktop; // แอปบนคอม (ตัวติดตั้ง) -> เจ้าของเครื่องกดอัปเดตเองได้
  const isAdmin = ME.user.role === 'admin' || !!D;
  const autoTxt = D ? (D.manual ? 'แจ้งเตือนเมื่อมีเวอร์ชันใหม่ (ดาวน์โหลดตัวติดตั้งใหม่แล้วติดตั้งทับได้เลย ข้อมูลไม่หาย)' : 'เปิด (ดาวน์โหลดเวอร์ชันใหม่ให้เองเบื้องหลัง กดติดตั้งเมื่อพร้อม)')
    : v.autoUpdate ? 'เปิด (อัปเดตเองเมื่อมีอินเทอร์เน็ตและไม่มีงานค้าง)' : 'ปิด (ตั้ง AUTO_UPDATE=1 เพื่อเปิด)';
  const dlTxt = D && v.updateAvailable && !D.manual && !D.downloaded ? `<p class="small muted">กำลังดาวน์โหลดเวอร์ชันใหม่${D.progress != null ? ` ${Math.round(D.progress)}%` : ''}... เสร็จแล้วปุ่มติดตั้งจะกดได้</p>` : '';
  $('#modalBody').innerHTML = `<h2>เวอร์ชันโปรแกรม</h2>
    <table><tr><td>เวอร์ชันที่ใช้อยู่</td><td><b>v${esc(v.current)}</b>${D ? ' <span class="small muted">(แอปบนคอม)</span>' : ''}</td></tr>
    <tr><td>เวอร์ชันล่าสุด</td><td>${v.online ? `<b>v${esc(v.latest)}</b> ${v.updateAvailable ? pill('s-pending', 'มีอัปเดตใหม่') : pill('s-done', 'ล่าสุดแล้ว')}` : `<span class="muted">เช็กไม่ได้ (${esc(v.error)})</span>`}</td></tr>
    <tr><td>โปรแกรม agent มือถือ</td><td>v${esc(v.agent)} <span class="small muted">— agent ทุกกลุ่มอัปเดตตามเว็บให้อัตโนมัติ</span></td></tr>
    <tr><td>อัปเดตอัตโนมัติ</td><td>${autoTxt}</td></tr></table>
    ${v.notes ? `<h2 style="margin-top:16px">มีอะไรใหม่</h2><pre>${esc(v.notes)}</pre>` : ''}${dlTxt}
    <div class="row" style="margin-top:14px">
      ${v.updateAvailable && D?.manual && D.downloadUrl ? `<a class="btn primary" href="${esc(D.downloadUrl)}" target="_blank" rel="noopener">ดาวน์โหลด v${esc(v.latest)}</a>` : ''}
      ${v.updateAvailable && isAdmin && !D?.manual ? `<button class="primary" id="doUpd" ${v.canSelfUpdate ? '' : 'disabled'}>${D ? `รีสตาร์ตและติดตั้ง v${esc(v.latest)}` : `อัปเดตเป็น v${esc(v.latest)} เดี๋ยวนี้`}</button>` : ''}
      ${v.updateAvailable && !isAdmin ? '<span class="muted">ผู้ดูแลระบบจะอัปเดตให้เร็วๆ นี้</span>' : ''}
      <button onclick="closeModal()">ปิด</button></div><p id="updMsg" class="small"></p>`;
  $('#doUpd') && ($('#doUpd').onclick = async () => {
    $('#doUpd').disabled = true; $('#updMsg').textContent = 'กำลังอัปเดต... (ดาวน์โหลดเวอร์ชันใหม่ ติดตั้ง แล้วรีสตาร์ต)';
    try {
      const r = await api('/api/admin/update', { method: 'POST' });
      $('#updMsg').textContent = r.message;
      setTimeout(function wait() { fetch('/api/version').then(x => x.ok ? location.reload() : setTimeout(wait, 2000)).catch(() => setTimeout(wait, 2000)); }, 4000);
    } catch (e) { $('#updMsg').textContent = e.message; $('#doUpd').disabled = false; }
  });
};
window.onhashchange = route;
// เมนูแบบพับบนมือถือ/แท็บเล็ต
const setNav = open => { document.body.classList.toggle('nav-open', open); $('#navToggle')?.setAttribute('aria-expanded', open); };
$('#navToggle').onclick = () => setNav(!document.body.classList.contains('nav-open'));
$('#navShade').onclick = () => setNav(false);
// รีเฟรชข้อมูลของหน้าปัจจุบันเป็นระยะ (หยุดเองเมื่อเปลี่ยนหน้า กันหน้าเก่ามาทับหน้าใหม่)
let RID = 0;
function poll(fn, ms, id = RID) { if (id !== RID) return; clearInterval(timer); timer = setInterval(() => { if (id !== RID) return; Promise.resolve(fn()).catch(() => {}); }, ms); }
function route() {
  clearInterval(timer); setNav(false); RID++;
  let page = (location.hash.slice(1).split('?')[0]) || 'dashboard';
  // ยังไม่จ่าย = เข้าได้แค่หน้าชำระเงิน (แอดมินเข้าได้ทุกหน้า)
  if (ME && !ME.subscription && ME.user.role !== 'admin' && !['billing', 'platforms', 'manual', 'ai', 'settings'].includes(page)) page = 'billing';
  document.querySelectorAll('aside nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === `#${page}`));
  const id = RID;
  (PAGES[page] || PAGES.dashboard)().catch(e => { if (id === RID) $('#view').innerHTML = `<div class="card err">${esc(e.message)}</div>`; });
}
const view = html => { $('#view').innerHTML = html; };
// หน้าเก่าที่ยังโหลดข้อมูลค้างอยู่ จะไม่วาดทับหน้าใหม่
const stale = id => id !== RID;
const modalCleanup = () => { const f = window.__mc; window.__mc = null; try { f?.(); } catch { /* ไม่เป็นไร */ } };
const modal = html => { clearInterval(window.__mt); modalCleanup(); $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); };
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
const closeModal = () => { $('#modal').classList.add('hidden'); clearInterval(window.__mt); modalCleanup(); };

// ---------------- progress UI ----------------
function jobCard(p) {
  const w = x => (p.total ? (x / p.total) * 100 : 0);
  const net = p.byGroup?.length ? `<div class="netflow"><span class="small muted">${p.mode === 'sequential' ? 'ทีละกลุ่มเน็ต:' : 'ทุกกลุ่มเน็ตพร้อมกัน:'}</span>${p.byGroup.map(g => {
    const fin = g.done + g.failed >= g.total, cur = p.currentGroup && p.currentGroup.name === g.name;
    return `<span class="n ${fin ? 'fin' : ''} ${cur && p.mode === 'sequential' ? 'cur' : ''}">${esc(g.name)} · ${esc(g.network || '')} ${g.done + g.failed}/${g.total}</span>`;
  }).join(p.mode === 'sequential' ? '→' : '')}</div>` : '';
  return `<div class="job" data-job="${p.id}">
    <div class="row"><span>${p.toolIcon || ''}</span><b>${esc(p.name)}</b> ${stat(p.status)} <span class="spacer"></span><span class="eta">${p.status === 'done' ? 'เสร็จแล้ว' : p.status === 'scheduled' ? `เริ่ม ${fmtTime(p.scheduled_at)}` : fmtEta(p.etaSeconds)}</span></div>
    <div class="row" style="margin-top:8px"><div class="bar" style="flex:1"><i class="d" style="width:${w(p.done)}%"></i><i class="f" style="width:${w(p.failed)}%"></i><i class="r" style="width:${w(p.running)}%"></i></div><b>${p.percent}%</b></div>
    <div class="meta"><span>สำเร็จ ${fmt(p.done)}</span><span>ล้มเหลว ${fmt(p.failed)}</span><span>กำลังทำ ${fmt(p.running)}</span><span>รอคิว ${fmt(p.pending)}</span><span>ทั้งหมด ${fmt(p.total)} ช่อง</span>
    ${p.currentGroup && p.mode === 'sequential' && p.status === 'running' ? `<span>📡 กำลังทำ <b>${esc(p.currentGroup.name)}</b> (${esc(p.currentGroup.network)}) กลุ่มที่ ${p.currentGroup.index}/${p.currentGroup.total}</span>` : ''}</div>
    <div class="meta">${(p.byPlatform || []).map(b => `${plat(b.platform)} ${b.done}/${b.total}`).join(' ')}</div>
    ${net}
  </div>`;
}
function bindJobs() { document.querySelectorAll('[data-job]').forEach(el => el.onclick = () => openJob(el.dataset.job)); }

async function openJob(id, status = '') {
  const draw = async () => {
    const d = await api(`/api/jobs/${id}${status ? `?status=${status}` : ''}`);
    const v = d.captions ? d.captions.variants[0] : null;
    $('#modalBody').innerHTML = `
      <div class="row"><h2 style="margin:0">รายละเอียดงาน</h2><span class="spacer"></span>
        ${d.progress.failed ? '<button class="small" id="retryF">ลองใหม่เฉพาะที่ล้มเหลว</button>' : ''}
        ${['running', 'scheduled'].includes(d.progress.status) ? '<button class="small" id="cancelJ">ยกเลิกงาน</button>' : ''}
        <button class="small" onclick="closeModal()">ปิด</button></div>
      ${jobCard(d.progress).replace('class="job"', 'class="job" style="cursor:default"')}
      ${v ? `<details><summary>แคปชันที่ AI คิด (${d.captions.source === 'claude' ? 'Claude AI' : 'เทมเพลต'} · ${d.captions.variants.length} เวอร์ชัน สุ่มให้แต่ละช่อง)</summary>
        <div class="grid g2" style="margin-top:10px">
          <div class="card">${plat('tiktok')}<p>${esc(v.tiktok.caption)} ${esc((v.tiktok.hashtags || []).join(' '))}</p></div>
          <div class="card">${plat('youtube')}<p><b>${esc(v.youtube.title)}</b><br>${esc(v.youtube.description).replace(/\n/g, '<br>')}</p></div>
          <div class="card">${plat('facebook')}<p>${esc(v.facebook.text).replace(/\n/g, '<br>')}</p></div>
          <div class="card">${plat('instagram')}<p>${esc(v.instagram.caption).replace(/\n/g, '<br>')}</p></div>
        </div></details>` : ''}
      <div class="row" style="margin:12px 0">กรอง: ${['', 'running', 'failed', 'pending', 'done'].map(s => `<button class="small ${s === status ? 'primary' : ''}" data-f="${s}">${s ? ST[s] : 'ทั้งหมด'}</button>`).join('')}</div>
      <table><tr><th>ช่อง</th><th>แพลตฟอร์ม</th><th>มือถือ / กลุ่มเน็ต</th><th>สถานะ</th><th>หมายเหตุ</th></tr>
      ${d.items.map(i => `<tr><td>${esc(i.channel)}</td><td>${plat(i.platform)}</td><td>${i.device ? `${esc(i.device)} · ${esc(i.grp)}` : '<span class="muted">API</span>'}</td><td>${stat(i.status)}</td><td class="small">${esc(i.error || (i.status === 'pending' ? `เริ่มได้ ${fmtTime(i.not_before)}` : ''))}</td></tr>`).join('')}
      </table><p class="small muted">แสดงสูงสุด 200 แถว</p>`;
    $('#modalBody').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { status = b.dataset.f; draw(); });
    $('#retryF') && ($('#retryF').onclick = async () => { await api(`/api/jobs/${id}/retry-failed`, { method: 'POST' }); draw(); });
    $('#cancelJ') && ($('#cancelJ').onclick = async () => { if (confirm('ยกเลิกงานนี้?')) { await api(`/api/jobs/${id}/cancel`, { method: 'POST' }); draw(); } });
  };
  modal('กำลังโหลด...'); await draw();
  clearInterval(window.__mt); window.__mt = setInterval(() => { if (!$('#modal').classList.contains('hidden')) draw().catch(() => {}); }, 2000);
}

// ---------------- pages ----------------
const PAGES = {};

PAGES.dashboard = async () => {
  const rid = RID;
  const draw = async () => {
    const [stats, jobs, groups, me, cs] = await Promise.all([api('/api/channels/stats'), api('/api/jobs'), api('/api/groups'), api('/api/me'), api('/api/channels/connection')]);
    if (stale(rid)) return;
    const active = jobs.filter(j => ['running', 'scheduled'].includes(j.status));
    const total = stats.byPlatform.reduce((a, b) => a + b.c, 0);
    const devOn = groups.reduce((a, g) => a + g.devices_online, 0), devAll = groups.reduce((a, g) => a + g.devices, 0);
    view(`<h1>ภาพรวม</h1><p class="sub">ทุกช่อง ทุกมือถือ ทุกกลุ่มเน็ต รวมอยู่ที่เดียว</p>
      <div class="grid g4">
        <div class="card"><div class="stat-l">ช่องทั้งหมด</div><div class="stat">${fmt(total)}</div><div class="small">${stats.byPlatform.map(b => `${plat(b.platform)} ${fmt(b.c)}`).join(' ')}</div></div>
        <div class="card"><div class="stat-l">มือถือออนไลน์</div><div class="stat">${devOn}/${devAll}</div><div class="small muted">${groups.length} กลุ่มเน็ต</div></div>
        <div class="card"><div class="stat-l">ช่องที่เชื่อมต่อได้</div><div class="stat">${fmt(cs.ok)}<span class="small muted"> / ${fmt(cs.total)}</span></div>
          ${cs.bad ? `<a href="#channels?conn=bad" class="small err">🔴 เชื่อมต่อไม่ได้ ${fmt(cs.bad)} ช่อง — ดูรายการ</a>` : '<span class="small">🟢 ทุกช่องพร้อมโพสต์</span>'}</div>
        <div class="card"><div class="stat-l">โพสต์เดือนนี้</div><div class="stat">${fmt(me.usage.posts)}</div><div class="small muted">โควตา ${fmt(me.plan?.postsPerMonth)}</div></div>
      </div>
      <div class="card"><div class="row"><h2>งานที่กำลังทำ (${active.length})</h2><span class="spacer"></span><a href="#tools"><button class="primary small">+ สั่งงาน (เครื่องมือ)</button></a></div>
        ${active.length ? active.map(jobCard).join('') : '<p class="muted">ยังไม่มีงานที่กำลังทำ</p>'}</div>`);
    bindJobs();
  };
  await draw(); poll(draw, 2000, rid);
};

PAGES.jobs = async () => {
  view(`<h1>งานที่สั่ง & ความคืบหน้า</h1><p class="sub">ทุกงานจากหน้า "เครื่องมือ" และตารางเวลา · ความคืบหน้าและเวลาที่เหลืออัปเดตทุก 2 วินาที</p>
    <div class="row" style="margin-bottom:14px"><a href="#tools"><button class="primary">+ สั่งงานใหม่ (เลือกเครื่องมือ)</button></a></div>
    <div class="card"><div id="jobList"></div></div>`);
  const rid = RID;
  const drawList = async () => { const jobs = await api('/api/jobs'); if (stale(rid)) return; $('#jobList').innerHTML = jobs.length ? jobs.map(jobCard).join('') : '<p class="muted">ยังไม่มีงาน</p>'; bindJobs(); };
  await drawList(); poll(drawList, 2000, rid);
};

PAGES.tools = async () => {
  const [tools, videos, stats, groups] = await Promise.all([api('/api/tools'), api('/api/videos'), api('/api/channels/stats'), api('/api/groups')]);
  let sel = new URLSearchParams(location.hash.split('?')[1]).get('t') || 'auto_post_tiktok', mode = 'now';
  const local = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const draw = () => {
    const t = tools[sel];
    view(`<h1>เครื่องมือ</h1><p class="sub">เลือกสิ่งที่อยากให้ระบบทำ แล้วกด <b>รันเลย</b> หรือ <b>ตั้งเวลา</b> (ครั้งเดียว หรือทำซ้ำทุกวัน) · ดูความคืบหน้าได้ที่ "งานที่สั่ง"</p>
      <div class="tools">${Object.entries(tools).map(([k, x]) => `<div class="tool ${k === sel ? 'on' : ''}" data-tool="${k}"><div class="ic">${x.icon}</div><h3>${esc(x.label)}</h3>
        <div class="small muted">${esc(x.desc)}</div><div style="margin-top:8px">${x.platforms.map(plat).join(' ')}</div></div>`).join('')}</div>
      <div class="card" style="margin-top:18px"><h2>${t.icon} ${esc(t.label)}</h2>
        <form id="tForm" class="grid g2">
          ${t.needsVideo ? `<label>วิดีโอ<select name="video_id">${videos.map(v => `<option value="${v.id}">${esc(v.title)}</option>`).join('')}</select>
            <span class="small muted">ตอนตั้งเวลาซ้ำ ระบบจะหยิบวิดีโอที่ยังโพสต์น้อยที่สุดให้เอง</span></label>` : ''}
          ${t.platforms.length > 1 ? `<div><label>แพลตฟอร์ม</label><div class="checks">${t.platforms.map(p => `<label><input type="checkbox" name="platforms" value="${p}" checked>${PL[p]}</label>`).join('')}</div></div>` : ''}
          <div><label>กลุ่มช่อง (ว่าง = ทุกกลุ่ม)</label><div class="checks">${stats.byGroup.map(g => `<label><input type="checkbox" name="grps" value="${esc(g.grp)}">${esc(g.grp || 'ไม่มีกลุ่ม')}</label>`).join('')}</div></div>
          ${t.instant ? '' : `<div><label>กลุ่มเน็ต/มือถือ (ว่าง = ทุกกลุ่ม)</label><div class="checks">${groups.map(g => `<label><input type="checkbox" name="network_group_ids" value="${g.id}">${esc(g.name)}</label>`).join('')}</div></div>`}
          ${Object.entries(t.params || {}).map(([k, p]) => `<label>${esc(p.label)}<input type="number" name="p_${k}" value="${p.default}" min="${p.min}" max="${p.max}"></label>`).join('')}
          ${t.instant ? '' : `<label>กระจายเวลา (นาที) <span class="small muted">ไม่ให้ทุกช่องทำพร้อมกันวินาทีเดียว</span><input type="number" name="spread_minutes" value="${t.needsVideo ? 30 : 0}" min="0"></label>
          <label>มือถือแต่ละกลุ่มเน็ต<select name="group_mode"><option value="parallel">ทุกกลุ่มทำพร้อมกัน</option><option value="sequential">ทีละกลุ่ม แล้วกระโดดไปกลุ่มถัดไป</option></select></label>`}
          ${t.captions ? '<label>จำนวนแคปชัน AI (สุ่มให้แต่ละช่อง)<input type="number" name="variants" value="5" min="1" max="10"></label>' : ''}
          <div style="grid-column:1/-1"><div class="mode-tabs">${[['now', '▶ รันเลย'], ['once', '🕐 ตั้งเวลาครั้งเดียว'], ['repeat', '🔁 ทำซ้ำตามเวลา']].map(([k, l]) => `<button type="button" data-mode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
            ${mode === 'once' ? `<label>เริ่มเวลา<input type="datetime-local" name="at" value="${local(new Date(Date.now() + 3600000))}"></label>` : ''}
            ${mode === 'repeat' ? `<div class="grid g2"><label>ชื่อตาราง<input name="sname" value="${esc(t.label)} ประจำวัน"></label><label>เวลา (คั่นด้วย ,)<input name="times" value="09:00,12:30,19:00"></label>
              <div><label>วัน</label><div class="checks">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((x, i) => `<label><input type="checkbox" name="days" value="${i}" checked>${x}</label>`).join('')}</div></div></div>` : ''}
            <button class="primary">${mode === 'now' ? '▶ รันเลย' : mode === 'once' ? 'ตั้งเวลา' : 'บันทึกตารางทำซ้ำ'}</button></div>
        </form></div>`);
    document.querySelectorAll('[data-tool]').forEach(el => el.onclick = () => { sel = el.dataset.tool; draw(); });
    document.querySelectorAll('[data-mode]').forEach(el => el.onclick = () => { mode = el.dataset.mode; draw(); });
    $('#tForm').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      const params = Object.fromEntries(Object.keys(t.params || {}).map(k => [k, Number(f.get(`p_${k}`))]));
      const body = { video_id: Number(f.get('video_id')) || undefined, platforms: f.getAll('platforms').length ? f.getAll('platforms') : t.platforms, grps: f.getAll('grps'),
        network_group_ids: f.getAll('network_group_ids').map(Number), spread_minutes: Number(f.get('spread_minutes')) || 0, group_mode: f.get('group_mode') || 'parallel',
        variants: Number(f.get('variants')) || 5, params };
      const btn = e.target.querySelector('button.primary'); btn.disabled = true;
      try {
        if (mode === 'repeat') {
          await api('/api/schedules', { method: 'POST', body: { name: f.get('sname'), times: f.get('times'), days: f.getAll('days').join(','), tool: sel, params,
            target: { platforms: body.platforms, grps: body.grps, network_group_ids: body.network_group_ids, spread_minutes: body.spread_minutes, group_mode: body.group_mode } } });
          toast('บันทึกตารางแล้ว ดูได้ที่ "ตารางเวลาอัตโนมัติ"'); location.hash = '#schedules'; return;
        }
        if (mode === 'once') body.scheduled_at = new Date(f.get('at')).toISOString();
        const r = await api(`/api/tools/${sel}/run`, { method: 'POST', body });
        if (r.instant) { toast(`เริ่มตรวจแล้ว: ช่อง API ${fmt(r.api)} ช่อง, ช่องที่ใช้มือถือ ${fmt(r.device)} ช่อง`); location.hash = '#channels'; return; }
        if (r.skipped) toast(`สั่งงาน ${fmt(r.items)} ช่อง (ข้าม ${fmt(r.skipped)} ช่องที่เชื่อมต่อไม่ได้)`);
        location.hash = '#jobs'; setTimeout(() => openJob(r.id), 300);
      } catch (x) { toast(x.message); } finally { btn.disabled = false; }
    };
  };
  draw();
};

PAGES.channels = async () => {
  let page = 1; const f = { platform: '', grp: '', q: '', conn: new URLSearchParams(location.hash.split('?')[1]).get('conn') || '' };
  const stats = await api('/api/channels/stats');
  view(`<h1>ช่องทั้งหมด</h1><p class="sub">เพิ่มได้ไม่จำกัดจำนวนต่อบัญชี นำเข้าทีละเป็นพันช่องด้วยไฟล์ CSV · ทุกช่องต้อง "เชื่อมต่อได้" ถึงจะโพสต์ได้ ช่องที่เชื่อมต่อไม่ได้ระบบจะข้ามให้</p>
    <div class="card"><div class="row"><h2 style="margin:0">การเชื่อมต่อ</h2><span class="spacer"></span><button id="chkAll">🔄 ตรวจการเชื่อมต่อ (ตามตัวกรอง)</button></div>
      <div class="chips" id="connChips" style="margin-top:10px"></div>
      <p class="small muted" style="margin:10px 0 0">YouTube/Facebook/IG = ลองเรียก API ด้วยโทเคนของช่อง · TikTok = มือถือต้องออนไลน์ และ agent เปิดแอปเช็กว่าล็อกอินบัญชีนั้นอยู่จริง · ระบบตรวจซ้ำให้เองทุก 6 ชั่วโมง</p></div>
    <div class="card"><div class="row">
      <select id="fPlat" style="width:160px"><option value="">ทุกแพลตฟอร์ม</option>${Object.entries(PL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select id="fGrp" style="width:200px"><option value="">ทุกกลุ่มช่อง</option>${stats.byGroup.map(g => `<option>${esc(g.grp || '')}</option>`).join('')}</select>
      <input id="fQ" placeholder="ค้นหาชื่อช่อง" style="width:220px">
      <span class="spacer"></span><button id="addCh">+ เพิ่มช่อง</button><button id="impCh" class="primary">นำเข้า CSV</button></div>
      <div id="chTable" style="margin-top:12px"></div></div>`);
  const draw = async () => {
    const [d, cs] = await Promise.all([api(`/api/channels?page=${page}&limit=50&platform=${f.platform}&grp=${encodeURIComponent(f.grp)}&q=${encodeURIComponent(f.q)}&conn=${f.conn}`), api('/api/channels/connection')]);
    const chip = (k, label, n) => `<button class="small ${f.conn === k ? 'on' : ''}" data-conn="${k}">${label} ${fmt(n)}</button>`;
    $('#connChips').innerHTML = chip('', 'ทั้งหมด', cs.total) + chip('ok', '🟢 เชื่อมต่อได้', cs.byStatus.ok || 0) + (cs.bad ? chip('bad', '🔴 เชื่อมต่อไม่ได้ทั้งหมด', cs.bad) : '')
      + Object.entries(cs.byStatus).filter(([k]) => k !== 'ok').map(([k, n]) => chip(k, CONN_TH[k] || k, n)).join('');
    document.querySelectorAll('[data-conn]').forEach(b => b.onclick = () => { f.conn = b.dataset.conn; page = 1; draw(); });
    const pages = Math.max(1, Math.ceil(d.total / d.limit));
    $('#chTable').innerHTML = `<table><tr><th>ช่อง</th><th>แพลตฟอร์ม</th><th>วิธีโพสต์</th><th>กลุ่มช่อง</th><th>มือถือ / กลุ่มเน็ต</th><th>ตะกร้า/แอฟ</th><th>การเชื่อมต่อ</th><th></th></tr>
      ${d.rows.map(c => `<tr><td><b>${esc(c.name)}</b><div class="small muted">${esc(c.handle)}</div></td><td>${plat(c.platform)}</td>
      <td>${c.method === 'api' ? 'API ทางการ' : '📱 มือถือ Android'}</td><td>${esc(c.grp)}</td>
      <td>${c.device_name ? `${esc(c.device_name)}<div class="small muted">${esc(c.group_name)} · ${esc(c.network_label)}</div>` : c.method === 'device' ? '<span class="err small">ยังไม่ผูกมือถือ</span>' : '-'}</td>
      <td>${c.affiliate_enabled ? '✅' : '-'}</td><td>${connPill(c.conn, c.conn_error)}${c.conn_error ? `<div class="small muted">${esc(c.conn_error)}</div>` : ''}<div class="small muted">${c.conn_checked_at ? `ตรวจล่าสุด ${fmtTime(c.conn_checked_at)}` : ''}</div></td>
      <td><div class="row">${c.method === 'api' ? `<button class="small" data-connect="${c.id}" data-plat="${c.platform}">${c.connected ? 'เชื่อมใหม่' : 'เชื่อมบัญชี'}</button>` : ''}<button class="small" data-chk="${c.id}">ตรวจ</button></div></td></tr>`).join('')}</table>
      <div class="pager"><span class="muted small">ทั้งหมด ${fmt(d.total)} ช่อง · หน้า ${page}/${pages}</span><button class="small" id="pp" ${page <= 1 ? 'disabled' : ''}>ก่อนหน้า</button><button class="small" id="pn" ${page >= pages ? 'disabled' : ''}>ถัดไป</button></div>`;
    $('#pp').onclick = () => { page--; draw(); }; $('#pn').onclick = () => { page++; draw(); };
    document.querySelectorAll('[data-chk]').forEach(b => b.onclick = async () => { b.disabled = true; await api('/api/channels/check', { method: 'POST', body: { ids: [Number(b.dataset.chk)] } }); setTimeout(draw, 1500); });
    document.querySelectorAll('[data-connect]').forEach(b => b.onclick = () => connectModal(Number(b.dataset.connect), b.dataset.plat));
  };
  const connectModal = (id, platform) => {
    const how = { youtube: 'ล็อกอิน Google ของช่อง แล้วอนุญาตสิทธิ์อัปโหลด YouTube (ปุ่ม "เชื่อมกับ Google" จะมาในเวอร์ชันถัดไป ตอนนี้วาง access token ได้ก่อน)',
      facebook: 'ใช้ Page access token ของเพจ (จาก Meta App) และใส่ Page ID', instagram: 'บัญชี IG ต้องเป็นแบบมืออาชีพที่ผูกกับเพจ ใช้ token ของเพจ และใส่ IG User ID' }[platform];
    modal(`<h2>เชื่อมบัญชี ${PL[platform]}</h2><p class="small muted">${how}</p><form id="cnForm">
      <label>Access token<input name="access_token" required></label>${platform === 'youtube' ? '' : '<label>Page ID / IG User ID<input name="external_id"></label>'}
      <button class="primary">เชื่อมต่อและตรวจทันที</button> <button type="button" onclick="closeModal()">ปิด</button></form><p id="cnRes"></p>`);
    $('#cnForm').onsubmit = async e => { e.preventDefault(); const r = await api(`/api/channels/${id}/connect`, { method: 'POST', body: formData(e.target) });
      $('#cnRes').innerHTML = `ผลตรวจ: ${connPill(r.conn, r.conn_error)} ${esc(r.conn_error || '')}`; draw(); };
  };
  $('#chkAll').onclick = async () => {
    const ids = f.platform || f.grp || f.q || f.conn ? (await api(`/api/channels?limit=500&platform=${f.platform}&grp=${encodeURIComponent(f.grp)}&q=${encodeURIComponent(f.q)}&conn=${f.conn}`)).rows.map(r => r.id) : undefined;
    const r = await api('/api/channels/check', { method: 'POST', body: { ids } });
    toast(`เริ่มตรวจแล้ว: ช่อง API ${fmt(r.api)} ช่อง, ช่อง TikTok ${fmt(r.device)} ช่อง (มือถือจะเช็กให้ทีละช่อง)`);
    let n = 0; const t = setInterval(() => { draw(); if (++n > 10) clearInterval(t); }, 2000);
  };
  $('#fPlat').onchange = e => { f.platform = e.target.value; page = 1; draw(); };
  $('#fGrp').onchange = e => { f.grp = e.target.value; page = 1; draw(); };
  $('#fQ').oninput = e => { f.q = e.target.value; page = 1; clearTimeout(window.__q); window.__q = setTimeout(draw, 300); };
  $('#impCh').onclick = () => {
    modal(`<h2>นำเข้าช่องด้วย CSV</h2><p class="small muted">คอลัมน์: platform,name,handle,grp,device_serial,external_id,access_token,affiliate<br>
      platform = youtube | facebook | instagram | tiktok · ช่อง TikTok ใส่ device_serial ของมือถือที่ล็อกอินช่องนั้นไว้</p>
      <textarea id="csv" rows="10">platform,name,handle,grp,device_serial,external_id,access_token,affiliate
tiktok,ช่องใหม่ 1,@new1,ฟาร์ม ความงาม,SIM-0-1,,,1
youtube,ช่อง YT ใหม่,@ytnew,ฟาร์ม แกดเจ็ต,,UCxxxx,,0</textarea>
      <div class="row" style="margin-top:10px"><button class="primary" id="doImp">นำเข้า</button><button onclick="closeModal()">ปิด</button></div><p id="impRes"></p>`);
    $('#doImp').onclick = async () => { const r = await api('/api/channels/import', { method: 'POST', body: { csv: $('#csv').value } }); $('#impRes').innerHTML = `นำเข้าแล้ว ${r.imported} ช่อง ${r.errors.map(esc).join('<br>')}`; draw(); };
  };
  $('#addCh').onclick = async () => {
    const devs = await api('/api/devices');
    modal(`<h2>เพิ่มช่อง</h2><form id="chForm">
      <label>แพลตฟอร์ม<select name="platform">${Object.entries(PL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>ชื่อช่อง<input name="name" required></label><label>@handle<input name="handle"></label><label>กลุ่มช่อง<input name="grp"></label>
      <label>วิธีโพสต์<select name="method"><option value="">อัตโนมัติ (TikTok = มือถือ, อื่นๆ = API)</option><option value="api">API ทางการ</option><option value="device">ผ่านมือถือ Android (แอปในเครื่อง)</option></select></label>
      <label>มือถือ (ถ้าโพสต์ผ่านมือถือ)<select name="device_id"><option value="">-</option>${devs.map(d => `<option value="${d.id}">${esc(d.name)} · ${esc(d.group_name)}</option>`).join('')}</select></label>
      <label>Page ID / IG User ID / YouTube Channel ID<input name="external_id"></label>
      <label>Access token (ว่าง = โหมดจำลอง)<input name="access_token"></label>
      <label class="checks"><input type="checkbox" name="affiliate_enabled" value="1"> เปิดตะกร้า/แอฟฟิลิเอตแล้ว</label>
      <button class="primary">บันทึก</button> <button type="button" onclick="closeModal()">ปิด</button></form>`);
    $('#chForm').onsubmit = async e => { e.preventDefault(); const b = formData(e.target); b.affiliate_enabled = !!b.affiliate_enabled; await api('/api/channels', { method: 'POST', body: b }); closeModal(); draw(); };
  };
  await draw();
};

PAGES.devices = async () => {
  const rid = RID;
  const draw = async () => {
    const [groups, devs] = await Promise.all([api('/api/groups'), api('/api/devices')]);
    if (stale(rid)) return;
    view(`<h1>มือถือ & รีโมทหน้าจอ</h1>
      <p class="sub">เห็นหน้าจอมือถือทุกเครื่องสดบนเว็บ <b>คลิกเครื่องไหนก็รีโมทเครื่องนั้นได้เลย</b> (แตะ ปัด พิมพ์ เปิดแอป ติดตั้งแอป) · แยกมือถือเป็นกลุ่มตาม Wi-Fi/เราเตอร์ (เช่น 10 เครื่องต่อ 1 วง) แต่ละกลุ่มมีโปรแกรม agent 1 ตัวที่ต่อเน็ตวงนั้น แล้วส่งข้อมูลกลับมาที่เว็บนี้เอง ทุกกลุ่มจึงเห็นรวมกันหน้าเดียว ไม่ต้องสลับ Wi-Fi</p>
      <div class="row" style="margin-bottom:14px"><button class="primary" id="addG">+ เพิ่มกลุ่มเน็ต</button><span class="spacer"></span>
        <span class="small muted">ขนาดหน้าจอมือถือ</span><span class="psize">${[['s', 'เล็ก'], ['m', 'กลาง'], ['l', 'ใหญ่']].map(([k, l]) => `<button class="small ${PSIZE === k ? 'on' : ''}" data-psize="${k}">${l}</button>`).join('')}</span></div>
      ${groups.map(g => {
        const ds = devs.filter(d => d.group_id === g.id);
        return `<div class="group-card"><div class="row"><h2 style="margin:0">${esc(g.name)}</h2><span class="muted">📡 ${esc(g.network_label || '-')}</span>
          ${stat(g.agent_status)}<span class="small muted">IP ออกเน็ต: ${esc(g.public_ip || '-')}</span><span class="spacer"></span>
          <span class="small">ออนไลน์ ${g.devices_online}/${g.devices} เครื่อง</span>
          ${g.agent_version ? `<span class="small">agent v${esc(g.agent_version)} ${VER && VER.agent !== g.agent_version ? `<button class="small" data-updagent="${g.id}">อัปเดต agent</button>` : '✅'}</span>` : ''}
          <button class="small" data-setup="${g.id}">วิธีต่อมือถือ</button></div>
          ${g.ip_shared ? '<div class="warnbox">⚠️ กลุ่มนี้ออกเน็ตด้วย IP เดียวกับอีกกลุ่ม แปลว่ายังไม่ได้แยกเน็ตจริง เสี่ยงโดนแพลตฟอร์มมองว่าเป็นฟาร์ม</div>' : ''}
          <div class="phones ps-${PSIZE}" style="margin-top:12px">${ds.map(d => `<div class="phone ${d.status}" data-dev="${d.id}" title="คลิกเพื่อรีโมท" style="cursor:pointer">
            ${d.status !== 'offline' ? `<img data-frame="${d.id}" class="live">` : ''}
            <div class="top">${esc(d.name)}</div>
            ${d.status === 'offline' ? '<div class="scr">ออฟไลน์</div>' : ''}
            <div class="bot">${stat(d.status)}<div class="muted">${d.channels} ช่อง${d.working_on ? ` · ${esc(d.working_on)}` : ''}</div></div></div>`).join('') || '<p class="muted">ยังไม่มีมือถือ — เสียบมือถือที่คอม agent แล้วจะขึ้นมาเอง</p>'}</div></div>`;
      }).join('') || '<div class="card muted">ยังไม่มีกลุ่มเน็ต</div>'}`);
    document.querySelectorAll('[data-frame]').forEach(img => { img.src = media(`/api/devices/${img.dataset.frame}/frame?t=${Date.now()}`); img.onerror = () => img.remove(); });
    document.querySelectorAll('[data-dev]').forEach(el => el.onclick = () => openRemote(devs.find(d => d.id == el.dataset.dev)));
    document.querySelectorAll('[data-updagent]').forEach(b => b.onclick = async () => { await api(`/api/groups/${b.dataset.updagent}/update-agent`, { method: 'POST' }); toast('สั่งอัปเดตแล้ว agent จะอัปเดตตัวเองเมื่อมือถือทำงานเสร็จ'); });
    document.querySelectorAll('[data-setup]').forEach(b => b.onclick = () => setup(groups.find(g => g.id == b.dataset.setup)));
    document.querySelectorAll('[data-psize]').forEach(b => b.onclick = () => {
      PSIZE = b.dataset.psize; localStorage.setItem('farmPsize', PSIZE);
      document.querySelectorAll('[data-psize]').forEach(x => x.classList.toggle('on', x === b));
      document.querySelectorAll('.phones').forEach(x => { x.classList.remove('ps-s', 'ps-m', 'ps-l'); x.classList.add(`ps-${PSIZE}`); });
    });
    $('#addG').onclick = () => {
      modal(`<h2>เพิ่มกลุ่มเน็ต</h2><form id="gForm"><label>ชื่อกลุ่ม<input name="name" placeholder="กลุ่ม 4" required></label>
        <label>ชื่อ Wi-Fi / ซิมเราเตอร์<input name="network_label" placeholder="WiFi-D (DTAC)"></label><button class="primary">สร้าง</button> <button type="button" onclick="closeModal()">ปิด</button></form>`);
      $('#gForm').onsubmit = async e => { e.preventDefault(); const r = await api('/api/groups', { method: 'POST', body: formData(e.target) }); setup({ ...formData(e.target), id: r.id, agent_token: r.agent_token }); draw(); };
    };
  };
  const setup = g => modal(`<h2>ต่อมือถือของ ${esc(g.name)}</h2>
    <p>เสียบมือถือทั้งกลุ่มเข้า <b>USB Hub ที่มีไฟเลี้ยง</b> → ต่อฮับเข้าคอม 1 เครื่อง (มือถือใช้ Wi-Fi/ซิมแค่ออกเน็ต) <a href="#manual?s=usb" onclick="closeModal()">ดูแผนภาพ</a></p>
    <div class="grid g2"><div class="card"><h3>แบบ A (แนะนำ): สถานีบนเว็บ</h3><p class="small">ไม่ต้องติดตั้งอะไร เปิดเว็บนี้ใน Chrome/Edge บนคอมที่เสียบฮับ</p>
      <a href="#station" onclick="closeModal();localStorage.setItem('farm_station_group','${g.id || ''}')"><button class="primary">เปิดสถานีมือถือ (USB)</button></a></div>
    <div class="card"><h3>แบบ B: โปรแกรม agent 24 ชม.</h3><p class="small">ติดตั้ง Node.js 22 + adb แล้วรัน:</p>
      <pre>SERVER=${location.origin} AGENT_TOKEN=${esc(g.agent_token)} npm run agent</pre></div></div>
    <p class="small muted">ทั้งสองแบบเชื่อมออกมาหาเว็บเอง (ไม่ต้องเปิดพอร์ต) · รหัสกลุ่มนี้เป็นความลับ อย่าแชร์</p>
    <button onclick="closeModal()">ปิด</button>`);
  await draw(); poll(() => ($('#modal').classList.contains('hidden') ? draw() : Promise.resolve()), 4000, rid);
};

// ---------- รีโมทหน้าจอเครื่องเดียว (ใช้กับอุปกรณ์ Android ได้ทุกแบบ) ----------
const APPS = [['TikTok', 'com.ss.android.ugc.trill'], ['YouTube', 'com.google.android.youtube'], ['Facebook', 'com.facebook.katana'], ['Instagram', 'com.instagram.android'], ['ตั้งค่า', 'com.android.settings'], ['Chrome', 'com.android.chrome']];
function openRemote(d) {
  if (!d) return;
  modal(`<div class="row"><h2 style="margin:0">🖥️ รีโมท ${esc(d.name)}</h2>${stat(d.status)}<span class="small muted">${esc(d.group_name || '')} · ${esc(d.network_label || '')} · ${esc(d.serial || '')}</span><span class="spacer"></span><button onclick="closeModal()">ปิด</button></div>
    <div class="remote" style="margin-top:14px">
      <div><div class="screen"><img id="rScr" draggable="false"><span class="fps" id="rFps"></span></div>
        <div class="keys"><button data-k="back">◀ กลับ</button><button data-k="home">● หน้าหลัก</button><button data-k="recents">▢ แอปล่าสุด</button><button data-k="power">⏻</button><button data-k="volup">🔊</button><button data-k="voldown">🔉</button></div>
        <p class="small" style="text-align:center;margin:6px 0 0" id="rMode"></p>
        <p class="small muted" style="text-align:center">คลิก = แตะ · ลากเมาส์ = ปัด/เลื่อน · ล้อเมาส์ = เลื่อนขึ้นลง</p></div>
      <div>
        <h2>พิมพ์ข้อความ</h2><form id="rText" class="row"><input name="t" placeholder="พิมพ์แล้วกด Enter (รองรับภาษาไทย)" style="flex:1"><button>ส่ง</button><button type="button" data-k2="enter">⏎ Enter</button><button type="button" data-k2="del">⌫</button></form>
        <h2 style="margin-top:16px">เปิดแอป</h2><div class="row">${APPS.map(([n, p]) => `<button class="small" data-app="${p}">${n}</button>`).join('')}</div>
        <form id="rPkg" class="row" style="margin-top:6px"><input name="p" placeholder="ชื่อแพ็กเกจแอปอื่น เช่น com.example.robot" style="flex:1"><button>เปิด</button></form>
        <h2 style="margin-top:16px">ติดตั้งแอป (APK)</h2><div class="row"><input type="file" id="rApk" accept=".apk" style="flex:1"><button id="rInst">ติดตั้ง</button></div>
        ${ME.user.role === 'admin' ? `<h2 style="margin-top:16px">คำสั่ง (adb shell)</h2><form id="rSh" class="row"><input name="c" placeholder="เช่น dumpsys battery" style="flex:1"><button>รัน</button></form>` : ''}
        <div class="logbox" id="rLog" style="margin-top:10px">บันทึกคำสั่งจะแสดงที่นี่</div>
        <h2 style="margin-top:16px">สั่งงานเครื่องนี้</h2><a href="#tools" onclick="closeModal()"><button class="primary">เลือกเครื่องมือ (Auto Post / อุ่นบัญชี ...)</button></a>
      </div></div>`);
  const img = $('#rScr'); let alive = true, last = 0, n = 0, t0 = Date.now(), live = null, polling = false;
  const post = cmd => api(`/api/devices/${d.id}/input`, { method: 'POST', body: cmd }).catch(e => toast(e.message));
  // ถ้าจอสดเปิดอยู่ ส่งตรงถึงมือถือทันที; ไม่งั้นส่งผ่านเซิร์ฟเวอร์ให้ agent ทำ
  const send = cmd => {
    if (live) {
      const go = cmd.type === 'key' ? live.key(cmd.key) : cmd.type === 'text' ? live.text(cmd.text) : cmd.type === 'launch' ? live.launch(cmd.package) : null;
      if (go) return go.catch(() => post(cmd));
    }
    return post(cmd);
  };
  const mode = t => { const m = $('#rMode'); if (m) m.innerHTML = t; };
  window.__mc = () => { alive = false; live?.close(); live = null; };
  // ---- แบบภาพนิ่ง (ใช้ได้ทุกที่ แม้มือถืออยู่คนละที่กับคอมที่เปิดดู) ----
  const next = () => { if (!alive || !polling || $('#modal').classList.contains('hidden')) return; img.src = media(`/api/devices/${d.id}/frame?t=${Date.now()}`); };
  img.onload = () => { n++; if (Date.now() - t0 > 2000) { $('#rFps').textContent = `${(n * 1000 / (Date.now() - t0)).toFixed(1)} fps`; n = 0; t0 = Date.now(); } setTimeout(next, 60); };
  img.onerror = () => { if (!polling) return; $('#rFps').textContent = 'รอภาพจาก agent...'; setTimeout(next, 1500); };
  let keep = null;
  const startPolling = why => {
    if (polling || !alive) return; polling = true; img.style.display = '';
    mode(`📷 ภาพนิ่ง${why ? ` <span class="muted">(${esc(why)})</span>` : ''}`);
    api(`/api/devices/${d.id}/live`, { method: 'POST' }).catch(() => {}); next();
    keep = setInterval(() => alive ? api(`/api/devices/${d.id}/live`, { method: 'POST' }).catch(() => {}) : clearInterval(keep), 10000);
  };
  // ---- แบบวิดีโอสด (มือถือเสียบ USB กับคอมเครื่องนี้) ----
  if (window.FarmLive?.available(d)) {
    img.style.display = 'none'; $('#rFps').textContent = 'กำลังเปิดจอสด...'; mode('🎬 กำลังเปิดจอสด...');
    FarmLive.open(d, img.parentElement, {
      onStats: s => { $('#rFps').textContent = `${Math.round(s.fps)} fps`; },
      onEnd: err => { if (!alive) return; live = null; toast(err ? `จอสดหยุด: ${err.message}` : 'จอสดหยุด — สลับเป็นภาพนิ่ง'); startPolling('จอสดหยุด'); },
    }).then(s => {
      if (!alive) return s.close();
      live = s; mode('🎬 จอสด (วิดีโอ) <span class="muted">· คลิกที่จอแล้วพิมพ์ได้ · คลิกขวา = กลับ</span>');
    }).catch(e => { console.warn('live', e); startPolling(`เปิดจอสดไม่ได้: ${e.message}`); });
  } else startPolling(window.STATION?.phones?.size ? 'มือถือนี้ไม่ได้เสียบกับคอมเครื่องนี้' : '');
  const logT = setInterval(async () => { if (!alive) return clearInterval(logT); const l = await api(`/api/devices/${d.id}/log`).catch(() => []); if (l.length) $('#rLog').textContent = l.map(x => x.text).join('\n\n'); }, 3000);
  // เมาส์ -> แตะ/ปัด (พิกัดแบบสัดส่วน 0-1 ใช้ได้กับทุกขนาดจอ) — ใช้ตอนเป็นภาพนิ่ง
  let down = null;
  const pos = e => { const r = img.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  img.onmousedown = e => { down = { ...pos(e), t: Date.now() }; e.preventDefault(); };
  img.onmouseup = e => { if (!down) return; const p = pos(e); const dist = Math.hypot(p.x - down.x, p.y - down.y);
    send(dist < 0.02 ? { type: 'tap', x: p.x, y: p.y } : { type: 'swipe', x: down.x, y: down.y, x2: p.x, y2: p.y, ms: Math.max(120, Date.now() - down.t) }); down = null; };
  img.onwheel = e => { e.preventDefault(); if (Date.now() - last < 400) return; last = Date.now(); const p = pos(e);
    send({ type: 'swipe', x: p.x, y: p.y, x2: p.x, y2: Math.min(0.95, Math.max(0.05, p.y + (e.deltaY > 0 ? -0.35 : 0.35))), ms: 220 }); };
  document.querySelectorAll('[data-k],[data-k2]').forEach(b => b.onclick = () => send({ type: 'key', key: b.dataset.k || b.dataset.k2 }));
  document.querySelectorAll('[data-app]').forEach(b => b.onclick = () => send({ type: 'launch', package: b.dataset.app }));
  $('#rText').onsubmit = e => { e.preventDefault(); const t = e.target.t.value; if (t) send({ type: 'text', text: t }); e.target.t.value = ''; };
  $('#rPkg').onsubmit = e => { e.preventDefault(); send({ type: 'launch', package: e.target.p.value.trim() }); };
  $('#rSh') && ($('#rSh').onsubmit = e => { e.preventDefault(); send({ type: 'shell', command: e.target.c.value }); e.target.c.value = ''; });
  $('#rInst').onclick = () => { const f = $('#rApk').files[0]; if (!f) return toast('เลือกไฟล์ APK ก่อน'); const r = new FileReader();
    r.onload = () => { send({ type: 'install', name: f.name, apk: r.result }); $('#rLog').textContent = `กำลังส่ง ${f.name} ไปติดตั้ง...`; }; r.readAsDataURL(f); };
}

PAGES.videos = async () => {
  const draw = async () => {
    const vids = await api('/api/videos');
    view(`<h1>วิดีโอ</h1><p class="sub">ดึงวิดีโอที่ทีมเจนและตรวจแล้วจากโฟลเดอร์ Google Drive</p>
      <div class="card"><form id="drv" class="row"><input name="folder" placeholder="ลิงก์โฟลเดอร์ Google Drive" style="width:420px" required><button class="primary">ดึงวิดีโอจาก Drive</button></form></div>
      <div class="card"><h2>เพิ่มเอง</h2><form id="vForm" class="grid g2">
        <label>ชื่อวิดีโอ<input name="title" required></label><label>Google Drive file ID หรือ URL<input name="drive_file_id"></label>
        <label>รายละเอียดสินค้า (ให้ AI ใช้คิดแคปชัน)<textarea name="description" rows="2"></textarea></label><label>ลิงก์สินค้า/แอฟฟิลิเอต<input name="product_url"></label>
        <div><button class="primary">เพิ่มวิดีโอ</button></div></form></div>
      <div class="card"><table><tr><th>วิดีโอ</th><th>รายละเอียด</th><th>ลิงก์สินค้า</th><th>AI</th></tr>
      ${vids.map(v => `<tr><td><b>${esc(v.title)}</b><div class="small muted">${esc(v.drive_file_id || v.url || 'เดโม')}</div></td><td>${esc(v.description)}</td><td class="small">${esc(v.product_url)}</td><td>${v.ai_generated ? 'ติดป้าย AI' : '-'}</td></tr>`).join('')}</table></div>`);
    $('#vForm').onsubmit = async e => { e.preventDefault(); await api('/api/videos', { method: 'POST', body: formData(e.target) }); draw(); };
    $('#drv').onsubmit = async e => { e.preventDefault(); try { const r = await api('/api/videos/import-drive', { method: 'POST', body: formData(e.target) }); toast(`พบ ${r.found} ไฟล์ เพิ่มใหม่ ${r.added}`); draw(); } catch (x) { toast(x.message); } };
  };
  await draw();
};

PAGES.schedules = async () => {
  const draw = async () => {
    const [sc, tools] = await Promise.all([api('/api/schedules'), api('/api/tools')]);
    const days = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
    view(`<h1>ตารางเวลาอัตโนมัติ</h1><p class="sub">ถึงเวลาที่ตั้งไว้ ระบบจะสั่งงานให้เอง (เวลาไทย) · งานโพสต์จะหยิบวิดีโอที่ยังโพสต์น้อยที่สุดและให้ AI คิดแคปชันให้</p>
      <div class="row" style="margin-bottom:14px"><a href="#tools"><button class="primary">+ ตั้งตารางใหม่ (เลือกเครื่องมือ → ทำซ้ำตามเวลา)</button></a></div>
      <div class="card"><table><tr><th>ชื่อ</th><th>เครื่องมือ</th><th>เวลา</th><th>วัน</th><th>เป้าหมาย</th><th>รันล่าสุด</th><th></th></tr>
      ${sc.map(s => { const t = JSON.parse(s.target); const tl = tools[s.tool] || {}; return `<tr><td>${esc(s.name)}</td><td>${tl.icon || ''} ${esc(tl.label || s.tool)}</td><td>${esc(s.times)}</td><td>${s.days.split(',').map(d => days[d]).join(' ')}</td>
        <td>${(t.platforms || []).map(plat).join(' ')} ${esc((t.grps || []).join(', '))}</td><td>${esc(s.last_run || '-')}</td><td><button class="small" data-del="${s.id}">ลบ</button></td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">ยังไม่มีตาราง</td></tr>'}</table></div>`);
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { await api(`/api/schedules/${b.dataset.del}`, { method: 'DELETE' }); draw(); });
  };
  await draw();
};

PAGES.platforms = async () => {
  const p = await api('/api/platforms');
  view(`<h1>วิธีทำแต่ละแพลตฟอร์ม</h1><p class="sub">ระบบเลือกวิธีโพสต์ให้อัตโนมัติตามแพลตฟอร์มของช่อง</p>
    <div class="grid g2">${Object.entries(p).map(([k, v]) => `<div class="card"><div class="row">${plat(k)}<b>${v.method === 'api' ? 'โพสต์ผ่าน API ทางการ (ไม่ใช้มือถือ)' : 'โพสต์ผ่านมือถือ Android'}</b><span class="spacer"></span><span class="small muted">~${v.avgSeconds} วินาที/ช่อง</span></div>
      <ol class="steps">${v.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <div class="warnbox">${v.notes.map(esc).join('<br>')}</div></div>`).join('')}</div>`);
};

PAGES.billing = async () => {
  const [plans, me, info, hist] = await Promise.all([api('/api/plans'), api('/api/me'), api('/api/payments/info'), api('/api/payments')]);
  ME = me; drawBanner();
  const PS = { pending: 'รอตรวจ', approved: 'อนุมัติแล้ว', rejected: 'ไม่อนุมัติ' };
  const PC = { pending: 's-pending', approved: 's-done', rejected: 's-failed' };
  const st = { plan: me.subscription?.plan || 'pro', months: 1 };
  view(`<h1>แพ็กเกจ & ชำระเงิน</h1><p class="sub">จ่ายรายเดือนก่อนใช้งาน · ทุกแพ็กเกจ<b>เพิ่มช่องได้ไม่จำกัด</b> ต่างกันที่จำนวนมือถือ โควตาโพสต์ และความเร็ว</p>
    ${me.subscription ? `<div class="card">แพ็กเกจปัจจุบัน: <b>${esc(me.plan.name)}</b> ${stat(me.subscription.status)} ใช้ได้ถึง <b>${fmtTime(me.subscription.current_period_end)}</b>
      · ใช้ไป ${fmt(me.usage.channels)} ช่อง · ${me.usage.devices}/${me.plan.devices} มือถือ · ${fmt(me.usage.posts)}/${fmt(me.plan.postsPerMonth)} โพสต์เดือนนี้</div>` : ''}
    <div class="grid g3">${Object.entries(plans).map(([k, p]) => `<div class="plan" data-pick="${k}" style="cursor:pointer"><h2>${p.name}</h2>
      <div class="price">฿${fmt(p.priceTHB)}<span class="small muted"> /เดือน</span></div>
      <ul><li><b>ช่องไม่จำกัด</b></li><li>มือถือ Android สูงสุด ${p.devices} เครื่อง</li><li>${fmt(p.postsPerMonth)} โพสต์/เดือน</li><li>โพสต์พร้อมกัน ${p.concurrency} ช่อง (API)</li><li>AI คิดแคปชันทุกแพลตฟอร์ม</li></ul></div>`).join('')}</div>
    <div class="grid g2" style="margin-top:18px">
      <div class="card"><h2>1. โอนเงิน</h2>
        <label>แพ็กเกจ<select id="pPlan">${Object.entries(plans).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('')}</select></label>
        <label>จำนวนเดือน<select id="pMonths">${Object.keys(info.discounts).map(m => `<option value="${m}">${m} เดือน${info.discounts[m] ? ` (ลด ${info.discounts[m] * 100}%)` : ''}</option>`).join('')}</select></label>
        <div class="bankbox"><div class="small" style="opacity:.7">ยอดที่ต้องโอน</div><div class="no" id="pAmt"></div>
          <div style="margin-top:10px">${esc(info.bankName)}<br>ชื่อบัญชี ${esc(info.accountName)}<br>เลขบัญชี <b>${esc(info.accountNo)}</b>${info.promptpay ? `<br>พร้อมเพย์ <b>${esc(info.promptpay)}</b>` : ''}</div></div></div>
      <div class="card"><h2>2. แนบสลิปแจ้งชำระ</h2>
        ${me.pendingPayment ? `<div class="banner info">มีสลิปรอแอดมินตรวจอยู่ (฿${fmt(me.pendingPayment.amount)}) รอผลก่อนแจ้งรายการใหม่ได้</div>` : ''}
        <form id="payForm"><label>รูปสลิป (PNG/JPG/PDF)<input type="file" id="slip" accept="image/*,application/pdf" required></label>
        <img id="slipPrev" class="slip hidden">
        <label>วันเวลาที่โอน<input type="datetime-local" name="transfer_at" required></label>
        <label>หมายเหตุ (ไม่บังคับ)<input name="note" placeholder="เช่น โอนจากบัญชีบริษัท"></label>
        <button class="primary" ${me.pendingPayment ? 'disabled' : ''}>ส่งสลิปให้แอดมินตรวจ</button>
        <p class="small muted">สลิปจะถูกเก็บใน Google Drive และบันทึกลง Google Sheet ของผู้ดูแล เมื่อแอดมินตรวจยอดเงินเข้าแล้วกดอนุมัติ แพ็กเกจจะต่ออายุให้ทันที${me.license?.mode === 'license' ? ' (แอปเช็กผลให้เองทุก 30 วินาทีขณะรอ ต้องต่ออินเทอร์เน็ต)' : ''}</p></form></div></div>
    <div class="card"><h2>ประวัติการชำระเงิน</h2><table><tr><th>#</th><th>วันที่แจ้ง</th><th>แพ็กเกจ</th><th>ยอด</th><th>สถานะ</th><th></th></tr>
      ${hist.map(h => `<tr><td>${h.id}</td><td>${fmtTime(h.created_at + (h.created_at.includes('T') ? '' : 'Z'))}</td><td>${esc(plans[h.plan]?.name)} × ${h.months} เดือน</td><td>฿${fmt(h.amount)}</td>
        <td>${pill(PC[h.status], PS[h.status])} ${h.reject_reason ? `<span class="small err">${esc(h.reject_reason)}</span>` : ''}</td><td><a href="${media(`/api/payments/${h.id}/slip`)}" target="_blank" class="small">สลิป</a></td></tr>`).join('') || '<tr><td colspan="6" class="muted">ยังไม่มี</td></tr>'}</table></div>`);
  const upd = () => { st.plan = $('#pPlan').value; st.months = $('#pMonths').value; $('#pAmt').textContent = `฿${fmt(info.prices[st.plan][st.months])}`;
    document.querySelectorAll('[data-pick]').forEach(x => x.classList.toggle('cur', x.dataset.pick === st.plan)); };
  $('#pPlan').value = st.plan; upd();
  $('#pPlan').onchange = upd; $('#pMonths').onchange = upd;
  document.querySelectorAll('[data-pick]').forEach(x => x.onclick = () => { $('#pPlan').value = x.dataset.pick; upd(); });
  let slipData = null;
  $('#slip').onchange = e => { const file = e.target.files[0]; if (!file) return; const r = new FileReader();
    r.onload = () => { slipData = r.result; if (file.type.startsWith('image/')) { $('#slipPrev').src = slipData; $('#slipPrev').classList.remove('hidden'); } }; r.readAsDataURL(file); };
  $('#payForm').onsubmit = async e => {
    e.preventDefault(); const f = formData(e.target); const btn = e.target.querySelector('button'); btn.disabled = true;
    try {
      await api('/api/payments', { method: 'POST', body: { plan: st.plan, months: Number(st.months), slip: slipData, note: f.note, transfer_at: new Date(f.transfer_at).toISOString() } });
      toast('ส่งสลิปแล้ว รอแอดมินตรวจสอบ'); ME = await api('/api/me'); drawBanner(); PAGES.billing();
    } catch (x) { toast(x.message); btn.disabled = false; }
  };
};

PAGES.admin = async () => {
  if (ME.user.role !== 'admin') return view('<div class="card">เฉพาะแอดมิน</div>');
  let filter = 'pending';
  const draw = async () => {
    const [sum, pays, users, plans] = await Promise.all([api('/api/admin/summary'), api(`/api/admin/payments${filter ? `?status=${filter}` : ''}`), api('/api/admin/users'), api('/api/plans')]);
    const PS = { pending: 'รอตรวจ', approved: 'อนุมัติแล้ว', rejected: 'ไม่อนุมัติ' };
    const PC = { pending: 's-pending', approved: 's-done', rejected: 's-failed' };
    view(`<h1>หลังบ้าน (แอดมิน)</h1><p class="sub">ตรวจสลิป อนุมัติการต่ออายุ และดูลูกค้าทั้งหมด ${sum.googleSheet ? '· 🟢 ซิงก์กับ Google Sheet อยู่ (แก้สถานะในชีตเป็น "อนุมัติ" ก็ได้)' : '· ⚪ ยังไม่ได้ต่อ Google Sheet (ดู README) ตอนนี้เก็บสลิปไว้ในเซิร์ฟเวอร์'}</p>
      <div class="grid g4">
        <div class="card"><div class="stat-l">สลิปรอตรวจ</div><div class="stat" style="color:${sum.pending ? 'var(--acc)' : 'inherit'}">${sum.pending}</div></div>
        <div class="card"><div class="stat-l">รายรับเดือนนี้ (อนุมัติแล้ว)</div><div class="stat">฿${fmt(sum.revenueMonth)}</div></div>
        <div class="card"><div class="stat-l">ลูกค้าที่ใช้งานอยู่</div><div class="stat">${sum.activeCustomers}<span class="small muted"> / ${sum.customers}</span></div></div>
        <div class="card"><div class="stat-l">จะหมดอายุใน 7 วัน</div><div class="stat">${sum.expiringSoon}</div></div></div>
      <div class="card"><div class="row"><h2 style="margin:0">การแจ้งชำระเงิน</h2><span class="spacer"></span>
        <div class="chips">${[['pending', 'รอตรวจ'], ['approved', 'อนุมัติแล้ว'], ['rejected', 'ไม่อนุมัติ'], ['', 'ทั้งหมด']].map(([k, l]) => `<button class="small ${filter === k ? 'on' : ''}" data-pf="${k}">${l}</button>`).join('')}</div></div>
        <div class="paylist" style="margin-top:12px">${pays.map(p => `<div class="pay">
          <img src="${media(`/api/payments/${p.id}/slip`)}" data-zoom="${p.id}" onerror="this.replaceWith(Object.assign(document.createElement('a'),{href:this.src,target:'_blank',textContent:'เปิดสลิป'}))">
          <div><div class="row"><b>#${p.id} · ${esc(p.username)}</b> <span class="small muted">${esc(p.email)}</span> ${pill(PC[p.status], PS[p.status])}</div>
            <div style="font-size:22px;font-weight:700;margin:6px 0">฿${fmt(p.amount)}</div>
            <div class="small">แพ็กเกจ <b>${esc(plans[p.plan]?.name)}</b> × ${p.months} เดือน · โอนเมื่อ ${fmtTime(p.transfer_at)} · แจ้งเมื่อ ${fmtTime(p.created_at + (String(p.created_at).includes('T') ? '' : 'Z'))}</div>
            <div class="small muted">แพ็กเกจปัจจุบันของลูกค้าหมด ${esc(p.sub_end || '-')} ${p.note ? `· หมายเหตุ: ${esc(p.note)}` : ''}</div>
            ${p.slip_url ? `<a class="small" href="${esc(p.slip_url)}" target="_blank">ดูสลิปใน Google Drive</a>` : ''}
            ${p.status !== 'pending' ? `<div class="small muted">ตรวจโดย ${esc(p.reviewed_by)} ${fmtTime(p.reviewed_at)} ${p.reject_reason ? `· เหตุผล: ${esc(p.reject_reason)}` : ''}</div>` : ''}</div>
          <div>${p.status === 'pending' ? `<button class="primary" data-ok="${p.id}">✅ อนุมัติ</button><br><br><button data-no="${p.id}">ไม่อนุมัติ</button>` : ''}</div></div>`).join('') || '<p class="muted">ไม่มีรายการ</p>'}</div></div>
      <div class="card"><h2>ลูกค้าทั้งหมด</h2><table>
        <tr><th>ผู้ใช้</th><th>แพ็กเกจ</th><th>ใช้ได้ถึง</th><th>ช่อง</th><th>มือถือ</th><th>ต่ออายุให้เอง</th></tr>
        ${users.map(u => { const live = u.sub_end && new Date(u.sub_end) > new Date(); return `<tr><td><b>${esc(u.username)}</b><div class="small muted">${esc(u.email)}</div></td>
          <td>${esc(plans[u.plan]?.name || '-')}</td><td>${u.sub_end ? `${pill(live ? 's-done' : 's-failed', live ? 'ใช้งานอยู่' : 'หมดอายุ')} ${fmtTime(u.sub_end)}` : '-'}</td><td>${fmt(u.channels)}</td><td>${u.devices}</td>
          <td><select data-u="${u.id}" style="width:auto">${Object.keys(plans).map(k => `<option value="${k}" ${u.plan === k ? 'selected' : ''}>${plans[k].name}</option>`).join('')}</select>
          <select data-m="${u.id}" style="width:auto"><option>1</option><option>3</option><option>6</option><option>12</option></select> <button class="small" data-grant="${u.id}">+ เดือน</button></td></tr>`; }).join('')}</table></div>`);
    document.querySelectorAll('[data-pf]').forEach(b => b.onclick = () => { filter = b.dataset.pf; draw(); });
    document.querySelectorAll('[data-zoom]').forEach(i => i.onclick = () => modal(`<img class="slip" src="${i.src}" style="max-height:80vh"><br><button onclick="closeModal()">ปิด</button>`));
    document.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => {
      if (!confirm('ตรวจแล้วว่ายอดเงินเข้าบัญชีจริง และอนุมัติให้ใช้งานต่อ?')) return;
      try { await api(`/api/admin/payments/${b.dataset.ok}/approve`, { method: 'POST' }); draw(); } catch (e) { toast(e.message); } });
    document.querySelectorAll('[data-no]').forEach(b => b.onclick = async () => {
      const reason = prompt('เหตุผลที่ไม่อนุมัติ (ลูกค้าจะเห็น)', 'ไม่พบยอดเงินเข้าบัญชี'); if (reason === null) return;
      await api(`/api/admin/payments/${b.dataset.no}/reject`, { method: 'POST', body: { reason } }); draw(); });
    document.querySelectorAll('[data-grant]').forEach(b => b.onclick = async () => {
      const id = b.dataset.grant; await api('/api/admin/grant', { method: 'POST', body: { user_id: id, plan: $(`[data-u="${id}"]`).value, months: Number($(`[data-m="${id}"]`).value) } }); draw(); });
  };
  await draw();
};

boot().catch(showAuth);
