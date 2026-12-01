// Слайдер на головній. Винесено з main.js в окремий бандл (dist/home-slider.bundle.js),
// бо Swiper важить ~83 КБ і потрібен лише на головній. Стилі Swiper підключаються в index.ejs з CDN.
import Swiper from 'swiper';
import { Autoplay, EffectFade, Pagination } from 'swiper/modules';

document.addEventListener('DOMContentLoaded', () => {
    const heroSwiperElement = document.querySelector('.hero-swiper');
    if (!heroSwiperElement) return;

    new Swiper('.hero-swiper', {
        modules: [Autoplay, EffectFade, Pagination],
        loop: true,
        effect: 'fade',
        fadeEffect: { crossFade: true },
        autoplay: { delay: 5000, disableOnInteraction: false },
        speed: 1000,
        pagination: { el: '.swiper-pagination', clickable: true },
        allowTouchMove: false,
    });
});
