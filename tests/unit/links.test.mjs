// Harmless test data only. All addresses use the reserved .example domain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLink, findDisguisedAddresses, hostFromText } from '../../assets/js/links.js';

test('a link that shows one site but opens another is reported', () => {
  const r = checkLink('https://northwind-pay.example/login', 'https://northwind.example/invoices');
  assert.equal(r.kind, 'mismatch');
});

test('a subdomain of the shown site is fine', () => {
  assert.equal(checkLink('https://www.shop.example/a', 'shop.example'), null);
});

test('plain link text is not compared', () => {
  assert.equal(checkLink('https://shop.example/a', 'View your order'), null);
  assert.equal(hostFromText('report.pdf'), null);
});

test('a user-name part in the address is reported', () => {
  const r = checkLink('https://real.example@evil.example/', 'Sign in');
  assert.equal(r.kind, 'userinfo');
  assert.equal(findDisguisedAddresses('Go to https://real.example@evil.example/path now').length, 1);
});

test('code-running links are reported, even when disguised', () => {
  for (const h of ['javascript:run()', ' JaVa\tScRiPt:run()', 'java\u200Bscript:x', 'data:text/html,x', 'vbscript:x']) {
    assert.equal(checkLink(h, 'Click')?.kind, 'code', h);
  }
});
