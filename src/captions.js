// AI คิดแคปชันแยกตามแพลตฟอร์ม
// - มี ANTHROPIC_API_KEY -> ใช้ Claude คิดให้ (หลายเวอร์ชัน เพื่อไม่ให้ทุกช่องโพสต์ข้อความซ้ำกันเป๊ะ ซึ่งเสี่ยงโดนมองว่าเป็นสแปม)
// - ไม่มี key -> ใช้เทมเพลตสำรองในตัว
const MODEL = process.env.CAPTION_MODEL || 'claude-sonnet-5-5';

const PROMPT = (video, variants) => `คุณคือนักเขียนคอนเทนต์โซเชียลภาษาไทยมืออาชีพ
เขียนแคปชันสำหรับวิดีโอสั้นนี้ แยกตามแพลตฟอร์ม จำนวน ${variants} เวอร์ชันที่สำนวนต่างกัน

ชื่อวิดีโอ: ${video.title}
รายละเอียด/สินค้า: ${video.description || '-'}
ลิงก์สินค้า (แอฟฟิลิเอต): ${video.product_url || '-'}

กติกา:
- tiktok: แคปชันสั้น ดึงดูด ไม่เกิน 150 ตัวอักษร + แฮชแท็ก 3-5 อัน (ห้ามใส่ลิงก์ เพราะกดไม่ได้ ให้ชวนกดตะกร้าแทน)
- youtube: title ไม่เกิน 90 ตัวอักษร, description มีลิงก์สินค้าบรรทัดแรก + คำอธิบาย + #Shorts, tags 5-10 คำ
- facebook: text ข้อความโพสต์ 2-4 บรรทัด ใส่ลิงก์สินค้าได้
- instagram: caption 2-4 บรรทัด + แฮชแท็ก 5-10 อัน บอกให้ดูลิงก์ที่ไบโอ
ตอบเป็น JSON array เท่านั้น ยาว ${variants} ตัว แต่ละตัวรูปแบบ:
{"tiktok":{"caption":"","hashtags":[]},"youtube":{"title":"","description":"","tags":[]},"facebook":{"text":""},"instagram":{"caption":""}}`;

async function generateWithClaude(video, variants) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 4000, messages: [{ role: 'user', content: PROMPT(video, variants) }] }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'AI error');
  const text = j.content.map(c => c.text || '').join('');
  const json = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);
  return JSON.parse(json);
}

const pick = a => a[Math.floor(Math.random() * a.length)];
function generateTemplate(video, variants) {
  const hooks = ['ของมันต้องมี!', 'ใครยังไม่มี ต้องดู', 'ตัวนี้ดีจริง บอกต่อ', 'ห้ามพลาด!', 'รีวิวจริง ใช้จริง'];
  const ctas = ['กดตะกร้าเลย 🛒', 'จิ้มตะกร้าด้านล่างได้เลย', 'สนใจกดตะกร้าเลยนะ', 'ของมีจำนวนจำกัด กดตะกร้าเลย'];
  const tags = ['#รีวิว', '#ของดีบอกต่อ', '#tiktokป้ายยา', '#fyp', '#ช้อปปิ้ง', '#โปรดี'];
  const link = video.product_url || '';
  return Array.from({ length: variants }, () => {
    const h = pick(hooks), cta = pick(ctas);
    const ht = [...tags].sort(() => Math.random() - 0.5).slice(0, 4);
    return {
      tiktok: { caption: `${h} ${video.title} ${cta}`, hashtags: ht },
      youtube: { title: `${video.title} | ${h}`.slice(0, 90), description: `🛒 สั่งซื้อ: ${link}\n\n${video.description || video.title}\n\n#Shorts ${ht.join(' ')}`, tags: ['รีวิว', video.title] },
      facebook: { text: `${h}\n${video.title}\n${video.description || ''}\n👉 ${link}` },
      instagram: { caption: `${h} ${video.title}\nลิงก์สินค้าอยู่ที่ไบโอนะ ✨\n${ht.join(' ')}` },
    };
  });
}

async function generateCaptions(video, variants = 5) {
  if (process.env.ANTHROPIC_API_KEY) {
    try { return { source: 'claude', variants: await generateWithClaude(video, variants) }; }
    catch (e) { console.error('AI caption failed, fallback to template:', e.message); }
  }
  return { source: 'template', variants: generateTemplate(video, variants) };
}

module.exports = { generateCaptions };
