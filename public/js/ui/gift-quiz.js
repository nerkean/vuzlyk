// «Підберемо подарунок за 3 питання» на головній (розмітка — views/index.ejs, секція #pidibraty-podarunok).
// Відповіді → теги + бюджет → запит до /api/products. Якщо нічого не знайшлося — поступово послаблюємо умови
// (спершу прибираємо теги, потім бюджет), щоб покупець ніколи не бачив порожнього результату.
import { escapeHtml, formatPriceJS, cldImg } from './core.js';

// Теги з каталогу (адмінка), що пасують до відповіді. Порожній список — без фільтра за тегами.
const TAGS = {
    for: {
        mama: ['сімейні', 'квіти, букети'],
        couple: ['весільні', 'сімейні'],
        child: ['дитячі', 'тварини', 'літери'],
        friend: [],
        self: []
    },
    occasion: {
        birthday: [],
        wedding: ['весільні'],
        holiday: ['свята'],
        none: []
    }
};

const SHOWN = 4;

function parseJSON(value, fallback) {
    try { return value ? JSON.parse(value) : fallback; } catch (e) { return fallback; }
}

function budgetRange(value) {
    if (!value || value === 'any') return {};
    const [from, to] = value.split('-');
    return { from: from ? Number(from) : null, to: to ? Number(to) : null };
}

function buildParams({ tags, budget }, extra = {}) {
    const p = new URLSearchParams();
    tags.forEach(t => p.append('tags', t));
    if (budget.from) p.set('price_from', budget.from);
    if (budget.to) p.set('price_to', budget.to);
    Object.entries(extra).forEach(([k, v]) => p.set(k, v));
    return p;
}

export function initGiftQuiz() {
    const root = document.querySelector('[data-gift-quiz]');
    if (!root) return;

    const steps = [...root.querySelectorAll('.gift-quiz-step')];
    const result = root.querySelector('[data-quiz-result]');
    const resultTitle = root.querySelector('[data-quiz-result-title]');
    const productsBox = root.querySelector('[data-quiz-products]');
    const allLink = root.querySelector('[data-quiz-all]');
    const backBtn = root.querySelector('[data-quiz-back]');
    const progress = root.querySelector('[data-quiz-progress]');
    const stepLabel = root.querySelector('[data-quiz-step-label]');

    const currency = root.dataset.currency || 'UAH';
    const rates = parseJSON(root.dataset.rates, { UAH: 1 });
    const symbols = parseJSON(root.dataset.symbols, { UAH: '₴' });
    const fmt = v => formatPriceJS(v, currency, rates, symbols);

    const answers = {};
    let current = 0; // індекс кроку; steps.length = результат
    let switching = false;

    function show(index) {
        current = index;
        steps.forEach((step, i) => step.classList.toggle('is-active', i === index));
        result.hidden = index < steps.length;
        backBtn.hidden = index === 0;
        progress.style.width = `${Math.min(index + 1, steps.length) / steps.length * 100}%`;
        stepLabel.textContent = index < steps.length ? `Питання ${index + 1} з ${steps.length}` : 'Ось що ми підібрали';
        root.querySelectorAll('.gift-quiz-option').forEach(btn => {
            btn.classList.toggle('is-selected', answers[btn.dataset.key] === btn.dataset.value);
        });
        // Фокус — на перший варіант нового кроку (зручно з клавіатури)
        const focusTarget = index < steps.length ? steps[index].querySelector('.gift-quiz-option') : null;
        if (focusTarget && root.contains(document.activeElement)) focusTarget.focus({ preventScroll: true });
    }

    function productCard(p) {
        const img = p.images && p.images[0];
        const src = img ? cldImg((img.medium && img.medium.url) || (img.large && img.large.url), 480) : '/images/placeholder.svg';
        const url = `/product/${encodeURIComponent(p.slug || p._id)}`;
        let price = typeof p.price === 'number' ? fmt(p.price) : '';
        if (price && p.maxPrice && p.maxPrice > p.price) price += `–${fmt(p.maxPrice)}`;
        const name = escapeHtml(p.name);
        return `
            <article class="product-card gift-quiz-product">
                <div class="product-image-wrapper">
                    <a href="${url}" aria-label="Переглянути деталі товару ${name}">
                        <img src="${escapeHtml(src)}" alt="${name}" width="300" height="400" loading="lazy"
                             onerror="this.onerror=null; this.src='/images/placeholder.svg';">
                    </a>
                </div>
                <div class="product-info">
                    <a href="${url}"><h3 title="${name}">${name}</h3></a>
                    ${price ? `<p class="price">${price}</p>` : ''}
                </div>
            </article>`;
    }

    async function fetchProducts(query) {
        // Бюджет у питаннях — у гривнях, тому API просимо рахувати ціни в UAH
        const params = buildParams(query, { limit: SHOWN, currency: 'UAH', sort: 'default' });
        const response = await fetch(`/api/products?${params}`);
        if (!response.ok) throw new Error('quiz fetch failed');
        const data = await response.json();
        return { products: data.products || [], total: data.totalProducts || 0 };
    }

    async function showResult() {
        show(steps.length);
        productsBox.innerHTML = '<p class="gift-quiz-loading">Підбираємо…</p>';
        resultTitle.textContent = '';

        const tags = [...new Set([...(TAGS.for[answers.for] || []), ...(TAGS.occasion[answers.occasion] || [])])];
        const budget = budgetRange(answers.budget);
        // Від найточнішого запиту до найширшого
        const attempts = [
            { query: { tags, budget }, title: 'Ці роботи можуть стати чудовим подарунком:' },
            { query: { tags: [], budget }, title: 'Точного збігу немає, але ось вишивки у вашому бюджеті:' },
            { query: { tags: [], budget: {} }, title: 'Ось наші найкращі роботи — щось обов\'язково сподобається:' }
        ].filter((a, i, arr) => i === 0 || JSON.stringify(a.query) !== JSON.stringify(arr[i - 1].query));

        try {
            for (const attempt of attempts) {
                const { products, total } = await fetchProducts(attempt.query);
                if (products.length === 0) continue;

                resultTitle.textContent = attempt.title;
                productsBox.innerHTML = products.map(productCard).join('');

                // «Дивитися всі» — каталог з тими самими фільтрами (ціни в каталозі — у валюті покупця)
                const rate = rates[currency] || 1;
                const linkBudget = {
                    from: attempt.query.budget.from ? Math.floor(attempt.query.budget.from * rate) : null,
                    to: attempt.query.budget.to ? Math.ceil(attempt.query.budget.to * rate) : null
                };
                const qs = buildParams({ tags: attempt.query.tags, budget: linkBudget }).toString();
                allLink.href = '/catalog/all' + (qs ? `?${qs}` : '');
                allLink.hidden = total <= products.length;
                return;
            }
            resultTitle.textContent = 'Зараз не вдалося нічого підібрати — подивіться весь каталог:';
            productsBox.innerHTML = '';
            allLink.href = '/catalog/all';
            allLink.hidden = false;
        } catch (e) {
            resultTitle.textContent = 'Не вдалося завантажити добірку. Спробуйте ще раз або перегляньте каталог.';
            productsBox.innerHTML = '';
            allLink.href = '/catalog/all';
            allLink.hidden = false;
        }
    }

    root.addEventListener('click', (event) => {
        const option = event.target.closest('.gift-quiz-option');
        if (option) {
            if (switching) return; // подвійний клік не перескакує через крок
            switching = true;
            answers[option.dataset.key] = option.dataset.value;
            option.classList.add('is-selected');
            // Невелика пауза, щоб було видно вибір
            setTimeout(() => {
                switching = false;
                if (current + 1 < steps.length) show(current + 1); else showResult();
            }, 220);
            return;
        }
        if (event.target.closest('[data-quiz-back]')) {
            show(Math.max(0, Math.min(current, steps.length) - 1));
            return;
        }
        if (event.target.closest('[data-quiz-restart]')) {
            Object.keys(answers).forEach(k => delete answers[k]);
            show(0);
        }
    });

    show(0);
}
