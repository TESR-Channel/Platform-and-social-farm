// หน้า "ตั้งค่า AI" — ลูกค้าเลือกค่าย AI เอง แล้วใส่ API key ของตัวเอง (ระบบเก็บแบบเข้ารหัส ไม่แสดง key เต็มอีก)
PAGES.ai = async () => {
  const [providers, s] = await Promise.all([api('/api/ai/providers'), api('/api/ai/settings')]);
  let cur = s.provider;
  const P = id => providers.find(p => p.id === id);
  const draw = () => {
    const p = P(cur);
    view(`<h1>ตั้งค่า AI เขียนแคปชัน</h1>
      <p class="sub">AI จะคิดแคปชัน/ชื่อคลิป/แฮชแท็ก แยกตามแพลตฟอร์ม และสุ่มหลายสำนวนให้แต่ละช่อง (กันโดนมองว่าเป็นสแปม) · เลือกค่ายที่คุณมีบัญชีอยู่ แล้วใส่ API key ของคุณเอง ค่าใช้ AI จะคิดกับบัญชีของคุณโดยตรง</p>
      <div class="card"><div class="row"><b>สถานะตอนนี้:</b>
        ${s.hasKey ? `${pill(s.lastTestOk === false ? 's-failed' : 's-done', s.lastTestOk === false ? 'key ใช้ไม่ได้' : 'ใช้ key ของคุณ')} ${esc(P(s.provider)?.label)} · key ${esc(s.keyHint)}${s.lastTestAt ? ` · ทดสอบล่าสุด ${fmtTime(s.lastTestAt + 'Z')}` : ''}`
          : s.serverFallback ? `${pill('s-pending', 'ใช้ AI กลางของระบบ')} ${esc(s.serverFallback)}` : `${pill('s-canceled', 'ยังไม่ได้ใส่ key')} <span class="muted">ตอนนี้ใช้แคปชันจากเทมเพลตสำเร็จรูป (ไม่ใช่ AI)</span>`}</div></div>
      <div class="card"><h2>1. เลือกค่าย AI</h2><div class="providers">${providers.map(x => `<div class="prov ${x.id === cur ? 'on' : ''}" data-prov="${x.id}"><b>${esc(x.label)}</b><div class="small muted">${x.model ? `โมเดลแนะนำ: ${esc(x.model)}` : 'ใส่ Base URL + ชื่อโมเดลเอง'}</div></div>`).join('')}</div></div>
      <form class="card" id="aiForm"><h2>2. ใส่ API key</h2>
        ${p.keyUrl ? `<p class="small">ยังไม่มี key? <a href="${esc(p.keyUrl)}" target="_blank" rel="noopener">สร้าง API key ของ ${esc(p.label)} ที่นี่ ↗</a> (ต้องเติมเครดิตในบัญชีนั้นก่อน)</p>` : ''}
        <label>API key<input name="api_key" type="password" autocomplete="off" placeholder="${s.hasKey && s.provider === cur ? `บันทึกไว้แล้ว (${esc(s.keyHint)}) — เว้นว่างถ้าไม่เปลี่ยน` : 'วาง key ที่นี่'}"></label>
        ${p.needsBaseUrl ? `<label>Base URL (แบบ OpenAI-compatible)<input name="base_url" value="${esc(s.provider === 'custom' ? s.base_url : '')}" placeholder="https://openrouter.ai/api/v1"></label>` : ''}
        <label>โมเดล<input name="model" list="aiModels" value="${esc(s.provider === cur ? s.model : '')}" placeholder="${esc(p.model || 'ชื่อโมเดล')}"><datalist id="aiModels">${p.models.map(m => `<option value="${esc(m)}">`).join('')}</datalist>
          <span class="small muted">เว้นว่าง = ใช้โมเดลแนะนำ</span></label>
        <div class="row"><button class="primary">บันทึก</button><button type="button" id="aiTest">ทดสอบ key</button>${s.hasKey ? '<button type="button" id="aiClear" class="ghost">ลบ key</button>' : ''}</div>
        <p id="aiMsg" class="small"></p>
        <p class="small muted">🔒 key ถูกเข้ารหัสก่อนเก็บ และจะไม่แสดงเต็มอีก (เห็นแค่ 4 ตัวท้าย) · อย่าส่ง key ทางแชตหรืออีเมล ใส่ในช่องนี้เท่านั้น</p></form>
      <div class="card"><h2>3. ลองให้ AI เขียน</h2><p class="small muted">เลือกวิดีโอแล้วกดลอง (ยังไม่โพสต์จริง)</p>
        <div class="row"><select id="aiVid" style="flex:1"></select><button id="aiTry">✨ ลองเขียนแคปชัน</button></div><div id="aiOut"></div></div>`);
    document.querySelectorAll('[data-prov]').forEach(el => el.onclick = () => { cur = el.dataset.prov; draw(); });
    $('#aiForm').onsubmit = async e => {
      e.preventDefault(); const f = formData(e.target);
      try { Object.assign(s, await api('/api/ai/settings', { method: 'PUT', body: { provider: cur, ...f } })); toast('บันทึกแล้ว'); draw(); if (f.api_key) $('#aiTest').click(); }
      catch (x) { $('#aiMsg').textContent = x.message; $('#aiMsg').className = 'small err'; }
    };
    $('#aiTest').onclick = async () => {
      $('#aiMsg').className = 'small'; $('#aiMsg').textContent = 'กำลังทดสอบ...';
      try { const r = await api('/api/ai/test', { method: 'POST' }); $('#aiMsg').textContent = `✅ ใช้ได้ (${r.model} ตอบใน ${(r.ms / 1000).toFixed(1)} วินาที: "${r.reply}")`; }
      catch (x) { $('#aiMsg').className = 'small err'; $('#aiMsg').textContent = `❌ ${x.message}`; }
      Object.assign(s, await api('/api/ai/settings'));
    };
    $('#aiClear') && ($('#aiClear').onclick = async () => { Object.assign(s, await api('/api/ai/settings', { method: 'PUT', body: { provider: s.provider, model: s.model, base_url: s.base_url, clear_key: true } })); toast('ลบ key แล้ว'); draw(); });
    api('/api/videos').then(v => { $('#aiVid').innerHTML = v.map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join(''); }).catch(() => { $('#aiVid').innerHTML = '<option>ต้องมีแพ็กเกจก่อนจึงจะลองกับวิดีโอได้</option>'; });
    $('#aiTry').onclick = async () => {
      $('#aiOut').innerHTML = '<p class="muted">AI กำลังเขียน...</p>';
      try {
        const r = await api('/api/captions/preview', { method: 'POST', body: { video_id: Number($('#aiVid').value), variants: 2 } });
        const v = r.variants[0];
        $('#aiOut').innerHTML = `<p class="small">${r.source === 'template' ? `⚪ ใช้เทมเพลต${r.error ? ` (AI ใช้ไม่ได้: ${esc(r.error)})` : ''}` : `✨ เขียนโดย ${esc(P(r.source)?.label || r.source)} · ${esc(r.model || '')}`}</p>
          <table><tr><td>${plat('tiktok')}</td><td>${esc(v.tiktok?.caption)} ${esc((v.tiktok?.hashtags || []).join(' '))}</td></tr><tr><td>${plat('youtube')}</td><td><b>${esc(v.youtube?.title)}</b></td></tr>
          <tr><td>${plat('facebook')}</td><td>${esc(v.facebook?.text)}</td></tr><tr><td>${plat('instagram')}</td><td>${esc(v.instagram?.caption)}</td></tr></table>`;
      } catch (x) { $('#aiOut').innerHTML = `<p class="err">${esc(x.message)}</p>`; }
    };
  };
  draw();
};
