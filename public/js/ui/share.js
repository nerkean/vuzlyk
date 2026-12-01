// Кнопка «Поділитися» (.product-share-btn на сторінці товару).
// Телефон/планшет із Web Share API — системне меню (Viber, Telegram, Instagram…);
// інакше — копіюємо посилання в буфер і показуємо повідомлення.
import { showToast } from './core.js';

async function copyLink(url) {
    try {
        await navigator.clipboard.writeText(url);
        showToast('Посилання скопійовано', 'success');
    } catch (e) {
        // Буфер недоступний (старий браузер / http) — показуємо адресу, щоб її можна було скопіювати вручну
        window.prompt('Скопіюйте посилання:', url);
    }
}

export function initShareButtons() {
    document.addEventListener('click', async (event) => {
        const button = event.target.closest('.product-share-btn');
        if (!button) return;

        const url = button.dataset.shareUrl || window.location.href;
        const title = button.dataset.shareTitle || document.title;

        if (navigator.share) {
            try {
                await navigator.share({ title, text: `${title} — вишивка ручної роботи «Вузлик до вузлика»`, url });
            } catch (e) {
                // Користувач закрив меню — нічого не робимо; інша помилка — копіюємо посилання
                if (e && e.name !== 'AbortError') copyLink(url);
            }
            return;
        }
        copyLink(url);
    });
}
