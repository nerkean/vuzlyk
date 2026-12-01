// Урізає «латинські» файли шрифтів (Google Fonts latin-subset) до того, що реально є на сайті:
// базова латиниця, цифри, пробіли, лапки «», тире, апостроф, ₴/€/№ тощо. Кирилиця — в окремих *-cyrillic.woff2.
//   public/fonts/montserrat-var-latin.woff2 → public/fonts/montserrat-var-latin-min.woff2 (аналогічно roboto)
// Вихідні файли не змінюються. Діапазон UNICODE_RANGE має збігатися з unicode-range у @font-face (common.css).
//
// Запуск (subset-font не в залежностях):
//   npm i --no-save subset-font@2 && node scripts/build-latin-fonts.js
const fs = require('fs');
const path = require('path');
const subsetFont = require('subset-font');

const FONTS = path.join(__dirname, '..', 'public', 'fonts');

// Діапазони — і для обрізки, і для unicode-range у CSS
const RANGES = [
    [0x0020, 0x007E],          // базова латиниця, цифри, розділові знаки
    [0x00A0, 0x00A0],          // нерозривний пробіл
    [0x00A9, 0x00A9],          // ©
    [0x00AB, 0x00AB],          // «
    [0x00AE, 0x00AE],          // ®
    [0x00B0, 0x00B0],          // °
    [0x00B7, 0x00B7],          // ·
    [0x00BB, 0x00BB],          // »
    [0x00D7, 0x00D7],          // ×
    [0x02BC, 0x02BC],          // ʼ (український апостроф)
    [0x2000, 0x200F],          // типографські пробіли
    [0x2010, 0x2027],          // дефіси, тире – —, лапки ‘ ’ “ ” „, •, …
    [0x2030, 0x203A],          // ‰ ‹ ›
    [0x20AC, 0x20AC],          // €
    [0x2122, 0x2122],          // ™
    [0x2190, 0x2193],          // стрілки
    [0x2212, 0x2212],          // −
];

const text = RANGES.map(([a, b]) => {
    let s = '';
    for (let c = a; c <= b; c++) s += String.fromCodePoint(c);
    return s;
}).join('');

const unicodeRange = RANGES.map(([a, b]) => {
    const h = n => 'U+' + n.toString(16).toUpperCase().padStart(4, '0');
    return a === b ? h(a) : `${h(a)}-${b.toString(16).toUpperCase().padStart(4, '0')}`;
}).join(', ');

(async () => {
    for (const name of ['montserrat-var-latin', 'roboto-var-latin']) {
        const src = fs.readFileSync(path.join(FONTS, `${name}.woff2`));
        // variationAxes не передаємо — усі насиченості (wght) зберігаються
        const out = await subsetFont(src, text, { targetFormat: 'woff2' });
        fs.writeFileSync(path.join(FONTS, `${name}-min.woff2`), out);
        console.log(`${name}: ${Math.round(src.length / 1024)} KB → ${Math.round(out.length / 1024)} KB`);
    }
    console.log('\nunicode-range для common.css:\n' + unicodeRange);
})();
