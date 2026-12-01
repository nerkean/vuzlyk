const axios = require('axios');

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

async function sendTelegramOrderNotification(order) {
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
        console.warn('[Telegram] TELEGRAM_BOT_TOKEN або TELEGRAM_CHAT_ID не задані. Сповіщення не відправлено.');
        return;
    }

    try {
        const itemsText = (order.items || [])
            .map(item => `• ${item.name} — ${item.quantity} шт × ${item.price}₴`)
            .join('\n') || '—';

        const lines = [
            '🧵 НОВЕ ЗАМОВЛЕННЯ НА Vuzlyk',
            '',
            `ID: ${order._id}`,
            `Імʼя: ${order.contactInfo?.name || '—'}`,
            `Телефон: ${order.contactInfo?.phone || '—'}`,
            `Email: ${order.contactInfo?.email || '—'}`,
            '',
            `Доставка: ${order.shipping?.method || '—'}`,
            order.shipping?.city ? `Місто: ${order.shipping.city}` : null,
            order.shipping?.warehouse ? `Відділення: ${order.shipping.warehouse}` : null,
            order.shipping?.address ? `Адреса: ${order.shipping.address}` : null,
            '',
            'Товари:',
            itemsText,
            '',
            `Сума: ${order.totalAmount}₴`,
            order.customDescription && order.customDescription !== 'Не вказано'
                ? `\nСвоя вишивка: ${order.customDescription}`
                : null,
            order.comments && order.comments !== 'Немає'
                ? `\nКоментар клієнта: ${order.comments}`
                : null,
        ].filter(Boolean);

        await axios.post(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
            chat_id: TELEGRAM_CHAT_ID,
            text: lines.join('\n')
        });

        console.log('[Telegram] Повідомлення про замовлення успішно відправлено.');
    } catch (err) {
        console.error('[Telegram] Помилка відправки повідомлення:', err.message);
    }
}

module.exports = { sendTelegramOrderNotification };
