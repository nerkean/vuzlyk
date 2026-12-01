const rateLimit = require('express-rate-limit');

const npProxyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Забагато запитів до сервісу доставки. Спробуйте пізніше.' }
});

const orderLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        res.redirect('/checkout?error=' + encodeURIComponent('Забагато спроб оформлення замовлення. Спробуйте через кілька хвилин.'));
    }
});

const contactLimiter = rateLimit({
    windowMs: 30 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        res.redirect('/contacts?error=' + encodeURIComponent('Забагато повідомлень. Спробуйте пізніше.'));
    }
});

module.exports = { npProxyLimiter, orderLimiter, contactLimiter };
