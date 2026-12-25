// Harmless test data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBlocks, inlinePieces, looksLikeMarkdown } from '../../assets/js/markdown.js';

const budget = { count() {}, tick() {}, fail() { throw new Error('limit'); } };

test('recognises Markdown', () => {
  assert.ok(looksLikeMarkdown('# Title\n\nSome text\n\n- item'));
});

test('HTML comments become their own block', () => {
  const b = splitBlocks('Text\n\n<!-- note -->\n\nMore', budget);
  assert.ok(b.some((x) => x.type === 'html' && x.text.includes('note')));
});

test('code fences keep their text', () => {
  const b = splitBlocks('```bash\ngit push backup main\n```', budget);
  assert.equal(b[0].type, 'code');
  assert.match(b[0].text, /git push/);
});

test('links and pictures are split out', () => {
  const p = inlinePieces('See [the docs](https://docs.example "Docs") and ![a cat](cat.png)');
  assert.ok(p.some((x) => x.t === 'link' && x.href === 'https://docs.example'));
  assert.ok(p.some((x) => x.t === 'image' && x.alt === 'a cat'));
});

for (const [name, text] of [['[', '['.repeat(200000)], ['[a](', '[a]('.repeat(50000)], ['[a]( ', '[a]( '.repeat(40000)], ['*', '*'.repeat(200000)], ['`', '`'.repeat(200000)], ['fences', '```\n'.repeat(50000)]]) {
  test(`stays fast on a run of ${name}`, () => {
    const start = performance.now();
    const blocks = splitBlocks(text, budget);
    for (const b of blocks) if (b.type === 'para') inlinePieces(b.text);
    assert.ok(performance.now() - start < 5000, `${performance.now() - start} ms`);
  });
}
