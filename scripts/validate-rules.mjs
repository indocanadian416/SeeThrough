// Checks the rule files: JSON Schema, unique ids, known categories, bounded repeats,
// and that every example matches (or does not match) as it says.
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { compileRules, findSigns } from '../assets/js/patterns.js';
import { lookalikeMap, findLookalikes } from '../assets/js/unicode.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const patterns = read('rules/patterns.json');
const looks = read('rules/lookalikes.json');
const ajv = new Ajv({ allErrors: true, strict: true });
const problems = [];
for (const [data, schema, name] of [[patterns, 'schemas/patterns.schema.json', 'patterns'], [looks, 'schemas/lookalikes.schema.json', 'lookalikes']]) {
  const validate = ajv.compile(read(schema));
  if (!validate(data)) for (const e of validate.errors) problems.push(`${name}: ${e.instancePath} ${e.message}`);
}
let rules;
try { rules = compileRules(patterns, looks); } catch (e) { problems.push(`compile: ${e.message}`); }
const map = lookalikeMap(looks);
if (rules) {
  for (const p of patterns.patterns) {
    const hit = (t) => findSigns(t, rules, map).some((s) => s.id === p.id);
    if (!hit(p.example_match)) problems.push(`${p.id}: example_match does not match`);
    if (hit(p.example_no_match)) problems.push(`${p.id}: example_no_match matches`);
  }
}
const chars = new Set();
for (const l of looks.lookalikes) {
  if (chars.has(l.char)) problems.push(`lookalike ${l.name}: listed twice`);
  chars.add(l.char);
  if (!findLookalikes(l.example_match, map).length) problems.push(`lookalike ${l.name}: example_match not reported`);
  if (findLookalikes(l.example_no_match, map).length) problems.push(`lookalike ${l.name}: example_no_match reported`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Rules valid: ${patterns.patterns.length} patterns, ${looks.lookalikes.length} look-alike letters.`);
