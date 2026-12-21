// หน้า "ตั้งค่า & อัปเดต" — เวอร์ชันโปรแกรม ปุ่มอัปเดต และข้อมูลเครื่อง
PAGES.settings = async () => {
  const rid = RID;
  let busy = false, msg = '';
  const fmtAgo = t => { if (!t) return '-'; const s = Math.round((Date.now() - new Date(t)) / 1000); return s < 60 ? 'เมื่อสักครู่' : s < 3600 ? `${Math.round(s / 60)} นาทีที่แล้ว` : fmtTime(t); };
  async function draw(force) {
    let v; try { v = await api(`/api/version${force ? '?force=1' : ''}`); } catch (e) { v = { error: e.message }; }
    if (stale(rid)) return;
    VER = v; $('#updBtn') && ($('#updBtn').classList.toggle('has-update', !!v.updateAvailable), $('#updBtn').textContent = v.updateAvailable ? `⬆️ อัปเดตเป็น v${v.latest}` : '🔄 เช็กอัปเดต');
    $('#verBtn').classList.toggle('has-update', !!v.updateAvailable);
    const D = v.desktop, canDo = ME.user.role === 'admin' || !!D;
    let state, cls;
    if (D?.checking || busy === 'check') { state = '⏳ กำลังเช็กเวอร์ชันล่าสุด...'; cls = 'info'; }
    else if (v.updateAvailable) { state = `⬆️ มีเวอร์ชันใหม่ <b>v${esc(v.latest)}</b>`; cls = 'warn'; }
    else if (v.preparing) { state = '⏳ มีเวอร์ชันใหม่ กำลังเตรียมไฟล์ติดตั้ง — ระบบจะเช็กให้อีกครั้งเองในไม่กี่นาที'; cls = 'info'; }
    else if (v.online) { state = '✅ ใช้เวอร์ชันล่าสุดอยู่แล้ว'; cls = 'ok'; }
    else { state = `⚠️ ${esc(v.error || 'ไม่มีอินเทอร์เน็ต')}${v.detail ? ` <details class="small muted"><summary>รายละเอียดสำหรับทีมงาน</summary>${esc(v.detail)}</details>` : ''}`; cls = 'bad'; }
    const dl = D && v.updateAvailable && !D.manual && !D.downloaded;
    const pct = Math.round(D?.progress || 0);
    let btn = '';
    if (v.updateAvailable && D?.manual) btn = `<a class="btn primary big" href="${esc(D.downloadUrl)}" target="_blank" rel="noopener">⬇️ ดาวน์โหลด v${esc(v.latest)}</a>`;
    else if (v.updateAvailable && canDo) btn = `<button class="primary big" id="sInstall" ${v.canSelfUpdate && !busy ? '' : 'disabled'}>${D ? `🔄 รีสตาร์ตและติดตั้ง v${esc(v.latest)}` : `🔄 อัปเดตเป็น v${esc(v.latest)}`}</button>`;
    view(`<h1>ตั้งค่า & อัปเดต</h1><p class="sub">เวอร์ชันโปรแกรม การอัปเดต และข้อมูลเครื่องนี้</p>
      <div class="card upd-card">
        <div class="row"><div><div class="stat-l">เวอร์ชันที่ใช้อยู่</div><div class="stat">v${esc(v.current || '-')}</div></div>
          <span class="spacer"></span><div class="upd-state ${cls}">${state}</div></div>
        ${dl ? `<div class="pbar"><i style="width:${pct}%"></i></div><p class="small muted">กำลังดาวน์โหลดเวอร์ชันใหม่เบื้องหลัง ${pct}% — เสร็จแล้วปุ่มติดตั้งจะกดได้ ใช้งานต่อได้ตามปกติ</p>` : ''}
        <div class="row" style="margin-top:14px;flex-wrap:wrap">${btn}
          <button id="sCheck" ${busy ? 'disabled' : ''}>🔍 เช็กอัปเดตตอนนี้</button>
          <a class="btn" href="https://github.com/TESR-Channel/Platform-and-social-farm/releases" target="_blank" rel="noopener">ดูทุกเวอร์ชัน</a></div>
        <p class="small muted" style="margin-top:10px">${D ? `เช็กล่าสุด: ${fmtAgo(D.checkedAt)} · แอปเช็กให้เองทุก 30 นาที และเด้งถามเมื่อมีเวอร์ชันใหม่ ${D.manual ? '' : '· ถ้ากด "ภายหลัง" จะติดตั้งให้ตอนปิดแอป'}` : 'เว็บเซิร์ฟเวอร์: แอดมินกดอัปเดตได้ที่นี่'}</p>
        ${msg ? `<p class="small" style="margin-top:6px">${esc(msg)}</p>` : ''}
      </div>
      ${v.notes ? `<div class="card"><h2>มีอะไรใหม่${v.updateAvailable ? ` ใน v${esc(v.latest)}` : ''}</h2><pre class="notes">${esc(v.notes)}</pre></div>` : ''}
      <div class="card"><h2>เกี่ยวกับเครื่องนี้</h2><table>
        <tr><td>โปรแกรม</td><td>FarmHub by TESR ${D ? `(แอปบนคอม ${esc({ win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[D.platform] || D.platform)})` : '(เว็บเซิร์ฟเวอร์)'}</td></tr>
        <tr><td>โปรแกรม agent มือถือ</td><td>v${esc(v.agent || '-')} (อัปเดตตามโปรแกรมให้เอง)</td></tr>
        ${D?.dataDir ? `<tr><td>โฟลเดอร์ข้อมูล</td><td><code>${esc(D.dataDir)}</code> <span class="small muted">(ถอน/ติดตั้งใหม่ ข้อมูลไม่หาย)</span></td></tr>` : ''}
        <tr><td>ระบบสมาชิก</td><td>${{ unlocked: 'โหมดทดสอบ (ยังไม่เชื่อม Google Sheet)', license: 'เชื่อมศูนย์สมาชิก TESR แล้ว', server: 'เว็บเซิร์ฟเวอร์' }[ME.license?.mode] || '-'}</td></tr>
        <tr><td>ติดต่อ TESR</td><td><a href="https://tesrshop.com" target="_blank" rel="noopener">tesrshop.com</a> · <a href="https://tesrshop.com/line" target="_blank" rel="noopener">LINE</a> · 082-983-7768</td></tr></table></div>`);
    $('#sCheck').onclick = async () => { busy = 'check'; msg = ''; await draw(); busy = false; await draw(true); };
    $('#sInstall') && ($('#sInstall').onclick = async () => {
      busy = true; msg = D ? 'กำลังปิดแอปเพื่อติดตั้ง แอปจะเปิดขึ้นมาเองในไม่ถึง 1 นาที' : 'กำลังอัปเดต... ระบบจะรีสตาร์ตเอง';
      await draw();
      try { await api('/api/admin/update', { method: 'POST' }); }
      catch (e) { busy = false; msg = e.message; draw(); }
    });
  }
  await draw(true);
  poll(() => !busy && draw(), 3000, rid);
};
