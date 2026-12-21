// โหมดเดโมออนไลน์: จำลองเซิร์ฟเวอร์ FarmHub ทั้งหมดในเบราว์เซอร์ (ไม่มีข้อมูลจริง ไม่ต่อมือถือจริง)
// หน้าเว็บ (public/app.js) เรียก /api/... ตามปกติ ไฟล์นี้ดักคำขอแล้วตอบด้วยข้อมูลจำลอง
// ข้อมูลแพลตฟอร์ม/เครื่องมือ/แพ็กเกจ มาจากโค้ดจริงผ่าน window.FARM_DATA (สร้างโดย demo/build.js)
(() => {
  const { PLATFORMS, TOOLS, PLANS, VERSION } = window.FARM_DATA;
  const SPEED = 0.06;                       // เดโมเร่งเวลาให้เห็นผลเร็ว
  const now = () => new Date().toISOString();
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const BAD = ['no_token', 'token_invalid', 'no_device', 'device_offline', 'not_logged_in'];
  const DISCOUNT = { 1: 0, 3: 0.05, 6: 0.1, 12: 0.15 };
  const price = (plan, m) => Math.round(PLANS[plan].priceTHB * m * (1 - DISCOUNT[m]));
  const later = d => new Date(Date.now() + d * 864e5).toISOString();

  // ---------------- ข้อมูลตั้งต้น ----------------
  const users = [
    { id: 1, username: 'admin', email: 'admin@example.com', password: 'admin1234', role: 'admin' },
    { id: 2, username: 'demo', email: 'demo@example.com', password: 'demo1234', role: 'customer' },
    { id: 3, username: 'shop1', email: 'shop1@example.com', password: 'shop12345', role: 'customer' },
    { id: 4, username: 'shop2', email: 'shop2@example.com', password: 'shop12345', role: 'customer' },
  ];
  const subs = [
    { id: 1, user_id: 2, plan: 'pro', status: 'active', current_period_end: later(30) },
    { id: 2, user_id: 4, plan: 'starter', status: 'active', current_period_end: later(-3) },
  ];
  const groups = [], devices = [], channels = [], videos = [], jobs = [], items = [], schedules = [], payments = [];
  const nets = [['กลุ่ม 1', 'WiFi-A (AIS 5G)'], ['กลุ่ม 2', 'WiFi-B (True)'], ['กลุ่ม 3', 'WiFi-C (3BB)'], ['กลุ่ม 4', 'WiFi-D (DTAC)']];
  nets.forEach(([name, label], gi) => {
    const off = gi === 3;
    groups.push({ id: gi + 1, user_id: 2, name, network_label: label, agent_status: off ? 'offline' : 'online', public_ip: off ? null : `203.0.113.${10 + gi}`, agent_version: off ? null : VERSION, agent_token: `grp_demo_${gi}` });
    for (let i = 1; i <= (off ? 2 : 10); i++) devices.push({ id: devices.length + 1, user_id: 2, group_id: gi + 1, name: `มือถือ ${devices.length + 1}`, serial: off ? `R58M${i}0XYZ` : `SIM-${gi}-${i}`, status: off ? 'offline' : 'online' });
  });
  const farms = ['ฟาร์ม ความงาม', 'ฟาร์ม ของใช้ในบ้าน', 'ฟาร์ม แกดเจ็ต'];
  const tok = i => (i % 53 === 0 ? [null, 'no_token'] : i % 41 === 0 ? ['expired', 'token_invalid'] : ['demo', 'ok']);
  for (let i = 1; i <= 300; i++) {
    const f = farms[i % 3], dev = i > 290 ? 31 + (i % 2) : ((i - 1) % 30) + 1;
    const add = (platform, name, handle, method, device_id, [token, conn], aff = 0) =>
      channels.push({ id: channels.length + 1, user_id: 2, platform, name, handle, grp: f, method, device_id, access_token: token, conn_status: conn, affiliate_enabled: aff, conn_checked_at: now() });
    add('tiktok', `TT ช่อง ${i}`, `@tt_shop_${i}`, 'device', dev, [null, i % 37 === 0 ? 'not_logged_in' : 'ok'], i % 2);
    add('youtube', `YT ช่อง ${i}`, `@yt_shop_${i}`, 'api', null, tok(i));
    add('facebook', `เพจ ${i}`, `page_${i}`, 'api', null, tok(i + 7));
    add('instagram', `IG ${i}`, `@ig_shop_${i}`, 'api', null, tok(i + 13));
  }
  [['ที่ดูดฝุ่นไร้สายจิ๋ว', 'ที่ดูดฝุ่นพกพา แรงดูดสูง ชาร์จ USB-C', 'https://example.com/aff/vacuum'],
    ['เซรั่มหน้าใส 7 วัน', 'เซรั่มวิตามินซี เนื้อบางเบา ซึมไว', 'https://example.com/aff/serum'],
    ['ไฟ LED ติดห้องนอน', 'ไฟเส้น RGB คุมผ่านแอป เปลี่ยนสีตามเพลง', 'https://example.com/aff/led']]
    .forEach(([title, description, product_url], i) => videos.push({ id: i + 1, user_id: 2, title, description, product_url, ai_generated: 1, created_at: now() }));
  const slipSvg = (amt, ref) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="560" font-family="sans-serif"><rect width="360" height="560" fill="#fff"/><rect width="360" height="70" fill="#147846"/><text x="20" y="42" fill="#fff" font-size="16">ธนาคารตัวอย่าง · โอนเงินสำเร็จ</text>${[['วันที่', new Date().toLocaleString('th-TH')], ['จาก', 'บริษัท ลูกค้า จำกัด'], ['ถึง', 'FarmHub'], ['จำนวน', `${amt.toLocaleString()}.00 บาท`], ['เลขอ้างอิง', ref]].map(([k, v], i) => `<text x="24" y="${130 + i * 50}" fill="#777" font-size="14">${k}</text><text x="130" y="${130 + i * 50}" fill="#111" font-size="14">${v}</text>`).join('')}<text x="24" y="500" fill="#c00" font-size="13">สลิปตัวอย่าง (เดโม) ไม่ใช่การชำระเงินจริง</text></svg>`);
  payments.push({ id: 1, user_id: 3, plan: 'pro', months: 1, amount: 2990, transfer_at: new Date(Date.now() - 3600e3).toISOString(), note: 'โอนจาก KBank', status: 'pending', slip: slipSvg(2990, 'DEMO0001234567'), created_at: now() });

  let me = null;
  const sessUser = () => users.find(u => u.id === me);
  const activeSub = uid => subs.filter(s => s.user_id === uid && ['active', 'trialing'].includes(s.status) && s.current_period_end > now()).pop() || null;
  const latestSub = uid => subs.filter(s => s.user_id === uid).pop() || null;
  const activate = (uid, plan, months = 1) => {
    const cur = activeSub(uid); const base = cur ? new Date(cur.current_period_end).getTime() : Date.now();
    subs.filter(s => s.user_id === uid).forEach(s => { if (s.status === 'active') s.status = 'canceled'; });
    subs.push({ id: subs.length + 1, user_id: uid, plan, status: 'active', current_period_end: new Date(base + 30 * 864e5 * months).toISOString() });
  };
  const devOf = c => devices.find(d => d.id === c.device_id);
  const eff = c => {
    if (c.method === 'api' && !c.access_token) return 'no_token';
    if (c.method === 'device' && !c.device_id) return 'no_device';
    if (c.method === 'device' && devOf(c)?.status === 'offline') return 'device_offline';
    return c.conn_status;
  };
  const usage = uid => ({
    posts: items.filter(i => jobs.find(j => j.id === i.job_id)?.user_id === uid && i.status === 'done' && TOOLS[jobs.find(j => j.id === i.job_id).tool].needsVideo).length,
    devices: devices.filter(d => d.user_id === uid).length, channels: channels.filter(c => c.user_id === uid).length,
  });

  // ---------------- AI แคปชัน (เทมเพลต) ----------------
  const aiSet = {}; const AI_PROVIDERS = window.FARM_DATA.AI_PROVIDERS || [];
  function captions(v, n) {
    const hooks = ['ของมันต้องมี!', 'ใครยังไม่มี ต้องดู', 'ตัวนี้ดีจริง บอกต่อ', 'ห้ามพลาด!', 'รีวิวจริง ใช้จริง'];
    const ctas = ['กดตะกร้าเลย 🛒', 'จิ้มตะกร้าด้านล่างได้เลย', 'สนใจกดตะกร้าเลยนะ'];
    const tags = ['#รีวิว', '#ของดีบอกต่อ', '#tiktokป้ายยา', '#fyp', '#ช้อปปิ้ง', '#โปรดี'];
    return { source: 'template', variants: Array.from({ length: n }, () => {
      const h = pick(hooks), ht = [...tags].sort(() => Math.random() - 0.5).slice(0, 4);
      return { tiktok: { caption: `${h} ${v.title} ${pick(ctas)}`, hashtags: ht },
        youtube: { title: `${v.title} | ${h}`, description: `🛒 สั่งซื้อ: ${v.product_url}\n\n${v.description}\n\n#Shorts ${ht.join(' ')}`, tags: ['รีวิว'] },
        facebook: { text: `${h}\n${v.title}\n${v.description}\n👉 ${v.product_url}` },
        instagram: { caption: `${h} ${v.title}\nลิงก์สินค้าอยู่ที่ไบโอนะ ✨\n${ht.join(' ')}` } };
    }) };
  }

  // ---------------- สร้างงาน + คิว ----------------
  function createJob(uid, o) {
    const tool = TOOLS[o.tool || 'auto_post_all'];
    const video = tool.needsVideo ? videos.find(v => v.id === Number(o.video_id)) || videos[0] : null;
    const plats = o.platforms?.length ? o.platforms.filter(p => tool.platforms.includes(p)) : tool.platforms;
    let list = channels.filter(c => c.user_id === uid && plats.includes(c.platform));
    if (tool.deviceOnly) list = list.filter(c => c.method === 'device');
    if (o.grps?.length) list = list.filter(c => o.grps.includes(c.grp));
    if (o.network_group_ids?.length) list = list.filter(c => c.method === 'api' || o.network_group_ids.includes(devOf(c)?.group_id));
    const skipped = list.filter(c => BAD.includes(eff(c))).length;
    list = list.filter(c => !BAD.includes(eff(c)));
    if (!list.length) throw new Error('ไม่มีช่องที่ตรงกับเงื่อนไข');
    const mode = o.group_mode === 'sequential' ? 'sequential' : 'parallel';
    const gids = [...new Set(list.filter(c => c.method === 'device').map(c => devOf(c).group_id))].sort();
    const params = {}; for (const [k, d] of Object.entries(tool.params || {})) params[k] = Math.min(d.max, Math.max(d.min, Number(o.params?.[k]) || d.default));
    const sched = o.scheduled_at ? new Date(o.scheduled_at) : new Date();
    const job = { id: jobs.length + 1, user_id: uid, tool: o.tool || 'auto_post_all', params, name: o.name || `${tool.label}${video ? ` · ${video.title}` : ''}`, video_id: video?.id,
      scheduled_at: sched.toISOString(), status: 'scheduled', group_mode: mode, captions: tool.captions ? captions(video, o.variants || 5) : null };
    jobs.push(job);
    const spread = (Number(o.spread_minutes) || 0) * 60000 * SPEED;
    for (const c of list) {
      const dev = c.method === 'device' ? devOf(c) : null;
      items.push({ id: items.length + 1, job_id: job.id, channel_id: c.id, platform: c.platform, device_id: dev?.id || null, group_id: dev?.group_id || null,
        wave: dev && mode === 'sequential' ? gids.indexOf(dev.group_id) : 0, not_before: new Date(sched.getTime() + Math.random() * spread).toISOString(), status: 'pending', attempts: 0 });
    }
    return { id: job.id, items: list.length, skipped, captionSource: job.captions?.source || null };
  }
  const work = new Map(); // deviceId -> {app, action, channel}
  function durationMs(job, it) {
    if (job.tool === 'warmup') return job.params.minutes * 60000 * SPEED;
    return ((it.device_id ? 90 : PLATFORMS[it.platform].avgSeconds) * 1000) * SPEED * (0.6 + Math.random() * 0.8);
  }
  function run(it, job) {
    it.status = 'running'; it.started_at = now(); it.attempts++;
    if (it.device_id) work.set(it.device_id, { app: it.platform, action: job.tool === 'warmup' ? 'กำลังดูฟีด' : 'กำลังโพสต์', channel: channels[it.channel_id - 1].name });
    setTimeout(() => {
      it.duration_ms = Date.now() - new Date(it.started_at).getTime(); it.finished_at = now();
      if (Math.random() < 0.03 && it.attempts < 3) { it.status = 'pending'; it.error = 'จำลอง: เครือข่ายขัดข้อง (จะลองใหม่อัตโนมัติ)'; }
      else { it.status = 'done'; it.error = null; }
      if (it.device_id) work.set(it.device_id, { app: it.platform, action: 'ว่าง' });
    }, durationMs(job, it));
  }
  setInterval(() => {
    const t = now();
    jobs.filter(j => j.status === 'scheduled' && j.scheduled_at <= t).forEach(j => { j.status = 'running'; });
    for (const j of jobs.filter(x => x.status === 'running')) {
      const its = items.filter(i => i.job_id === j.id);
      const conc = PLANS[activeSub(j.user_id)?.plan || 'pro'].concurrency;
      let free = conc - its.filter(i => !i.device_id && i.status === 'running').length;
      for (const it of its) { if (free <= 0) break; if (!it.device_id && it.status === 'pending' && it.not_before <= t) { run(it, j); free--; } }
      const minWave = Math.min(...its.filter(i => i.device_id && ['pending', 'running'].includes(i.status)).map(i => i.wave));
      for (const it of its) {
        if (!it.device_id || it.status !== 'pending' || it.not_before > t || it.wave !== minWave) continue;
        if (items.some(x => x.device_id === it.device_id && x.status === 'running')) continue;
        run(it, j);
      }
      if (!its.some(i => ['pending', 'running'].includes(i.status))) j.status = 'done';
    }
    devices.forEach(d => { if (d.status !== 'offline') d.status = items.some(i => i.device_id === d.id && i.status === 'running') ? 'busy' : 'online'; });
  }, 400);

  function progress(j) {
    const its = items.filter(i => i.job_id === j.id);
    const c = { pending: 0, running: 0, done: 0, failed: 0 }; its.forEach(i => c[i.status]++);
    const total = its.length, fin = c.done + c.failed;
    const avg = (f, fb) => { const d = its.filter(i => i.status === 'done' && f(i)); return d.length ? d.reduce((a, i) => a + i.duration_ms, 0) / d.length : fb; };
    const avgApi = avg(i => !i.device_id, 25000 * SPEED), avgDev = avg(i => i.device_id, (j.tool === 'warmup' ? j.params.minutes * 60 : 90) * 1000 * SPEED);
    const apiLeft = its.filter(i => !i.device_id && ['pending', 'running'].includes(i.status)).length;
    const conc = PLANS[activeSub(j.user_id)?.plan || 'pro'].concurrency;
    const waves = {};
    its.filter(i => i.device_id && ['pending', 'running'].includes(i.status)).forEach(i => { const k = `${i.wave}|${i.device_id}`; waves[k] = (waves[k] || 0) + 1; });
    const perWave = {}; Object.entries(waves).forEach(([k, n]) => { const w = k.split('|')[0]; perWave[w] = Math.max(perWave[w] || 0, n * avgDev); });
    const devEta = j.group_mode === 'sequential' ? Object.values(perWave).reduce((a, b) => a + b, 0) : Math.max(0, ...Object.values(perWave));
    const lastNb = its.filter(i => i.status === 'pending').map(i => i.not_before).sort().pop();
    const eta = j.status === 'done' ? 0 : Math.max(0, new Date(j.scheduled_at) - Date.now()) + Math.max(Math.ceil(apiLeft / conc) * avgApi, devEta, lastNb ? Math.max(0, new Date(lastNb) - Date.now()) : 0);
    const gIds = [...new Set(its.filter(i => i.group_id).sort((a, b) => a.wave - b.wave).map(i => i.group_id))];
    const byGroup = gIds.map(g => { const gi = its.filter(i => i.group_id === g); const G = groups[g - 1];
      return { name: G.name, network: G.network_label, done: gi.filter(i => i.status === 'done').length, failed: gi.filter(i => i.status === 'failed').length, total: gi.length }; });
    const curIt = its.filter(i => i.group_id && ['pending', 'running'].includes(i.status)).sort((a, b) => a.wave - b.wave)[0];
    const currentGroup = curIt ? { id: curIt.group_id, name: groups[curIt.group_id - 1].name, network: groups[curIt.group_id - 1].network_label, index: curIt.wave + 1, total: gIds.length } : null;
    const byPlatform = [...new Set(its.map(i => i.platform))].map(p => { const pi = its.filter(i => i.platform === p);
      return { platform: p, done: pi.filter(i => i.status === 'done').length, failed: pi.filter(i => i.status === 'failed').length, total: pi.length }; });
    return { id: j.id, name: j.name, tool: j.tool, toolLabel: TOOLS[j.tool].label, toolIcon: TOOLS[j.tool].icon, status: j.status, mode: j.group_mode, scheduled_at: j.scheduled_at,
      total, ...c, percent: total ? Math.round(fin / total * 1000) / 10 : 0, etaSeconds: Math.round(eta / 1000), currentGroup, byPlatform, byGroup };
  }

  // ---------------- หน้าจอมือถือจำลอง ----------------
  const APPS = { tiktok: ['TikTok', '#111', '#fe2c55'], youtube: ['YouTube', '#fff', '#ff0000'], facebook: ['Facebook', '#f0f2f5', '#1877f2'], instagram: ['Instagram', '#fff', '#c13584'], home: ['หน้าจอหลัก', '#1e2a38', '#6ea8fe'] };
  const sim = new Map(); const logs = new Map();
  const escX = x => String(x ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  function frame(id) {
    const d = devices.find(x => x.id === id); const s = sim.get(id) || { app: 'home', typed: '' }; const w = work.get(id);
    const appKey = w && w.action !== 'ว่าง' ? w.app : s.app; const [name, bg, acc] = APPS[appKey] || APPS.home;
    const dark = bg === '#111' || bg === '#1e2a38', fg = dark ? '#fff' : '#111';
    const t = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const tap = s.lastTap && Date.now() - s.lastTap.at < 1500 ? `<circle cx="${s.lastTap.x * 360}" cy="${s.lastTap.y * 640}" r="22" fill="${acc}" opacity=".45"/>` : '';
    const sc = (Date.now() / 40) % 640;
    const body = appKey === 'home'
      ? Object.values(APPS).slice(0, 4).map(([n, , c], i) => `<rect x="${40 + (i % 2) * 150}" y="${200 + Math.floor(i / 2) * 150}" width="110" height="110" rx="24" fill="${c}"/><text x="${95 + (i % 2) * 150}" y="${335 + Math.floor(i / 2) * 150}" font-size="15" fill="#fff" text-anchor="middle">${n}</text>`).join('')
      : [0, 1].map(i => `<rect x="20" y="${((i * 330 - sc + 1280) % 660) - 10}" width="320" height="300" rx="14" fill="${acc}" opacity="${dark ? 0.25 : 0.12}"/>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640" font-family="sans-serif"><rect width="360" height="640" fill="${bg}"/>${body}
<rect width="360" height="28" fill="${dark ? '#000' : '#e9ecef'}" opacity=".6"/><text x="14" y="19" font-size="13" fill="${fg}">${t}</text><text x="346" y="19" font-size="13" fill="${fg}" text-anchor="end">${escX(d.name)} · 🔋82%</text>
<text x="180" y="70" font-size="24" font-weight="700" fill="${acc}" text-anchor="middle">${escX(name)}</text>
${w && w.action !== 'ว่าง' ? `<rect x="20" y="540" width="320" height="64" rx="12" fill="#000" opacity=".7"/><text x="180" y="566" font-size="14" fill="#fff" text-anchor="middle">🤖 ${escX(w.action)}</text><text x="180" y="590" font-size="13" fill="#9cc3ff" text-anchor="middle">${escX(w.channel)}</text>` : ''}
${s.typed ? `<rect x="20" y="470" width="320" height="44" rx="10" fill="#fff" stroke="${acc}"/><text x="32" y="498" font-size="15" fill="#111">${escX(s.typed)}</text>` : ''}
${tap}<text x="180" y="632" font-size="10" fill="${fg}" opacity=".5" text-anchor="middle">หน้าจอจำลอง (เดโม)</text></svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }
  function input(id, c) {
    const s = sim.get(id) || { app: 'home', typed: '' };
    if (c.type === 'tap') s.lastTap = { x: c.x, y: c.y, at: Date.now() };
    if (c.type === 'swipe') s.lastTap = { x: c.x2, y: c.y2, at: Date.now() };
    if (c.type === 'text') s.typed = (s.typed + c.text).slice(-40);
    if (c.type === 'key' && c.key === 'home') s.app = 'home';
    if (c.type === 'key' && (c.key === 'back' || c.key === 'del')) s.typed = s.typed.slice(0, -1);
    if (c.type === 'launch') s.app = Object.keys(APPS).find(k => (c.package || '').includes(k === 'tiktok' ? 'trill' : k)) || 'home';
    const l = logs.get(id) || [];
    if (c.type === 'install') l.push({ ts: Date.now(), text: `[เดโม] ติดตั้ง ${c.name}: Success` });
    if (c.type === 'shell') l.push({ ts: Date.now(), text: `[เดโม] $ ${c.command}\nOK` });
    logs.set(id, l); sim.set(id, s);
  }

  window.FARM_DEMO = {
    media(p) {
      let m = p.match(/^\/api\/devices\/(\d+)\/frame/); if (m) return frame(Number(m[1]));
      m = p.match(/^\/api\/payments\/(\d+)\/slip/); if (m) return payments.find(x => x.id === Number(m[1]))?.slip || '';
      return p;
    },
  };

  // ---------------- ตัวจัดการ API ----------------
  class E extends Error { constructor(m, s = 400, code) { super(m); this.status = s; this.code = code; } }
  const need = () => { if (!sessUser()) throw new E('กรุณาเข้าสู่ระบบ', 401); return sessUser(); };
  const paid = () => { const u = need(); if (u.role !== 'admin' && !activeSub(u.id)) throw new E('แพ็กเกจหมดอายุหรือยังไม่ได้สมัคร กรุณาชำระค่าบริการ', 402, 'SUBSCRIPTION_REQUIRED'); return u; };
  const admin = () => { const u = need(); if (u.role !== 'admin') throw new E('เฉพาะแอดมิน', 403); return u; };
  const counts = (arr, key) => { const o = {}; arr.forEach(x => { o[x[key]] = (o[x[key]] || 0) + 1; }); return o; };
  const routes = [
    ['POST', /^\/api\/login$/, b => { const u = users.find(x => (x.username === b.username || x.email === b.username) && x.password === b.password); if (!u) throw new E('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'); me = u.id; return { ok: true }; }],
    ['POST', /^\/api\/signup$/, b => { if (!b.email || !b.username || (b.password || '').length < 8) throw new E('กรอกข้อมูลให้ครบ รหัสผ่านอย่างน้อย 8 ตัว'); if (users.some(u => u.username === b.username)) throw new E('ชื่อผู้ใช้นี้มีแล้ว'); const u = { id: users.length + 1, ...b, role: 'customer' }; users.push(u); me = u.id; return { ok: true }; }],
    ['POST', /^\/api\/logout$/, () => { me = null; return { ok: true }; }],
    ['GET', /^\/api\/me$/, () => { const u = need(); const s = activeSub(u.id); const p = payments.filter(x => x.user_id === u.id && x.status === 'pending').pop();
      return { user: { id: u.id, username: u.username, email: u.email, role: u.role }, subscription: s, lastSubscription: latestSub(u.id), pendingPayment: p || null, plan: s ? { id: s.plan, ...PLANS[s.plan] } : null, usage: usage(u.id), version: VERSION }; }],
    ['GET', /^\/api\/version$/, () => ({ current: VERSION, agent: VERSION, latest: VERSION, updateAvailable: false, online: true, notes: 'เดโมออนไลน์ — ข้อมูลจำลองทั้งหมด', canSelfUpdate: false, autoUpdate: false })],
    ['POST', /^\/api\/admin\/update$/, () => { admin(); throw new E('เดโมออนไลน์อัปเดตเองไม่ได้'); }],
    ['GET', /^\/api\/plans$/, () => PLANS],
    ['GET', /^\/api\/platforms$/, () => PLATFORMS],
    ['GET', /^\/api\/tools$/, () => TOOLS],
    ['GET', /^\/api\/payments\/info$/, () => ({ bankName: 'ธนาคารตัวอย่าง', accountName: 'บริษัท ฟาร์มฮับ จำกัด (เดโม)', accountNo: '123-4-56789-0', promptpay: '0812345678', discounts: DISCOUNT,
      prices: Object.fromEntries(Object.keys(PLANS).map(k => [k, Object.fromEntries(Object.keys(DISCOUNT).map(m => [m, price(k, Number(m))]))])) })],
    ['GET', /^\/api\/payments$/, () => payments.filter(p => p.user_id === need().id).slice().reverse()],
    ['POST', /^\/api\/payments$/, b => { const u = need(); if (!b.slip) throw new E('กรุณาแนบรูปสลิป'); if (payments.some(p => p.user_id === u.id && p.status === 'pending')) throw new E('มีรายการรอตรวจอยู่แล้ว กรุณารอแอดมินตรวจสอบ');
      const p = { id: payments.length + 1, user_id: u.id, plan: b.plan, months: b.months, amount: price(b.plan, b.months), transfer_at: b.transfer_at, note: b.note, status: 'pending', slip: b.slip, created_at: now() }; payments.push(p); return p; }],
    ['GET', /^\/api\/admin\/summary$/, () => { admin(); return { pending: payments.filter(p => p.status === 'pending').length, revenueMonth: payments.filter(p => p.status === 'approved').reduce((a, p) => a + p.amount, 0),
      activeCustomers: new Set(subs.filter(s => s.status === 'active' && s.current_period_end > now()).map(s => s.user_id)).size, expiringSoon: subs.filter(s => s.status === 'active' && s.current_period_end > now() && s.current_period_end < later(7)).length,
      customers: users.filter(u => u.role === 'customer').length, googleSheet: false }; }],
    ['GET', /^\/api\/admin\/payments/, (b, q) => { admin(); return payments.filter(p => !q.get('status') || p.status === q.get('status')).map(p => ({ ...p, username: users[p.user_id - 1].username, email: users[p.user_id - 1].email, sub_end: latestSub(p.user_id)?.current_period_end?.slice(0, 10) })).sort((a, b) => (a.status === 'pending' ? -1 : 1) - (b.status === 'pending' ? -1 : 1) || b.id - a.id); }],
    ['POST', /^\/api\/admin\/payments\/(\d+)\/approve$/, (b, q, m) => { const u = admin(); const p = payments.find(x => x.id === Number(m[1])); if (p.status !== 'pending') throw new E('รายการนี้ตรวจไปแล้ว'); Object.assign(p, { status: 'approved', reviewed_by: u.username, reviewed_at: now() }); activate(p.user_id, p.plan, p.months); return p; }],
    ['POST', /^\/api\/admin\/payments\/(\d+)\/reject$/, (b, q, m) => { const u = admin(); const p = payments.find(x => x.id === Number(m[1])); Object.assign(p, { status: 'rejected', reviewed_by: u.username, reviewed_at: now(), reject_reason: b.reason || 'ไม่พบยอดเงินเข้า' }); return p; }],
    ['GET', /^\/api\/admin\/users$/, () => { admin(); return users.slice().reverse().map(u => ({ id: u.id, username: u.username, email: u.email, plan: latestSub(u.id)?.plan, sub_end: latestSub(u.id)?.current_period_end, channels: channels.filter(c => c.user_id === u.id).length, devices: devices.filter(d => d.user_id === u.id).length })); }],
    ['POST', /^\/api\/admin\/grant$/, b => { admin(); activate(Number(b.user_id), b.plan, Number(b.months) || 1); return { ok: true }; }],
    ['POST', /^\/api\/billing\/checkout$/, () => { throw new E('ยังไม่เปิดตัดบัตรอัตโนมัติ กรุณาโอนเงินแล้วแนบสลิป'); }],
    ['GET', /^\/api\/channels\/stats$/, () => { const u = paid(); const mine = channels.filter(c => c.user_id === u.id);
      return { byPlatform: Object.entries(counts(mine, 'platform')).map(([platform, c]) => ({ platform, c })), byGroup: Object.entries(counts(mine, 'grp')).map(([grp, c]) => ({ grp, c })) }; }],
    ['GET', /^\/api\/channels\/connection$/, () => { const u = paid(); const byStatus = {}; channels.filter(c => c.user_id === u.id).forEach(c => { const s = eff(c); byStatus[s] = (byStatus[s] || 0) + 1; });
      const total = Object.values(byStatus).reduce((a, b) => a + b, 0); return { total, ok: byStatus.ok || 0, bad: BAD.reduce((a, k) => a + (byStatus[k] || 0), 0), byStatus }; }],
    ['POST', /^\/api\/channels\/check$/, b => { const u = paid(); const list = channels.filter(c => c.user_id === u.id && (!b.ids || b.ids.includes(c.id)));
      list.forEach(c => { if (c.method === 'device' && c.device_id) { c.conn_status = 'checking'; setTimeout(() => { c.conn_status = c.id % 37 === 0 ? 'not_logged_in' : 'ok'; c.conn_checked_at = now(); }, 1500 + Math.random() * 4000); }
        else if (c.method === 'api') { c.conn_status = !c.access_token ? 'no_token' : c.access_token === 'expired' ? 'token_invalid' : 'ok'; c.conn_error = c.conn_status === 'token_invalid' ? 'โทเคนหมดอายุ' : null; c.conn_checked_at = now(); } });
      return { api: list.filter(c => c.method === 'api').length, device: list.filter(c => c.method === 'device').length }; }],
    ['POST', /^\/api\/channels\/(\d+)\/connect$/, (b, q, m) => { paid(); const c = channels[Number(m[1]) - 1]; c.access_token = b.access_token; c.conn_status = 'ok'; c.conn_error = null; c.conn_checked_at = now(); return { conn: eff(c), conn_error: null }; }],
    ['POST', /^\/api\/channels\/import$/, b => { const u = paid(); let n = 0; String(b.csv).split(/\r?\n/).slice(1).filter(Boolean).forEach(l => { const [platform, name, handle, grp] = l.split(','); if (!PLATFORMS[platform]) return;
      channels.push({ id: channels.length + 1, user_id: u.id, platform, name, handle, grp, method: PLATFORMS[platform].method, device_id: platform === 'tiktok' ? 1 : null, access_token: platform === 'tiktok' ? null : 'demo', conn_status: 'unknown' }); n++; }); return { imported: n, errors: [] }; }],
    ['GET', /^\/api\/channels$/, (b, q) => { const u = paid(); const conn = q.get('conn'); const text = (q.get('q') || '').toLowerCase();
      let list = channels.filter(c => c.user_id === u.id && (!q.get('platform') || c.platform === q.get('platform')) && (!q.get('grp') || c.grp === q.get('grp'))
        && (!text || (c.name + c.handle).toLowerCase().includes(text)) && (!conn || (conn === 'bad' ? BAD.includes(eff(c)) : eff(c) === conn)));
      const page = Number(q.get('page')) || 1, limit = Number(q.get('limit')) || 50;
      return { total: list.length, page, limit, rows: list.slice((page - 1) * limit, page * limit).map(c => { const d = devOf(c), g = d && groups[d.group_id - 1];
        return { ...c, connected: !!c.access_token, conn: eff(c), device_status: d?.status, device_name: d?.name, group_name: g?.name, network_label: g?.network_label }; }) }; }],
    ['POST', /^\/api\/channels$/, b => { const u = paid(); const c = { id: channels.length + 1, user_id: u.id, ...b, method: b.method || PLATFORMS[b.platform].method, device_id: Number(b.device_id) || null, conn_status: 'unknown' }; channels.push(c); return { id: c.id }; }],
    ['GET', /^\/api\/groups$/, () => { const u = paid(); return groups.filter(g => g.user_id === u.id).map(g => ({ ...g, devices: devices.filter(d => d.group_id === g.id).length, devices_online: devices.filter(d => d.group_id === g.id && d.status !== 'offline').length, ip_shared: false })); }],
    ['POST', /^\/api\/groups$/, b => { const u = paid(); const g = { id: groups.length + 1, user_id: u.id, name: b.name, network_label: b.network_label, agent_status: 'offline', agent_token: `grp_demo_${Math.random().toString(16).slice(2, 14)}` }; groups.push(g); return { id: g.id, agent_token: g.agent_token }; }],
    ['POST', /^\/api\/groups\/(\d+)\/update-agent$/, () => ({ ok: true })],
    ['GET', /^\/api\/devices$/, () => { const u = paid(); return devices.filter(d => d.user_id === u.id).map(d => { const g = groups[d.group_id - 1]; const r = items.find(i => i.device_id === d.id && i.status === 'running');
      return { ...d, group_name: g.name, network_label: g.network_label, channels: channels.filter(c => c.device_id === d.id).length, working_on: r ? channels[r.channel_id - 1].name : null }; }); }],
    ['POST', /^\/api\/devices\/(\d+)\/live$/, (b, q, m) => ({ ok: true, status: devices[Number(m[1]) - 1].status })],
    ['POST', /^\/api\/devices\/(\d+)\/input$/, (b, q, m) => { paid(); const d = devices[Number(m[1]) - 1]; if (d.status === 'offline') throw new E('อุปกรณ์ออฟไลน์');
      if (b.type === 'shell' && sessUser().role !== 'admin') throw new E('คำสั่ง shell เปิดใช้เฉพาะแอดมิน'); input(d.id, b); return { ok: true, simulated: true }; }],
    ['GET', /^\/api\/devices\/(\d+)\/log$/, (b, q, m) => logs.get(Number(m[1])) || []],
    ['GET', /^\/api\/videos$/, () => { paid(); return videos.slice().reverse(); }],
    ['POST', /^\/api\/videos$/, b => { paid(); const v = { id: videos.length + 1, ...b, ai_generated: 1, created_at: now() }; videos.push(v); return { id: v.id }; }],
    ['POST', /^\/api\/videos\/import-drive$/, () => { throw new E('เดโมออนไลน์ยังไม่เชื่อม Google Drive (ตัวจริงตั้งค่า GOOGLE_API_KEY แล้วใช้ได้)'); }],
    ['POST', /^\/api\/captions\/preview$/, b => { const a = aiSet[need().id]; const c = captions(videos.find(v => v.id === Number(b.video_id)) || videos[0], 1);
      return a?.hasKey ? { ...c, source: a.provider, model: a.model || AI_PROVIDERS.find(p => p.id === a.provider).model } : c; }],
    // ตั้งค่า AI (เดโม: ไม่เรียก AI จริง และไม่เก็บ key ไว้ที่ไหน)
    ['GET', /^\/api\/ai\/providers$/, () => AI_PROVIDERS],
    ['GET', /^\/api\/ai\/settings$/, () => aiSet[need().id] || { provider: 'anthropic', model: '', base_url: '', hasKey: false, keyHint: null, lastTestOk: null, lastTestAt: null, serverFallback: null }],
    ['PUT', /^\/api\/ai\/settings$/, b => { const u = need(); const cur = aiSet[u.id] || {}; const key = (b.api_key || '').trim();
      if (b.provider === 'custom' && !/^https?:\/\//.test(b.base_url || '')) throw new E('ค่าย "อื่นๆ" ต้องใส่ Base URL (เช่น https://openrouter.ai/api/v1)', 400);
      if (key && key.length < 8) throw new E('API key ดูไม่ถูกต้อง', 400);
      const hasKey = b.clear_key ? false : !!key || !!cur.hasKey;
      return (aiSet[u.id] = { provider: b.provider, model: b.model || '', base_url: b.base_url || '', hasKey, keyHint: b.clear_key ? null : key ? `…${key.slice(-4)}` : cur.keyHint, lastTestOk: null, lastTestAt: null, serverFallback: null }); }],
    ['POST', /^\/api\/ai\/test$/, () => { const a = aiSet[need().id]; if (!a?.hasKey) throw new E('ยังไม่ได้ใส่ API key', 400);
      Object.assign(a, { lastTestOk: true, lastTestAt: new Date().toISOString().slice(0, 19).replace('T', ' ') });
      return { ok: true, ms: 640, reply: 'พร้อมใช้งาน (เดโม: ไม่ได้เรียก AI จริง)', model: a.model || AI_PROVIDERS.find(p => p.id === a.provider).model }; }],
    ['GET', /^\/api\/station\/flows$/, () => ({})],
    ['POST', /^\/api\/tools\/(\w+)\/run$/, (b, q, m) => { const u = paid(); const t = TOOLS[m[1]]; if (!t) throw new E('ไม่พบเครื่องมือ');
      if (t.instant) return { instant: true, ...routeCall('POST', '/api/channels/check', { ids: b.platforms ? channels.filter(c => c.user_id === u.id && b.platforms.includes(c.platform)).map(c => c.id) : undefined }) };
      return createJob(u.id, { ...b, tool: m[1] }); }],
    ['POST', /^\/api\/jobs$/, b => createJob(paid().id, b)],
    ['GET', /^\/api\/jobs$/, () => { const u = paid(); return jobs.filter(j => j.user_id === u.id).slice(-50).reverse().map(progress); }],
    ['GET', /^\/api\/jobs\/(\d+)$/, (b, q, m) => { paid(); const j = jobs[Number(m[1]) - 1]; const st = q.get('status'); const order = { running: 0, failed: 1, pending: 2, done: 3 };
      const its = items.filter(i => i.job_id === j.id && (!st || i.status === st)).sort((a, b) => order[a.status] - order[b.status] || a.id - b.id).slice(0, 200)
        .map(i => ({ ...i, channel: channels[i.channel_id - 1].name, device: i.device_id ? devices[i.device_id - 1].name : null, grp: i.group_id ? groups[i.group_id - 1].name : null }));
      return { progress: progress(j), items: its, captions: j.captions, params: j.params }; }],
    ['POST', /^\/api\/jobs\/(\d+)\/cancel$/, (b, q, m) => { const j = jobs[Number(m[1]) - 1]; j.status = 'canceled'; items.filter(i => i.job_id === j.id && i.status === 'pending').forEach(i => { i.status = 'failed'; i.error = 'ยกเลิกโดยผู้ใช้'; }); return { ok: true }; }],
    ['POST', /^\/api\/jobs\/(\d+)\/retry-failed$/, (b, q, m) => { const j = jobs[Number(m[1]) - 1]; items.filter(i => i.job_id === j.id && i.status === 'failed').forEach(i => { i.status = 'pending'; i.attempts = 0; i.not_before = now(); }); j.status = 'running'; return { ok: true }; }],
    ['GET', /^\/api\/schedules$/, () => schedules.filter(s => s.user_id === paid().id)],
    ['POST', /^\/api\/schedules$/, b => { const u = paid(); const s = { id: schedules.length + 1, user_id: u.id, name: b.name, times: b.times, days: b.days || '0,1,2,3,4,5,6', target: JSON.stringify(b.target || {}), tool: b.tool || 'auto_post_all', params: JSON.stringify(b.params || {}), last_run: null }; schedules.push(s); return { id: s.id }; }],
    ['DELETE', /^\/api\/schedules\/(\d+)$/, (b, q, m) => { const i = schedules.findIndex(s => s.id === Number(m[1])); if (i >= 0) schedules.splice(i, 1); return { ok: true }; }],
  ];
  function routeCall(method, path, body) {
    const u = new URL(path, 'http://demo');
    for (const [mth, re, fn] of routes) { const m = u.pathname.match(re); if (m && mth === method) return fn(body || {}, u.searchParams, m); }
    throw new E('ไม่พบ API นี้ในเดโม', 404);
  }

  // ตารางเวลาทำซ้ำ: เช็กทุก 20 วิ (เวลาในเครื่องผู้ดู)
  setInterval(() => {
    const d = new Date(), hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, key = `${d.toDateString()} ${hhmm}`;
    for (const s of schedules) {
      if (!s.times.split(',').map(x => x.trim()).includes(hhmm) || !s.days.split(',').includes(String(d.getDay())) || s.last_run === key) continue;
      s.last_run = key; const t = TOOLS[s.tool];
      try { if (!t.instant) createJob(s.user_id, { ...JSON.parse(s.target), params: JSON.parse(s.params), tool: s.tool, video_id: videos[Math.floor(Math.random() * videos.length)].id, name: `${s.name} ${hhmm}` }); } catch (e) { /* ข้าม */ }
    }
  }, 20000);

  // ดัก fetch ของหน้าเว็บ
  const realFetch = window.fetch.bind(window);
  window.fetch = async (path, opts = {}) => {
    if (typeof path !== 'string' || !path.startsWith('/api/')) return realFetch(path, opts);
    await new Promise(r => setTimeout(r, 60));
    try {
      const data = routeCall((opts.method || 'GET').toUpperCase(), path, opts.body ? JSON.parse(opts.body) : null);
      return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } catch (e) {
      if (!(e instanceof E)) console.error(e);
      return new Response(JSON.stringify({ error: e.message, code: e.code }), { status: e.status || 500, headers: { 'Content-Type': 'application/json' } });
    }
  };
  // หน้าเดโมเปิดในกรอบที่ปิด confirm/prompt ไว้
  window.confirm = () => true;
  window.prompt = (m, d) => d ?? '';
})();
