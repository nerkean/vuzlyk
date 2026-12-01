// Плавний перехід «фото з картки → фото на сторінці товару» (View Transitions між сторінками, CSS — у common.css).
// Браузер морфить елементи з однаковим view-transition-name на старій і новій сторінці.
// На сторінці товару ім'я product-photo має #mainProductImage; тут ми даємо його фото картки, по якій клікнули.
// Ім'я має бути унікальним на сторінці — інакше браузер скасує весь перехід, тому прибираємо його з інших елементів.

const NAME = 'product-photo';

function clearNames() {
    document.querySelectorAll('[data-vt-named]').forEach(el => {
        el.style.viewTransitionName = '';
        delete el.dataset.vtNamed;
    });
}

export function initPageTransitions() {
    // Без підтримки переходів між сторінками нічого не робимо
    if (!('onpagereveal' in window)) return;

    document.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest('a[href^="/product/"]');
        if (!link || link.target === '_blank') return;

        const card = link.closest('.product-card, [data-vt-card]');
        const img = (card || link).querySelector('img');
        if (!img || !img.complete || !img.naturalWidth) return;

        clearNames();
        // На сторінці товару (блок «Вам також може сподобатися») головне фото вже має це ім'я
        const mainImage = document.getElementById('mainProductImage');
        if (mainImage && mainImage !== img) {
            mainImage.style.viewTransitionName = 'none';
            mainImage.dataset.vtNamed = '1';
        }
        img.style.viewTransitionName = NAME;
        img.dataset.vtNamed = '1';
    });

    // Повернення «Назад» зі збереженої сторінки (bfcache) — прибрати тимчасові імена
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) clearNames();
    });
}
