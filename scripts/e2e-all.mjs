// Headless Chrome end-to-end test of every web module. Run from apps/web after `npm run build:web`:
//   node ../../scripts/e2e-all.mjs
import puppeteer from 'puppeteer-core';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname);
const FX = (n) => path.join(ROOT, 'fixtures', n);
const DL = '/tmp/e2e-dl'; fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const srv = spawn('npx', ['vite', 'preview', '--port', '4174', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 3000));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.exposeFunction('__save', (name, b64) => fs.writeFileSync(path.join(DL, name), Buffer.from(b64, 'base64')));
await p.evaluateOnNewDocument(() => {
  const orig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && this.href.startsWith('blob:')) {
      const name = this.download;
      fetch(this.href).then((r) => r.blob()).then((bl) => { const fr = new FileReader(); fr.onload = () => window.__save(name, String(fr.result).split(',')[1]); fr.readAsDataURL(bl); });
      return;
    }
    return orig.call(this);
  };
});
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok, info }); console.log(ok ? 'PASS' : 'FAIL', name, info); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (route) => { await p.goto(`http://localhost:4174/#/${route}`); await p.reload({ waitUntil: 'networkidle0' }); };
const upload = async (file) => { const i = await p.$('input[data-testid=file-input]'); await i.uploadFile(file); await sleep(900); };
const click = async (re) => { const ok = await p.evaluate((src) => { const r = new RegExp(src, 'i'); const el = [...document.querySelectorAll('button')].find((x) => r.test(x.textContent) && !x.disabled); if (el) el.click(); return !!el; }, re.source); if (!ok) throw new Error('no button ' + re); await sleep(500); };
const seen = new Set();
const newFile = async (pre, ms = 8000) => { for (let t = 0; t < ms; t += 250) { const f = fs.readdirSync(DL).filter((x) => !seen.has(x)); if (f.length) { await sleep(300); seen.add(f[0]); return path.join(DL, f[0]); } await sleep(250); } throw new Error('no download after ' + pre); };
const dims = (f) => execSync(`identify -format "%wx%h" "${f}"`).toString().trim();
const stageNonBlank = () => p.evaluate(() => { const c = document.querySelector('canvas[data-testid=stage]'); if (!c || c.classList.contains('hidden')) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return seen.size; });
const run = async (name, fn) => { try { await fn(); } catch (e) { check(name, false, e.message); } };

await run('watermark', async () => {
  await go('watermark'); await upload(FX('p2.jpg'));
  check('watermark preview drawn', (await stageNonBlank()) > 20);
  await click(/Download PNG/); const f = await newFile('wm');
  const diff = execSync(`compare -metric AE ${FX('p2.jpg')} "${f}" null: 2>&1 || true`).toString();
  check('watermark export 600x600 PNG, pixels differ from original', dims(f) === '600x600' && Number(diff.split(' ')[0]) > 100, `${dims(f)} diff=${diff.trim()}`);
});
await run('watermark HEIC+TIFF', async () => {
  await go('watermark'); await upload(FX('test.heic')); check('HEIC decoded and previewed', (await stageNonBlank()) > 20);
  await go('watermark'); await upload(FX('test.tif')); check('TIFF decoded and previewed', (await stageNonBlank()) > 20);
});
await run('passport', async () => {
  await go('passport');
  const title = () => p.evaluate(() => document.querySelector('[data-testid=step-title]').textContent);
  check('passport starts at step 1 Upload', /1\. Upload/.test(await title()));
  await upload(FX('p2.jpg')); await sleep(500);
  check('upload advances to step 2 Size', /2\. Size/.test(await title()), await title());
  await p.screenshot({ path: '/tmp/ps-2.png' });
  await p.evaluate(() => { const s = document.querySelector('select'); s.value = 'inp'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300); await click(/^Next/); check('step 3 Crop', /3\. Crop/.test(await title()));
  await p.screenshot({ path: '/tmp/ps-3.png' });
  await click(/^Next/); check('step 4 Background', /4\. Background/.test(await title()));
  await click(/Remove background and frame/);
  await p.waitForFunction(() => /Redo background removal/.test(document.body.innerText), { timeout: 60000 }); await sleep(500);
  await p.screenshot({ path: '/tmp/ps-4.png' });
  await click(/^Next/); check('step 5 Print layout', /5\. Print layout/.test(await title()));
  const info = await p.evaluate(() => document.querySelector('[data-testid=layout-info]').textContent);
  check('India 35x45 on 4x6 fits 8 at true size', /^8 photos/.test(info), info);
  await p.screenshot({ path: '/tmp/ps-5.png' });
  await click(/^Next/); check('step 6 Download', /6\. Download/.test(await title()));
  await p.screenshot({ path: '/tmp/ps-6.png' });
  await click(/Download print sheet/); const sheet = await newFile('pps');
  check('4x6 sheet exported landscape 1800x1200', dims(sheet) === '1800x1200', dims(sheet));
  await click(/Download single photo/); const one = await newFile('pp1');
  check('single 35x45 = 413x531', dims(one) === '413x531', dims(one));
});
await run('passport A4 count', async () => {
  await go('passport'); await upload(FX('p2.jpg')); await sleep(400);
  await p.evaluate(() => { const s = document.querySelector('select'); s.value = 'inp'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await click(/^Next/); await click(/^Next/); await click(/^Skip|^Next/);
  await p.evaluate(() => { const s = document.querySelector('select'); s.value = 'a4'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(400);
  const info = await p.evaluate(() => document.querySelector('[data-testid=layout-info]').textContent);
  check('India 35x45 on A4 fits 30-32 (his target)', /^(30|32) photos/.test(info), info);
});
await run('framelab', async () => {
  await go('framelab'); await upload(FX('p2.jpg'));
  await click(/^\s*Strip/); await sleep(300);
  check('framelab preview', (await stageNonBlank()) > 5);
  await click(/Download PNG/); const f = await newFile('fl');
  check('framelab strip 600x1800', dims(f) === '600x1800', dims(f));
  await p.screenshot({ path: '/tmp/e2e-framelab.png' });
});
await run('poster', async () => {
  await go('poster'); await upload(FX('p2.jpg'));
  check('poster preview', (await stageNonBlank()) > 20);
  await click(/Download PNG/); const f = await newFile('po');
  check('poster 1080x1350', dims(f) === '1080x1350', dims(f));
  await p.screenshot({ path: '/tmp/e2e-poster.png' });
});
await run('idstudio', async () => {
  await go('idstudio'); await upload(FX('p2.jpg'));
  await click(/Download front/); const f = await newFile('id');
  check('ID card 1011x638', dims(f) === '1011x638', dims(f));
  await p.screenshot({ path: '/tmp/e2e-id.png' });
});
await run('vectorize', async () => {
  await go('vectorize'); await upload(FX('p2.jpg'));
  await p.waitForFunction(() => document.querySelector('[data-testid=svg-host] svg'), { timeout: 30000 });
  await click(/Download SVG/); const f = await newFile('svg');
  const t = fs.readFileSync(f, 'utf8'); const n = (t.match(/<path /g) || []).length;
  const sz = await p.evaluate(() => { const r = document.querySelector('[data-testid=svg-host] svg').getBoundingClientRect(); return r.width * r.height; });
  check('SVG has colour layers, explicit size, visible in preview', t.startsWith('<svg width="600" height="600"') && n >= 3 && sz > 10000, `${n} paths, ${(t.length / 1024).toFixed(0)} KB`);
  await p.screenshot({ path: '/tmp/e2e-vec.png' });
});
await run('settings persistence', async () => {
  await go('settings');
  await p.evaluate(() => { const s = document.querySelector('select[aria-label="Passport country"]'); s.value = 'ca'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300); await p.reload({ waitUntil: 'networkidle0' });
  const v = await p.evaluate(() => document.querySelector('select[aria-label="Passport country"]').value);
  check('settings survive reload', v === 'ca', v);
  await go('passport'); await upload(FX('p2.jpg')); await sleep(400);
  const sel = await p.evaluate(() => document.querySelector('select').value);
  check('saved default size used by Passport step 2 (Canada)', sel === 'ca', sel);
});
await run('recent', async () => {
  await go('recent'); const t = await p.evaluate(() => document.body.innerText);
  check('Recent Works lists exports from modules', /passport|poster|frame|id-|marked|\.svg/i.test(t) && /Save again/.test(t), t.slice(0, 120).replace(/\n/g, ' | '));
});
await run('media desktop-only', async () => {
  await go('media'); const t = await p.evaluate(() => document.body.innerText); check('Media Downloader shows desktop-only alert', /desktop only/i.test(t));
});
await run('bg HEIC', async () => {
  await go('bg'); const i = await p.$('input[type=file]'); await i.uploadFile(FX('test.heic')); await sleep(800);
  await click(/Remove background|^\s*Remove/); await p.waitForFunction(() => /Download image/.test(document.body.innerText), { timeout: 60000 });
  check('BG removal works on HEIC input', true); await p.screenshot({ path: '/tmp/e2e-bg-heic.png' });
});
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' || '));
const fail = results.filter((r) => !r.ok).length; console.log(`\n${results.length - fail}/${results.length} passed`);
await b.close(); srv.kill(); process.exit(fail ? 1 : 0);
