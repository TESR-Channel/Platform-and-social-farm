// "เครื่องมือ" = ประเภทงานที่สั่งให้ระบบทำได้ เลือกแล้วกดรันทันทีหรือตั้งเวลา
// เพิ่มเครื่องมือใหม่ได้ที่นี่ + เขียนขั้นตอนใน agent (ถ้าทำผ่านมือถือ)
const ALL = ['tiktok', 'youtube', 'facebook', 'instagram'];

const TOOLS = {
  auto_post_tiktok:    { label: 'Auto Post TikTok', icon: '🎵', platforms: ['tiktok'], needsVideo: true, captions: true,
    desc: 'โพสต์วิดีโอลง TikTok ทุกช่องที่เลือก ผ่านมือถือ Android พร้อมแคปชัน AI ปักตะกร้า และติดป้าย AI' },
  auto_post_youtube:   { label: 'Auto Post YouTube', icon: '▶️', platforms: ['youtube'], needsVideo: true, captions: true,
    desc: 'อัปโหลด Shorts ลงทุกช่อง YouTube ผ่าน API ทางการ (หรือผ่านมือถือถ้าช่องตั้งไว้แบบมือถือ) ใส่ลิงก์สินค้าในคำบรรยาย' },
  auto_post_facebook:  { label: 'Auto Post Facebook', icon: '📘', platforms: ['facebook'], needsVideo: true, captions: true,
    desc: 'โพสต์วิดีโอ/Reels ลงเพจ Facebook ทุกเพจที่เลือก พร้อมข้อความและลิงก์สินค้า' },
  auto_post_instagram: { label: 'Auto Post Instagram', icon: '📸', platforms: ['instagram'], needsVideo: true, captions: true,
    desc: 'โพสต์ Reels ลง IG ทุกบัญชีที่เลือก พร้อมแคปชันและแฮชแท็ก' },
  auto_post_all:       { label: 'Auto Post ทุกแพลตฟอร์ม', icon: '🚀', platforms: ALL, needsVideo: true, captions: true,
    desc: 'วิดีโอเดียว โพสต์ทุกแพลตฟอร์มพร้อมกัน ระบบแยกวิธีโพสต์และแคปชันให้ตามแพลตฟอร์ม' },
  warmup:              { label: 'อุ่นบัญชี (ดูฟีด)', icon: '🔥', platforms: ALL, deviceOnly: true,
    params: { minutes: { label: 'ดูฟีดกี่นาทีต่อช่อง', default: 10, min: 1, max: 60 } },
    desc: 'ให้มือถือเปิดแอปแล้วเลื่อนดูคลิปแบบคนจริงช่วงเวลาหนึ่ง เหมาะกับบัญชีใหม่ก่อนเริ่มโพสต์ (เฉพาะช่องที่ใช้มือถือ)' },
  check_connection:    { label: 'ตรวจการเชื่อมต่อ', icon: '🩺', platforms: ALL, instant: true,
    desc: 'เช็กว่าทุกช่องยังเชื่อมต่อได้: โทเคนยังใช้ได้ มือถือออนไลน์ และมือถือล็อกอินบัญชีนั้นอยู่' },
};

function estimateSeconds(tool, platform, method, params) {
  if (tool === 'warmup') return (Number(params?.minutes) || 10) * 60;
  const base = { tiktok: 90, youtube: 25, facebook: 20, instagram: 45 }[platform] || 30;
  return method === 'device' ? Math.max(base, 90) : base;
}

module.exports = { TOOLS, ALL, estimateSeconds };
