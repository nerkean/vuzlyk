const { cache } = require('../utils/cache');
const User = require('../models/User');
const Product = require('../models/Product');
const Category = require('../models/Category');
const { DEFAULT_CATEGORIES } = require('../config/constants');
const { AVAILABLE_CURRENCIES, CURRENCY_SYMBOLS, getRates, formatPrice } = require('../services/currency');

const APP_VERSION = Date.now();

// Глобальні змінні для всіх шаблонів (категорії, валюта, кошик, користувач тощо)
async function setLocals(req, res, next) {
    let currentCurrency = 'UAH';
    const queryCurrency = req.query.currency?.toUpperCase();
    if (queryCurrency && AVAILABLE_CURRENCIES.includes(queryCurrency)) {
        req.session.currency = queryCurrency;
        currentCurrency = queryCurrency;
    } else if (req.session.currency && AVAILABLE_CURRENCIES.includes(req.session.currency)) {
        currentCurrency = req.session.currency;
    }
    const currentIndex = AVAILABLE_CURRENCIES.indexOf(currentCurrency);
    const nextIndex = (currentIndex + 1) % AVAILABLE_CURRENCIES.length;

    try {
        const CACHE_TTL_CATEGORIES = 3600;
        let categories = cache.get('categories');

        if (!categories) {
            let baseCategories = await Category.find().sort('order').lean();
            if (!baseCategories || baseCategories.length === 0) {
                baseCategories = DEFAULT_CATEGORIES;
            }

            categories = await Promise.all(baseCategories.map(async (cat) => {
                const catCopy = { ...cat };
                const randomProducts = await Product.aggregate([
                    { $match: { category: cat.name } },
                    { $sample: { size: 1 } }
                ]);

                if (randomProducts && randomProducts.length > 0 && randomProducts[0].images && randomProducts[0].images.length > 0) {
                    const imgSet = randomProducts[0].images[0];
                    catCopy.image = imgSet.medium?.url || imgSet.large?.url || imgSet.thumb?.url || '/images/placeholder.svg';
                } else {
                    catCopy.image = '/images/placeholder.svg';
                }
                return catCopy;
            }));

            cache.set('categories', categories, CACHE_TTL_CATEGORIES);
        }
        res.locals.categories = categories;
    } catch (error) {
        console.error("Помилка отримання категорій для хедера:", error);
        res.locals.categories = DEFAULT_CATEGORIES.map(c => ({ ...c, image: '/images/placeholder.svg' }));
    }

    if (req.user) {
        try {
            const userWithWishlist = await User.findById(req.user._id, 'wishlist').lean();
            res.locals.wishlistIds = new Set((userWithWishlist?.wishlist || []).map(id => id.toString()));
        } catch (error) {
            res.locals.wishlistIds = new Set();
        }
    } else {
        res.locals.wishlistIds = new Set();
    }

    res.locals.currentUser = req.user;
    res.locals.isAdmin = req.session.isAdmin || false;
    res.locals.cartItemCount = req.session.cart ? req.session.cart.reduce((sum, item) => sum + (item.quantity || 0), 0) : 0;
    res.locals.selectedCurrency = currentCurrency;
    res.locals.exchangeRates = getRates();
    res.locals.currencySymbols = CURRENCY_SYMBOLS;
    res.locals.nextCurrency = AVAILABLE_CURRENCIES[nextIndex];
    res.locals.gaMeasurementId = process.env.GA_MEASUREMENT_ID;
    res.locals.googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.Maps_API_KEY;
    res.locals.reCaptchaV2SiteKey = process.env.RECAPTCHA_V2_SITE_KEY;
    res.locals.customProductId = process.env.CUSTOM_PRODUCT_ID || '68060e0fe39ed348e8785150';
    res.locals.isProduction = process.env.NODE_ENV === 'production';
    res.locals.formatPrice = formatPrice;
    res.locals.baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
    res.locals.appVersion = APP_VERSION;
    next();
}

module.exports = setLocals;
