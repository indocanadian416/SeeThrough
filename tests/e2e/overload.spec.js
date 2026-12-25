// OVERLOAD TESTS. Harmless test data built to be slow to process. Each must finish
// within 5 seconds, or stop with "This could not be checked".
import { test, expect } from '@playwright/test';
import { open } from './helpers.js';

const CASES = {
  'run of [': () => '['.repeat(400000),
  'run of [a](': () => '[a]('.repeat(100000),
  'run of <p': () => '<p'.repeat(200000),
  'run of <style>': () => '<style>'.repeat(100000),
  'code fences': () => '```\n'.repeat(100000),
  'stars': () => '*a '.repeat(150000),
  'invisible characters': () => `x${'\u200B'.repeat(400000)}`,
  'comments': () => '<!--x-->'.repeat(100000),
  'unclosed comments': () => '<!--'.repeat(200000),
  '20,000 nested boxes': () => `${'<div>'.repeat(20000)}deep${'</div>'.repeat(20000)}`,
  '60,000 paragraphs': () => '<p>a</p>'.repeat(60000),
  'email with 100,000 parts': () => `From: a@mail.example\nTo: b@mail.example\nSubject: x\nMIME-Version: 1.0\nContent-Type: multipart/mixed; boundary="b"\n\n${'--b\n\nx\n'.repeat(100000)}--b--\n`,
  'many style rules': () => `<style>${Array.from({ length: 6000 }, (_, i) => `.c${i}{color:red}`).join('')}</style><p>x</p>`,
  'long word': () => 'a'.repeat(30000),
  'tag characters': () => `x${String.fromCodePoint(0xE0041).repeat(200000)}`,
};

for (const [name, make] of Object.entries(CASES)) {
  test(`overload: ${name}`, async ({ page }) => {
    const seen = { errors: [] };
    page.on('pageerror', (e) => seen.errors.push(e.message));
    await open(page);
    const text = make();
    await page.locator('#input').evaluate((el, t) => { el.value = t; }, text);
    // A real paste draws the paste box before Check is pressed; wait for that here too,
    // so the time below is the check itself and not the box's first layout.
    await page.evaluate(() => new Promise((r) => { document.getElementById('input').getBoundingClientRect(); requestAnimationFrame(() => requestAnimationFrame(r)); }));
    // Time the check itself inside the page, from the button press to the result or message.
    const took = await page.evaluate(() => new Promise((resolve) => {
      const start = performance.now();
      const done = () => {
        const r = document.getElementById('results');
        return (['done', 'failed'].includes(r.getAttribute('data-state')) && !r.hidden) || document.getElementById('msg').textContent;
      };
      const ob = new MutationObserver(() => { if (done()) { ob.disconnect(); resolve(performance.now() - start); } });
      ob.observe(document.body, { attributes: true, childList: true, subtree: true, characterData: true });
      document.getElementById('check').click();
      if (done()) { ob.disconnect(); resolve(performance.now() - start); }
      setTimeout(() => resolve(99999), 15000);
    }));
    expect(took, `${name} took ${Math.round(took)} ms`).toBeLessThan(5000);
    // The page must still respond.
    await page.locator('#clear').click();
    await expect(page.locator('#input')).toHaveValue('');
    expect(seen.errors).toEqual([]);
  });
}
