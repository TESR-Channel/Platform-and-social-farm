// FarmHub frontend (vanilla JS, ไม่ต้อง build)
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PL = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
const ST = { pending: 'รอคิว', running: 'กำลังทำ', done: 'สำเร็จ', failed: 'ล้มเหลว', scheduled: 'ตั้งเวลาไว้', canceled: 'ยกเลิก', online: 'ออนไลน์', offline: 'ออฟไลน์', busy: 'กำลังโพสต์', active: 'ใช้งานอยู่', trialing: 'ทดลองใช้' };
const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;
const plat = p => pill(`p-${p}`, PL[p] || p);
const stat = s => pill(`s-${s}`, ST[s] || s);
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
  if (r.status === 402) { location.hash = '#billing'; throw new Error(j.error); }
  if (!r.ok) throw new Error(j.error || 'เกิดข้อผิดพลาด');
  return j;
}
const toast = msg => alert(msg);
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
  $('#mePlan').textContent = ME.plan ? `${ME.plan.name} · ${ST[ME.subscription.status]} ถึง ${fmtTime(ME.subscription.current_period_end)}` : 'ยังไม่มีแพ็กเกจ';
  $('#adminLink').classList.toggle('hidden', ME.user.role !== 'admin');
  route();
}
window.onhashchange = route;
function route() {
  clearInterval(timer);
  const page = (location.hash.slice(1).split('?')[0]) || 'dashboard';
  document.querySelectorAll('aside nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === `#${page}`));
  (PAGES[page] || PAGES.dashboard)().catch(e => { $('#view').innerHTML = `<div class="card err">${esc(e.message)}</div>`; });
}
const view = html => { $('#view').innerHTML = html; };
const modal = html => { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); };
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
const closeModal = () => { $('#modal').classList.add('hidden'); clearInterval(window.__mt); };

// ---------------- progress UI ----------------
function jobCard(p) {
  const w = x => (p.total ? (x / p.total) * 100 : 0);
  const net = p.byGroup?.length ? `<div class="netflow"><span class="small muted">${p.mode === 'sequential' ? 'ทีละกลุ่มเน็ต:' : 'ทุกกลุ่มเน็ตพร้อมกัน:'}</span>${p.byGroup.map(g => {
    const fin = g.done + g.failed >= g.total, cur = p.currentGroup && p.currentGroup.name === g.name;
    return `<span class="n ${fin ? 'fin' : ''} ${cur && p.mode === 'sequential' ? 'cur' : ''}">${esc(g.name)} · ${esc(g.network || '')} ${g.done + g.failed}/${g.total}</span>`;
  }).join(p.mode === 'sequential' ? '→' : '')}</div>` : '';
  return `<div class="job" data-job="${p.id}">
    <div class="row"><b>${esc(p.name)}</b> ${stat(p.status)} <span class="spacer"></span><span class="eta">${p.status === 'done' ? 'เสร็จแล้ว' : p.status === 'scheduled' ? `เริ่ม ${fmtTime(p.scheduled_at)}` : fmtEta(p.etaSeconds)}</span></div>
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
    const v = d.captions.variants[0];
    $('#modalBody').innerHTML = `
      <div class="row"><h2 style="margin:0">รายละเอียดงาน</h2><span class="spacer"></span>
        ${d.progress.failed ? '<button class="small" id="retryF">ลองใหม่เฉพาะที่ล้มเหลว</button>' : ''}
        ${['running', 'scheduled'].includes(d.progress.status) ? '<button class="small" id="cancelJ">ยกเลิกงาน</button>' : ''}
        <button class="small" onclick="closeModal()">ปิด</button></div>
      ${jobCard(d.progress).replace('class="job"', 'class="job" style="cursor:default"')}
      <details><summary>แคปชันที่ AI คิด (${d.captions.source === 'claude' ? 'Claude AI' : 'เทมเพลต'} · ${d.captions.variants.length} เวอร์ชัน สุ่มให้แต่ละช่อง)</summary>
        <div class="grid g2" style="margin-top:10px">
          <div class="card">${plat('tiktok')}<p>${esc(v.tiktok.caption)} ${esc((v.tiktok.hashtags || []).join(' '))}</p></div>
          <div class="card">${plat('youtube')}<p><b>${esc(v.youtube.title)}</b><br>${esc(v.youtube.description).replace(/\n/g, '<br>')}</p></div>
          <div class="card">${plat('facebook')}<p>${esc(v.facebook.text).replace(/\n/g, '<br>')}</p></div>
          <div class="card">${plat('instagram')}<p>${esc(v.instagram.caption).replace(/\n/g, '<br>')}</p></div>
        </div></details>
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
  const draw = async () => {
    const [stats, jobs, groups, me] = await Promise.all([api('/api/channels/stats'), api('/api/jobs'), api('/api/groups'), api('/api/me')]);
    const active = jobs.filter(j => ['running', 'scheduled'].includes(j.status));
    const total = stats.byPlatform.reduce((a, b) => a + b.c, 0);
    const devOn = groups.reduce((a, g) => a + g.devices_online, 0), devAll = groups.reduce((a, g) => a + g.devices, 0);
    view(`<h1>ภาพรวม</h1><p class="sub">ทุกช่อง ทุกมือถือ ทุกกลุ่มเน็ต รวมอยู่ที่เดียว</p>
      <div class="grid g4">
        <div class="card"><div class="stat-l">ช่องทั้งหมด</div><div class="stat">${fmt(total)}</div><div class="small">${stats.byPlatform.map(b => `${plat(b.platform)} ${fmt(b.c)}`).join(' ')}</div></div>
        <div class="card"><div class="stat-l">มือถือออนไลน์</div><div class="stat">${devOn}/${devAll}</div><div class="small muted">${groups.length} กลุ่มเน็ต</div></div>
        <div class="card"><div class="stat-l">งานที่กำลังทำ</div><div class="stat">${active.length}</div></div>
        <div class="card"><div class="stat-l">โพสต์เดือนนี้</div><div class="stat">${fmt(me.usage.posts)}</div><div class="small muted">โควตา ${fmt(me.plan?.postsPerMonth)}</div></div>
      </div>
      <div class="card"><div class="row"><h2>งานที่กำลังทำ</h2><span class="spacer"></span><a href="#jobs"><button class="primary small">+ สร้างงานโพสต์</button></a></div>
        ${active.length ? active.map(jobCard).join('') : '<p class="muted">ยังไม่มีงานที่กำลังทำ</p>'}</div>`);
    bindJobs();
  };
  await draw(); timer = setInterval(() => draw().catch(() => {}), 2000);
};

PAGES.jobs = async () => {
  const [videos, stats, groups] = await Promise.all([api('/api/videos'), api('/api/channels/stats'), api('/api/groups')]);
  const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  view(`<h1>งานโพสต์</h1><p class="sub">1 งาน = วิดีโอ 1 ตัว โพสต์ไปหลายช่องพร้อมกัน ระบบแยกวิธีโพสต์ตามแพลตฟอร์มให้เอง</p>
    <div class="card"><h2>สร้างงานใหม่</h2>
      <form id="jobForm" class="grid g2">
        <label>วิดีโอ<select name="video_id" required>${videos.map(v => `<option value="${v.id}">${esc(v.title)}</option>`).join('')}</select></label>
        <label>ชื่องาน (ไม่ใส่ก็ได้)<input name="name"></label>
        <div><label>แพลตฟอร์ม</label><div class="checks">${Object.entries(PL).map(([k, v]) => `<label><input type="checkbox" name="platforms" value="${k}" checked>${v}</label>`).join('')}</div></div>
        <div><label>กลุ่มช่อง (ว่าง = ทุกกลุ่ม)</label><div class="checks">${stats.byGroup.map(g => `<label><input type="checkbox" name="grps" value="${esc(g.grp)}">${esc(g.grp || 'ไม่มีกลุ่ม')} (${fmt(g.c)})</label>`).join('')}</div></div>
        <label>เวลาเริ่มโพสต์<input type="datetime-local" name="scheduled_at" value="${local}"></label>
        <label>กระจายเวลาโพสต์ภายใน (นาที) <span class="muted small">— ไม่ให้ทุกช่องโพสต์วินาทีเดียวกัน</span><input type="number" name="spread_minutes" value="0" min="0"></label>
        <label>วิธีใช้กลุ่มเน็ตของมือถือ (TikTok)<select name="group_mode">
          <option value="parallel">ทุกกลุ่มเน็ตทำพร้อมกัน (เร็วสุด — มี agent ทุกกลุ่ม)</option>
          <option value="sequential">ทีละกลุ่ม: ทำกลุ่ม 1 เสร็จ แล้วกระโดดไปกลุ่ม 2 ...</option></select></label>
        <label>จำนวนแคปชันที่ AI คิด (สุ่มให้แต่ละช่อง ไม่ซ้ำกันทั้งหมด)<input type="number" name="variants" value="5" min="1" max="10"></label>
        <div><button class="primary">สร้างงาน</button> <button type="button" id="prevCap">ดูตัวอย่างแคปชัน</button></div>
      </form><div id="capPrev"></div></div>
    <div class="card"><h2>งานทั้งหมด</h2><div id="jobList"></div></div>`);
  $('#jobForm').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = { video_id: Number(f.get('video_id')), name: f.get('name'), platforms: f.getAll('platforms'), grps: f.getAll('grps'),
      scheduled_at: new Date(f.get('scheduled_at')).toISOString(), spread_minutes: Number(f.get('spread_minutes')), group_mode: f.get('group_mode'), variants: Number(f.get('variants')) };
    e.target.querySelector('button.primary').disabled = true;
    try { const j = await api('/api/jobs', { method: 'POST', body }); openJob(j.id); drawList(); }
    catch (x) { toast(x.message); } finally { e.target.querySelector('button.primary').disabled = false; }
  };
  $('#prevCap').onclick = async () => {
    $('#capPrev').innerHTML = '<p class="muted">AI กำลังคิดแคปชัน...</p>';
    const c = await api('/api/captions/preview', { method: 'POST', body: { video_id: $('[name=video_id]').value, variants: 1 } });
    const v = c.variants[0];
    $('#capPrev').innerHTML = `<div class="grid g4" style="margin-top:12px">
      <div class="card">${plat('tiktok')}<p>${esc(v.tiktok.caption)}<br>${esc((v.tiktok.hashtags || []).join(' '))}</p></div>
      <div class="card">${plat('youtube')}<p><b>${esc(v.youtube.title)}</b><br>${esc(v.youtube.description).replace(/\n/g, '<br>')}</p></div>
      <div class="card">${plat('facebook')}<p>${esc(v.facebook.text).replace(/\n/g, '<br>')}</p></div>
      <div class="card">${plat('instagram')}<p>${esc(v.instagram.caption).replace(/\n/g, '<br>')}</p></div></div>`;
  };
  const drawList = async () => { const jobs = await api('/api/jobs'); $('#jobList').innerHTML = jobs.length ? jobs.map(jobCard).join('') : '<p class="muted">ยังไม่มีงาน</p>'; bindJobs(); };
  await drawList(); timer = setInterval(() => drawList().catch(() => {}), 2000);
};

PAGES.channels = async () => {
  let page = 1; const f = { platform: '', grp: '', q: '' };
  const stats = await api('/api/channels/stats');
  view(`<h1>ช่องทั้งหมด</h1><p class="sub">เพิ่มได้ไม่จำกัดจำนวนต่อบัญชี นำเข้าทีละเป็นพันช่องด้วยไฟล์ CSV</p>
    <div class="card"><div class="row">
      <select id="fPlat" style="width:160px"><option value="">ทุกแพลตฟอร์ม</option>${Object.entries(PL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select id="fGrp" style="width:200px"><option value="">ทุกกลุ่มช่อง</option>${stats.byGroup.map(g => `<option>${esc(g.grp || '')}</option>`).join('')}</select>
      <input id="fQ" placeholder="ค้นหาชื่อช่อง" style="width:220px">
      <span class="spacer"></span><button id="addCh">+ เพิ่มช่อง</button><button id="impCh" class="primary">นำเข้า CSV</button></div>
      <div id="chTable" style="margin-top:12px"></div></div>`);
  const draw = async () => {
    const d = await api(`/api/channels?page=${page}&limit=50&platform=${f.platform}&grp=${encodeURIComponent(f.grp)}&q=${encodeURIComponent(f.q)}`);
    const pages = Math.max(1, Math.ceil(d.total / d.limit));
    $('#chTable').innerHTML = `<table><tr><th>ช่อง</th><th>แพลตฟอร์ม</th><th>วิธีโพสต์</th><th>กลุ่มช่อง</th><th>มือถือ / กลุ่มเน็ต</th><th>ตะกร้า/แอฟ</th><th>เชื่อมต่อ</th></tr>
      ${d.rows.map(c => `<tr><td><b>${esc(c.name)}</b><div class="small muted">${esc(c.handle)}</div></td><td>${plat(c.platform)}</td>
      <td>${c.method === 'api' ? 'API ทางการ' : '📱 มือถือ Android'}</td><td>${esc(c.grp)}</td>
      <td>${c.device_name ? `${esc(c.device_name)}<div class="small muted">${esc(c.group_name)} · ${esc(c.network_label)}</div>` : c.method === 'device' ? '<span class="err small">ยังไม่ผูกมือถือ</span>' : '-'}</td>
      <td>${c.affiliate_enabled ? '✅' : '-'}</td><td>${c.method === 'device' ? '-' : c.connected ? '✅' : '<span class="small muted">โหมดจำลอง</span>'}</td></tr>`).join('')}</table>
      <div class="pager"><span class="muted small">ทั้งหมด ${fmt(d.total)} ช่อง · หน้า ${page}/${pages}</span><button class="small" id="pp" ${page <= 1 ? 'disabled' : ''}>ก่อนหน้า</button><button class="small" id="pn" ${page >= pages ? 'disabled' : ''}>ถัดไป</button></div>`;
    $('#pp').onclick = () => { page--; draw(); }; $('#pn').onclick = () => { page++; draw(); };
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
      <label>มือถือ (เฉพาะ TikTok)<select name="device_id"><option value="">-</option>${devs.map(d => `<option value="${d.id}">${esc(d.name)} · ${esc(d.group_name)}</option>`).join('')}</select></label>
      <label>Page ID / IG User ID / YouTube Channel ID<input name="external_id"></label>
      <label>Access token (ว่าง = โหมดจำลอง)<input name="access_token"></label>
      <label class="checks"><input type="checkbox" name="affiliate_enabled" value="1"> เปิดตะกร้า/แอฟฟิลิเอตแล้ว</label>
      <button class="primary">บันทึก</button> <button type="button" onclick="closeModal()">ปิด</button></form>`);
    $('#chForm').onsubmit = async e => { e.preventDefault(); const b = formData(e.target); b.affiliate_enabled = !!b.affiliate_enabled; await api('/api/channels', { method: 'POST', body: b }); closeModal(); draw(); };
  };
  await draw();
};

PAGES.devices = async () => {
  const draw = async () => {
    const [groups, devs] = await Promise.all([api('/api/groups'), api('/api/devices')]);
    view(`<h1>มือถือ & กลุ่มเน็ต</h1>
      <p class="sub">แยกมือถือเป็นกลุ่มตาม Wi-Fi/เราเตอร์ (เช่น 10 เครื่องต่อ 1 วง) แต่ละกลุ่มมีโปรแกรม agent 1 ตัวที่ต่อเน็ตวงนั้น แล้วส่งข้อมูลกลับมาที่เว็บนี้เอง ทุกกลุ่มจึงเห็นรวมกันหน้าเดียว ไม่ต้องสลับ Wi-Fi</p>
      <div class="row" style="margin-bottom:14px"><button class="primary" id="addG">+ เพิ่มกลุ่มเน็ต</button></div>
      ${groups.map(g => {
        const ds = devs.filter(d => d.group_id === g.id);
        return `<div class="group-card"><div class="row"><h2 style="margin:0">${esc(g.name)}</h2><span class="muted">📡 ${esc(g.network_label || '-')}</span>
          ${stat(g.agent_status)}<span class="small muted">IP ออกเน็ต: ${esc(g.public_ip || '-')}</span><span class="spacer"></span>
          <span class="small">ออนไลน์ ${g.devices_online}/${g.devices} เครื่อง</span><button class="small" data-setup="${g.id}">วิธีต่อ agent</button></div>
          ${g.ip_shared ? '<div class="warnbox">⚠️ กลุ่มนี้ออกเน็ตด้วย IP เดียวกับอีกกลุ่ม แปลว่ายังไม่ได้แยกเน็ตจริง เสี่ยงโดนแพลตฟอร์มมองว่าเป็นฟาร์ม</div>' : ''}
          <div class="phones" style="margin-top:12px">${ds.map(d => `<div class="phone ${d.status}" data-dev="${d.id}">
            ${d.has_screen ? `<img data-scr="${d.id}">` : ''}
            <div class="top">${esc(d.name)}</div>
            ${d.has_screen ? '' : `<div class="scr">${d.working_on ? `กำลังโพสต์<br><b>${esc(d.working_on)}</b>` : d.status === 'offline' ? 'ออฟไลน์' : 'ว่าง'}</div>`}
            <div class="bot">${stat(d.status)}<div class="muted">${d.channels} ช่อง</div></div></div>`).join('') || '<p class="muted">ยังไม่มีมือถือ — เสียบมือถือที่คอม agent แล้วจะขึ้นมาเอง</p>'}</div></div>`;
      }).join('') || '<div class="card muted">ยังไม่มีกลุ่มเน็ต</div>'}`);
    document.querySelectorAll('[data-scr]').forEach(async img => { const s = await api(`/api/devices/${img.dataset.scr}/screen`); if (s.screenshot) img.src = s.screenshot; });
    document.querySelectorAll('[data-setup]').forEach(b => b.onclick = () => setup(groups.find(g => g.id == b.dataset.setup)));
    $('#addG').onclick = () => {
      modal(`<h2>เพิ่มกลุ่มเน็ต</h2><form id="gForm"><label>ชื่อกลุ่ม<input name="name" placeholder="กลุ่ม 4" required></label>
        <label>ชื่อ Wi-Fi / ซิมเราเตอร์<input name="network_label" placeholder="WiFi-D (DTAC)"></label><button class="primary">สร้าง</button> <button type="button" onclick="closeModal()">ปิด</button></form>`);
      $('#gForm').onsubmit = async e => { e.preventDefault(); const r = await api('/api/groups', { method: 'POST', body: formData(e.target) }); setup({ ...formData(e.target), agent_token: r.agent_token }); draw(); };
    };
  };
  const setup = g => modal(`<h2>ต่อ agent ของ ${esc(g.name)}</h2>
    <ol class="steps"><li>เตรียมคอม/มินิพีซี 1 เครื่องต่อ 1 กลุ่ม ให้ต่อ Wi-Fi หรือเราเตอร์ซิมของกลุ่มนี้ (${esc(g.network_label || '')})</li>
    <li>เสียบมือถือ Android ทั้งกลุ่มผ่าน USB hub (เปิด Developer options + USB debugging) หรือใช้ ADB ผ่าน Wi-Fi วงเดียวกัน</li>
    <li>ติดตั้ง Node.js 22 และ Android platform-tools (adb) แล้วรันคำสั่ง:</li></ol>
    <pre>SERVER=${location.origin} AGENT_TOKEN=${esc(g.agent_token)} npm run agent</pre>
    <p class="small muted">agent จะเชื่อมออกมาหาเว็บเอง (ไม่ต้องเปิดพอร์ต) ส่งภาพหน้าจอมือถือทุก 10 วินาที และรับงานโพสต์ TikTok ของมือถือในกลุ่มนี้</p>
    <button onclick="closeModal()">ปิด</button>`);
  await draw(); timer = setInterval(() => { if ($('#modal').classList.contains('hidden')) draw().catch(() => {}); }, 3000);
};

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
    const [sc, stats] = await Promise.all([api('/api/schedules'), api('/api/channels/stats')]);
    const days = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
    view(`<h1>ตารางโพสต์อัตโนมัติ</h1><p class="sub">ถึงเวลาที่ตั้งไว้ ระบบจะหยิบวิดีโอที่ยังโพสต์น้อยที่สุด ให้ AI คิดแคปชัน แล้วสร้างงานโพสต์ให้เอง (เวลาไทย)</p>
      <div class="card"><form id="sForm" class="grid g2">
        <label>ชื่อตาราง<input name="name" required placeholder="โพสต์ประจำวัน"></label>
        <label>เวลา (คั่นด้วย ,)<input name="times" required value="09:00,12:30,19:00"></label>
        <div><label>วัน</label><div class="checks">${days.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" checked>${d}</label>`).join('')}</div></div>
        <div><label>แพลตฟอร์ม</label><div class="checks">${Object.entries(PL).map(([k, v]) => `<label><input type="checkbox" name="platforms" value="${k}" checked>${v}</label>`).join('')}</div></div>
        <div><label>กลุ่มช่อง (ว่าง = ทั้งหมด)</label><div class="checks">${stats.byGroup.map(g => `<label><input type="checkbox" name="grps" value="${esc(g.grp)}">${esc(g.grp)}</label>`).join('')}</div></div>
        <label>กระจายเวลาโพสต์ (นาที)<input type="number" name="spread" value="60"></label>
        <div><button class="primary">บันทึกตาราง</button></div></form></div>
      <div class="card"><table><tr><th>ชื่อ</th><th>เวลา</th><th>วัน</th><th>เป้าหมาย</th><th>รันล่าสุด</th><th></th></tr>
      ${sc.map(s => { const t = JSON.parse(s.target); return `<tr><td>${esc(s.name)}</td><td>${esc(s.times)}</td><td>${s.days.split(',').map(d => days[d]).join(' ')}</td>
        <td>${(t.platforms || []).map(plat).join(' ')} ${esc((t.grps || []).join(', '))}</td><td>${esc(s.last_run || '-')}</td><td><button class="small" data-del="${s.id}">ลบ</button></td></tr>`; }).join('')}</table></div>`);
    $('#sForm').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      await api('/api/schedules', { method: 'POST', body: { name: f.get('name'), times: f.get('times'), days: f.getAll('days').join(','),
        target: { platforms: f.getAll('platforms'), grps: f.getAll('grps'), spread_minutes: Number(f.get('spread')) } } });
      draw();
    };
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
  const [plans, me] = await Promise.all([api('/api/plans'), api('/api/me')]);
  view(`<h1>แพ็กเกจ & ชำระเงิน</h1><p class="sub">ทุกแพ็กเกจเพิ่มช่องได้ไม่จำกัด ต่างกันที่จำนวนมือถือ โควตาโพสต์ และความเร็ว (จำนวนช่องที่โพสต์พร้อมกัน)</p>
    ${me.subscription ? `<div class="card">แพ็กเกจปัจจุบัน: <b>${esc(me.plan.name)}</b> ${stat(me.subscription.status)} ใช้ได้ถึง ${fmtTime(me.subscription.current_period_end)}
      · ใช้ไป: ${fmt(me.usage.channels)} ช่อง · ${me.usage.devices}/${me.plan.devices} มือถือ · ${fmt(me.usage.posts)}/${fmt(me.plan.postsPerMonth)} โพสต์เดือนนี้</div>` : '<div class="warnbox">ยังไม่มีแพ็กเกจที่ใช้งานได้ กรุณาเลือกแพ็กเกจ</div>'}
    <div class="grid g3">${Object.entries(plans).map(([k, p]) => `<div class="plan ${me.subscription?.plan === k ? 'cur' : ''}"><h2>${p.name}</h2>
      <div class="price">฿${fmt(p.priceTHB)}<span class="small muted"> /เดือน</span></div>
      <ul><li><b>ช่องไม่จำกัด</b></li><li>มือถือ Android สูงสุด ${p.devices} เครื่อง</li><li>${fmt(p.postsPerMonth)} โพสต์/เดือน</li><li>โพสต์พร้อมกัน ${p.concurrency} ช่อง (API)</li><li>AI คิดแคปชันทุกแพลตฟอร์ม</li></ul>
      <button class="primary" data-plan="${k}" style="width:100%">${me.subscription?.plan === k && me.subscription.status === 'active' ? 'ต่ออายุ 1 เดือน' : 'เลือกแพ็กเกจนี้'}</button></div>`).join('')}</div>`);
  document.querySelectorAll('[data-plan]').forEach(b => b.onclick = async () => {
    const r = await api('/api/billing/checkout', { method: 'POST', body: { plan: b.dataset.plan } });
    if (r.url) location.href = r.url; else { toast('เปิดใช้งานแพ็กเกจแล้ว (โหมดทดสอบ ยังไม่ได้ต่อระบบจ่ายเงินจริง)'); boot(); }
  });
};

PAGES.admin = async () => {
  const [users, plans] = await Promise.all([api('/api/admin/users'), api('/api/plans')]);
  view(`<h1>แอดมิน</h1><p class="sub">ลูกค้าทั้งหมดและแพ็กเกจของแต่ละคน</p><div class="card"><table>
    <tr><th>ผู้ใช้</th><th>แพ็กเกจ</th><th>ช่อง</th><th>มือถือ</th><th>เปิดแพ็กเกจให้ (เช่นโอนเงินมา)</th></tr>
    ${users.map(u => `<tr><td><b>${esc(u.username)}</b><div class="small muted">${esc(u.email)}</div></td><td>${esc(u.sub || '-')}</td><td>${fmt(u.channels)}</td><td>${u.devices}</td>
      <td><select data-u="${u.id}" style="width:auto">${Object.keys(plans).map(k => `<option>${k}</option>`).join('')}</select> <button class="small" data-grant="${u.id}">+1 เดือน</button></td></tr>`).join('')}</table></div>`);
  document.querySelectorAll('[data-grant]').forEach(b => b.onclick = async () => {
    await api('/api/admin/grant', { method: 'POST', body: { user_id: b.dataset.grant, plan: $(`[data-u="${b.dataset.grant}"]`).value } }); PAGES.admin();
  });
};

boot().catch(showAuth);
