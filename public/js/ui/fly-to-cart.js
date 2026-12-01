// «Політ» мініатюри товару в іконку кошика після «В кошик».
// Повертає Promise, що виконується після прильоту (або одразу, якщо анімація неможлива / вимкнена в системі).

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Звідки летимо: фото картки, головне фото товару (кнопка на сторінці товару чи в липкій панелі)
function findSourceImage(button) {
    const card = button.closest('.product-card, [data-vt-card]');
    const fromCard = card && card.querySelector('img');
    if (fromCard) return fromCard;
    return document.getElementById('mainProductImage');
}

function isVisible(rect) {
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

export function flyToCart(button) {
    const target = document.querySelector('.header-cart');
    const img = button && findSourceImage(button);
    if (reduceMotion() || !target || !img || !img.currentSrc || typeof img.animate !== 'function') return Promise.resolve();

    const to = target.getBoundingClientRect();
    if (!isVisible(to)) return Promise.resolve();

    // Летимо з фото; якщо його вже не видно (телефон: кнопка нижче фото) — з самої кнопки, меншою мініатюрою
    const imgRect = img.getBoundingClientRect();
    const fromImage = isVisible(imgRect);
    const from = fromImage ? imgRect : button.getBoundingClientRect();
    if (!isVisible(from)) return Promise.resolve();

    // Квадратна мініатюра з центру фото (або кнопки)
    const size = fromImage ? Math.min(from.width, from.height, 220) : 72;
    const startX = from.left + from.width / 2 - size / 2;
    const startY = from.top + from.height / 2 - size / 2;
    const dx = to.left + to.width / 2 - (startX + size / 2);
    const dy = to.top + to.height / 2 - (startY + size / 2);

    const flyer = document.createElement('img');
    flyer.src = img.currentSrc;
    flyer.alt = '';
    flyer.setAttribute('aria-hidden', 'true');
    flyer.className = 'fly-to-cart';
    Object.assign(flyer.style, { left: `${startX}px`, top: `${startY}px`, width: `${size}px`, height: `${size}px` });
    document.body.appendChild(flyer);

    // Плавна дуга: спершу більше вбік, потім угору до кошика (кошик у шапці — вище екрана не вилітаємо)
    const animation = flyer.animate([
        { transform: 'translate(0, 0) scale(1)', opacity: 1, borderRadius: '18px' },
        { transform: `translate(${dx * 0.6}px, ${dy * 0.25}px) scale(0.5)`, opacity: 1, borderRadius: '40%', offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.12)`, opacity: 0.35, borderRadius: '50%' }
    ], { duration: 680, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' });

    return animation.finished.catch(() => {}).then(() => {
        flyer.remove();
        target.classList.remove('cart-received');
        void target.offsetWidth; // перезапуск анімації
        target.classList.add('cart-received');
    });
}
