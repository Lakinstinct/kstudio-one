import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const srv = spawn('npx',['vite','preview','--port','4173','--strictPort'],{cwd:'/home/sandbox/work/kstudio-pro/apps/web'});
await new Promise(r=>setTimeout(r,3000));
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:true});
const p = await b.newPage(); await p.setViewport({width:1280,height:860});
const logs=[]; p.on('console',m=>logs.push(m.type()+': '+m.text())); p.on('pageerror',e=>logs.push('PAGEERR '+e.message));
await p.goto('http://localhost:4173/#/bg',{waitUntil:'networkidle0'});
const inp = await p.$('input[type=file]'); await inp.uploadFile('/tmp/p2.jpg');
await new Promise(r=>setTimeout(r,800));
await p.screenshot({path:'/tmp/s1.png'});
const btn = (await p.$$('button')); let clicked=false;
for (const x of btn){ const t=await x.evaluate(e=>e.textContent); if(/^\s*Remove/i.test(t)){await x.click();clicked=true;break;} }
console.log('clicked',clicked);
await p.waitForFunction(()=>/Download image/i.test(document.body.innerText),{timeout:90000}).catch(e=>console.log('timeout waiting'));
await p.screenshot({path:'/tmp/s2.png'});
// check alpha of result
await p.evaluate(()=>{ for (const x of document.querySelectorAll('button')) if(/Download image/i.test(x.textContent)){x.click();break;} });
await new Promise(r=>setTimeout(r,1500));
await p.goto('http://localhost:4173/#/recent'); await new Promise(r=>setTimeout(r,1000));
const st = await p.evaluate(async()=>{ const db=await new Promise(r=>{const q=indexedDB.open('kstudio-pro',1);q.onsuccess=()=>r(q.result)}); const all=await new Promise(r=>{const q=db.transaction('recent').objectStore('recent').getAll();q.onsuccess=()=>r(q.result)}); const bl=all[0].blob; const bm=await createImageBitmap(bl); const c=new OffscreenCanvas(bm.width,bm.height).getContext('2d'); c.drawImage(bm,0,0); const d=c.getImageData(0,0,bm.width,bm.height).data; let t=0,o=0,m=0; for(let i=3;i<d.length;i+=4){const a=d[i]; if(a<10)t++; else if(a>245)o++; else m++;} return {type:bl.type,w:bm.width,h:bm.height,transparent:t,opaque:o,partial:m}; });
console.log('STATS',JSON.stringify(st));
console.log('recent:', (await p.evaluate(()=>document.body.innerText)).slice(0,300).replace(/\n/g,' | '));
await p.screenshot({path:'/tmp/s3.png'});
console.log(logs.join('\n'));
await b.close(); srv.kill();
