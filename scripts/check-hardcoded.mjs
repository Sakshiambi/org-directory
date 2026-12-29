// Guards FR5 and FR6: fails if a component has a hardcoded colour/size or a
// visible string, or if a translation key used in a template is missing.
//
// Run: npm run check:hardcoded
// Heuristic, not a parser: it catches the habit slipping, not every case.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SRC = join(ROOT, 'src');
const TOKENS = join(SRC, 'styles', 'tokens.css');

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

const problems = [];
const report = (file, line, message) => problems.push(`${relative(ROOT, file)}:${line}  ${message}`);

// Inline `styles:`/`template:` in .ts files are checked too.
const inlineBlock = (source, key) => {
  const match = source.match(new RegExp(`${key}:\\s*\`([\\s\\S]*?)\``));
  return match ? match[1] : null;
};

// --- FR6: raw values outside tokens.css -------------------------------------
const RAW_VALUE = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\b\d*\.?\d+(px|rem|em)\b/i;
for (const file of files(SRC)) {
  if (file === TOKENS) continue;
  let css = null;
  if (file.endsWith('.css')) css = readFileSync(file, 'utf8');
  else if (file.endsWith('.ts') && !file.endsWith('.spec.ts')) css = inlineBlock(readFileSync(file, 'utf8'), 'styles');
  if (!css) continue;
  css.split('\n').forEach((text, i) => {
    const code = text.replace(/\/\*.*?\*\//g, '');
    // 1px/-1px in the standard visually-hidden utility are not design values.
    if (/^\s*(inline-size|block-size|margin):\s*-?1px;/.test(code)) return;
    if (RAW_VALUE.test(code)) report(file, i + 1, `raw value, use a token: ${text.trim()}`);
  });
}

// --- FR5: visible text in templates -------------------------------------------
const dictionary = JSON.parse(readFileSync(join(ROOT, 'public', 'i18n', 'en.json'), 'utf8'));
const hasKey = (key) => key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), dictionary) !== undefined;

for (const file of files(SRC)) {
  let html = null;
  if (file.endsWith('.html') && !file.endsWith('index.html')) html = readFileSync(file, 'utf8');
  else if (file.endsWith('.ts') && !file.endsWith('.spec.ts')) html = inlineBlock(readFileSync(file, 'utf8'), 'template');
  if (!html) continue;

  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\{\{[\s\S]*?\}\}/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/<[^>]*>/g, (m) => m.replace(/[^\n]/g, ' '))
    // Control flow: "@if (...) {", "} @else {", "@for (...; track x) {" up to the block brace.
    .replace(/@\w+[^{]*\{|\}/g, (m) => m.replace(/[^\n]/g, ' '));
  stripped.split('\n').forEach((text, i) => {
    if (/\p{L}/u.test(text)) report(file, i + 1, `visible text outside the translation file: "${text.trim()}"`);
  });

  html.split('\n').forEach((text, i) => {
    if (/\s(aria-label|title|placeholder|alt)="[^"]*\p{L}/u.test(text)) {
      report(file, i + 1, `literal user-facing attribute, bind a translation: ${text.trim()}`);
    }
  });

  for (const [, key] of html.matchAll(/'([a-zA-Z]+(?:\.[a-zA-Z]+)+)'\s*\|\s*t\b/g)) {
    if (!hasKey(key)) report(file, html.slice(0, html.indexOf(key)).split('\n').length, `missing translation key: ${key}`);
  }
}

if (problems.length) {
  console.error(`Found ${problems.length} problem(s):\n` + problems.join('\n'));
  process.exit(1);
}
console.log('No hardcoded colours, sizes or strings found.');
