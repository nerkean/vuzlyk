const express = require('express');
const csrf = require('csurf');
const mongoose = require('mongoose');

const Product = require('../models/Product');
const Post = require('../models/Post');
const Category = require('../models/Category');
const { cache } = require('../utils/cache');
const { escapeRegex } = require('../utils/helpers');
const { DEFAULT_CATEGORIES } = require('../config/constants');
const { getCategorySeoText } = require('../config/categorySeoTexts');
const { EXCHANGE_RATES } = require('../services/currency');

const router = express.Router();
const csrfProtection = csrf({ cookie: true });

router.get('/', csrfProtection, async (req, res, next) => {
    try {
        let featuredProducts = cache.get('featuredProducts');
        if (!featuredProducts) {
            featuredProducts = await Product.find({ isFeatured: true }).select('name price maxPrice images slug').limit(4).lean();
            cache.set('featuredProducts', featuredProducts, 1800);
        }

        let recentPosts = cache.get('recentPosts');
        if (!recentPosts) {
            recentPosts = await Post.find({ isPublished: true }).select('title slug summary imageUrl createdAt').sort({ createdAt: -1 }).limit(3).lean();
            cache.set('recentPosts', recentPosts, 1800);
        }

        res.render('index', {
            featuredProducts,
            recentPosts,
            canonicalUrl: res.locals.baseUrl + '/',
            pageName: 'home',
            query: req.query,
            success: req.query.success ? decodeURIComponent(req.query.success) : null,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        next(error);
    }
});

router.get('/product/:id', csrfProtection, async (req, res, next) => {
    const param = req.params.id;
    const currency = res.locals.selectedCurrency || 'UAH';

    try {
        if (mongoose.Types.ObjectId.isValid(param)) {
            const existing = await Product.findById(param).select('slug').lean();
            if (!existing) {
                return res.status(404).render('404');
            }
            if (existing.slug) {
                return res.redirect(301, `/product/${existing.slug}`);
            }
        }

        const normalizedParam = param.toLowerCase();
        const cacheKey = `product_${normalizedParam}_${currency}`;
        const cachedData = cache.get(cacheKey);

        if (cachedData) {
            return res.render('product-detail', {
                ...cachedData,
                csrfToken: req.csrfToken()
            });
        }

        const product = mongoose.Types.ObjectId.isValid(param)
            ? await Product.findById(param).lean()
            : await Product.findOne({ slug: normalizedParam }).lean();

        if (!product) {
            return res.status(404).render('404');
        }

        const similarProducts = product.category
            ? await Product.find({ category: product.category, _id: { $ne: product._id } }).limit(4).lean()
            : [];
        const isCustomProduct = product._id.toString() === process.env.CUSTOM_PRODUCT_ID;

        const baseUrl = res.locals.baseUrl;
        const productUrl = `${baseUrl}/product/${product.slug || product._id}`;

        const pageTitle = product.metaTitle || `${product.name} — купити вишивку ручної роботи | Вузлик до вузлика`;
        const cleanDesc = (product.description || '').replace(/<[^>]*>?/gm, '').replace(/\s+/g, ' ').trim();
        const defaultMetaDesc = `Купуйте ексклюзивну вишивку «${product.name}» ручної роботи в майстерні Вузлик до вузлика. ${cleanDesc.substring(0, 90)}...`;
        const metaDescription = product.metaDescription || defaultMetaDesc.substring(0, 165);

        const productSchema = {
            "@context": "https://schema.org/",
            "@type": "Product",
            "name": product.name,
            "description": cleanDesc,
            "image": product.images?.map(imgSet => new URL(imgSet.large.url, baseUrl).href) || [],
            "sku": product.sku || product._id.toString(),
            "brand": {
                "@type": "Brand",
                "name": "Вузлик до вузлика"
            },
            "offers": {
                "@type": "Offer",
                "url": productUrl,
                // Для Google ціна завжди в гривнях — незалежно від валюти, обраної відвідувачем
                "priceCurrency": "UAH",
                "price": Number(product.price).toFixed(2),
                "availability": product.status === 'В наявності' ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
                "itemCondition": "https://schema.org/NewCondition",
                "seller": {
                    "@type": "Organization",
                    "name": "Вузлик до вузлика",
                    "url": baseUrl
                },
                // Відповідає умовам у terms-of-service: повернення товару належної якості не передбачено
                "hasMerchantReturnPolicy": {
                    "@type": "MerchantReturnPolicy",
                    "applicableCountry": "UA",
                    "returnPolicyCategory": "https://schema.org/MerchantReturnNotPermitted"
                }
            }
        };

        const renderData = {
            product,
            similarProducts,
            isCustomProduct,
            pageTitle,
            metaDescription,
            canonicalUrl: productUrl,
            productLD: productSchema
        };
        cache.set(cacheKey, renderData, 300);

        res.render('product-detail', {
            ...renderData,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        next(error);
    }
});

// Старі адреси /catalog?category=slug&... → 301 на ЧПУ /catalog/slug?...
function redirectLegacyCatalogUrl(req, res) {
    const params = new URLSearchParams(req.originalUrl.split('?')[1] || '');
    const rawCategory = String(params.get('category') || '').toLowerCase();
    params.delete('category');
    const slug = (!rawCategory || rawCategory === 'all') ? 'all' : rawCategory;
    const qs = params.toString();
    return res.redirect(301, `/catalog/${encodeURIComponent(slug)}${qs ? '?' + qs : ''}`);
}

router.get('/catalog', csrfProtection, async (req, res, next) => {
    // Будь-які параметри списку товарів (категорія, сторінка, фільтри) → на ЧПУ-адресу
    if (Object.keys(req.query).some(key => key !== 'currency')) {
        return redirectLegacyCatalogUrl(req, res);
    }

    try {
        res.render('categories', {
            pageTitle: 'Наші Категорії | Вузлик до вузлика',
            metaDescription: 'Оберіть розділ каталогу, щоб знайти ідеальну вишивку чи аксесуар ручної роботи для себе або на подарунок. Ексклюзивні вироби від Вузлик до вузлика.',
            categories: res.locals.categories,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        next(error);
    }
});

router.get('/catalog/:slug', csrfProtection, async (req, res, next) => {
    const slug = String(req.params.slug || '').toLowerCase();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 12;
    const sortOption = req.query.sort || 'default';
    const filterCurrency = (req.query.currency || res.locals.selectedCurrency || 'UAH').toUpperCase();
    const rates = res.locals.exchangeRates || EXCHANGE_RATES;

    try {
        const cacheKey = `catalog_${slug}_${JSON.stringify(req.query)}_${filterCurrency}`;
        const cachedCatalog = cache.get(cacheKey);

        if (cachedCatalog) {
            return res.render('catalog', {
                ...cachedCatalog,
                originalUrl: req.originalUrl,
                query: req.query,
                csrfToken: req.csrfToken()
            });
        }

        const skip = (page - 1) * limit;
        const sortQuery = getSortQuery(sortOption);
        const filterQuery = {};

        if (req.query.price_from || req.query.price_to) {
            filterQuery.price = {};
            const rateFromUAH = rates[filterCurrency] || 1;
            const rateToUAH = rateFromUAH !== 0 ? (1 / rateFromUAH) : 1;
            if (req.query.price_from) {
                const fromNum = parseFloat(req.query.price_from);
                if (!isNaN(fromNum)) filterQuery.price.$gte = Math.floor(fromNum * rateToUAH);
            }
            if (req.query.price_to) {
                const toNum = parseFloat(req.query.price_to);
                if (!isNaN(toNum)) filterQuery.price.$lte = Math.ceil(toNum * rateToUAH);
            }
            if (Object.keys(filterQuery.price).length === 0) delete filterQuery.price;
        }

        if (req.query.status) {
            const statuses = Array.isArray(req.query.status) ? req.query.status : [req.query.status];
            const mappedStatuses = statuses
                .map(s => s === 'available' ? 'В наявності' : (s === 'pid_zamovlennya' ? 'Під замовлення' : null))
                .filter(Boolean);
            if (mappedStatuses.length > 0) filterQuery.status = { $in: mappedStatuses };
        }

        if (req.query.tags) {
            const tags = Array.isArray(req.query.tags) ? req.query.tags : [req.query.tags];
            if (tags.length > 0) filterQuery.tags = { $in: tags };
        }

        let pageTitle = 'Каталог товарів ручної роботи';
        let pageHeading = 'Каталог товарів';
        let metaDescription = 'Перегляньте каталог унікальних виробів ручної роботи від майстерні "Вузлик до вузлика".';
        let categoryTags = [];

        let selectedCategoryObj = null;
        if (slug !== 'all') {
            selectedCategoryObj = await Category.findOne({ slug }).lean();
            if (!selectedCategoryObj) {
                selectedCategoryObj = DEFAULT_CATEGORIES.find(c => c.slug === slug) || null;
            }
            if (!selectedCategoryObj) {
                return next(); // невідома категорія → 404
            }
        }

        // SEO-текст під товарами: з адмінки, інакше стандартний; лише на першій сторінці без фільтрів
        const customUrl = `/product/${res.locals.customProductId}`;
        const seoText = page === 1
            ? ((selectedCategoryObj && selectedCategoryObj.seoText)
                ? selectedCategoryObj.seoText.replace(/\{\{custom_url\}\}/g, customUrl)
                : getCategorySeoText(slug, customUrl))
            : null;

        if (selectedCategoryObj) {
            pageTitle = `Каталог: ${selectedCategoryObj.name} Ручної Роботи`;
            pageHeading = selectedCategoryObj.name;
            metaDescription = selectedCategoryObj.description || `Каталог унікальних виробів у категорії ${selectedCategoryObj.name}.`;
            filterQuery.category = selectedCategoryObj.name;
            categoryTags = await Product.distinct('tags', { category: selectedCategoryObj.name });
        } else {
            pageHeading = 'Усі товари';
            categoryTags = await Product.distinct('tags');
        }

        const [products, totalProducts] = await Promise.all([
            Product.find(filterQuery).sort(sortQuery).skip(skip).limit(limit).lean(),
            Product.countDocuments(filterQuery)
        ]);

        const totalPages = Math.ceil(totalProducts / limit);

        const firstImgSet = products[0]?.images?.[0];
        const firstProductImageUrl = firstImgSet?.medium?.url || firstImgSet?.thumb?.url || null;

        const renderData = {
            pageTitle,
            pageHeading,
            metaDescription,
            categoryTags: categoryTags.filter(Boolean),
            products,
            currentPage: page,
            totalPages,
            limit,
            count: totalProducts,
            firstProductImageUrl,
            categorySlug: slug === 'all' ? null : slug,
            seoText
        };

        cache.set(cacheKey, renderData, 300);

        res.render('catalog', {
            ...renderData,
            originalUrl: req.originalUrl,
            query: req.query,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        next(error);
    }
});

function getSortQuery(sortOption) {
    switch (sortOption) {
        case 'price_asc': return { price: 1 };
        case 'price_desc': return { price: -1 };
        case 'newest': return { createdAt: -1 };
        default: return { createdAt: -1 };
    }
}

router.get('/api/products', async (req, res) => {
    const rates = res.locals.exchangeRates || EXCHANGE_RATES;

    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(48, Math.max(1, parseInt(req.query.limit, 10) || 12));
        const skip = (page - 1) * limit;
        const filterQuery = {};

        const filterCurrency = (req.query.currency || res.locals.selectedCurrency || 'UAH').toUpperCase();
        const priceFromInput = req.query.price_from;
        const priceToInput = req.query.price_to;

        if (priceFromInput || priceToInput) {
            filterQuery.price = {};
            const rateFromUAH = rates[filterCurrency] || 1;
            const rateToUAH = rateFromUAH !== 0 ? (1 / rateFromUAH) : 1;

            if (priceFromInput) {
                const priceFromNum = parseFloat(priceFromInput);
                if (!isNaN(priceFromNum)) filterQuery.price.$gte = Math.floor(priceFromNum * rateToUAH);
            }
            if (priceToInput) {
                const priceToNum = parseFloat(priceToInput);
                if (!isNaN(priceToNum)) filterQuery.price.$lte = Math.ceil(priceToNum * rateToUAH);
            }
            if (Object.keys(filterQuery.price).length === 0) delete filterQuery.price;
        }

        if (req.query.status) {
            const statuses = Array.isArray(req.query.status) ? req.query.status : [req.query.status];
            const mappedStatuses = statuses
                .map(s => s === 'available' ? 'В наявності' : (s === 'pid_zamovlennya' ? 'Під замовлення' : null))
                .filter(Boolean);
            if (mappedStatuses.length > 0) filterQuery.status = { $in: mappedStatuses };
        }

        if (req.query.tags) {
            const tags = Array.isArray(req.query.tags) ? req.query.tags : [req.query.tags];
            if (tags.length > 0) filterQuery.tags = { $in: tags };
        }

        if (req.query.category && typeof req.query.category === 'string') {
            const categorySlug = req.query.category.toLowerCase();
            let cat = await Category.findOne({ slug: categorySlug }).lean();
            if (!cat) cat = DEFAULT_CATEGORIES.find(c => c.slug === categorySlug);
            if (cat) filterQuery.category = cat.name;
        }

        const sortQuery = getSortQuery(req.query.sort || 'default');
        const cacheKey = `api_products_${JSON.stringify(req.query)}_${filterCurrency}`;
        const cachedAPI = cache.get(cacheKey);
        if (cachedAPI) return res.json(cachedAPI);

        const [totalProducts, products] = await Promise.all([
            Product.countDocuments(filterQuery),
            Product.find(filterQuery).sort(sortQuery).skip(skip).limit(limit).lean()
        ]);

        const responseData = {
            success: true,
            products,
            currentPage: page,
            totalPages: Math.ceil(totalProducts / limit),
            totalProducts
        };

        cache.set(cacheKey, responseData, 300);
        res.json(responseData);
    } catch (error) {
        res.status(500).json({ success: false, message: "Помилка сервера" });
    }
});

router.get('/api/search-suggestions', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!query || query.length < 2) {
        return res.json([]);
    }

    try {
        const searchQuery = new RegExp(escapeRegex(query), 'i');
        const limit = 5;

        const [products, posts] = await Promise.all([
            Product.find({ name: searchQuery }, 'name slug images').limit(limit).lean(),
            Post.find({ title: searchQuery, isPublished: true }, 'title slug imageUrl').limit(limit).lean()
        ]);

        const productResults = products.map(p => ({
            name: p.name,
            url: `/product/${p.slug || p._id}`,
            image: p.images?.[0]?.thumb?.url || '/images/placeholder.svg',
            type: 'product'
        }));

        const postResults = posts.map(p => ({
            name: p.title,
            url: `/blog/${p.slug}`,
            image: p.imageUrl || '/images/placeholder.svg',
            type: 'post'
        }));

        res.json([...productResults, ...postResults].slice(0, 7));
    } catch (error) {
        res.status(500).json([]);
    }
});

router.get('/search', csrfProtection, async (req, res, next) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    try {
        const searchQuery = new RegExp(escapeRegex(query), 'i');
        const [products, posts] = query
            ? await Promise.all([
                Product.find({ name: searchQuery }).lean(),
                Post.find({ title: searchQuery, isPublished: true }).lean()
            ])
            : [[], []];

        res.render('search-results', {
            pageTitle: `Результати пошуку для "${query}"`,
            query,
            products,
            posts,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
