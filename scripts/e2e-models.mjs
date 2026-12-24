// Runs each background model on a real photo in headless Chrome, saves before/after screenshots. Run from apps/web.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const FX = path.join(import.meta.dirname, 'fixtures', 'p2.jpg');
const OUT = '/tmp/models-shots'; fs.mkdirSync(OUT, { recursive: true });
const only = process.argv[2];
const srv = spawn('npx', ['vite', 'preview', '--port', '4175', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 3000));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = async (re) => { const ok = await p.evaluate((src) => { const r = new RegExp(src, 'i'); const el = [...document.querySelectorAll('button')].find((x) => r.test(x.textContent) && !x.disabled); if (el) el.click(); return !!el; }, re); if (!ok) throw new Error('no button ' + re); await sleep(400); };
for (const id of ['modnet_q8', 'modnet_refined', 'u2net_human', 'u2net', 'isnet', 'birefnet_lite', 'ben2']) {
  if (only && only !== id) continue;
  const t0 = Date.now();
  try {
    await p.goto('http://localhost:4175/#/passport'); await p.reload({ waitUntil: 'networkidle0' });
    await (await p.$('input[data-testid=file-input]')).uploadFile(FX); await sleep(900);
    await click('^\\s*4\\.?\\s*Background|Background');
    await p.click(`[data-testid=model-${id}]`);
    await p.screenshot({ path: `${OUT}/${id}-before.png` });
    await click('Remove background and frame');
    let status = 'timeout';
    for (let t = 0; t < 400; t++) {
      await sleep(1000);
      const s = await p.evaluate(() => ({ busy: [...document.querySelectorAll('button')].some((x) => /Removing/.test(x.textContent)), toast: document.body.innerText.match(/cannot run[^\n]*|download failed[^\n]*|could not[^\n]*|checksum[^\n]*/i)?.[0] || '', redo: [...document.querySelectorAll('button')].some((x) => /Redo background/.test(x.textContent)) }));
      if (s.redo) { status = 'ok'; break; }
      if (!s.busy && s.toast) { status = 'error: ' + s.toast; break; }
    }
    await sleep(500);
    await p.screenshot({ path: `${OUT}/${id}-after.png` });
    console.log(id, status, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  } catch (e) { console.log(id, 'EXC', e.message); }
}
console.log('console errors:', errs.slice(0, 5));
await b.close(); srv.kill();
