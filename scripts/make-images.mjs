// Draws the PNG icons and the social image from SVG written here, using Playwright.
// Run: node scripts/make-images.mjs   (needs a Playwright Chromium)
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const logo = readFileSync(new URL('assets/img/logo.svg', root), 'utf8');
const font = (w) => readFileSync(new URL(`assets/fonts/barlow-semi-condensed-latin-${w}-normal.woff2`, root)).toString('base64');

// Icons: the logo on its own rounded square, with no extra margin.
const icon = (size) => `<!DOCTYPE html><html><body style="margin:0;background:transparent">${logo.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`;
// Apple touch icons are shown on a solid square, so fill the corners.
const touch = (size) => `<!DOCTYPE html><html><body style="margin:0;background:#111827">${logo.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`;

const og = `<!DOCTYPE html><html><head><style>
@font-face{font-family:B;font-weight:600;src:url(data:font/woff2;base64,${font(600)})}
@font-face{font-family:B;font-weight:700;src:url(data:font/woff2;base64,${font(700)})}
@font-face{font-family:B;font-weight:400;src:url(data:font/woff2;base64,${font(400)})}
body{margin:0;width:1200px;height:630px;background:#0f172a;color:#e5e7eb;font-family:B,sans-serif;box-sizing:border-box;padding:72px 80px;display:flex;flex-direction:column;justify-content:space-between}
.top{display:flex;align-items:center;gap:28px}
.name{font-size:64px;font-weight:700;letter-spacing:.01em}
h1{font-size:70px;line-height:1.05;margin:0;font-weight:700}
p{margin:0;font-size:34px;color:#a3adbd}
.row{display:flex;gap:16px;font-size:26px;font-weight:600}
.chip{border:2px solid;border-radius:10px;padding:6px 16px;white-space:nowrap}
.r{color:#f87171;border-color:#b91c1c;background:#3b1212}.a{color:#fbbf24;border-color:#b45309;background:#3a2a07}.g{color:#cbd5e1;border-color:#475569;background:#1f2937}
.foot{display:flex;justify-content:space-between;align-items:flex-end}
.url{font-size:28px;color:#93c5fd;margin-left:auto}
</style></head><body>
<div class="top">${logo.replace('<svg ', '<svg width="112" height="112" ')}<span class="name">SeeThrough</span><span class="url">indocanadian416.github.io/SeeThrough</span></div>
<div><h1>What does the AI see that you don't?</h1><p style="margin-top:20px">Check for hidden orders before you give anything to an AI.</p></div>
<div class="foot"><div class="row"><span class="chip r">Red: hidden order</span><span class="chip a">Amber: hidden or disguised</span><span class="chip g">Grey: comment</span></div></div>
</body></html>`;

const exe = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {};
const browser = await chromium.launch(exe);
async function shot(html, w, h, file, transparent) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(new URL(file, root), await page.screenshot({ omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } }));
  await page.close();
  console.log(`Wrote ${file}`);
}
await shot(icon(192), 192, 192, 'assets/img/icon-192.png', true);
await shot(icon(512), 512, 512, 'assets/img/icon-512.png', true);
await shot(touch(180), 180, 180, 'assets/img/apple-touch-icon.png', false);
await shot(og, 1200, 630, 'assets/img/og.png', false);
await browser.close();
