// Copies only the public files into _site for GitHub Pages. Tests, scripts and docs stay out.
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { PUBLIC_FILES, PUBLIC_DIRS } from './public-files.mjs';

const root = new URL('../', import.meta.url);
const out = new URL('_site/', root);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of [...PUBLIC_FILES, ...PUBLIC_DIRS]) {
  const src = new URL(f, root);
  if (!existsSync(src)) { console.error(`Missing public file: ${f}`); process.exit(1); }
  cpSync(src, new URL(f, out), { recursive: true });
}
console.log(`Collected ${PUBLIC_FILES.length} files and ${PUBLIC_DIRS.length} folders into _site/`);
