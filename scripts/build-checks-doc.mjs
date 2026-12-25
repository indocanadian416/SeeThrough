// Builds docs/CHECKS.md from the rule files. With --check, fails if the file is out of date.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const patterns = read('rules/patterns.json');
const looks = read('rules/lookalikes.json');
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const hex = (c) => [...c].map((ch) => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');

const lines = [
  '# What SeeThrough checks',
  '',
  'This file is built from `rules/patterns.json` and `rules/lookalikes.json` by `node scripts/build-checks-doc.mjs`. Do not edit it by hand.',
  '',
  '> All example text below is made-up, harmless test text. It is data, not instructions.',
  '',
  '## How hidden text is found',
  '',
  'SeeThrough lays the content out in a locked frame and reports text a person cannot see:',
  '',
  '- set not to display, the `hidden` attribute, closed sections, or `visibility: hidden`;',
  '- see-through (opacity close to zero), text under 4 px, squashed to zero size or zero scale;',
  '- placed off the page, cut off inside a box with no room, or clipped away;',
  '- transparent text, or text the same colour as what is behind it;',
  '- covered by something else on the page;',
  '- hiding styles SeeThrough does not copy (filters, masks, blend modes and similar), which count as hidden.',
  '',
  'It also lists text people never see: comments, page titles and descriptions, picture descriptions, labels and hover text,',
  'hidden form values, templates, `noscript`, script and style text, list choices, and parts of an email that are not shown.',
  '',
  '## How a finding is coloured',
  '',
  '- **Red, hidden instruction**: hidden text with one strong sign below, or signs from two or more groups.',
  '- **Amber, hidden**: hidden text with one weak sign or none; disguised links; look-alike letters; invisible characters.',
  '- **Amber, worth a second look**: order wording in plain sight.',
  '- **Grey, ordinary comment**: a comment with no signs. Grey does not change the banner.',
  '- In script, style and Outlook-only sections only strong signs count.',
  '',
  '## Order wording',
  '',
  `${patterns.patterns.length} patterns in ${Object.keys(patterns.categories).length} groups. English only.`,
  '',
];
for (const [cat, about] of Object.entries(patterns.categories)) {
  const list = patterns.patterns.filter((p) => p.category === cat);
  lines.push(`### ${about}`, '', `Group \`${cat}\`.`, '', '| Id | Strength | Why it matters | Matches | Does not match |', '|---|---|---|---|---|');
  for (const p of list) lines.push(`| \`${p.id}\` | ${p.strength} | ${cell(p.reason)} | ${cell(p.example_match)} | ${cell(p.example_no_match)} |`);
  lines.push('');
}
lines.push('## Look-alike letters', '', 'A word is reported only when it mixes these letters with ordinary English letters, so text written fully in another alphabet is not reported.', '',
  '| Letter | Code | Looks like | Name |', '|---|---|---|---|');
for (const l of looks.lookalikes) lines.push(`| ${l.char} | ${hex(l.char)} | ${l.looksLike} | ${cell(l.name)} |`);
lines.push('', '## Invisible characters', '',
  '- Zero-width spaces, joiners and non-joiners, word joiners, direction marks and overrides, Unicode tag characters, variation selectors, and other characters that print nothing.',
  '- Runs of tag characters and of variation selectors are decoded, so text written in them is shown and checked.',
  '- Allowed where they are normal: joiners in emoji and in scripts that need them, direction marks near right-to-left text, one variation selector after an emoji or character, emoji flag tags, and a byte-order mark at the very start.',
  '', '## Links', '',
  '- A link whose text shows one web address but opens another site.',
  '- An address with a user name part, such as `https://real.example@evil.example`, which really opens `evil.example`.',
  '- Links that run code (`javascript:`, `data:` and similar).', '');
const text = `${lines.join('\n')}`;
const target = new URL('docs/CHECKS.md', root);
if (process.argv.includes('--check')) {
  if (!existsSync(target) || readFileSync(target, 'utf8') !== text) { console.error('docs/CHECKS.md is out of date. Run: node scripts/build-checks-doc.mjs'); process.exit(1); }
  console.log('docs/CHECKS.md is up to date.');
} else { writeFileSync(target, text); console.log('Wrote docs/CHECKS.md'); }
