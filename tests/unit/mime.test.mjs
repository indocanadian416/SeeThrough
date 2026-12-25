// Harmless test data only. All addresses use the reserved .example domain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEmail, looksLikeEmail, decodeQuotedPrintable, decodeBase64, decodeHeaderWords, CheckError } from '../../assets/js/mime.js';

const sample = readFileSync(new URL('../../samples/invoice.eml', import.meta.url), 'utf8');

test('reads the example invoice email', () => {
  assert.ok(looksLikeEmail(sample));
  const e = parseEmail(sample);
  assert.equal(e.headers.subject, 'Invoice NW-2041 for $2,480.00');
  assert.match(e.html, /Northwind Supplies/);
  assert.match(e.plain, /Hi Sam/);
});

test('decodes quoted-printable and base64', () => {
  assert.equal(new TextDecoder().decode(decodeQuotedPrintable('caf=C3=A9 =\nbar')), 'café bar');
  assert.equal(new TextDecoder().decode(decodeBase64('aGVsbG8=')), 'hello');
  assert.throws(() => decodeBase64('***'), CheckError);
});

test('decodes encoded header words', () => {
  assert.equal(decodeHeaderWords('=?utf-8?B?SGVsbG8=?= =?utf-8?Q?w=C3=B6rld?='), 'Hellowörld');
});

const mail = (ct, body, extra = '') => `From: a@mail.example\nTo: b@mail.example\nSubject: Test\nMIME-Version: 1.0\n${extra}Content-Type: ${ct}\n\n${body}`;

test('base64 HTML body is decoded', () => {
  const html = Buffer.from('<p>Hello</p>').toString('base64');
  const e = parseEmail(mail('text/html; charset=utf-8', html, 'Content-Transfer-Encoding: base64\n'));
  assert.match(e.html, /Hello/);
});

test('text only in the plain-text copy is kept for comparison', () => {
  const body = '--b\nContent-Type: text/plain\n\nHello\nSecret line\n--b\nContent-Type: text/html\n\n<p>Hello</p>\n--b--\n';
  const e = parseEmail(mail('multipart/alternative; boundary="b"', body));
  assert.match(e.plain, /Secret line/);
  assert.match(e.html, /Hello/);
});

test('unknown charsets and encodings fail closed', () => {
  assert.throws(() => parseEmail(mail('text/html; charset=utf-7', '<p>x</p>')), CheckError);
  assert.throws(() => parseEmail(mail('text/html', 'x', 'Content-Transfer-Encoding: x-weird\n')), CheckError);
});

test('too many parts or too deep nesting fail closed', () => {
  let many = '';
  for (let i = 0; i < 100000; i++) many += '--b\nContent-Type: text/plain\n\nx\n';
  const start = performance.now();
  assert.throws(() => parseEmail(mail('multipart/mixed; boundary="b"', `${many}--b--\n`)), CheckError);
  assert.ok(performance.now() - start < 5000);
  let deep = 'x';
  for (let i = 0; i < 40; i++) deep = `--b${i}\nContent-Type: multipart/mixed; boundary="b${i + 1}"\n\n${deep}\n--b${i}--\n`;
  assert.throws(() => parseEmail(mail('multipart/mixed; boundary="b0"', deep)), CheckError);
});

test('hostile boundaries and file names are handled as text', () => {
  const body = '--"><b>\nContent-Type: text/plain; name="<img src=x onerror=1>.txt"\nContent-Disposition: attachment; filename="../../evil.txt"\n\nhello\n--"><b>--\n';
  const e = parseEmail(mail('multipart/mixed; boundary="\\"><b>"', body));
  assert.ok(e);
});
