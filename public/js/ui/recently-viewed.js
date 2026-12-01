// «Ви нещодавно переглядали» (views/partials/recently-viewed.ejs).
// Історія — лише в браузері покупця (localStorage), до 10 товарів; сервер і база не потрібні.
// Ціни зберігаються в гривнях і перераховуються в обрану валюту за курсами зі сторінки.
import { escapeHtml, formatPriceJS } from './core.js';

const KEY = 'vuzlyk_recently_viewed_v1';
const MAX_STORED = 10;
const MAX_SHOWN = 8;

function readList() {
    try {
        const list = JSON.parse(localStorage.getItem(KEY) || '[]');
        return Array.isArray(list) ? list.filter(p => p && p.id && p.url && p.name) : [];
    } catch (e) {
        return [];
    }
}

function saveList(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_STORED))); } catch (e) { /* приватний режим / немає місця */ }
}

function parseJSON(value, fallback) {
    try { return value ? JSON.parse(value) : fallback; } catch (e) { return fallback; }
}

function cardHTML(p, currency, rates, symbols) {
    const fmt = v => formatPriceJS(v, currency, rates, symbols);
    let price = typeof p.price === 'number' ? fmt(p.price) : '';
    if (price && typeof p.maxPrice === 'number' && p.maxPrice > p.price) price += `–${fmt(p.maxPrice)}`;
    const url = escapeHtml(p.url);
    const name = escapeHtml(p.name);
    return `
        <article class="product-card recent-card">
            <div class="product-image-wrapper">
                <a href="${url}" aria-label="Переглянути деталі товару ${name}">
                    <img src="${escapeHtml(p.image || '/images/placeholder.svg')}" alt="${name}" width="300" height="400" loading="lazy"
                         onerror="this.onerror=null; this.src='/images/placeholder.svg';">
                    <div class="product-overlay"><span class="view-details-btn">Детальніше</span></div>
                </a>
            </div>
            <div class="product-info">
                <a href="${url}"><h3 title="${name}">${name}</h3></a>
                ${price ? `<p class="price">${price}</p>` : ''}
            </div>
        </article>`;
}

export function initRecentlyViewed() {
    const section = document.querySelector('[data-recently-viewed]');
    if (!section) return;

    let list = readList();
    const current = parseJSON(section.dataset.current, null);

    // Поточний товар — на початок історії (дані оновлюються: назва/ціна могли змінитись)
    if (current && current.id) {
        list = [current, ...list.filter(p => p.id !== current.id)];
        saveList(list);
    }

    const toShow = list.filter(p => !current || p.id !== current.id).slice(0, MAX_SHOWN);
    if (toShow.length === 0) return;

    const currency = section.dataset.currency || 'UAH';
    const rates = parseJSON(section.dataset.rates, { UAH: 1 });
    const symbols = parseJSON(section.dataset.symbols, { UAH: '₴' });
    section.querySelector('[data-recent-list]').innerHTML = toShow.map(p => cardHTML(p, currency, rates, symbols)).join('');
    section.hidden = false;
}
