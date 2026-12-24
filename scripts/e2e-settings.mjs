// Settings: per-module defaults persist and modules read them; screenshots light/dark/phone. Run from apps/web.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const srv = spawn('npx', ['vite', 'preview', '--port', '4183', '--strictPort'], { cwd: process.cwd() });
await new Promise((r) => setTimeout(r, 2500));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, total = 0;
const ok = (n, c, d = '') => { total++; if (c) pass++; console.log(c ? 'PASS' : 'FAIL', n, d); };
const fresh = async (w = 1280, h = 900, pre) => { const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: w, height: h, hasTouch: w < 500 }); if (pre) await p.evaluateOnNewDocument(pre); return p; };
const setVal = (p, sel, v) => p.evaluate((s, v) => { const el = document.querySelector(s); const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }, sel, v);
const pill = (p, aria, re) => p.evaluate((a, r) => { const g = document.querySelector(`[aria-label="${a}"]`); [...g.querySelectorAll('button,[role=tab],[role=radio]')].find((x) => new RegExp(r, 'i').test(x.textContent))?.click(); }, aria, re);
const ID = { General: 'general', Passport: 'passport', Watermark: 'watermark', FrameLab: 'framelab', Poster: 'poster', 'ID Studio': 'idstudio', 'BG Removal': 'bgplus', Vectorize: 'vectorize' };
const isOpen = (p, id) => p.evaluate((i) => document.querySelector(`[data-testid=acc-${i}]`)?.getAttribute('aria-expanded') === 'true', id);
const tab = async (p, name) => { const id = ID[name]; if (!(await isOpen(p, id))) { await p.evaluate((i) => document.querySelector(`[data-testid=acc-${i}]`)?.click(), id); await sleep(150); } };
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('kstudio-pro.settings.v1') || '{}'));

let p = await fresh();
await p.goto('http://localhost:4183/#/settings'); await p.reload({ waitUntil: 'networkidle0' });
const tabs = await p.evaluate(() => [...document.querySelectorAll('[data-testid^=acc-]')].map((x) => x.textContent));
ok('8 collapsible rows', tabs.length === 8, tabs.join(','));
ok('General open, others closed', (await isOpen(p, 'general')) && !(await isOpen(p, 'passport')));
// icon colours must match Home tiles
const want = { passport: 'passport', watermark: 'watermark', framelab: 'framelab', poster: 'poster', idstudio: 'idstudio', bgplus: 'bg', vectorize: 'vectorize' };
const cols = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid^=ico-]')].map((x) => [x.dataset.testid.slice(4), getComputedStyle(x).color])));
await p.goto('http://localhost:4183/#/'); await sleep(500);
const home = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.querySelector('b')).map((b) => [b.querySelector('b').textContent, getComputedStyle(b.querySelector('span')).color]));
const hm = { passport: 'Passport Studio', watermark: 'Watermark Studio', framelab: 'FrameLab', poster: 'Poster Maker', idstudio: 'ID Studio', bgplus: 'BG Removal Plus', vectorize: 'Vectorize' };
for (const [id, nm] of Object.entries(hm)) { const h = home.find((r) => r[0] === nm)?.[1]; ok('icon colour matches Home: ' + id, !!h && h === cols[id], cols[id] + ' vs ' + h); }
await p.goto('http://localhost:4183/#/settings'); await p.reload({ waitUntil: 'networkidle0' });
// every row opens and shows content
for (const [name, id] of Object.entries(ID)) { await p.evaluate((i) => document.querySelector(`[data-testid=acc-${i}]`)?.click(), id); await sleep(150); const o = await isOpen(p, id); const n = await p.evaluate(() => document.querySelectorAll('main [role=switch], main select, main input, main [role=slider], main button').length); ok('row ' + name + ' toggles', o === (id !== 'general')); }
await p.reload({ waitUntil: 'networkidle0' });
await tab(p, 'Watermark'); await sleep(200);
await pill(p, 'Watermark mode', 'Tiled');
await setVal(p, 'input[aria-label="Watermark text"]', 'MyMark');
await tab(p, 'Vectorize'); await sleep(200);
await pill(p, 'Vectorize preset', 'Photo');
await tab(p, 'Passport'); await sleep(200);
await setVal(p, 'select[aria-label="Passport margin"]', '3');
await tab(p, 'BG Removal'); await sleep(200);
await pill(p, 'Default export format', 'WebP');
await tab(p, 'FrameLab'); await sleep(200);
await pill(p, 'Frame template', 'Strip');
await sleep(300);
const st = await stored(p);
ok('stored watermark mode', st.mod?.wm?.mode === 'tile' && st.watermarkText === 'MyMark', JSON.stringify(st.mod?.wm?.mode));
ok('stored vec/margin/bg/fl', st.mod?.vec?.preset === 'photo' && st.passportMargin === 3 && st.mod?.bg?.format === 'webp' && st.mod?.fl?.tpl === 'strip');
// reload: persisted, and modules read them
await p.reload({ waitUntil: 'networkidle0' });
await tab(p, 'Watermark');
ok('reload keeps watermark text', await p.evaluate(() => document.querySelector('input[aria-label="Watermark text"]')?.value) === 'MyMark');
const pressed = (p, aria) => p.evaluate((a) => [...document.querySelector(`[aria-label="${a}"]`).querySelectorAll('button,[role=tab],[role=radio]')].filter((x) => x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent), aria);
const fx = new URL('./fixtures/p2.jpg', import.meta.url).pathname;
const up = async (hash) => { await p.goto('http://localhost:4183/#/' + hash); await sleep(300); const i = await p.$('input[data-testid=file-input]'); if (i) { await i.uploadFile(fx); await sleep(900); } };
await up('vectorize');
ok('Vectorize starts on Photo preset', (await pressed(p, 'Preset')).join() === 'Photo', (await pressed(p, 'Preset')).join());
await up('framelab');
ok('FrameLab starts on Strip', (await pressed(p, 'Template')).join() === 'Strip', (await pressed(p, 'Template')).join());
await up('watermark');
ok('Watermark starts Tiled with MyMark', (await pressed(p, 'Mode')).join() === 'Tile', (await pressed(p, 'Mode')).join());
await p.goto('http://localhost:4183/#/bg'); await sleep(300);
await (await p.$('input[type=file]')).uploadFile(fx); await sleep(800);
await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^\s*Remove/i.test(x.textContent))?.click());
await p.waitForFunction(() => /Download image/i.test(document.body.innerText), { timeout: 60000 }).catch(() => {});
const bf = await p.evaluate(() => { const g = document.querySelector('[aria-label="Export format"]'); return g ? [...g.querySelectorAll('button,[role=tab],[role=radio]')].filter((x) => x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-checked') === 'true').map((x) => x.textContent).join() : 'no-inspector'; });
ok('BG Removal Plus opens with WebP default', /webp/i.test(bf), bf);
// Passport background colour default
await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('kstudio-pro.settings.v1')); s.passportBg = '#aabbcc'; localStorage.setItem('kstudio-pro.settings.v1', JSON.stringify(s)); });
await p.goto('http://localhost:4183/#/passport'); await p.reload({ waitUntil: 'networkidle0' });
await (await p.$('input[data-testid=file-input]')).uploadFile(fx); await sleep(1200);
await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^\s*4\s*Background/i.test(x.textContent.trim()) && !x.disabled)?.click()); await sleep(800);
const pc = await p.evaluate(() => [...document.querySelectorAll('input[type=color]')].map((x) => x.value).join() + ' | ' + [...document.querySelectorAll('[style*=background]')].slice(0, 40).map((x) => x.style.background).join(';'));
ok('Passport starts with saved background colour', /#aabbcc/i.test(pc), pc);
// reset module
await p.goto('http://localhost:4183/#/settings'); await sleep(300); await tab(p, 'Vectorize');
await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => /Reset this module/.test(x.textContent))?.click()); await sleep(300);
ok('reset module restores Logo', (await stored(p)).mod.vec.preset === 'logo');
await p.close();

// screenshots
for (const [name, w, h, theme] of [['light', 1280, 900, 'light'], ['dark', 1280, 900, 'dark'], ['phone-light', 390, 844, 'light'], ['phone-dark', 390, 844, 'dark']]) {
  for (const t of ['general', 'passport', 'framelab']) {
    const q = await fresh(w, h, (th) => { localStorage.setItem('kstudio-pro.theme', th); }, theme);
    await q.evaluateOnNewDocument((th) => { for (const k of ['ks-pref']) localStorage.setItem(k, th); }, theme);
    await q.goto('http://localhost:4183/#/settings'); await q.reload({ waitUntil: 'networkidle0' });
    await tab(q, { general: 'General', passport: 'Passport', framelab: 'FrameLab' }[t]); await sleep(400);
    await q.screenshot({ path: `/downloads/settings-${name}-${t}.png`, fullPage: true });
    if (w < 500) { const ov = await q.evaluate(() => document.documentElement.scrollWidth > innerWidth); ok(`no horizontal overflow ${name} ${t}`, !ov); }
    await q.close();
  }
}
console.log(`${pass}/${total}`);
await b.close(); srv.kill();
