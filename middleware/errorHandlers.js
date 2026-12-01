const { CURRENCY_SYMBOLS, getRates, formatPrice } = require('../services/currency');

function notFoundHandler(req, res) {
    res.status(404).render('404', { pageTitle: 'Сторінку Не Знайдено' });
}

function errorHandler(err, req, res, next) {
    const localsForError = {
        ...res.locals,
        currentUser: req.user || null,
        isAdmin: (req.session && req.session.isAdmin) || false,
        cartItemCount: (req.session && req.session.cart) ? req.session.cart.reduce((sum, item) => sum + (item.quantity || 0), 0) : 0,
        selectedCurrency: (req.session && req.session.currency) || 'UAH',
        exchangeRates: getRates(),
        currencySymbols: CURRENCY_SYMBOLS,
        formatPrice: formatPrice,
        baseUrl: process.env.BASE_URL || `${req.protocol}://${req.get('host')}`
    };

    if (err.code === 'EBADCSRFTOKEN') {
        if (req.xhr || req.headers.accept?.includes('application/json')) {
            return res.status(403).json({ success: false, message: 'Недійсний CSRF-токен. Оновіть сторінку.' });
        }
        return res.status(403).render('error', {
            ...localsForError,
            pageTitle: 'Помилка безпеки',
            message: 'Форма застаріла або недійсна. Будь ласка, поверніться назад, оновіть сторінку та спробуйте ще раз.'
        });
    }

    const statusCode = err.status || 500;
    const userMessage = (statusCode >= 500 && process.env.NODE_ENV === 'production')
        ? 'На жаль, на сервері сталася несподівана помилка.'
        : (err.message || 'Сталася помилка.');

    if (statusCode === 404) {
        return res.status(404).render('404', {
            ...localsForError,
            pageTitle: 'Сторінку Не Знайдено'
        });
    }

    res.status(statusCode).render('500', {
        ...localsForError,
        pageTitle: 'Помилка сервера',
        message: userMessage
    });
}

module.exports = { notFoundHandler, errorHandler };
