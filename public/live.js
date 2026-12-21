// จอสดแบบวิดีโอ (Live Screen) — สตรีมหน้าจอมือถือเป็นวิดีโอ H.264 ด้วย scrcpy ผ่านสาย USB ที่เสียบกับคอมเครื่องนี้
// ลื่นระดับ 30–60 fps และแตะ/ปัด/พิมพ์ส่งตรงถึงมือถือทันที (ไม่ต้องวิ่งผ่านเซิร์ฟเวอร์)
// ใช้ได้เมื่อ: มือถือต่ออยู่กับ "สถานีมือถือ" ในหน้าต่างนี้ (โปรแกรม FarmHub หรือ Chrome/Edge) + เบราว์เซอร์มี WebCodecs
// ถ้าใช้ไม่ได้ หน้ารีโมทจะถอยกลับไปใช้ภาพนิ่งแบบเดิมอัตโนมัติ
// โมดูลนี้แยกออกมาให้ใช้ซ้ำได้ (เช่น รีโมทหุ่นยนต์ที่มี Android ข้างใน): FarmLive.start(adb, host, opts) คืน session ที่สั่งงานได้
// scrcpy-server (Apache-2.0, Genymobile) อยู่ที่ public/vendor/scrcpy-server — เวอร์ชันต้องตรงกับไลบรารีใน webadb.js
(function () {
  const SERVER_URL = '/vendor/scrcpy-server';
  const KEYS = { back: 'AndroidBack', home: 'AndroidHome', recents: 'AndroidAppSwitch', power: 'Power', volup: 'VolumeUp', voldown: 'VolumeDown', enter: 'Enter', del: 'Backspace' };
  const pushed = new WeakSet();   // adb ที่ส่ง scrcpy-server ไปแล้วในรอบนี้
  const sessions = new Map();     // serial -> session ที่กำลังเปิดอยู่ (เปิดได้ทีละ 1 ต่อเครื่อง)

  function localPhone(d) {
    const S = window.STATION;
    return d && d.serial && S && S.W && S.phones && S.phones.get(d.serial);
  }
  function supported(W) {
    return !!(W && W.WebCodecsVideoDecoder && W.WebCodecsVideoDecoder.isSupported);
  }

  async function pushServer(W, adb) {
    if (pushed.has(adb)) return;
    const res = await fetch(SERVER_URL);
    if (!res.ok) throw new Error('โหลด scrcpy-server ไม่ได้');
    await W.AdbScrcpyClient.pushServer(adb, res.body, W.DefaultServerPath);
    pushed.add(adb);
  }

  /**
   * เริ่มจอสดบนมือถือ 1 เครื่อง แล้ววาดลงใน host (element)
   * opts: { maxSize, bitRate, maxFps, onSize({width,height}), onStats({fps}), onEnd(err) }
   */
  async function start(W, adb, host, opts = {}) {
    await pushServer(W, adb);
    const options = new W.AdbScrcpyOptionsLatest({
      audio: false, control: true, video: true,
      videoCodec: 'h264', maxSize: opts.maxSize ?? 1280, videoBitRate: opts.bitRate ?? 6000000, maxFps: opts.maxFps ?? 60,
      stayAwake: true, powerOffOnClose: false, clipboardAutosync: true,  // ต้องเปิดไว้ถึงจะวางข้อความภาษาไทยได้ cleanup: true, sendDeviceMeta: true,
    });
    const client = await W.AdbScrcpyClient.start(adb, W.DefaultServerPath, options);
    client.clipboard?.pipeTo(new WritableStream()).catch(() => {});   // อ่านทิ้ง ไม่งั้นท่อข้อความจากมือถือจะตัน
    const video = await client.videoStream;
    if (!video) { await client.close(); throw new Error('มือถือไม่ส่งวิดีโอ'); }
    const renderer = W.WebGLVideoFrameRenderer.isSupported ? new W.WebGLVideoFrameRenderer() : new W.BitmapVideoFrameRenderer();
    const decoder = new W.WebCodecsVideoDecoder({ codec: video.metadata.codec, renderer });
    const canvas = renderer.canvas;
    canvas.className = 'live-canvas'; canvas.tabIndex = 0;
    host.appendChild(canvas);
    let size = { width: video.metadata.width || 0, height: video.metadata.height || 0 };
    decoder.sizeChanged(s => { size = s; opts.onSize?.(s); });
    let ended = false;
    const end = err => { if (ended) return; ended = true; clearInterval(statT); decoder.dispose(); canvas.remove(); opts.onEnd?.(err); };
    video.stream.pipeTo(decoder.writable).then(() => end(), e => end(e));
    client.exited.then(() => end(), () => end());

    let lastFrames = 0, lastT = performance.now();
    const statT = setInterval(() => {
      const now = performance.now(), f = decoder.framesRendered;
      opts.onStats?.({ fps: (f - lastFrames) * 1000 / (now - lastT), skipped: decoder.framesSkipped });
      lastFrames = f; lastT = now;
    }, 1000);

    const ctl = client.controller;
    const { AndroidMotionEventAction: A, AndroidKeyEventAction: K, AndroidKeyCode: KC, ScrcpyPointerId } = W;
    const point = e => {
      const r = canvas.getBoundingClientRect();
      const w = size.width || decoder.width, h = size.height || decoder.height;
      const x = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), y = Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1);
      return { pointerX: Math.round(x * w), pointerY: Math.round(y * h), videoWidth: w, videoHeight: h };
    };
    const touch = (action, e) => ctl.injectTouch({
      action, pointerId: ScrcpyPointerId.Finger, ...point(e),
      pressure: action === A.Up ? 0 : 1, actionButton: 0, buttons: 0,
    }).catch(() => {});

    // เมาส์/นิ้ว -> แตะ/ลาก ส่งต่อเนื่องแบบเรียลไทม์ (ลากช้า ๆ ได้ กดค้างได้)
    let down = false, pending = null, raf = 0;
    canvas.addEventListener('pointerdown', e => { e.preventDefault(); canvas.focus(); try { canvas.setPointerCapture(e.pointerId); } catch { /* ไม่เป็นไร */ } down = true; touch(A.Down, e); });
    canvas.addEventListener('pointermove', e => {
      if (!down) return; pending = e;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending && down) touch(A.Move, pending); pending = null; });
    });
    const up = e => { if (!down) return; down = false; pending = null; touch(A.Up, e); };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', e => { e.preventDefault(); key('back'); });   // คลิกขวา = ย้อนกลับ
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const c = v => Math.max(-1, Math.min(1, v));
      ctl.injectScroll({ ...point(e), scrollX: c(-e.deltaX / 100), scrollY: c(-e.deltaY / 100), buttons: 0 }).catch(() => {});
    }, { passive: false });
    // พิมพ์จากคีย์บอร์ดคอมได้เลยเมื่อคลิกที่จอ (ภาษาอังกฤษ/ตัวเลข) — ภาษาไทยใช้ช่อง "พิมพ์ข้อความ"
    canvas.addEventListener('keydown', e => {
      const map = { Backspace: 'del', Enter: 'enter', Escape: 'back' };
      if (map[e.key]) { e.preventDefault(); key(map[e.key]); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); text(e.key); }
    });

    async function key(name) {
      if (name === 'back') { await ctl.backOrScreenOn(K.Down); return ctl.backOrScreenOn(K.Up); }
      const code = KC[KEYS[name]]; if (code === undefined) throw new Error(`ไม่รู้จักปุ่ม ${name}`);
      await ctl.injectKeyCode({ action: K.Down, keyCode: code, repeat: 0, metaState: 0 });
      return ctl.injectKeyCode({ action: K.Up, keyCode: code, repeat: 0, metaState: 0 });
    }
    // ข้อความอังกฤษส่งเป็นตัวอักษรตรง ๆ, ภาษาไทย/อีโมจิส่งผ่านคลิปบอร์ดแล้ววาง (scrcpy พิมพ์ได้เฉพาะ ASCII)
    function text(t) {
      if (/^[\x20-\x7e]*$/.test(t)) return ctl.injectText(t);
      return ctl.setClipboard({ sequence: 0n, paste: true, content: t });
    }
    function launch(pkg) { return ctl.startApp(pkg); }
    async function close() { end(); await client.close().catch(() => {}); }
    return { canvas, key, text, launch, close, get size() { return size; }, client, decoder };
  }

  window.FarmLive = {
    /** มือถือเครื่องนี้ต่อ USB อยู่ในหน้าต่างนี้ และเบราว์เซอร์ถอดรหัสวิดีโอได้ไหม */
    available(d) { const p = localPhone(d); return !!p && supported(window.STATION.W); },
    /** เปิดจอสดให้อุปกรณ์ d (จาก /api/devices) ลงใน host */
    async open(d, host, opts = {}) {
      const p = localPhone(d); if (!p) throw new Error('มือถือไม่ได้ต่อกับคอมเครื่องนี้');
      await sessions.get(d.serial)?.close();
      let s = null;
      s = await start(window.STATION.W, p.adb, host, { ...opts, onEnd: err => { if (sessions.get(d.serial) === s) sessions.delete(d.serial); opts.onEnd?.(err); } });
      sessions.set(d.serial, s);
      return s;
    },
    start, // ใช้ตรงกับ adb ตัวไหนก็ได้ (เช่น งานหุ่นยนต์)
    sessions,
  };
})();
