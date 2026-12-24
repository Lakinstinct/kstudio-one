// Passport auto crop / alignment / colour on a colour face photo (and tilted, dark+warm copies). Run from apps/web.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const FX = (n) => path.join(import.meta.dirname, 'fixtures', n);
const OUT = '/tmp/auto-shots'; fs.mkdirSync(OUT, { recursive: true });
const srv = spawn('npx', ['vite', 'preview', '--port', '4176', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 3000));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = async (re) => { const ok = await p.evaluate((src) => { const r = new RegExp(src, 'i'); const el = [...document.querySelectorAll('button')].find((x) => r.test(x.textContent) && !x.disabled); if (el) el.click(); return !!el; }, re); if (!ok) throw new Error('no button ' + re); await sleep(300); };
const status = () => p.evaluate(() => document.querySelector('[data-testid=auto-status]')?.textContent ?? '');
const setToggle = async (label, on) => { await p.evaluate((l, on) => { const el = [...document.querySelectorAll('[role=switch],input[type=checkbox]')].find((x) => (x.closest('label')?.textContent || x.getAttribute('aria-label') || '').includes(l)); if (el && (el.checked ?? el.getAttribute('aria-checked') === 'true') !== on) el.click(); }, label, on); await sleep(1500); };
for (const f of ['dcp.jpg', 'dcp_tilt.jpg', 'dcp_darkwarm.jpg']) {
  const n = f.replace('.jpg', '');
  await p.evaluateOnNewDocument(() => localStorage.clear());
  await p.goto('http://localhost:4176/#/passport'); await p.reload({ waitUntil: 'networkidle0' });
  await (await p.$('input[data-testid=file-input]')).uploadFile(FX(f)); await sleep(800);
  await click('Crop & colour'); 
  // all off = before
  await setToggle('Auto crop', false); await setToggle('Auto alignment', false); await setToggle('Auto colour', false);
  await sleep(800); await (await p.$("canvas[data-testid=stage]")).screenshot({ path: `${OUT}/${n}-before.png` });
  await setToggle('Auto crop', true); await setToggle('Auto alignment', true); await setToggle('Auto colour', true);
  await sleep(3000);
  console.log(f, 'status:', (await status()).replace(/\s+/g, ' ').trim());
  await (await p.$("canvas[data-testid=stage]")).screenshot({ path: `${OUT}/${n}-after.png` }); await p.screenshot({ path: `${OUT}/${n}-page.png` });
}
console.log('console errors:', errs.slice(0, 5));
await b.close(); srv.kill();
