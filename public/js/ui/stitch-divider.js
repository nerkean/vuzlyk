// «Прошивання» орнаменту під заголовками секцій (.section-title, CSS — у common.css).
// Заголовки, що вже видно при завантаженні, не чіпаємо (щоб не блимали) — анімуються лише ті,
// до яких користувач догортає.

export function initStitchDividers() {
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const titles = [...document.querySelectorAll('.section-title')]
        .filter(el => el.getBoundingClientRect().top > window.innerHeight);
    if (titles.length === 0) return;

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.remove('stitch-pending');
            observer.unobserve(entry.target);
        });
    }, { rootMargin: '0px 0px -12% 0px' });

    titles.forEach(el => {
        el.classList.add('stitch-pending');
        observer.observe(el);
    });
}
