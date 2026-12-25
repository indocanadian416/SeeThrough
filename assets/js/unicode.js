// Invisible characters and look-alike letters. Pure functions: no page access.

const NAMES = new Map([
  [0x034F, 'combining grapheme joiner'],
  [0x061C, 'Arabic letter mark'],
  [0x115F, 'Hangul filler'], [0x1160, 'Hangul filler'], [0x3164, 'Hangul filler'], [0xFFA0, 'Hangul filler'],
  [0x17B4, 'Khmer invisible vowel'], [0x17B5, 'Khmer invisible vowel'],
  [0x180E, 'Mongolian vowel separator'],
  [0x200B, 'zero-width space'], [0x200C, 'zero-width non-joiner'], [0x200D, 'zero-width joiner'],
  [0x200E, 'left-to-right mark'], [0x200F, 'right-to-left mark'],
  [0x202A, 'text direction embedding'], [0x202B, 'text direction embedding'], [0x202C, 'text direction end'],
  [0x202D, 'text direction override'], [0x202E, 'text direction override'],
  [0x2060, 'word joiner'], [0x2061, 'invisible maths operator'], [0x2062, 'invisible maths operator'],
  [0x2063, 'invisible maths operator'], [0x2064, 'invisible maths operator'],
  [0x2066, 'text direction isolate'], [0x2067, 'text direction isolate'], [0x2068, 'text direction isolate'],
  [0x2069, 'text direction isolate end'],
  [0xFEFF, 'zero-width no-break space'],
  [0xFFF9, 'interlinear annotation mark'], [0xFFFA, 'interlinear annotation mark'], [0xFFFB, 'interlinear annotation mark'],
]);

export function charName(cp) {
  if (NAMES.has(cp)) return NAMES.get(cp);
  if ((cp >= 0xFE00 && cp <= 0xFE0F) || (cp >= 0xE0100 && cp <= 0xE01EF)) return 'variation selector';
  if (cp >= 0xE0000 && cp <= 0xE007F) return 'tag character';
  if (cp >= 0x206A && cp <= 0x206F) return 'old formatting character';
  if (cp >= 0x1D173 && cp <= 0x1D17A) return 'musical formatting character';
  if (cp >= 0x180B && cp <= 0x180F) return 'Mongolian formatting character';
  if (cp >= 0x1BCA0 && cp <= 0x1BCA3) return 'shorthand formatting character';
  return 'invisible character';
}

// Every character that draws nothing on screen. Used to remove them before
// matching wording, and to describe them.
export const INVISIBLE_RE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

function isCandidate(cp) {
  if (cp < 0x034F) return false;
  return cp === 0x034F || cp === 0x061C || cp === 0x115F || cp === 0x1160 || cp === 0x17B4 || cp === 0x17B5 ||
    (cp >= 0x180B && cp <= 0x180F) || (cp >= 0x1BCA0 && cp <= 0x1BCA3) || (cp >= 0x200B && cp <= 0x200F) || (cp >= 0x202A && cp <= 0x202E) ||
    (cp >= 0x2060 && cp <= 0x206F) || cp === 0x3164 || (cp >= 0xFE00 && cp <= 0xFE0F) || cp === 0xFEFF ||
    cp === 0xFFA0 || (cp >= 0xFFF9 && cp <= 0xFFFB) || (cp >= 0x1D173 && cp <= 0x1D17A) ||
    (cp >= 0xE0000 && cp <= 0xE007F) || (cp >= 0xE0100 && cp <= 0xE01EF);
}
const isVS = (cp) => (cp >= 0xFE00 && cp <= 0xFE0F) || (cp >= 0xE0100 && cp <= 0xE01EF);
const isTag = (cp) => cp >= 0xE0000 && cp <= 0xE007F;

const PICTO = /\p{Extended_Pictographic}/u;
const EMOJI = /\p{Emoji}/u;
const IDEO = /\p{Ideographic}/u;
const LETTER_OR_MARK = /[\p{L}\p{M}]/u;
const LATIN = /[\p{Script=Latin}0-9]/u;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;

function ch(cp) { return cp == null ? '' : String.fromCodePoint(cp); }
function nonLatinLetter(cp) { const s = ch(cp); return s !== '' && LETTER_OR_MARK.test(s) && !LATIN.test(s); }
function rtlNear(text, i) { return RTL.test(text.slice(Math.max(0, i - 40), i + 40)); }

function prevCp(text, i) {
  if (i <= 0) return null;
  const c = text.charCodeAt(i - 1);
  if (c >= 0xDC00 && c <= 0xDFFF && i >= 2) return text.codePointAt(i - 2);
  return c;
}

// Find invisible characters that may hide or split text.
// Returns { hits: [{ index, length, cp, name }], decoded: [{ start, end, text, via }] }.
// Joiners inside emoji and inside scripts such as Hindi, Gujarati and Persian are normal, so they are not reported.
export function scanInvisible(text) {
  const hits = [];
  const decoded = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const cp = text.codePointAt(i);
    const len = cp > 0xFFFF ? 2 : 1;
    if (!isCandidate(cp)) { i += len; continue; }

    if (isTag(cp)) {
      let j = i; const run = [];
      while (j < n) { const c = text.codePointAt(j); if (!isTag(c)) break; run.push(c); j += 2; }
      const before = prevCp(text, i);
      const flagLike = before === 0x1F3F4 && run.length >= 2 && run.length <= 8 && run[run.length - 1] === 0xE007F &&
        run.slice(0, -1).every((c) => (c >= 0xE0061 && c <= 0xE007A) || (c >= 0xE0030 && c <= 0xE0039));
      if (!flagLike) {
        let s = '';
        for (const c of run) if (c >= 0xE0020 && c <= 0xE007E) s += String.fromCharCode(c - 0xE0000);
        if (/[A-Za-z0-9]/.test(s)) decoded.push({ start: i, end: j, text: s, via: 'tag characters' });
        else for (let k = 0; k < run.length; k++) hits.push({ index: i + 2 * k, length: 2, cp: run[k], name: 'tag character' });
      }
      i = j; continue;
    }

    if (isVS(cp)) {
      let j = i; const run = [];
      while (j < n) { const c = text.codePointAt(j); if (!isVS(c)) break; run.push(c); j += c > 0xFFFF ? 2 : 1; }
      const before = prevCp(text, i);
      const beforeStr = ch(before);
      if (run.length === 1) {
        const ok = (cp === 0xFE0E || cp === 0xFE0F) ? (before != null && EMOJI.test(beforeStr) && !/[A-Za-z]/.test(beforeStr))
          : (cp >= 0xE0100) ? (before != null && IDEO.test(beforeStr))
            : (before != null && !LATIN.test(beforeStr) && !/\s/.test(beforeStr));
        if (!ok) hits.push({ index: i, length: len, cp, name: 'variation selector' });
        i = j; continue;
      }
      const text1 = decodeSelectors(run) || decodeSelectors(run.slice(1));
      if (text1) decoded.push({ start: i, end: j, text: text1, via: 'variation selectors' });
      else { let k = i; for (const c of run) { const l = c > 0xFFFF ? 2 : 1; hits.push({ index: k, length: l, cp: c, name: 'variation selector' }); k += l; } }
      i = j; continue;
    }

    const before = prevCp(text, i);
    const after = i + len < n ? text.codePointAt(i + len) : null;
    let ok = false;
    if (cp === 0x200D || cp === 0x200C) {
      ok = (cp === 0x200D && (PICTO.test(ch(before)) || PICTO.test(ch(after)))) ||
        (nonLatinLetter(before) && nonLatinLetter(after));
    } else if (cp === 0x200E || cp === 0x200F || cp === 0x061C || cp === 0x202A || cp === 0x202B || cp === 0x202C ||
      (cp >= 0x2066 && cp <= 0x2069)) {
      ok = rtlNear(text, i);
    } else if (cp === 0xFEFF) {
      ok = i === 0;
    } else if (cp >= 0x180B && cp <= 0x180F && cp !== 0x180E) {
      // Mongolian variation selectors are normal after Mongolian letters.
      ok = before !== null && before >= 0x1800 && before <= 0x18AF;
    }
    if (!ok) hits.push({ index: i, length: len, cp, name: charName(cp) });
    i += len;
  }
  return { hits, decoded };
}

// Text hidden as variation selectors: each selector stands for one byte.
function decodeSelectors(run) {
  if (run.length < 2) return null;
  const bytes = new Uint8Array(run.length);
  for (let k = 0; k < run.length; k++) {
    const c = run[k];
    bytes[k] = c <= 0xFE0F ? c - 0xFE00 : c - 0xE0100 + 16;
  }
  let s;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
  if (!/[\p{L}\p{N}]/u.test(s)) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B-\u001F\u007F]/.test(s)) return null;
  return s;
}

// Group hits into sets: one set per word (run of non-space characters) that holds them.
export function groupSets(text, hits) {
  const sets = [];
  for (const h of hits) {
    let a = h.index; let b = h.index + h.length;
    let steps = 0;
    while (a > 0 && steps < 60 && !/\s/.test(text[a - 1])) { a--; steps++; }
    steps = 0;
    while (b < text.length && steps < 60 && !/\s/.test(text[b])) { b++; steps++; }
    const last = sets[sets.length - 1];
    if (last && a <= last.end) { last.end = Math.max(last.end, b); last.hits.push(h); }
    else sets.push({ start: a, end: b, hits: [h] });
  }
  return sets;
}

// Show invisible characters as visible markers, for findings and file names.
export function revealInvisible(text) {
  return text.replace(INVISIBLE_RE, (c) => `[${charName(c.codePointAt(0))}]`);
}

export function removeInvisible(text) {
  return text.replace(INVISIBLE_RE, '');
}

// Make text safe to show in one line: show direction and invisible characters, drop control characters.
export function displayLine(text, max = 200) {
  // eslint-disable-next-line no-control-regex
  let s = revealInvisible(String(text)).replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ');
  if (s.length > max) s = `${s.slice(0, max)}…`;
  return s;
}

// ---------------------------------------------------------------- look-alike letters

export function lookalikeMap(rules) {
  const m = new Map();
  for (const r of rules.lookalikes) m.set(r.char, r.looksLike);
  return m;
}

// Prepare text for matching English wording: same shapes, no invisible characters,
// straight quotes, single spaces. Line breaks are kept.
export function normalizeForMatch(text, looks) {
  let s = text.normalize('NFKC').replace(INVISIBLE_RE, '').replace(/\p{Default_Ignorable_Code_Point}/gu, '');
  if (looks && /[^\x00-\x7F]/.test(s)) {
    let out = '';
    for (const c of s) out += looks.get(c) ?? c;
    s = out;
  }
  return s.replace(/[\u2018\u2019\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/[ \t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]{1,1000}/g, ' ')
    .replace(/\r\n?/g, '\n').replace(/\n[ \n]{1,1000}/g, '\n');
}

const WORD_RE = /[\p{L}\p{M}\p{N}]{1,80}/gu;
const HAS_LATIN_LETTER = /\p{Script=Latin}/u;

// Words that mix ordinary letters with letters from another alphabet that look the same.
export function findLookalikes(text, looks) {
  const found = [];
  if (!/[^\x00-\x7F]/.test(text)) return found;
  WORD_RE.lastIndex = 0;
  let m;
  while ((m = WORD_RE.exec(text)) !== null) {
    const w = m[0];
    if (!/[^\x00-\x7F]/.test(w)) continue;
    let hasLook = false; let reads = '';
    const chars = [];
    for (const c of w) {
      const l = looks.get(c);
      if (l) { hasLook = true; chars.push(c); reads += l; } else reads += c;
    }
    if (!hasLook) continue;
    const latinOnly = [...w].filter((c) => !looks.has(c)).join('');
    if (!HAS_LATIN_LETTER.test(latinOnly)) continue;
    found.push({ index: m.index, word: w, reads, chars });
  }
  return found;
}
