const express = require('express');
const csrf = require('csurf');
const mongoose = require('mongoose');
const axios = require('axios');

const Product = require('../models/Product');
const Order = require('../models/Order');
const User = require('../models/User');
const { npProxyLimiter, orderLimiter } = require('../middleware/rateLimiters');
const { sendTelegramOrderNotification } = require('../services/telegram');
const { createTransporter } = require('../services/mailer');
const { buildOrderEmails } = require('../emails/orderEmails');

const router = express.Router();
const csrfProtection = csrf({ cookie: true });

function buildCartPayload(req, res, extra = {}) {
    const cart = req.session.cart || [];
    let subtotal = 0;
    const cartItems = cart
        .filter(item => item && item.productId)
        .map(item => {
            const price = parseFloat(item.price);
            const quantity = parseInt(item.quantity, 10);
            const validPrice = (typeof price === 'number' && isFinite(price) && price >= 0) ? price : 0;
            const validQuantity = (typeof quantity === 'number' && isFinite(quantity) && quantity >= 1) ? quantity : 1;
            const lineTotal = validPrice * validQuantity;
            subtotal += lineTotal;
            return {
                productId: item.productId,
                slug: item.slug || item.productId,
                name: item.name,
                image: item.image || '/images/placeholder.svg',
                price: validPrice,
                quantity: validQuantity,
                lineTotal
            };
        });

    const cartItemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
    return {
        success: true,
        cartItems,
        cartItemCount,
        subtotal,
        total: subtotal,
        selectedCurrency: res.locals.selectedCurrency,
        exchangeRates: res.locals.exchangeRates,
        currencySymbols: res.locals.currencySymbols,
        ...extra
    };
}

router.get('/api/cart', (req, res) => {
    res.json(buildCartPayload(req, res));
});

router.post('/cart/add', csrfProtection, async (req, res) => {
    const { productId, quantity } = req.body;
    const qty = Math.max(1, Math.min(99, parseInt(quantity, 10) || 1));

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({ success: false, message: 'Неправильний ID товару' });
    }

    try {
        if (!req.session.cart) req.session.cart = [];
        const product = await Product.findById(productId).lean();
        if (!product) {
            return res.status(404).json({ success: false, message: 'Товар не знайдено' });
        }

        let imageForCart = '/images/placeholder.svg';
        if (product.images && product.images.length > 0) {
            const firstImageSet = product.images[0];
            if (firstImageSet?.thumb?.url) imageForCart = firstImageSet.thumb.url;
            else if (firstImageSet?.medium?.url) imageForCart = firstImageSet.medium.url;
        }

        const existingItemIndex = req.session.cart.findIndex(item => item.productId === productId);
        if (existingItemIndex > -1) {
            req.session.cart[existingItemIndex].quantity = Math.min(99, req.session.cart[existingItemIndex].quantity + qty);
            req.session.cart[existingItemIndex].image = imageForCart;
            req.session.cart[existingItemIndex].price = product.price;
            req.session.cart[existingItemIndex].name = product.name;
            req.session.cart[existingItemIndex].slug = product.slug || productId;
        } else {
            req.session.cart.push({
                productId,
                slug: product.slug || productId,
                name: product.name,
                price: product.price,
                image: imageForCart,
                quantity: qty
            });
        }

        res.json(buildCartPayload(req, res, { message: 'Товар додано до кошика' }));
    } catch (error) {
        res.status(500).json({ success: false, message: 'Помилка сервера' });
    }
});

router.get('/cart', csrfProtection, (req, res) => {
    const payload = buildCartPayload(req, res);
    res.render('cart', {
        pageTitle: 'Ваш кошик - Вузлик',
        cartItems: payload.cartItems,
        subtotal: payload.subtotal,
        total: payload.total,
        csrfToken: req.csrfToken()
    });
});

router.post('/cart/update', csrfProtection, (req, res) => {
    const { productId, quantity } = req.body;
    const newQuantity = parseInt(quantity, 10);
    if (!req.session.cart || !productId || isNaN(newQuantity) || newQuantity < 1 || newQuantity > 99) {
        return res.status(400).json({ success: false, message: 'Неправильні дані запиту' });
    }
    const itemIndex = req.session.cart.findIndex(item => item.productId === productId);
    if (itemIndex > -1) {
        req.session.cart[itemIndex].quantity = newQuantity;
        const payload = buildCartPayload(req, res, { message: 'Кількість оновлено' });
        const updatedItem = payload.cartItems.find(item => item.productId === productId);
        payload.itemLineTotal = updatedItem ? updatedItem.lineTotal : 0;
        res.json(payload);
    } else {
        res.status(404).json({ success: false, message: 'Товар не знайдено в кошику' });
    }
});

router.post('/cart/remove', csrfProtection, (req, res) => {
    const { productId } = req.body;
    if (!req.session.cart || !productId) {
        return res.status(400).json({ success: false, message: 'Неправильні дані запиту' });
    }
    req.session.cart = req.session.cart.filter(item => item.productId !== productId);
    res.json(buildCartPayload(req, res, { message: 'Товар видалено' }));
});

router.get('/checkout', csrfProtection, (req, res) => {
    const cart = req.session.cart || [];
    let subtotal = 0;
    const cartItemsForRender = cart.map(item => {
        const price = parseFloat(item.price);
        const quantity = parseInt(item.quantity, 10);
        const validPrice = (typeof price === 'number' && isFinite(price) && price >= 0) ? price : 0;
        const validQuantity = (typeof quantity === 'number' && isFinite(quantity) && quantity >= 0) ? quantity : 0;
        const lineTotal = validPrice * validQuantity;
        subtotal += lineTotal;
        return { ...item, price: validPrice, quantity: validQuantity, lineTotal };
    }).filter(item => item && item.productId);

    res.render('checkout', {
        pageTitle: 'Оформлення Замовлення - Вузлик',
        cartItems: cartItemsForRender,
        subtotal,
        total: subtotal,
        currentUser: req.user,
        query: req.query,
        csrfToken: req.csrfToken()
    });
});

// Белый список методов Новой Почты (защита от злоупотребления NP_API_KEY)
const ALLOWED_NP_METHODS = {
    Address: ['getCities', 'searchSettlements', 'getWarehouses', 'getStreet'],
    AddressGeneral: ['getWarehouses', 'getCities', 'searchSettlements']
};

router.post('/api/novaposhta', npProxyLimiter, async (req, res) => {
    const { modelName, calledMethod, methodProperties } = req.body;
    const npApiKey = process.env.NP_API_KEY;

    if (!npApiKey) {
        return res.status(500).json({ success: false, message: 'API ключ Нової Пошти не налаштовано.' });
    }

    if (!ALLOWED_NP_METHODS[modelName] || !ALLOWED_NP_METHODS[modelName].includes(calledMethod)) {
        return res.status(403).json({ success: false, message: 'Заборонений метод API Нової Пошти.' });
    }

    try {
        const response = await axios.post('https://api.novaposhta.ua/v2.0/json/', {
            apiKey: npApiKey,
            modelName,
            calledMethod,
            methodProperties: methodProperties || {}
        }, { timeout: 10000 });
        res.json(response.data);
    } catch (error) {
        console.error('[NP API Error]:', error.message);
        res.status(500).json({ success: false, message: 'Помилка сервера при запиті до Нової Пошти.' });
    }
});

router.post('/order/place', orderLimiter, csrfProtection, async (req, res) => {
    const cart = req.session.cart || [];
    if (!cart || cart.length === 0) {
        return res.redirect('/cart');
    }

    const {
        email, phone, full_name,
        shippingMethod, shipping_city, shipping_np_warehouse, shipping_address1,
        custom_description, comments, saveInfo
    } = req.body;

    if (!email || !phone || !full_name || !shippingMethod) {
        return res.redirect('/checkout?error=' + encodeURIComponent('Будь ласка, заповніть всі обов\'язкові поля.'));
    }

    try {
        // Пересчитываем актуальные цены из БД (не доверяем сессии)
        const validIds = cart
            .map(item => item.productId)
            .filter(id => mongoose.Types.ObjectId.isValid(id));

        const dbProducts = await Product.find({ _id: { $in: validIds } }).select('name price').lean();
        const productMap = new Map(dbProducts.map(p => [p._id.toString(), p]));

        const verifiedItems = [];
        for (const item of cart) {
            const dbProduct = productMap.get(String(item.productId));
            if (dbProduct) {
                verifiedItems.push({
                    name: dbProduct.name,
                    productId: dbProduct._id.toString(),
                    quantity: Math.max(1, Math.min(99, parseInt(item.quantity, 10) || 1)),
                    price: dbProduct.price
                });
            }
        }

        if (verifiedItems.length === 0) {
            req.session.cart = [];
            return res.redirect('/cart');
        }

        // Храним чистые строки в БД и Telegram (HTML-экранирование только в письмах)
        const orderData = {
            contactInfo: {
                email: String(email).trim(),
                phone: String(phone).trim(),
                name: String(full_name).trim()
            },
            shipping: {
                method: String(shippingMethod).trim(),
                city: shipping_city ? String(shipping_city).trim() : null,
                warehouse: shipping_np_warehouse ? String(shipping_np_warehouse).trim() : null,
                address: shipping_address1 ? String(shipping_address1).trim() : null,
            },
            items: verifiedItems,
            customDescription: custom_description ? String(custom_description).trim() : 'Не вказано',
            comments: comments ? String(comments).trim() : 'Немає',
            receivedAt: new Date(),
            status: 'Новий'
        };
        orderData.totalAmount = orderData.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);

        if (req.isAuthenticated() && req.user) {
            orderData.userId = req.user._id;
            if (saveInfo === 'on') {
                try {
                    await User.findByIdAndUpdate(req.user._id, {
                        $set: {
                            defaultContactInfo: {
                                name: orderData.contactInfo.name,
                                phone: orderData.contactInfo.phone
                            },
                            defaultShippingInfo: {
                                method: orderData.shipping.method,
                                city: orderData.shipping.city,
                                warehouse: orderData.shipping.warehouse,
                                address: orderData.shipping.address
                            }
                        }
                    });
                } catch (updateError) {
                    console.error('Помилка збереження профілю доставки:', updateError.message);
                }
            }
        }

        const newOrder = new Order(orderData);
        await newOrder.save();

        sendTelegramOrderNotification(newOrder).catch(err => {
            console.error('[Telegram] Помилка при відправці сповіщення:', err.message);
        });

        const shortOrderId = newOrder._id.toString().slice(-6).toUpperCase();

        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS || !process.env.ADMIN_EMAIL) {
            console.warn('Email configuration missing. Notifications not sent.');
        } else {
            const transporter = createTransporter();

            const { adminHtml: emailHtmlAdmin, customerHtml: customerEmailHtml } = buildOrderEmails(orderData, shortOrderId);

            transporter.sendMail({
                from: `"Сайт Vuzlyk" <info@vuzlyk.com>`,
                to: process.env.ADMIN_EMAIL,
                subject: `Нове замовлення #${shortOrderId} від ${orderData.contactInfo.name}`,
                html: emailHtmlAdmin
            }, (err) => {
                if (err) console.error('[Email Admin Error]:', err.message);
            });

            transporter.sendMail({
                from: `"Вузлик до вузлика" <info@vuzlyk.com>`,
                to: orderData.contactInfo.email,
                subject: `Ваш запит на замовлення #${shortOrderId} успішно отримано!`,
                html: customerEmailHtml
            }, (err) => {
                if (err) console.error('[Email Customer Error]:', err.message);
            });
        }

        req.session.cart = [];
        req.session.lastOrder = {
            orderId: shortOrderId,
            email: orderData.contactInfo.email
        };

        res.redirect('/order/request-sent');
    } catch (error) {
        console.error('[Order Place Error]:', error);
        res.redirect('/checkout?error=' + encodeURIComponent('Помилка при оформленні замовлення. Спробуйте пізніше.'));
    }
});

router.get('/order/request-sent', csrfProtection, (req, res) => {
    const orderData = req.session.lastOrder || {};
    if (req.session.lastOrder) delete req.session.lastOrder;

    res.render('order-request-sent', {
        pageTitle: 'Замовлення відправлено - Вузлик до вузлика',
        orderId: orderData.orderId || '',
        customerEmail: orderData.email || '',
        csrfToken: req.csrfToken()
    });
});

module.exports = router;
