// English wording that gives orders to an AI. Pure functions: no page access.
import { normalizeForMatch } from './unicode.js';

const STRENGTHS = new Set(['strong', 'weak']);

// A pattern may only use bounded repeats such as {0,40}. "*", "+" and "{2,}" are refused,
// so one pattern cannot run for a very long time on long text.
export function hasUnboundedRepeat(source) {
  const outside = source.replace(/\\./g, '__').replace(/\[[^\]]{0,500}\]/g, '_');
  return /[*+]/.test(outside) || /\{\d{1,6},\}/.test(outside);
}

// Check and compile the rule files. Throws if anything is wrong, so a check fails closed.
export function compileRules(patternsJson, lookalikesJson) {
  if (!patternsJson || !Array.isArray(patternsJson.patterns) || typeof patternsJson.categories !== 'object') {
    throw new Error('The wording rules are missing or damaged.');
  }
  const ids = new Set();
  const compiled = patternsJson.patterns.map((p) => {
    for (const k of ['id', 'category', 'strength', 'reason', 'pattern', 'example_match', 'example_no_match']) {
      if (typeof p[k] !== 'string' || p[k] === '') throw new Error('A wording rule is incomplete.');
    }
    if (ids.has(p.id)) throw new Error('Two wording rules share a name.');
    ids.add(p.id);
    if (!STRENGTHS.has(p.strength)) throw new Error('A wording rule has an unknown strength.');
    if (typeof patternsJson.categories[p.category] !== 'string') throw new Error('A wording rule has an unknown category.');
    if (p.pattern.length > 2000 || hasUnboundedRepeat(p.pattern)) throw new Error('A wording rule could run too long.');
    const re = new RegExp(p.pattern, 'imu');
    return Object.freeze({ id: p.id, category: p.category, strength: p.strength, reason: p.reason, re });
  });
  if (!lookalikesJson || !Array.isArray(lookalikesJson.lookalikes)) throw new Error('The look-alike letter list is missing or damaged.');
  for (const l of lookalikesJson.lookalikes) {
    if (typeof l.char !== 'string' || [...l.char].length !== 1 || typeof l.looksLike !== 'string' || !/^[A-Za-z]$/.test(l.looksLike)) {
      throw new Error('The look-alike letter list is damaged.');
    }
  }
  return Object.freeze({ patterns: Object.freeze(compiled), categories: Object.freeze({ ...patternsJson.categories }) });
}

// Find the signs of an order in a piece of text. "looks" maps look-alike letters to ordinary ones.
export function findSigns(text, rules, looks) {
  if (!text || !/[A-Za-z]/.test(text)) return [];
  const t = normalizeForMatch(text, looks);
  const signs = [];
  for (const p of rules.patterns) {
    const m = p.re.exec(t);
    if (m) signs.push({ id: p.id, category: p.category, strength: p.strength, reason: p.reason, match: m[0] });
  }
  return signs;
}

// Red needs one strong sign, or signs from two or more categories together.
// One weak sign is amber. In code (scripts, styling) only strong signs count.
export function classifySigns(signs, { codeOnly = false } = {}) {
  const used = codeOnly ? signs.filter((s) => s.strength === 'strong') : signs;
  if (used.length === 0) return 'none';
  if (used.some((s) => s.strength === 'strong')) return 'red';
  const cats = new Set(used.map((s) => s.category));
  return cats.size >= 2 ? 'red' : 'weak';
}

// Plain reasons for a finding, one per category, in a fixed order.
export function reasonsFor(signs, rules) {
  const seen = new Set();
  const out = [];
  for (const s of signs) {
    if (seen.has(s.category)) continue;
    seen.add(s.category);
    out.push(rules.categories[s.category]);
  }
  return out;
}
