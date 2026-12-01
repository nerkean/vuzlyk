// Слайдер на головній. Винесено з main.js в окремий бандл (dist/home-slider.bundle.js),
// бо Swiper важить ~83 КБ і потрібен лише на головній. Стилі Swiper — /vendor/swiper/swiper.min.css.
//
// Швидкість (LCP на телефонах): перший слайд — звичайна <img> у HTML і видно його без Swiper.
// Тому Swiper запускаємо ПІСЛЯ завантаження сторінки (подія load), щоб його ініціалізація не займала
// головний потік, поки браузер малює головне зображення. Слайди 2 і 3 приходять без src (data-src
// у index.ejs) і довантажуються тоді ж — не відбирають канал у першого слайда.
import Swiper from 'swiper';
import { Autoplay, EffectFade, Pagination } from 'swiper/modules';

function loadRestSlides(root) {
    root.querySelectorAll('img[data-src]').forEach(img => {
        if (img.dataset.srcset) img.srcset = img.dataset.srcset;
        img.src = img.dataset.src;
        img.removeAttribute('data-src');
        img.removeAttribute('data-srcset');
    });
}

function initHeroSlider() {
    const heroSwiperElement = document.querySelector('.hero-swiper');
    if (!heroSwiperElement) return;

    loadRestSlides(heroSwiperElement);
    new Swiper(heroSwiperElement, {
        modules: [Autoplay, EffectFade, Pagination],
        loop: true,
        effect: 'fade',
        fadeEffect: { crossFade: true },
        autoplay: { delay: 5000, disableOnInteraction: false },
        speed: 1000,
        pagination: { el: '.swiper-pagination', clickable: true },
        allowTouchMove: false,
    });
}

if (document.readyState === 'complete') initHeroSlider();
else window.addEventListener('load', initHeroSlider, { once: true });
