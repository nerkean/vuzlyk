// Мінімізує CSS для продакшену:
//   public/css/*.css            → public/dist/css/*.css   (крім admin.css — адмінка підключає свій файл напряму,
//                                                          та icons.css — він уже згенерований компактним)
// У проді views/partials/head.ejs підставляє /dist/css/... замість /css/...
const fs = require('fs');
const path = require('path');
const CleanCSS = require('clean-css');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'public/css');
const OUT = path.join(ROOT, 'public/dist/css');
fs.mkdirSync(OUT, { recursive: true });

const minifier = new CleanCSS({ level: 1 });
let before = 0, after = 0;
for (const file of fs.readdirSync(SRC).filter(f => f.endsWith('.css') && !['admin.css', 'icons.css'].includes(f))) {
    const input = fs.readFileSync(path.join(SRC, file), 'utf8');
    // Файл переїжджає на рівень глибше (css/ → dist/css/), тому url(../fonts/...) → url(../../fonts/...)
    const result = minifier.minify(input.replace(/url\((['"]?)\.\.\/fonts\//g, 'url($1../../fonts/'));
    if (result.errors.length) throw new Error(`${file}: ${result.errors.join('; ')}`);
    fs.writeFileSync(path.join(OUT, file), result.styles);
    before += input.length; after += result.styles.length;
}


console.log(`CSS: ${Math.round(before / 1024)} KB → ${Math.round(after / 1024)} KB (public/dist/css/)`);
