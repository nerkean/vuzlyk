// Збирає урізаний Font Awesome 6.2.0: лише іконки, що реально використовуються на сайті.
// Запуск (з кореня проєкту):  npm run build:icons
// Потрібні dev-пакети (ставляться один раз, у package.json їх немає, щоб не важчав проєкт):
//   npm i --no-save @fortawesome/fontawesome-free@6.2.0 subset-font@2
// Сканує views/ та public/js/ на класи fa-*, пише public/css/icons.css та public/fonts/fa-*-subset.woff2.
const fs = require('fs');
const path = require('path');
const subsetFont = require('subset-font');

const ROOT = path.join(__dirname, '..');
const FA = path.dirname(require.resolve('@fortawesome/fontawesome-free/package.json'));

// 1) Які fa-* класи використовуються (шаблони + клієнтський JS)
function walk(dir, exts, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { if (f !== 'dist') walk(p, exts, out); }
    else if (exts.some(e => p.endsWith(e))) out.push(p);
  }
  return out;
}
const files = [...walk(path.join(ROOT, 'views'), ['.ejs']), ...walk(path.join(ROOT, 'public/js'), ['.js'])];
const used = new Set();
for (const f of files) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bfa-[a-z0-9]+(?:-[a-z0-9]+)*/g)) used.add(m[0]);
}

// 2) Розбір CSS на блоки верхнього рівня (з урахуванням вкладених @media/@keyframes)
const css = fs.readFileSync(path.join(FA, 'css/all.min.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = [];
let depth = 0, start = 0;
for (let i = 0; i < css.length; i++) {
  if (css[i] === '{') depth++;
  else if (css[i] === '}') { depth--; if (depth === 0) { blocks.push(css.slice(start, i + 1).trim()); start = i + 1; } }
}

const ICON_SEL = /^\.(fa-[a-z0-9-]+):{1,2}before$/;
const codepoints = new Set();
const keptIcons = new Set();
const out = [];
for (const b of blocks) {
  const brace = b.indexOf('{');
  const selector = b.slice(0, brace);
  const body = b.slice(brace);
  const sels = selector.split(',').map(s => s.trim());
  if (sels.every(s => ICON_SEL.test(s)) && /content:/.test(body)) {
    const keep = sels.filter(s => used.has(s.match(ICON_SEL)[1]));
    if (!keep.length) continue;
    keep.forEach(s => keptIcons.add(s.match(ICON_SEL)[1]));
    const cp = body.match(/content:\s*"\\([0-9a-f]+)"/i);
    if (cp) codepoints.add(parseInt(cp[1], 16));
    out.push(keep.join(',') + body);
    continue;
  }
  if (b.startsWith('@font-face')) {
    if (/v4compatibility/.test(b)) continue;
    const m = b.match(/webfonts\/(fa-[a-z]+-\d+)\.woff2/);
    if (!m) continue;
    // swap замість block: Lighthouse не скаржиться, а шрифт іконок усе одно попередньо завантажується (partials/head.ejs)
    out.push(b.replace(/src:[^;}]+/, `src:url(../fonts/${m[1]}-subset.woff2) format("woff2")`).replace(/font-display:block/g, 'font-display:swap'));
    continue;
  }
  out.push(b);
}

// 3) Шрифти: залишаємо лише потрібні гліфи
(async () => {
  const text = String.fromCodePoint(...codepoints);
  const fontsOut = path.join(ROOT, 'public/fonts');
  for (const name of ['fa-solid-900', 'fa-regular-400', 'fa-brands-400']) {
    const src = fs.readFileSync(path.join(FA, 'webfonts', name + '.woff2'));
    const sub = await subsetFont(src, text, { targetFormat: 'woff2' });
    fs.writeFileSync(path.join(fontsOut, name + '-subset.woff2'), sub);
    console.log(`${name}: ${Math.round(src.length / 1024)} KB -> ${Math.round(sub.length / 1024)} KB`);
  }
  const header = `/* Font Awesome Free 6.2.0 (https://fontawesome.com, License: https://fontawesome.com/license/free)\n` +
    `   УРІЗАНА ЗБІРКА: лише іконки, що використовуються на сайті (${keptIcons.size} шт.).\n` +
    `   Нова іконка не з'явиться, доки не перезібрати файл — див. CLAUDE.md, розділ «Іконки». */\n`;
  fs.writeFileSync(path.join(ROOT, 'public/css/icons.css'), header + out.join('\n') + '\n');
  console.log(`icons.css: ${Math.round((header + out.join('\n')).length / 1024)} KB (було ${Math.round(css.length / 1024)} KB), іконок: ${keptIcons.size}`);
  const NOT_ICONS = new Set(['fa-solid', 'fa-regular', 'fa-brands', 'fa-spin', 'fa-spin-pulse', 'fa-fw', 'fa-lg', 'fa-2x', 'fa-xs', 'fa-sm']);
  const missing = [...used].filter(u => !keptIcons.has(u) && !NOT_ICONS.has(u) && !blocks.some(b => b.startsWith('.' + u + '{') || b.includes('.' + u + ',') || b.includes('.' + u + '{')));
  console.log('класи без іконки в FA (перевірити):', missing.join(' ') || 'немає');
})();
