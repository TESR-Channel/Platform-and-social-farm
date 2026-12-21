// แยกวิธีทำงานของแต่ละแพลตฟอร์มไว้ที่เดียว
// - YouTube / Facebook / Instagram  -> ใช้ API ทางการ (ไม่ต้องใช้มือถือ)
// - TikTok                          -> ใช้มือถือ Android ผ่าน agent (ADB) เพราะต้องผูกเบอร์ + ปักตะกร้าต้องกดในแอป
const GRAPH = 'https://graph.facebook.com/v21.0';

const PLATFORMS = {
  youtube: {
    label: 'YouTube', method: 'api', avgSeconds: 25,
    steps: [
      'เชื่อมบัญชี Google ของช่องด้วย OAuth (สิทธิ์ youtube.upload) แล้ววาง access token ในช่อง',
      'ระบบดึงวิดีโอจาก Google Drive แล้วอัปโหลดผ่าน YouTube Data API (resumable upload)',
      'ใส่ชื่อคลิป + คำบรรยายที่มีลิงก์สินค้า/แอฟฟิลิเอต + แท็ก ที่ AI คิดให้',
      'ติดป้าย "เนื้อหาที่สร้างหรือดัดแปลง" (altered/synthetic) ให้อัตโนมัติเมื่อวิดีโอเป็น AI',
    ],
    notes: [
      'โปรเจกต์ Google Cloud ที่ยังไม่ผ่าน audit จะอัปโหลดได้แค่แบบ private ต้องยื่น audit ก่อนจึงจะเป็น public ได้',
      'API มีโควตาต่อวันต่อโปรเจกต์ ถ้าช่องเยอะมากให้แยกหลายโปรเจกต์หรือขอเพิ่มโควตา',
      'YouTube Shopping (ติดสินค้า) ต้องผ่านเงื่อนไขช่องก่อน ช่องเล็กใช้ลิงก์ในคำบรรยายแทน',
    ],
  },
  facebook: {
    label: 'Facebook Page', method: 'api', avgSeconds: 20,
    steps: [
      'เชื่อม Facebook Page ผ่าน Meta App (สิทธิ์ pages_manage_posts, pages_read_engagement) ใช้ Page access token',
      'ระบบส่งลิงก์วิดีโอให้ Graph API โพสต์เป็นวิดีโอ/Reels บนเพจ',
      'ข้อความโพสต์ใส่ลิงก์สินค้าได้เลย',
    ],
    notes: [
      'โพสต์ได้เฉพาะ "เพจ" ไม่ใช่โปรไฟล์ส่วนตัว (โปรไฟล์ส่วนตัวไม่มี API ให้โพสต์)',
      'Meta App ต้องผ่าน App Review ก่อนใช้กับเพจของคนอื่น',
    ],
  },
  instagram: {
    label: 'Instagram', method: 'api', avgSeconds: 45,
    steps: [
      'ต้องเป็นบัญชี IG แบบมืออาชีพ (Business/Creator) ที่ผูกกับเพจ Facebook',
      'ระบบสร้าง Reels container จากลิงก์วิดีโอ รอประมวลผล แล้วกด publish ผ่าน Graph API',
      'แคปชันใส่แฮชแท็ก ส่วนลิงก์สินค้าใส่ในไบโอ/สตอรี่ (แคปชัน IG กดลิงก์ไม่ได้)',
    ],
    notes: [
      'ลิงก์วิดีโอต้องเปิดได้แบบสาธารณะ (ระบบมีลิงก์ media ชั่วคราวให้)',
      'จำกัดประมาณ 50 โพสต์ผ่าน API ต่อบัญชีต่อ 24 ชม.',
    ],
  },
  tiktok: {
    label: 'TikTok', method: 'device', avgSeconds: 90,
    steps: [
      'เสียบมือถือ Android เข้าคอมที่รันโปรแกรม agent (เปิด USB debugging) 1 เครื่องผูกได้หลายช่องแต่ควร 1–3 ช่อง',
      'agent ดาวน์โหลดวิดีโอ ส่งเข้ามือถือ เปิดแอป TikTok กดอัปโหลด วางแคปชัน แล้วกดโพสต์ให้อัตโนมัติ',
      'ถ้าช่องเปิดตะกร้า/แอฟฟิลิเอตแล้ว agent จะกด "เพิ่มลิงก์ > สินค้า" แล้วค้นหารหัสสินค้าให้',
      'เปิดติดป้าย "AI-generated content" ในขั้นตอนโพสต์ให้อัตโนมัติ',
      'ดูหน้าจอมือถือทุกเครื่องได้จากหน้า "มือถือ" บนเว็บ',
    ],
    notes: [
      'ใช้ซิม/เน็ตแยกกันแต่ละเครื่อง และกระจายเวลาโพสต์ เพื่อลดความเสี่ยงโดนแบน',
      'การพิมพ์ภาษาไทยผ่าน ADB ต้องติดตั้งแอป ADBKeyboard ในมือถือ',
      'หน้าตาแอป TikTok เปลี่ยนบ่อย ขั้นตอนกดจึงตั้งค่าเป็นสคริปต์ที่แก้ได้ใน agent',
    ],
  },
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
// token ที่ขึ้นต้นด้วย demo/expired ใช้ในข้อมูลเดโม
const simulated = ch => process.env.SIMULATE === '1' || !ch.access_token || /^(demo|expired)/.test(ch.access_token);

async function simulate(platform, ch) {
  if (ch && /^expired/.test(ch.access_token || '')) throw new Error('โทเคนหมดอายุ กรุณาเชื่อมบัญชีใหม่');
  const base = PLATFORMS[platform].avgSeconds * 1000 * (Number(process.env.SIM_SPEED) || 0.05);
  await sleep(base * (0.6 + Math.random() * 0.8));
  if (Math.random() < 0.03) throw new Error('จำลอง: เครือข่ายขัดข้อง (จะลองใหม่อัตโนมัติ)');
  return { simulated: true, postId: `${platform}_${Date.now().toString(36)}` };
}

async function driveStream(video) {
  const token = process.env.GOOGLE_DRIVE_TOKEN;
  if (!video.drive_file_id) {
    const r = await fetch(video.url); if (!r.ok) throw new Error('ดาวน์โหลดวิดีโอไม่ได้'); return r;
  }
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${video.drive_file_id}?alt=media${token ? '' : `&key=${process.env.GOOGLE_API_KEY}`}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!r.ok) throw new Error('ดาวน์โหลดวิดีโอจาก Drive ไม่ได้');
  return r;
}

async function postYouTube(ch, video, cap) {
  const meta = {
    snippet: { title: cap.title.slice(0, 100), description: cap.description, tags: cap.tags || [], categoryId: '22' },
    status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: !!video.ai_generated },
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch.access_token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw new Error(`YouTube: ${await init.text()}`);
  const uploadUrl = init.headers.get('location');
  const file = await driveStream(video);
  const buf = Buffer.from(await file.arrayBuffer());
  const up = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/*' }, body: buf });
  const j = await up.json();
  if (!up.ok) throw new Error(`YouTube: ${j.error?.message}`);
  return { postId: j.id, url: `https://youtu.be/${j.id}` };
}

async function postFacebook(ch, video, cap, publicUrl) {
  const body = new URLSearchParams({ file_url: publicUrl, description: cap.text, access_token: ch.access_token });
  const r = await fetch(`${GRAPH}/${ch.external_id}/videos`, { method: 'POST', body });
  const j = await r.json();
  if (!r.ok) throw new Error(`Facebook: ${j.error?.message}`);
  return { postId: j.id };
}

async function postInstagram(ch, video, cap, publicUrl) {
  const p = { media_type: 'REELS', video_url: publicUrl, caption: cap.caption, access_token: ch.access_token };
  const c = await (await fetch(`${GRAPH}/${ch.external_id}/media`, { method: 'POST', body: new URLSearchParams(p) })).json();
  if (!c.id) throw new Error(`Instagram: ${c.error?.message}`);
  for (let i = 0; i < 60; i++) {           // รอ IG ประมวลผลวิดีโอ (สูงสุด ~5 นาที)
    await sleep(5000);
    const s = await (await fetch(`${GRAPH}/${c.id}?fields=status_code&access_token=${ch.access_token}`)).json();
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR') throw new Error('Instagram: ประมวลผลวิดีโอไม่สำเร็จ');
  }
  const pub = await (await fetch(`${GRAPH}/${ch.external_id}/media_publish`, {
    method: 'POST', body: new URLSearchParams({ creation_id: c.id, access_token: ch.access_token }) })).json();
  if (!pub.id) throw new Error(`Instagram: ${pub.error?.message}`);
  return { postId: pub.id };
}

// เรียกโดย worker สำหรับช่องที่ใช้ API
async function postViaApi(ch, video, captions, publicUrl) {
  if (simulated(ch)) return simulate(ch.platform, ch);
  if (ch.platform === 'youtube') return postYouTube(ch, video, captions.youtube);
  if (ch.platform === 'facebook') return postFacebook(ch, video, captions.facebook, publicUrl);
  if (ch.platform === 'instagram') return postInstagram(ch, video, captions.instagram, publicUrl);
  throw new Error(`แพลตฟอร์ม ${ch.platform} ต้องโพสต์ผ่านมือถือ`);
}

module.exports = { PLATFORMS, postViaApi, simulate };
