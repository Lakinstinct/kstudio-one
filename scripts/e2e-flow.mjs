// Full Passport flow on a real portrait: upload, auto crop/align/colour, BG removal (default model), print layout, downloads. Run from apps/web.
import puppeteer from 'puppeteer-core';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const FX = (n) => path.join(import.meta.dirname, 'fixtures', n);
const OUT = '/tmp/flow-shots'; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const photo = process.argv[2] || 'dcp.jpg';
const srv = spawn('npx', ['vite', 'preview', '--port', '4177', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 3000));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
await p.exposeFunction('__save', (name, b64) => fs.writeFileSync(path.join(OUT, name), Buffer.from(b64, 'base64')));
await p.evaluateOnNewDocument(() => {
  const orig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && this.href.startsWith('blob:')) { const name = this.download; fetch(this.href).then((r) => r.blob()).then((bl) => { const fr = new FileReader(); fr.onload = () => window.__save(name, String(fr.result).split(',')[1]); fr.readAsDataURL(bl); }); return; }
    return orig.call(this);
  };
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = async (re) => { const ok = await p.evaluate((src) => { const r = new RegExp(src, 'i'); const el = [...document.querySelectorAll('button')].find((x) => r.test(x.textContent) && !x.disabled); if (el) el.click(); return !!el; }, re); if (!ok) throw new Error('no button ' + re); await sleep(500); };
const log = (m) => console.log(Math.round((Date.now() - T0) / 1000) + 's', m); const T0 = Date.now();
const stage = (n) => log(n) || p.$('canvas[data-testid=stage]').then((c) => c.screenshot({ path: `${OUT}/${n}.png` }));
await p.goto('http://localhost:4177/#/passport'); await p.reload({ waitUntil: 'networkidle0' });
await (await p.$('input[data-testid=file-input]')).uploadFile(FX(photo)); await sleep(1500);
await stage('1-upload');
//SKIP
await click('Crop & colour'); await sleep(2500); await stage('3-crop-auto');
await click('Background'); await click('Remove background and frame');
for (let t = 0; t < 100; t++) { await sleep(1000); if (await p.evaluate(() => [...document.querySelectorAll('button')].some((x) => /Redo background/.test(x.textContent)))) break; }
await sleep(800); await stage('4-bg-removed'); await p.screenshot({ path: `${OUT}/4-page.png` });
await click('Print layout'); await sleep(800); await stage('5-sheet'); await p.screenshot({ path: `${OUT}/5-page.png` });
await click('^\\s*6\\s*Download'); await sleep(500); await p.screenshot({ path: `${OUT}/6-page.png` });
console.log(await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.textContent.trim()).filter(Boolean).join(' | ')));
await b.close(); srv.kill();
