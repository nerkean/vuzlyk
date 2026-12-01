function escapeRegex(text) {
    return String(text || '').replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

function escapeHtml(unsafe) {
    return String(unsafe || '')
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Оптимізоване зображення Cloudinary: автоформат (AVIF/WebP), автоякість і потрібна ширина.
// Не-Cloudinary адреси (локальні картинки, заглушки) повертаються без змін.
// quality: 'eco' (за замовчуванням — картки, мініатюри; ~-15% до ваги) або 'auto' (сторінка товару, де важлива деталізація).
// Копія для браузера — у public/js/catalog.js (cldImg).
function cldImg(url, width, quality = 'eco') {
    if (typeof url !== 'string' || !url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
    if (url.includes('/image/upload/f_auto') || url.includes('/image/upload/q_auto')) return url; // вже оптимізовано
    const t = ['f_auto', quality === 'auto' ? 'q_auto' : `q_auto:${quality}`];
    if (width) t.push(`w_${width}`, 'c_limit');
    return url.replace('/image/upload/', `/image/upload/${t.join(',')}/`);
}

// srcset з кількох ширин: cldSrcset(url, [400, 600, 800])
function cldSrcset(url, widths, quality) {
    return widths.map(w => `${cldImg(url, w, quality)} ${w}w`).join(', ');
}


// Опис товару з адмінки (звичайний текст) → акуратна розмітка:
//   абзаци; рядки «Щось:» → підзаголовки; рядки з ●/•/-/–/*/✔ → список (навіть через порожні рядки);
//   «1. …» → нумерований список; у пунктах «Розмір: 10 см» ключ виділяється жирним.
// Якщо в описі вже є HTML-блоки (<p>, <ul>, <h3>…) — повертається як є (стара поведінка: \n → <br>).
// Текст не екранується, як і раніше: опис пише лише адмін.
function formatDescription(text) {
    if (typeof text !== 'string' || !text.trim()) return '';
    if (/<(p|ul|ol|h[1-6]|div|table)[\s>]/i.test(text)) return text.replace(/\n/g, '<br>');

    const lines = text.replace(/\r\n?/g, '\n').replace(/[\u200B-\u200D\uFEFF]/g, '').split('\n').map(l => l.trim());
    const BULLET = /^[●•▪◦\-–*✔✓]\s*/;
    const NUMBER = /^\d{1,2}[.)]\s+/;
    const keyValue = item => item.replace(/^([^:]{2,32}):\s+(.+)$/, '<strong>$1:</strong> $2');
    const isHeading = (line, next) =>
        line.length <= 60 && !BULLET.test(line) && !NUMBER.test(line) &&
        (/:$/.test(line) || (!/[.!?…"»)]$/.test(line) && next !== undefined && next !== '' && line.split(' ').length <= 8));

    const out = [];
    let list = null, para = [];
    const flushPara = () => { if (para.length) { out.push('<p>' + para.join('<br>') + '</p>'); para = []; } };
    const flushList = () => { if (list) { out.push('<' + list.tag + '>' + list.items.map(i => '<li>' + keyValue(i) + '</li>').join('') + '</' + list.tag + '>'); list = null; } };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line) {
            flushPara();
            // порожній рядок між пунктами не розриває список
            const nextNonEmpty = lines.slice(i + 1).find(l => l);
            if (list && nextNonEmpty && (list.tag === 'ul' ? BULLET : NUMBER).test(nextNonEmpty)) continue;
            flushList();
            continue;
        }
        const tag = BULLET.test(line) ? 'ul' : NUMBER.test(line) ? 'ol' : null;
        if (tag) {
            flushPara();
            if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
            list.items.push(line.replace(tag === 'ul' ? BULLET : NUMBER, ''));
            continue;
        }
        flushList();
        if (!para.length && isHeading(line, lines[i + 1])) { out.push('<h3 class="description-subheading">' + line.replace(/:$/, '') + '</h3>'); continue; }
        para.push(line);
    }
    flushPara(); flushList();
    return out.join('\n');
}

module.exports = { escapeRegex, escapeHtml, cldImg, cldSrcset, formatDescription };
