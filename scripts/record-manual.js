// อัดวิดีโอคู่มือใหม่จากเดโม (ให้วิดีโอตรงกับเวอร์ชันล่าสุดเสมอ)
// ใช้: npm run build:demo && (cd demo/dist && python3 -m http.server 4000) แล้ว
//      node scripts/record-manual.js start station remote tools jobs schedules channels ai billing admin
// ต้องมี Chrome + ffmpeg + npm i puppeteer-core
const p=require(process.env.PUPPETEER || 'puppeteer-core');const fs=require('fs');const {execFileSync}=require('child_process');
const ids=process.argv.slice(2);
(async()=>{const b=await p.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome',args:['--no-sandbox','--font-render-hinting=none']});const pg=await b.newPage();
pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:1280,height:720,deviceScaleFactor:1});
await pg.goto(process.env.DEMO_URL || 'http://localhost:4000/');await pg.waitForSelector('#loginForm button');await pg.click('#loginForm button');await new Promise(r=>setTimeout(r,1500));
const out=require('path').join(__dirname,'..','public','manual');
for(const id of ids){
  const user=id==='admin'?'admin':'demo';
  await pg.evaluate(async u=>{await fetch('/api/login',{method:'POST',body:JSON.stringify({username:u,password:u+'1234'})});await boot();},user);
  await pg.evaluate(id=>{location.hash='#manual?s='+id},id);await new Promise(r=>setTimeout(r,1200));
  const dir=`/tmp/frames/${id}`;fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
  await pg.evaluate(id=>{window.__done=false;tour(MANUAL.find(m=>m.id===id),true).then(()=>window.__done=true)},id);
  const ts=[];let i=0;const t0=Date.now();
  while(!(await pg.evaluate(()=>window.__done))&&Date.now()-t0<90000){await pg.screenshot({path:`${dir}/${String(i).padStart(5,'0')}.jpg`,type:'jpeg',quality:80});ts.push(Date.now());i++;}
  // concat with real durations
  let list='';for(let k=0;k<i;k++){const d=((k<i-1?ts[k+1]:ts[k]+500)-ts[k])/1000;list+=`file '${dir}/${String(k).padStart(5,'0')}.jpg'\nduration ${d.toFixed(3)}\n`;}
  list+=`file '${dir}/${String(i-1).padStart(5,'0')}.jpg'\n`;fs.writeFileSync(`${dir}/list.txt`,list);
  execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',`${dir}/list.txt`,'-vf','fps=12,format=yuv420p','-c:v','libx264','-crf','30','-preset','veryfast','-movflags','+faststart',`${out}/${id}.mp4`]);
  console.log(id,i,'frames',((ts[i-1]-ts[0])/1000).toFixed(1)+'s',(fs.statSync(`${out}/${id}.mp4`).size/1024).toFixed(0)+'KB');
}
await b.close();})();
