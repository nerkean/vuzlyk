// Вбудовування CSS у <style> (лише прод): прибирає блокуючі запити до стилів — сторінка
// малюється одразу після отримання HTML. Використовується в views/partials/head.ejs.
// Файли читаються з диска один раз і тримаються в пам'яті (на проді вони змінюються лише з деплоєм/перезапуском).
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');
const cache = new Map();

// Відносні url(...) у CSS рахуються від адреси файлу стилів; після вбудовування — від адреси сторінки.
// Тому переписуємо їх в абсолютні (url(../../fonts/x.woff2) у /dist/css/common.css → url(/fonts/x.woff2)).
function absolutizeUrls(css, href) {
    const dir = path.posix.dirname(href);
    return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote, url) => {
        if (/^(data:|https?:|\/|#)/i.test(url)) return match;
        return `url(${quote}${path.posix.join(dir, url)}${quote})`;
    });
}

/**
 * @param {string} href — шлях, за яким файл віддається статикою, напр. '/dist/css/common.css'
 * @returns {string|null} — вміст CSS або null (файлу немає → head.ejs підключить звичайний <link>)
 */
function getInlineCss(href) {
    if (cache.has(href)) return cache.get(href);
    let css = null;
    const file = path.join(PUBLIC, href);
    if (file.startsWith(PUBLIC + path.sep) && file.endsWith('.css') && fs.existsSync(file)) {
        css = absolutizeUrls(fs.readFileSync(file, 'utf8'), href)
            .replace(/<\/style/gi, '<\\/style'); // щоб текст у CSS не закрив тег <style>
    }
    cache.set(href, css);
    return css;
}

module.exports = { getInlineCss };
