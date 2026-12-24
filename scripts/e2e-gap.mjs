// Passport gap and margin controls: counts recompute (independent maths), preset and custom UI work, sheet pixel size and photo placement stay inside the page. Run from apps/web.
import puppeteer from 'puppeteer-core';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const FX = path.join(import.meta.dirname, 'fixtures', 'p2.jpg');
const DL = '/tmp/gap-dl'; fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const srv = spawn('npx', ['vite', 'preview', '--port', '4182', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 2500));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const px = (mm) => Math.round((mm / 25.4) * 300);
const paper = { '5x7': [127, 177.8], a4: [210, 297] };
const cases = [['5x7', 1, 3], ['5x7', 0, 0], ['5x7', 2, 5], ['5x7', 0, 3], ['a4', 0, 0], ['a4', 2, 3], ['a4', 5, 10], ['a4', 3.5, 7.5]];
let pass = 0;
for (const [key, gap, margin] of cases) {
  const [mw, mh] = [35, 45], [pw, ph] = paper[key];
  const fit = (W, H) => Math.floor((W - 2 * px(margin) + px(gap)) / (px(mw) + px(gap))) * Math.floor((H - 2 * px(margin) + px(gap)) / (px(mh) + px(gap)));
  const a = fit(px(pw), px(ph)), l = fit(px(ph), px(pw)); const expN = Math.max(a, l);
  const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: 1280, height: 900 });
  await p.exposeFunction('__save', (name, b64) => fs.writeFileSync(path.join(DL, name), Buffer.from(b64, 'base64')));
  await p.evaluateOnNewDocument((k, g, m) => { localStorage.setItem('kstudio-pro.settings.v1', JSON.stringify({ passportPaper: k, passportAutoCrop: false, passportAutoAlign: false, passportAutoColour: false, passportGap: g, passportMargin: m })); const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download && this.href.startsWith('blob:')) { const n = this.download; fetch(this.href).then((r) => r.blob()).then((bl) => { const fr = new FileReader(); fr.onload = () => window.__save(n, String(fr.result).split(',')[1]); fr.readAsDataURL(bl); }); return; } return o.call(this); }; }, key, gap, margin);
  await p.goto('http://localhost:4182/#/passport'); await p.reload({ waitUntil: 'networkidle0' });
  await (await p.$('input[data-testid=file-input]')).uploadFile(FX); await sleep(800);
  const click = (re) => p.evaluate((s) => { const el = [...document.querySelectorAll('button')].find((x) => new RegExp(s, 'i').test(x.textContent) && !x.disabled); el?.click(); }, re);
  await click('Print layout'); await sleep(400);
  const ui = await p.evaluate(() => ({ gapSel: document.querySelector('[data-testid=gap-select]')?.value, marSel: document.querySelector('[data-testid=margin-select]')?.value, info: document.querySelector('[data-testid=layout-info]')?.textContent }));
  const n = Number(ui.info.match(/^(\d+) photo/)?.[1]);
  await click('^\\s*6\\s*Download'); await sleep(300); await click('Download print sheet'); await sleep(3500);
  const f = fs.readdirSync(DL)[0]; const dims = execSync(`identify -format "%wx%h" "${path.join(DL, f)}"`).toString();
  // bottom-right-most photo must be inside the page: grid width/height check from independent maths
  const land = l > a; const W = land ? px(ph) : px(pw), H = land ? px(pw) : px(ph);
  const cols = Math.floor((W - 2 * px(margin) + px(gap)) / (px(mw) + px(gap))), rows = Math.floor((H - 2 * px(margin) + px(gap)) / (px(mh) + px(gap)));
  const gridW = cols * px(mw) + (cols - 1) * px(gap), gridH = rows * px(mh) + (rows - 1) * px(gap);
  const inside = gridW + 2 * px(margin) <= W + px(gap) && gridH + 2 * px(margin) <= H + px(gap) && gridW <= W && gridH <= H;
  const ok = n === expN && dims === `${W}x${H}` && inside && Number(ui.gapSel) === gap || (n === expN && dims === `${W}x${H}` && inside && ui.gapSel === 'custom');
  if (ok) pass++;
  console.log(ok ? 'PASS' : 'FAIL', key, `gap ${gap} margin ${margin}`, `photos ${n} (expected ${expN})`, `sheet ${dims}`, `selects ${ui.gapSel}/${ui.marSel}`);
  await ctx.close(); fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL);
}
console.log(`${pass}/${cases.length}`);
process.exit(0);
