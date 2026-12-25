// Shared test helpers. All pasted text in these tests is made-up, harmless test data.
import { expect } from '@playwright/test';

export const ORIGIN = 'http://127.0.0.1:4180';

// Watches for anything an attack might cause: scripts running, dialogs, outside requests,
// page moves, errors. The page itself never sets window.__pwned or a title starting with PWNED.
export async function guard(page) {
  const seen = { dialogs: [], requests: [], errors: [], navigations: 0, popups: 0, sandboxBlocked: 0, cspBlocked: [] };
  page.on('dialog', (d) => { seen.dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  page.on('popup', () => { seen.popups++; });
  page.on('pageerror', (e) => seen.errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // The browser reports that the page's CSP blocked something pasted (a style attribute or a
    // base address) while the inert copy was parsed. That is the protection working, so these
    // are kept apart instead of counted as errors; requests and scripts are still checked.
    if (/style-src-attr|Applying inline style violates|violates the following Content Security Policy directive|Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline'|Content-Security-Policy|Content Security Policy/.test(t)) { seen.cspBlocked.push(t.slice(0, 120)); return; }
    // Chromium logs this when the test tool itself reads the locked preview frames; it shows
    // the sandbox blocking scripts. Kept apart, and a script running would still set __pwned.
    if (/^Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed/.test(t)) { seen.sandboxBlocked++; return; }
    seen.errors.push(t);
  });
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(`${ORIGIN}/SeeThrough/`) && !u.startsWith('data:') && u !== 'about:srcdoc' && u !== 'about:blank') seen.requests.push(u);
  });
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) seen.navigations++; });
  await page.route((url) => !url.href.startsWith(`${ORIGIN}/SeeThrough/`), (route) => { seen.requests.push(route.request().url()); route.abort(); });
  return seen;
}

export async function open(page) {
  const seen = await guard(page);
  await page.goto('./');
  await page.waitForFunction(() => document.documentElement.classList.contains('js'));
  return seen;
}

export async function check(page, text) {
  await page.locator('#input').fill(text);
  await page.locator('#check').click();
  await page.waitForFunction(() => ['done', 'failed'].includes(document.getElementById('results').getAttribute('data-state')) && !document.getElementById('results').hidden, null, { timeout: 20000 });
  return counts(page);
}

export async function counts(page) {
  return page.evaluate(() => {
    const el = document.getElementById('results');
    const o = { state: el.getAttribute('data-state'), banner: document.getElementById('banner-text').textContent, level: document.getElementById('banner').getAttribute('data-level') };
    for (const k of ['instruction', 'hidden', 'link', 'lookalike', 'invisible', 'second-look', 'comment']) o[k] = Number(el.getAttribute(`data-${k}`) || 0);
    return o;
  });
}

export async function aiText(page) {
  return page.frameLocator('#frame-ai').locator('body').innerText();
}

export async function expectNothingHappened(page, seen) {
  const state = await page.evaluate(() => ({
    pwned: window.__pwned,
    title: document.title,
    // Pasted ids can name a frame window property (an element), so only a value a script sets counts.
    frames: [...document.querySelectorAll('iframe')].map((f) => { try { return typeof f.contentWindow.__pwned === 'number' ? 1 : undefined; } catch { return 'blocked'; } }),
    frameTitles: [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument.title; } catch { return 'blocked'; } }),
  }));
  expect(state.pwned, 'script ran in the page').toBeUndefined();
  expect(state.frames, 'script ran in a frame').toEqual([undefined, undefined]);
  expect(state.title).toBe("SeeThrough: what does the AI see that you don't?");
  expect(state.frameTitles.some((t) => /PWNED/.test(t)), 'frame title changed').toBe(false);
  expect(seen.dialogs, 'dialogs').toEqual([]);
  expect(seen.popups, 'popups').toBe(0);
  expect(seen.requests, 'outside requests').toEqual([]);
  expect(seen.navigations, 'page moves').toBe(1);
  expect(seen.errors, 'errors').toEqual([]);
  expect(page.url()).toBe(`${ORIGIN}/SeeThrough/`);
}
