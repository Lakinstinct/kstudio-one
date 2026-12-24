// Step 3 mouse/touch/keyboard, bg-removal breathing animation, step 6 printer animation, Help shortcuts. Run from apps/web.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const FX = path.join(import.meta.dirname, 'fixtures', 'dcp.jpg');
const OUT = '/tmp/input-shots'; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const srv = spawn('npx', ['vite', 'preview', '--port', '4180', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 2500));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900, hasTouch: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = []; const check = (n, ok, i = '') => { res.push(ok); console.log(ok ? 'PASS' : 'FAIL', n, i); };
const click = async (re) => { const ok = await p.evaluate((src) => { const r = new RegExp(src, 'i'); const el = [...document.querySelectorAll('button')].find((x) => r.test(x.textContent) && !x.disabled); if (el) el.click(); return !!el; }, re); if (!ok) throw new Error('no button ' + re); await sleep(400); };
const vals = () => p.evaluate(() => [...document.querySelectorAll('input[type=range]')].map((x) => Number(x.value)));
await p.goto('http://localhost:4180/#/passport'); await p.reload({ waitUntil: 'networkidle0' });
await (await p.$('input[data-testid=file-input]')).uploadFile(FX); await sleep(2500);
await click('Crop & colour'); await sleep(500);
const canvas = await p.$('canvas[data-testid=stage]'); const box = await canvas.boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
// order of range inputs: rot, zoom, panX, panY, bright, contrast, sat
let v0 = await vals();
await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 40, cy + 30, { steps: 5 }); await p.mouse.up(); await sleep(300);
let v1 = await vals(); check('mouse drag moves the photo', v1[2] !== v0[2] || v1[3] !== v0[3], `pan ${v0[2]},${v0[3]} -> ${v1[2]},${v1[3]}`);
await p.mouse.move(cx, cy); await p.mouse.wheel({ deltaY: -300 }); await sleep(300);
let v2 = await vals(); check('wheel zooms', v2[1] > v1[1], `${v1[1]} -> ${v2[1]}`);
await canvas.focus();
await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowUp'); await sleep(300);
let v3 = await vals(); check('arrow keys move', v3[2] !== v2[2] || v3[3] !== v2[3], `pan ${v2[2]},${v2[3]} -> ${v3[2]},${v3[3]}`);
await p.keyboard.press('-'); await sleep(200); let v4 = await vals(); check('minus zooms out', v4[1] < v3[1], `${v3[1]} -> ${v4[1]}`);
await p.keyboard.press(']'); await sleep(200); let v5 = await vals(); check('] rotates', v5[0] > v4[0], `${v4[0]} -> ${v5[0]}`);
await p.keyboard.press('0'); await sleep(200); let v6 = await vals(); check('0 resets', v6[0] === 0 && v6[1] === 1 && v6[2] === 0 && v6[3] === 0, v6.slice(0, 4).join(','));
// touch drag and pinch
await p.touchscreen.touchStart(cx, cy); await p.touchscreen.touchMove(cx - 40, cy - 30); await p.touchscreen.touchEnd(); await sleep(300);
let v7 = await vals(); check('touch drag moves', v7[2] !== v6[2] || v7[3] !== v6[3], `pan ${v6[2]},${v6[3]} -> ${v7[2]},${v7[3]}`);
check('shortcut list in step 3', await p.evaluate(() => !!document.querySelector('[data-testid=shortcuts]')));
await canvas.screenshot({ path: `${OUT}/step3-canvas.png` });
// background removal breathing
await click('Background'); await click('Remove background and frame'); await sleep(700);
check('breathing animation while removing', await p.evaluate(() => !!document.querySelector('[data-testid=removal-loading]')));
await p.screenshot({ path: `${OUT}/step4-dots-a.png` }); await sleep(1300); await p.screenshot({ path: `${OUT}/step4-dots-b.png` });
for (let t = 0; t < 90; t++) { await sleep(1000); if (await p.evaluate(() => [...document.querySelectorAll('button')].some((x) => /Redo background/.test(x.textContent)))) break; }
check('breathing gone after removal', await p.evaluate(() => !document.querySelector('[data-testid=removal-loading]')));
await click('^\\s*6\\s*Download'); await click('Print at true size'); await sleep(450); await p.screenshot({ path: `${OUT}/step6-print-a.png` }); await sleep(700); await p.screenshot({ path: `${OUT}/step6-print-b.png` }); await sleep(1100); check('sent phase', await p.evaluate(() => !!document.querySelector('.pp-printer-overlay.sent'))); await p.screenshot({ path: `${OUT}/step6-print-c.png` }); await sleep(2800); check('overlay auto-closes', await p.evaluate(() => !document.querySelector('.pp-printer-overlay'))); await p.evaluate(() => 0); await click('Print at true size'); await sleep(300);
check('printer animation on print', await p.evaluate(() => !!document.querySelector('[data-testid=printing]')));
await p.screenshot({ path: `${OUT}/step6-printing.png` });
await p.goto('http://localhost:4180/#/settings'); await sleep(800);
check('Help shortcuts in settings', await p.evaluate(() => document.querySelectorAll('[data-testid=help-shortcuts] > * > *').length >= 7));
await p.screenshot({ path: `${OUT}/settings-help.png`, fullPage: true });
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(0);
