// Спільні дрібниці для модулів main.js: екранування, CSRF, формат ціни, тост-повідомлення.
// Логіку формату ціни продубльовано в catalog.js (fmt) — див. CLAUDE.md.

export function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

export function getCsrfToken() {
    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    return csrfMeta ? csrfMeta.getAttribute('content') : '';
}

// «2 000 ₴», «17,07 $»: розряди через пробіл, копійки — лише якщо вони є
export function formatAmount(value) {
    const rounded = Math.round((Number(value) || 0) * 100) / 100;
    const digits = Number.isInteger(rounded) ? 0 : 2;
    return rounded.toLocaleString('uk-UA', { minimumFractionDigits: digits, maximumFractionDigits: 2 });
}

export function formatPriceJS(amountUAH, targetCurrency, rates, symbols) {
    const baseAmount = typeof amountUAH === 'number' ? amountUAH : parseFloat(amountUAH) || 0;
    const currency = (targetCurrency && rates && rates[targetCurrency] && symbols && symbols[targetCurrency])
        ? targetCurrency
        : 'UAH';
    const rate = (rates && rates[currency]) || 1;
    const symbol = (symbols && symbols[currency]) || '₴';

    const formattedAmount = formatAmount(baseAmount * rate);
    return currency === 'UAH' ? `${formattedAmount} ${symbol}` : `${symbol}${formattedAmount}`;
}

export function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const iconClass = type === 'success'
        ? 'fa-solid fa-circle-check'
        : (type === 'error' ? 'fa-solid fa-circle-exclamation' : 'fa-solid fa-heart');

    const toast = document.createElement('div');
    toast.className = `site-toast toast-${type}`;
    toast.innerHTML = `<i class="${iconClass}"></i><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('is-visible'));

    setTimeout(() => {
        toast.classList.remove('is-visible');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// Оптимізоване зображення Cloudinary (копія utils/helpers.js → cldImg): автоформат, автоякість, потрібна ширина
export function cldImg(url, width, quality = 'eco') {
    if (typeof url !== 'string' || !url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
    if (url.includes('/image/upload/f_auto') || url.includes('/image/upload/q_auto')) return url;
    const t = ['f_auto', quality === 'auto' ? 'q_auto' : `q_auto:${quality}`];
    if (width) t.push(`w_${width}`, 'c_limit');
    return url.replace('/image/upload/', `/image/upload/${t.join(',')}/`);
}
