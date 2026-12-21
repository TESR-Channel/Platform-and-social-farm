// FarmHub Agent Core — สมองของ agent ใช้ร่วมกัน 2 แบบ:
//   1) agent/agent.js      : โปรแกรม Node บนคอม (สั่งมือถือผ่านคำสั่ง adb)
//   2) public/station.js   : "สถานีมือถือบนเว็บ" ในเบราว์เซอร์ Chrome/Edge (สั่งมือถือผ่าน WebUSB ไม่ต้องติดตั้งอะไร)
// ทั้งสองแบบส่ง "driver" ที่คุยกับมือถือจริงเข้ามา:
//   driver.list()                         -> [{ serial, model }]
//   driver.shell(serial, cmd)              -> ข้อความผลลัพธ์
//   driver.screencap(serial)               -> Uint8Array (PNG)
//   driver.push(serial, remotePath, bytes) -> อัปโหลดไฟล์เข้ามือถือ
//   driver.install(serial, bytes, name)    -> ติดตั้ง APK คืนข้อความผลลัพธ์
(function (root) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const b64 = s => (typeof Buffer !== 'undefined' ? Buffer.from(s, 'utf8').toString('base64') : btoa(String.fromCharCode(...new TextEncoder().encode(s))));
  const fromDataUrl = d => { const s = d.split(',')[1]; if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64')); const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

  function createAgent({ server, token, driver, flows, version, log = console.log, liveFrameMs = 150, idleFrameMs = 5000, onUpdate }) {
    const busy = new Set(); const sizes = new Map(); let devices = []; let stopped = false;
    const status = new Map();   // serial -> ข้อความสถานะ (ให้หน้าเว็บสถานีแสดง)
    const setStatus = (serial, text) => { status.set(serial, { text, at: Date.now() }); };

    async function call(path, body) {
      const r = await fetch(`${server}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j;
    }
    const shell = (s, cmd) => driver.shell(s, cmd);
    async function screenSize(serial) {
      if (!sizes.has(serial)) {
        const m = String(await shell(serial, 'wm size')).match(/(\d+)x(\d+)\s*$/m);
        sizes.set(serial, m ? { w: Number(m[1]), h: Number(m[2]) } : { w: 1080, h: 1920 });
      }
      return sizes.get(serial);
    }

    // ---------- กดหน้าจอด้วยข้อความบนปุ่ม (uiautomator) ----------
    async function dumpUi(s) { await shell(s, 'uiautomator dump /sdcard/ui.xml'); return String(await shell(s, 'cat /sdcard/ui.xml')); }
    function findNode(xml, needles) {
      for (const n of xml.match(/<node [^>]+>/g) || []) {
        const text = (n.match(/ text="([^"]*)"/) || [])[1] || '';
        const desc = (n.match(/content-desc="([^"]*)"/) || [])[1] || '';
        const rid = (n.match(/resource-id="([^"]*)"/) || [])[1] || '';
        if (needles.some(k => text === k || desc === k || rid.endsWith(k) || (k.startsWith('~') && (text + desc).includes(k.slice(1))))) {
          const [, x1, y1, x2, y2] = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).map(Number);
          return { x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 };
        }
      }
      return null;
    }
    async function tap(s, needles, { timeout = 15000, optional = false } = {}) {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        const p = findNode(await dumpUi(s), needles);
        if (p) { await shell(s, `input tap ${p.x} ${p.y}`); await sleep(1200); return true; }
        await sleep(1000);
      }
      if (optional) return false;
      throw new Error(`หาปุ่มไม่เจอ: ${needles.join(' / ')}`);
    }
    // พิมพ์ภาษาไทยผ่านแอป ADBKeyboard (https://github.com/senzhk/ADBKeyBoard)
    async function typeText(s, text) {
      await shell(s, 'ime set com.android.adbkeyboard/.AdbIME').catch(() => {});
      await shell(s, `am broadcast -a ADB_INPUT_B64 --es msg ${b64(text)}`);
      await sleep(800);
    }
    const launch = (s, pkg) => shell(s, `monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`);

    // ================= 1) รีโมท =================
    async function runCommand(serial, c) {
      const { w, h } = await screenSize(serial);
      const X = v => Math.round(Math.min(1, Math.max(0, v)) * w), Y = v => Math.round(Math.min(1, Math.max(0, v)) * h);
      switch (c.type) {
        case 'tap': return shell(serial, `input tap ${X(c.x)} ${Y(c.y)}`);
        case 'swipe': return shell(serial, `input swipe ${X(c.x)} ${Y(c.y)} ${X(c.x2)} ${Y(c.y2)} ${Math.round(c.ms || 250)}`);
        case 'key': return shell(serial, `input keyevent ${c.keycode}`);
        case 'text': return typeText(serial, c.text);
        case 'wake': return shell(serial, 'input keyevent KEYCODE_WAKEUP');
        case 'rotate': return shell(serial, `settings put system accelerometer_rotation 0 && settings put system user_rotation ${c.rotation ? 1 : 0}`);
        case 'launch': return launch(serial, c.package.replace(/[^\w.]/g, ''));
        case 'install': return call('/api/agent/log', { serial, text: `ติดตั้ง ${c.name}: ${String(await driver.install(serial, fromDataUrl(c.apk), c.name)).trim()}` });
        case 'shell': {
          const out = await shell(serial, c.command).catch(e => `ERROR: ${e.message}`);
          return call('/api/agent/log', { serial, text: `$ ${c.command}\n${out}` });
        }
      }
    }
    async function liveLoop() {
      const lastShot = new Map();
      let anyLive = false;
      while (!stopped) {
        const serials = devices.map(d => d.serial);
        try {
          const st = serials.length ? await call('/api/agent/sync', { serials }) : {};
          anyLive = serials.some(x => st[x]?.live);
          await Promise.all(serials.map(async serial => {
            const s = st[serial] || {};
            for (const c of s.commands || []) await runCommand(serial, c).catch(e => call('/api/agent/log', { serial, text: `คำสั่ง ${c.type} ไม่สำเร็จ: ${e.message}` }).catch(() => {}));
            if (Date.now() - (lastShot.get(serial) || 0) < (s.live ? liveFrameMs : idleFrameMs)) return;
            lastShot.set(serial, Date.now());
            const png = await driver.screencap(serial).catch(() => null);
            if (!png) return;
            const { w, h } = await screenSize(serial);
            await fetch(`${server}/api/agent/frame?serial=${encodeURIComponent(serial)}&w=${w}&h=${h}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/png' }, body: png }).catch(() => {});
          }));
        } catch (e) { log(`live: ${e.message}`); await sleep(2000); }
        await sleep(anyLive ? liveFrameMs : 400);
      }
    }

    // ================= 2) เครื่องมือ =================
    async function switchAccount(serial, f, handle) {
      if (!handle || !f.switchAccount) return;
      for (const st of f.switchAccount) await tap(serial, st.map(x => x.replace('{handle}', handle.replace('@', ''))), { optional: true });
    }
    async function autoPost(serial, task) {
      const f = flows[task.platform];
      const r = await fetch(task.video.downloadUrl); if (!r.ok) throw new Error('ดาวน์โหลดวิดีโอไม่ได้');
      const remote = `/sdcard/DCIM/FarmHub/${task.itemId}.mp4`;
      await shell(serial, 'mkdir -p /sdcard/DCIM/FarmHub');
      await driver.push(serial, remote, new Uint8Array(await r.arrayBuffer()));
      await shell(serial, `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${remote}`);
      const c = task.caption || {};
      const caption = task.platform === 'youtube' ? (c.title || '') : task.platform === 'facebook' ? (c.text || '') : `${c.caption || ''} ${(c.hashtags || []).join(' ')}`.trim();
      await launch(serial, f.package); await sleep(5000);
      await switchAccount(serial, f, task.channel.handle);
      for (const step of f.upload) {
        if (step.type === 'caption') { await tap(serial, step.find); await typeText(serial, caption); continue; }
        if (step.type === 'affiliate') { if (!task.channel.affiliate) continue; for (const st of step.steps) await tap(serial, st, { optional: true }); continue; }
        if (step.type === 'aiLabel') { if (!task.video.aiGenerated) continue; for (const st of step.steps) await tap(serial, st, { optional: true }); continue; }
        await tap(serial, step.find, { optional: !!step.optional, timeout: step.timeout || 15000 });
      }
      await shell(serial, `rm ${remote}`);
      return { posted: true, device: serial };
    }
    async function warmup(serial, task) {     // อุ่นบัญชี: เลื่อนดูฟีดแบบคนจริง
      const f = flows[task.platform];
      await launch(serial, f.package); await sleep(6000);
      await switchAccount(serial, f, task.channel.handle);
      const { w, h } = await screenSize(serial);
      const end = Date.now() + task.params.minutes * 60000; let n = 0;
      while (Date.now() < end) {
        await sleep(rand(5000, 25000));
        await shell(serial, `input swipe ${Math.round(w / 2 + rand(-60, 60))} ${Math.round(h * 0.78)} ${Math.round(w / 2 + rand(-60, 60))} ${Math.round(h * 0.22)} ${Math.round(rand(180, 400))}`);
        n++;
      }
      await shell(serial, 'input keyevent KEYCODE_HOME');
      return { watched: n };
    }
    async function checkLogin({ channelId, handle, serial, platform = 'tiktok' }) {
      busy.add(serial); setStatus(serial, `เช็กล็อกอิน ${handle}`);
      try {
        const f = flows[platform], h = (handle || '').replace('@', '');
        await launch(serial, f.package); await sleep(5000);
        await tap(serial, f.profile || f.switchAccount[0], { optional: true });
        let found = !!findNode(await dumpUi(serial), [`~${h}`]);
        if (!found && f.switchAccount && await tap(serial, f.switchAccount[1], { optional: true, timeout: 5000 })) {
          found = !!findNode(await dumpUi(serial), [`~${h}`]);
          await shell(serial, 'input keyevent KEYCODE_BACK');
        }
        await call('/api/agent/check-result', found ? { channelId, ok: true } : { channelId, ok: false, error: `ไม่พบบัญชี @${h} ในแอปของมือถือนี้` });
      } catch (e) {
        await call('/api/agent/check-result', { channelId, ok: false, status: 'unknown', error: `เช็กไม่สำเร็จ: ${e.message}` }).catch(() => {});
      } finally { busy.delete(serial); setStatus(serial, 'ว่าง'); }
    }
    const TOOLS = { warmup };   // เพิ่มเครื่องมือใหม่ที่นี่ (ชื่อตรงกับ src/tools.js) — auto_post_* ใช้ autoPost
    async function work(serial) {
      busy.add(serial);
      try {
        const { task } = await call('/api/agent/claim', { serial });
        if (!task) return;
        setStatus(serial, `${task.tool} · ${task.channel.name}`);
        log(`[${serial}] ${task.tool} ${task.platform} ช่อง ${task.channel.name}`);
        const fn = TOOLS[task.tool] || (task.tool.startsWith('auto_post') ? autoPost : null);
        try {
          if (!fn) throw new Error(`agent v${version} ยังไม่รองรับเครื่องมือ ${task.tool}`);
          await call('/api/agent/report', { itemId: task.itemId, ok: true, result: await fn(serial, task) });
        } catch (e) { log(`[${serial}] ${e.message}`); await call('/api/agent/report', { itemId: task.itemId, ok: false, error: e.message }); }
      } finally { busy.delete(serial); setStatus(serial, 'ว่าง'); }
    }

    // ================= ลูปหลัก =================
    async function heartbeat() {
      devices = await driver.list();
      const r = await call('/api/agent/heartbeat', { devices, agent_version: version });
      if (r.update && onUpdate && !busy.size) await onUpdate(r.latestAgentVersion);
      for (const c of r.checks || []) if (!busy.has(c.serial)) checkLogin(c).catch(e => log(e.message));
    }
    async function start() {
      log(`FarmHub agent v${version} -> ${server}`);
      liveLoop();
      while (!stopped) {
        try {
          await heartbeat();
          for (const d of devices) if (!busy.has(d.serial)) work(d.serial).catch(e => log(e.message));
        } catch (e) { log(`heartbeat: ${e.message}`); }
        await sleep(5000);
      }
    }
    return { start, stop: () => { stopped = true; }, status, busy, get devices() { return devices; } };
  }

  const api = { createAgent };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FarmAgentCore = api;
})(typeof self !== 'undefined' ? self : this);
