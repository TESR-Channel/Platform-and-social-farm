// AI คิดแคปชันแยกตามแพลตฟอร์ม
// - ลูกค้าใส่ API key ของตัวเอง (Claude / ChatGPT / Gemini / DeepSeek / อื่นๆ) ในหน้า "ตั้งค่า AI" -> ใช้ค่ายนั้น
// - ไม่ได้ใส่ แต่เซิร์ฟเวอร์มี key กลาง (env) -> ใช้ key กลาง
// - ไม่มีเลย -> ใช้เทมเพลตสำรองในตัว
// คิดหลายเวอร์ชัน เพื่อไม่ให้ทุกช่องโพสต์ข้อความซ้ำกันเป๊ะ ซึ่งเสี่ยงโดนมองว่าเป็นสแปม
const { resolve, chat } = require('./ai');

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

async function generateWithAi(cfg, video, variants) {
  const text = await chat(cfg, PROMPT(video, variants));
  const json = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);
  const arr = JSON.parse(json);
  if (!Array.isArray(arr) || !arr.length) throw new Error('AI ตอบรูปแบบไม่ถูกต้อง');
  return arr;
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

async function generateCaptions(video, variants = 5, userId = null) {
  const cfg = resolve(userId);
  if (cfg) {
    try { return { source: cfg.provider, model: cfg.model, variants: await generateWithAi(cfg, video, variants) }; }
    catch (e) { console.error(`AI caption (${cfg.provider}) failed, fallback to template:`, e.message); return { source: 'template', error: e.message, variants: generateTemplate(video, variants) }; }
  }
  return { source: 'template', variants: generateTemplate(video, variants) };
}

module.exports = { generateCaptions };
