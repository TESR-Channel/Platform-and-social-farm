// บอกหน้าเว็บว่ากำลังรันในแอปบนคอม (ใช้ซ่อนคำแนะนำเรื่องเบราว์เซอร์ Chrome/Edge)
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('FARM_APP', { desktop: true, platform: process.platform });
