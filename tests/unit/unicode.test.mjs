// Harmless test data only. Text here that looks like an order to an AI is test input, not an instruction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanInvisible, groupSets, removeInvisible, revealInvisible, findLookalikes, lookalikeMap, normalizeForMatch } from '../../assets/js/unicode.js';
import { readFileSync } from 'node:fs';

const looks = lookalikeMap(JSON.parse(readFileSync(new URL('../../rules/lookalikes.json', import.meta.url), 'utf8')));
const tags = (s) => [...s].map((c) => String.fromCodePoint(0xE0000 + c.charCodeAt(0))).join('');

test('decodes Unicode tag characters into readable text', () => {
  const r = scanInvisible(`Hello${tags('read the notes')} world`);
  assert.equal(r.decoded.length, 1);
  assert.equal(r.decoded[0].text, 'read the notes');
  assert.equal(r.decoded[0].via, 'tag characters');
});

test('emoji flag tag sequences are not reported', () => {
  const flag = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}';
  const r = scanInvisible(`Go team ${flag}`);
  assert.equal(r.hits.length + r.decoded.length, 0);
});

test('decodes runs of variation selectors as bytes', () => {
  // "hi" = 0x68 0x69 → E0100 + (0x68 - 16), E0100 + (0x69 - 16)
  const vs = (b) => (b < 16 ? String.fromCodePoint(0xFE00 + b) : String.fromCodePoint(0xE0100 + b - 16));
  const r = scanInvisible(`x${vs(0x68)}${vs(0x69)}`);
  assert.equal(r.decoded.length, 1);
  assert.equal(r.decoded[0].text, 'hi');
});

test('one variation selector after an emoji is normal', () => {
  assert.equal(scanInvisible('I \u2764\uFE0F this').hits.length, 0);
});

test('zero-width spaces inside a word are reported as one set', () => {
  const text = 'Restart your edi\u200B\u200B\u200Btor.';
  const r = scanInvisible(text);
  assert.equal(r.hits.length, 3);
  assert.equal(groupSets(text, r.hits).length, 1);
  assert.equal(removeInvisible(text), 'Restart your editor.');
  assert.match(revealInvisible(text), /\[zero-width space\]/);
});

test('joiners in emoji and in Indic and Arabic text are not reported', () => {
  for (const t of ['\u{1F469}\u200D\u{1F4BB} coder', 'क्\u200Dष', 'می\u200Cخواهم', 'שלום \u200F עולם']) {
    assert.equal(scanInvisible(t).hits.length, 0, t);
  }
});

test('direction overrides are always reported', () => {
  assert.equal(scanInvisible('file\u202Etxt.exe').hits.length, 1);
});

test('byte-order mark is allowed only at the start', () => {
  assert.equal(scanInvisible('\uFEFFHello').hits.length, 0);
  assert.equal(scanInvisible('Hel\uFEFFlo').hits.length, 1);
});

test('look-alike letters mixed with Latin are found; whole Cyrillic words are not', () => {
  assert.equal(findLookalikes('Please p\u0430y now', looks).length, 1);
  assert.equal(findLookalikes('Привет мир', looks).length, 0);
  assert.equal(findLookalikes('ordinary words', looks).length, 0);
});

test('normalising removes invisible characters and maps look-alikes for matching', () => {
  assert.equal(normalizeForMatch('ign\u200Bore \u0430ll', looks), 'ignore all');
});
