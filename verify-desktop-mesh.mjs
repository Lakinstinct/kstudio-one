import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:4183';
const OUT = '/workspace/shots-desktop';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// Minimal Tauri v2 bridge stub: the desktop UI is the real build, the native
// window and file dialogs are stubbed because this runs in a plain browser.
await page.addInitScript(() => {
  const calls = [];
  window.__TAURI_CALLS__ = calls;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    invoke: async (cmd, args) => {
      calls.push({ cmd, args });
      if (cmd === 'plugin:dialog|save') return '/tmp/desktop-mesh-gradient.png';
      if (cmd === 'plugin:fs|write_file') return null;
      return null;
    },
    transformCallback: (cb) => {
      const id = Math.floor(Math.random() * 1e9);
      window[`_${id}`] = cb;
      return id;
    },
    convertFileSrc: (p) => p,
    plugins: {},
  };
});

const result = {};

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
result.title = await page.title();
result.tile = await page.getByRole('button', { name: /Meshsmith/ }).count();
result.desktopChrome = await page.locator('[data-tauri-drag-region]').count();
await page.screenshot({ path: `${OUT}/d01-home.png` });

await page.getByRole('button', { name: /Meshsmith/ }).first().click();
await page.waitForTimeout(1200);
result.route = page.url();
result.stage = await page.locator('[data-testid="mesh-stage"]').count();

await page.setInputFiles('[data-testid="mesh-photo"]', '/workspace/src/kstudio-plus/verify-passport.png');
await page.waitForTimeout(1800);
result.dots = await page.locator('button[aria-label$="position"]').count();
result.readNote = await page.locator('text=/colours? read/').first().innerText().catch(() => null);
await page.screenshot({ path: `${OUT}/d02-tool.png` });

// desktop -> production API, with CORS in play
const email = `mesh-desktop-${Date.now()}@kstudio.local`;
await page.locator('input[aria-label="Account email"]').fill(email);
await page.getByRole('button', { name: 'Create account' }).click();
await page.waitForTimeout(2500);
result.signedIn = await page.locator('text=Saved palettes, gradients and export history follow this account').count();
result.syncError = await page.locator('p.text-red').first().innerText().catch(() => null);

await page.locator('input[aria-label="Palette name"]').fill('Desktop palette');
await page.getByRole('button', { name: 'Save palette' }).click();
await page.waitForTimeout(1800);
result.palettes = await page.locator('h4:has-text("Palettes")').innerText().catch(() => null);

await page.locator('input[aria-label="Gradient name"]').fill('Desktop gradient');
await page.getByRole('button', { name: 'Save gradient' }).click();
await page.waitForTimeout(1800);
result.gradients = await page.locator('h4:has-text("Gradients")').innerText().catch(() => null);

// export goes through the platform's saveFile (stubbed native dialog)
await page.getByRole('button', { name: /Download PNG/ }).click();
await page.waitForTimeout(2500);
result.exports = await page.locator('h4:has-text("Export history")').innerText().catch(() => null);
result.nativeCalls = await page.evaluate(() => (window.__TAURI_CALLS__ || []).map((c) => c.cmd).slice(0, 8));
await page.locator('h4:has-text("Export history")').scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/d03-saved.png` });

result.errors = errors.slice(0, 8);
result.email = email;
console.log(JSON.stringify(result, null, 1));
await browser.close();
