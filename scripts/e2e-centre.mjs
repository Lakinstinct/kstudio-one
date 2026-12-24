// Sheet is centred, margins symmetric and >= default, defaults per paper, photo lab preset. Run from apps/web.
import puppeteer from 'puppeteer-core';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const FX = path.join(import.meta.dirname, 'fixtures', 'p2.jpg');
const DL = '/tmp/centre-dl'; fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const srv = spawn('npx', ['vite', 'preview', '--port', '4183', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 2500));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const px = (mm) => Math.round((mm / 25.4) * 300);
let pass = 0, total = 0;
const cases = [['4x6', false], ['5x7', false], ['a5', false], ['a4', false], ['a3', false], ['4x6', true]];
for (const [key, lab] of cases) {
  const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: 1280, height: 900 });
  await p.exposeFunction('__save', (name, b64) => fs.writeFileSync(path.join(DL, name), Buffer.from(b64, 'base64')));
  await p.evaluateOnNewDocument((k) => { localStorage.setItem('kstudio-pro.settings.v1', JSON.stringify({ passportPaper: k, passportAutoCrop: false, passportAutoAlign: false, passportAutoColour: false, rememberRecent: false })); const oc = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.href.startsWith('blob:') && this.download) { const n = this.download; fetch(this.href).then((r) => r.blob()).then((bl) => { const fr = new FileReader(); fr.onload = () => window.__save(n, String(fr.result).split(',')[1]); fr.readAsDataURL(bl); }); return; } return oc.call(this); }; }, key);
  await p.goto('http://localhost:4183/#/passport'); await p.reload({ waitUntil: 'networkidle0' });
  await (await p.$('input[data-testid=file-input]')).uploadFile(FX); await sleep(800);
  const click = (re) => p.evaluate((s) => { const el = [...document.querySelectorAll('button')].find((x) => new RegExp(s, 'i').test(x.textContent) && !x.disabled); el?.click(); }, re);
  await click('Print layout'); await sleep(500);
  if (lab) { await click('Photo lab'); await sleep(500); }
  const info = await p.evaluate(() => document.querySelector('[data-testid=layout-info]')?.textContent);
  if (['4x6', 'a4'].includes(key) && !lab) await p.screenshot({ path: `/downloads/step5-${key}-centred.png` });
  if (lab) await p.screenshot({ path: `/downloads/step5-4x6-lab.png` });
  await click('^\\s*6\\s*Download'); await sleep(300); await click('Download print sheet'); await sleep(3500);
  const f = fs.readdirSync(DL)[0]; const file = path.join(DL, f);
  const dims = execSync(`identify -format "%wx%h" "${file}"`).toString();
  const trim = execSync(`convert "${file}" -fuzz 3% -trim -format "%wx%h%X%Y" info:`).toString().trim(); // e.g. 1400x900+60+50
  const m = trim.match(/^(\d+)x(\d+)\+(\d+)\+(\d+)$/); const [W, H] = dims.split('x').map(Number);
  const [gw, gh, gx, gy] = m.slice(1).map(Number); const right = W - gx - gw, bottom = H - gy - gh;
  const minMm = lab ? 0 : key === 'a3' ? 6 : 5;
  const symX = Math.abs(gx - right) <= 2, symY = Math.abs(gy - bottom) <= 2;
  const minOk = lab ? true : Math.min(gx, right, gy, bottom) >= px(minMm) - 2;
  const ok = symX && symY && minOk;
  total++; if (ok) pass++;
  const mm = (v) => (v / 300 * 25.4).toFixed(1);
  console.log(ok ? 'PASS' : 'FAIL', key + (lab ? ' lab' : ''), `sheet ${dims}`, `margins L${mm(gx)} R${mm(right)} T${mm(gy)} B${mm(bottom)} mm`, '|', info);
  await ctx.close(); fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL);
}
console.log(pass + '/' + total);
await b.close(); srv.kill(); process.exit(0);
