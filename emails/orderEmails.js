const { escapeHtml } = require('../utils/helpers');

// HTML-листи про нове замовлення: для адміністратора та для клієнта
function buildOrderEmails(orderData, shortOrderId) {
    const safeName = escapeHtml(orderData.contactInfo.name);
    const safePhone = escapeHtml(orderData.contactInfo.phone);
    const safeEmail = escapeHtml(orderData.contactInfo.email);
    const safeMethod = escapeHtml(orderData.shipping.method);
    const safeCity = orderData.shipping.city ? escapeHtml(orderData.shipping.city) : null;
    const safeWarehouse = orderData.shipping.warehouse ? escapeHtml(orderData.shipping.warehouse) : null;
    const safeAddress = orderData.shipping.address ? escapeHtml(orderData.shipping.address) : null;
    const safeCustomDesc = escapeHtml(orderData.customDescription);
    const safeComments = escapeHtml(orderData.comments);

    const emailHtmlAdmin = `
        <!DOCTYPE html>
        <html lang="uk">
        <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
        <body style="margin: 0; padding: 0; background-color: #F4F2EE; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;">
            <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #F4F2EE; padding: 40px 15px;">
                <tr><td align="center">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.04);">
                        <tr><td align="center" style="padding: 30px 20px; border-bottom: 1px solid #EAE6DF; background-color: #ffffff;">
                            <h1 style="margin: 0; color: #111111; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">
                                <img src="https://vuzlyk.com/images/logo.png" alt="Лого" width="40" height="40" style="vertical-align: middle; margin-right: 12px; border-radius: 8px;">
                                <span style="vertical-align: middle;">Вузлик до вузлика</span>
                            </h1>
                        </td></tr>
                        <tr><td style="padding: 40px 30px; background-color: #ffffff;">
                            <div style="text-align: center; margin-bottom: 30px;">
                                <h2 style="margin: 0 0 10px 0; color: #b9936c; font-size: 22px; text-transform: uppercase; letter-spacing: 1px;">Нове замовлення</h2>
                                <span style="display: inline-block; background-color: #fdfaf6; padding: 5px 15px; border-radius: 100px; border: 1px solid #e1c8a0; font-weight: bold; color: #a07e5a;">#${shortOrderId}</span>
                            </div>
                            <div style="background-color: #fdfaf6; border-radius: 12px; padding: 25px; margin-bottom: 25px; border-left: 4px solid #b9936c;">
                                <h3 style="margin: 0 0 15px 0; font-size: 16px; color: #111111; text-transform: uppercase; letter-spacing: 0.5px;">👤 Клієнт</h3>
                                <p style="margin: 0 0 8px 0; font-size: 15px; color: #444;"><strong>Ім'я:</strong> ${safeName}</p>
                                <p style="margin: 0 0 8px 0; font-size: 15px; color: #444;"><strong>Телефон:</strong> <a href="tel:${safePhone}" style="color: #b9936c; text-decoration: none;">${safePhone}</a></p>
                                <p style="margin: 0 0 20px 0; font-size: 15px; color: #444;"><strong>Email:</strong> <a href="mailto:${safeEmail}" style="color: #b9936c; text-decoration: none;">${safeEmail}</a></p>
                                <h3 style="margin: 0 0 15px 0; font-size: 16px; color: #111111; text-transform: uppercase; letter-spacing: 0.5px; border-top: 1px dashed #e1c8a0; padding-top: 15px;">🚚 Доставка</h3>
                                <p style="margin: 0 0 8px 0; font-size: 15px; color: #444;"><strong>Спосіб:</strong> ${safeMethod || 'не вказано'}</p>
                                ${safeCity ? `<p style="margin: 0 0 8px 0; font-size: 15px; color: #444;"><strong>Місто:</strong> ${safeCity}</p>` : ''}
                                ${safeWarehouse ? `<p style="margin: 0 0 8px 0; font-size: 15px; color: #444;"><strong>Відділення:</strong> ${safeWarehouse}</p>` : ''}
                                ${safeAddress ? `<p style="margin: 0 0 8px 0; font-size: 15px; color: #444;"><strong>Адреса:</strong> ${safeAddress}</p>` : ''}
                            </div>
                            <h3 style="margin: 0 0 15px 0; font-size: 18px; color: #111111; border-bottom: 1px solid #EAE6DF; padding-bottom: 10px;">Товари</h3>
                            <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 30px;">
                                ${orderData.items.map(item => `
                                    <tr>
                                        <td style="padding: 12px 0; border-bottom: 1px solid #f0f0f0; color: #333; font-size: 15px; line-height: 1.4;">
                                            <strong>${escapeHtml(item.name)}</strong><br>
                                            <span style="color: #888; font-size: 13px;">Кількість: ${item.quantity} шт. | ID: ${escapeHtml(item.productId || 'N/A')}</span>
                                        </td>
                                        <td align="right" style="padding: 12px 0; border-bottom: 1px solid #f0f0f0; color: #111; font-weight: bold; font-size: 15px;">
                                            ${item.price * item.quantity} ₴
                                        </td>
                                    </tr>
                                `).join('')}
                                <tr>
                                    <td style="padding: 20px 0 0 0; font-size: 18px; font-weight: 800; color: #111111;">Сума до сплати:</td>
                                    <td align="right" style="padding: 20px 0 0 0; font-size: 20px; font-weight: 800; color: #b9936c;">${orderData.totalAmount} ₴</td>
                                </tr>
                            </table>
                            ${orderData.customDescription !== 'Не вказано' ? `
                                <div style="background-color: #f8fafc; padding: 20px; border-radius: 8px; margin-bottom: 15px; border-left: 3px solid #b9936c;">
                                    <strong style="display: block; margin-bottom: 8px; color: #111; font-size: 14px; text-transform: uppercase;">Опис "Своя вишивка"</strong>
                                    <div style="color: #555; font-size: 15px; line-height: 1.5; white-space: pre-wrap;">${safeCustomDesc}</div>
                                </div>
                            ` : ''}
                            ${orderData.comments !== 'Немає' ? `
                                <div style="background-color: #f1f5f9; padding: 20px; border-radius: 8px; margin-bottom: 15px; border-left: 3px solid #64748b;">
                                    <strong style="display: block; margin-bottom: 8px; color: #111; font-size: 14px; text-transform: uppercase;">Коментар клієнта</strong>
                                    <div style="color: #555; font-size: 15px; line-height: 1.5; white-space: pre-wrap;">${safeComments}</div>
                                </div>
                            ` : ''}
                            <p style="margin: 20px 0 0 0; color: #888; font-size: 13px; text-align: center;">Отримано: ${orderData.receivedAt.toLocaleString('uk-UA', { dateStyle: 'long', timeStyle: 'short' })}</p>
                        </td></tr>
                        <tr><td align="center" style="padding: 25px; background-color: #faf9f7; border-top: 1px solid #EAE6DF;">
                            <p style="margin: 0; color: #aaaaaa; font-size: 12px;">Системне сповіщення про замовлення з сайту Vuzlyk.</p>
                        </td></tr>
                    </table>
                </td></tr>
            </table>
        </body>
        </html>
    `;

    const customerEmailHtml = `
        <!DOCTYPE html>
        <html lang="uk">
        <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
        <body style="margin: 0; padding: 0; background-color: #F4F2EE; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;">
            <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #F4F2EE; padding: 40px 15px;">
                <tr><td align="center">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.04);">
                        <tr><td align="center" style="padding: 30px 20px; border-bottom: 1px solid #EAE6DF; background-color: #ffffff;">
                            <h1 style="margin: 0; color: #111111; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">
                                <img src="https://vuzlyk.com/images/logo.png" alt="Лого" width="40" height="40" style="vertical-align: middle; margin-right: 12px; border-radius: 8px;">
                                <span style="vertical-align: middle;">Вузлик до вузлика</span>
                            </h1>
                        </td></tr>
                        <tr><td style="padding: 40px 30px; background-color: #ffffff;">
                            <h2 style="margin: 0 0 20px 0; color: #111111; font-size: 22px; font-weight: 600; text-align: center;">Дякуємо за ваше замовлення!</h2>
                            <p style="margin: 0 0 30px 0; color: #666666; font-size: 16px; line-height: 1.6; text-align: center;">
                                Вітаємо, <strong>${safeName}</strong>! Ми отримали ваш запит <strong style="color: #b9936c;">#${shortOrderId}</strong> і вже почали його обробляти.
                            </p>
                            <div style="background-color: #fdfaf6; border: 1px solid #e1c8a0; border-radius: 12px; padding: 25px; margin-bottom: 35px;">
                                <h3 style="margin: 0 0 15px 0; font-size: 16px; color: #111111; border-bottom: 1px dashed #e1c8a0; padding-bottom: 10px; text-transform: uppercase;">Деталі замовлення</h3>
                                <table width="100%" cellpadding="0" cellspacing="0">
                                    ${orderData.items.map(item => `
                                        <tr>
                                            <td style="padding: 10px 0; border-bottom: 1px solid #f0f0f0; color: #333; font-size: 15px; font-weight: 500;">
                                                ${escapeHtml(item.name)}
                                            </td>
                                            <td align="right" style="padding: 10px 0; border-bottom: 1px solid #f0f0f0; color: #888; font-size: 14px;">
                                                ${item.quantity} шт.
                                            </td>
                                        </tr>
                                    `).join('')}
                                </table>
                                ${orderData.customDescription !== 'Не вказано' ? `
                                    <div style="margin-top: 20px; background: rgba(255,255,255,0.7); padding: 15px; border-radius: 8px;">
                                        <strong style="display: block; color: #b9936c; font-size: 14px; margin-bottom: 5px;">Ваш опис "Своя вишивка":</strong>
                                        <div style="color: #555; font-size: 14px; font-style: italic; white-space: pre-wrap; line-height: 1.5;">${safeCustomDesc}</div>
                                    </div>
                                ` : ''}
                            </div>
                            <h3 style="margin: 0 0 15px 0; color: #111111; font-size: 18px;">Що далі?</h3>
                            <p style="margin: 0 0 15px 0; color: #666666; font-size: 15px; line-height: 1.6;">
                                Ми зв'яжемося з вами найближчим робочим часом за вказаним номером (<strong>${safePhone}</strong>) або електронною поштою.
                            </p>
                            <p style="margin: 0; color: #666666; font-size: 15px; line-height: 1.6;">
                                Під час розмови ми уточнимо всі деталі замовлення, узгодимо остаточну вартість (якщо є індивідуальні побажання) та терміни виконання. Очікуйте на наше повідомлення!
                            </p>
                        </td></tr>
                        <tr><td align="center" style="padding: 30px; background-color: #faf9f7; border-top: 1px solid #EAE6DF;">
                            <p style="margin: 0 0 10px 0; color: #666666; font-size: 15px;">
                                З теплом та натхненням,<br>
                                <strong style="color: #111111;">Майстерня «Вузлик до вузлика»</strong>
                            </p>
                        </td></tr>
                    </table>
                </td></tr>
            </table>
        </body>
        </html>
    `;

    return { adminHtml: emailHtmlAdmin, customerHtml: customerEmailHtml };
}

module.exports = { buildOrderEmails };
