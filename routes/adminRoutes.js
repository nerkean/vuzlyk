const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const fs = require('fs').promises;
const multer = require('multer');
const sharp = require('sharp');
const rateLimit = require('express-rate-limit');
const cloudinary = require('cloudinary').v2;
const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require("@google/generative-ai");
const csrf = require('csurf');

const Product = require('../models/Product');
const Order = require('../models/Order');
const Category = require('../models/Category');
const { clearProductCaches, clearCategoryCaches } = require('../utils/cache');
const { getCategorySeoText } = require('../config/categorySeoTexts');

const csrfProtection = csrf({ cookie: true });

// Храним временные загрузки вне public/
const uploadDir = path.join(os.tmpdir(), 'vuzlyk_product_uploads');
fs.mkdir(uploadDir, { recursive: true })
    .catch(err => console.error(`[Admin Routes] Помилка створення тимчасової папки ${uploadDir}:`, err));

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname).toLowerCase());
    }
});

const fileFilter = (req, file, cb) => {
    if (file.fieldname === "imageFiles") {
        const imageMime = /image\/(jpeg|jpg|png|gif|webp)/.test(file.mimetype);
        const imageExt = /\.(jpeg|jpg|png|gif|webp)$/.test(path.extname(file.originalname).toLowerCase());
        if (imageMime && imageExt) {
            return cb(null, true);
        }
        req.fileValidationError = req.fileValidationError || {};
        req.fileValidationError[file.fieldname] = 'Для основних зображень дозволено: jpg, png, gif, webp.';
        return cb(null, false);
    } else if (file.fieldname === "livePhotoFile") {
        const liveMime = /image\/gif|video\/mp4|video\/webm/.test(file.mimetype);
        const liveExt = /\.(gif|mp4|webm)$/.test(path.extname(file.originalname).toLowerCase());
        if (liveMime && liveExt) {
            return cb(null, true);
        }
        req.fileValidationError = req.fileValidationError || {};
        req.fileValidationError[file.fieldname] = 'Для "живого" фото дозволено: GIF, MP4, WebM.';
        return cb(null, false);
    } else {
        cb(new Error(`Неочікуване поле файлу: ${file.fieldname}`), false);
    }
};

const upload = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: fileFilter
});

const cpUpload = (req, res, next) => {
    upload.fields([
        { name: 'imageFiles', maxCount: 10 },
        { name: 'livePhotoFile', maxCount: 1 }
    ])(req, res, (err) => {
        if (err) {
            if (err instanceof multer.MulterError) {
                req.uploadError = err.code === 'LIMIT_FILE_SIZE'
                    ? 'Розмір файлу перевищує дозволений ліміт (10 МБ).'
                    : `Помилка завантаження файлу: ${err.message}`;
            } else {
                req.uploadError = err.message || 'Помилка завантаження файлу.';
            }
        }
        next();
    });
};

function safeCompare(input, expected) {
    const inputHash = crypto.createHash('sha256').update(String(input || '')).digest();
    const expectedHash = crypto.createHash('sha256').update(String(expected || '')).digest();
    return crypto.timingSafeEqual(inputHash, expectedHash);
}

async function cleanupUploadedFiles(filesObj) {
    if (!filesObj) return;
    const paths = [];
    if (Array.isArray(filesObj.imageFiles)) {
        filesObj.imageFiles.forEach(f => f?.path && paths.push(f.path));
    }
    if (Array.isArray(filesObj.livePhotoFile)) {
        filesObj.livePhotoFile.forEach(f => f?.path && paths.push(f.path));
    }
    if (paths.length > 0) {
        await Promise.all(paths.map(p => fs.unlink(p).catch(() => {})));
    }
}

const adminLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        console.warn(`[Admin Security] Rate limit exceeded for ADMIN LOGIN by IP ${req.ip}`);
        res.redirect('/admin/login?error=ratelimit');
    }
});

function checkAdminAuth(req, res, next) {
    if (req.session && req.session.isAdmin) {
        return next();
    }
    res.redirect('/admin/login');
}

// ==================== АВТОРИЗАЦІЯ АДМІНА ====================

router.get('/login', csrfProtection, (req, res) => {
    if (req.session.isAdmin) return res.redirect('/admin/orders');

    let errorMsg = null;
    if (req.query.error === '1') errorMsg = 'Неправильний логін або пароль.';
    else if (req.query.error === '2') errorMsg = 'Помилка конфігурації сервера.';
    else if (req.query.error === 'ratelimit') errorMsg = 'Забагато спроб входу. Спробуйте знову через 15 хвилин.';

    res.render('admin/login', {
        error: errorMsg,
        csrfToken: req.csrfToken()
    });
});

router.post('/login', adminLoginLimiter, csrfProtection, async (req, res, next) => {
    const { username, password } = req.body;
    const adminUser = process.env.ADMIN_USER;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminUser || !adminPassword) {
        console.error("ПОМИЛКА: ADMIN_USER або ADMIN_PASSWORD не встановлені в .env");
        return res.redirect('/admin/login?error=2');
    }

    const isUserValid = safeCompare(username, adminUser);
    const isPassValid = safeCompare(password, adminPassword);

    if (isUserValid && isPassValid) {
        req.session.regenerate((err) => {
            if (err) return next(err);
            req.session.isAdmin = true;
            req.session.save((saveErr) => {
                if (saveErr) return next(saveErr);
                console.log('Admin logged in successfully.');
                res.redirect('/admin/orders');
            });
        });
    } else {
        console.warn(`Admin login failed from IP ${req.ip}`);
        res.redirect('/admin/login?error=1');
    }
});

router.get('/logout', (req, res) => {
    req.session.destroy(err => {
        if (err) console.error("Помилка при виході:", err);
        res.clearCookie('connect.sid');
        res.redirect('/admin/login');
    });
});

// ==================== КАТЕГОРІЇ ====================

router.get('/categories', checkAdminAuth, csrfProtection, async (req, res, next) => {
    try {
        const categories = await Category.find().sort('order').lean();
        res.render('admin/categories', {
            pageTitle: 'Категорії - Адмін-панель',
            pageName: 'categories',
            categories: categories,
            query: req.query,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error("Помилка отримання категорій:", error);
        next(error);
    }
});

router.post('/categories', checkAdminAuth, csrfProtection, async (req, res) => {
    try {
        const { name, slug, description, order } = req.body;
        if (!name || !name.trim() || !slug || !slug.trim()) {
            return res.redirect('/admin/categories?error=validation_failed');
        }

        const newCategory = new Category({
            name: name.trim(),
            slug: slug.toLowerCase().trim(),
            description: description ? description.trim() : '',
            order: parseInt(order, 10) || 0
        });

        await newCategory.save();
        clearCategoryCaches();
        res.redirect('/admin/categories');
    } catch (error) {
        console.error('Помилка при створенні категорії:', error);
        res.redirect('/admin/categories?error=creation_failed');
    }
});

// Редагування категорії: опис (meta), SEO-текст і порядок.
// Назву та slug не змінюємо: назва пов'язує категорію з товарами (Product.category), slug — це адреса сторінки.
router.get('/categories/:id/edit', checkAdminAuth, csrfProtection, async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.redirect('/admin/categories?error=invalid_id');
        }
        const [categories, editCategory] = await Promise.all([
            Category.find().sort('order').lean(),
            Category.findById(req.params.id).lean()
        ]);
        if (!editCategory) {
            return res.redirect('/admin/categories?error=not_found');
        }
        res.render('admin/categories', {
            pageTitle: `Редагування: ${editCategory.name} - Адмін-панель`,
            pageName: 'categories',
            categories,
            editCategory,
            defaultSeoText: getCategorySeoText(editCategory.slug, '{{custom_url}}'),
            query: req.query,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error('Помилка відкриття категорії для редагування:', error);
        next(error);
    }
});

router.post('/categories/:id', checkAdminAuth, csrfProtection, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.redirect('/admin/categories?error=invalid_id');
        }
        const { description, seoText, order } = req.body;
        await Category.findByIdAndUpdate(req.params.id, {
            $set: {
                description: description ? String(description).trim() : '',
                seoText: seoText ? String(seoText).trim() : '',
                order: parseInt(order, 10) || 0
            }
        });
        clearCategoryCaches();
        res.redirect('/admin/categories?success=updated');
    } catch (error) {
        console.error('Помилка оновлення категорії:', error);
        res.redirect(`/admin/categories/${req.params.id}/edit?error=update_failed`);
    }
});

router.post('/categories/:id/delete', checkAdminAuth, csrfProtection, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.redirect('/admin/categories?error=invalid_id');
        }
        await Category.findByIdAndDelete(req.params.id);
        clearCategoryCaches();
        res.redirect('/admin/categories');
    } catch (error) {
        console.error('Помилка видалення категорії:', error);
        res.redirect('/admin/categories?error=deletion_failed');
    }
});

// ==================== ЗАМОВЛЕННЯ ====================

router.get('/orders', checkAdminAuth, csrfProtection, async (req, res, next) => {
    try {
        const ordersFromDB = await Order.find().sort({ receivedAt: -1 }).lean();

        const productIdSet = new Set();
        ordersFromDB.forEach(order => {
            (order.items || []).forEach(item => {
                if (item.productId && mongoose.Types.ObjectId.isValid(item.productId)) {
                    productIdSet.add(item.productId.toString());
                }
            });
        });

        const products = productIdSet.size > 0
            ? await Product.find({ _id: { $in: Array.from(productIdSet) } }).select('images name').lean()
            : [];

        const productImageMap = new Map();
        products.forEach(product => {
            let imgUrl = '/images/placeholder-small.webp';
            if (Array.isArray(product.images) && product.images.length > 0) {
                const firstSet = product.images[0];
                if (firstSet?.thumb?.url) imgUrl = firstSet.thumb.url;
                else if (firstSet?.medium?.url) imgUrl = firstSet.medium.url;
                else if (firstSet?.large?.url) imgUrl = firstSet.large.url;
                else if (typeof firstSet === 'string') imgUrl = firstSet;
            }
            productImageMap.set(product._id.toString(), imgUrl);
        });

        const ordersWithProductDetails = ordersFromDB.map(order => ({
            ...order,
            items: (order.items || []).map(item => ({
                ...item,
                imageUrl: (item.productId && productImageMap.get(item.productId.toString())) || '/images/placeholder-small.webp'
            }))
        }));

        res.render('admin/orders', {
            orders: ordersWithProductDetails,
            pageTitle: "Керування Замовленнями",
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error("Помилка завантаження замовлень:", error);
        next(error);
    }
});

router.post('/orders/:id/update-status', checkAdminAuth, csrfProtection, async (req, res) => {
    const orderId = req.params.id;
    const { newStatus } = req.body;
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
        return res.status(400).json({ success: false, message: 'Неправильний ID замовлення.' });
    }
    const allowedStatuses = ['Новий', 'В обробці', 'Узгоджено', 'Виконано', 'Скасовано'];
    if (!newStatus || !allowedStatuses.includes(newStatus)) {
        return res.status(400).json({ success: false, message: 'Неприпустимий статус замовлення.' });
    }
    try {
        const updatedOrder = await Order.findByIdAndUpdate(orderId, { status: newStatus }, { new: true });
        if (!updatedOrder) {
            return res.status(404).json({ success: false, message: 'Замовлення не знайдено.' });
        }
        res.json({ success: true, message: 'Статус оновлено', newStatus: updatedOrder.status });
    } catch (error) {
        console.error(`Помилка оновлення статусу замовлення ${orderId}:`, error);
        res.status(500).json({ success: false, message: 'Помилка сервера при оновленні статусу.' });
    }
});

router.delete('/orders/:id', checkAdminAuth, csrfProtection, async (req, res) => {
    const orderId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
        return res.status(400).json({ success: false, message: 'Неправильний ID замовлення.' });
    }
    try {
        const deletedOrder = await Order.findByIdAndDelete(orderId);
        if (!deletedOrder) {
            return res.status(404).json({ success: false, message: 'Замовлення не знайдено.' });
        }
        res.json({ success: true, message: 'Замовлення видалено' });
    } catch (error) {
        console.error(`Помилка видалення замовлення ${orderId}:`, error);
        res.status(500).json({ success: false, message: 'Помилка сервера при видаленні замовлення.' });
    }
});

// ==================== ТОВАРИ ====================

router.get('/products', checkAdminAuth, csrfProtection, async (req, res, next) => {
    try {
        const products = await Product.find({}).sort({ createdAt: -1 }).lean();
        res.render('admin/products', {
            pageTitle: 'Керування Товарами',
            products: products,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error("[Admin Routes] Помилка завантаження товарів:", error);
        next(error);
    }
});

router.get('/products/new', checkAdminAuth, csrfProtection, async (req, res, next) => {
    try {
        const categories = await Category.find().sort('order').lean();
        res.render('admin/new-product', {
            pageTitle: 'Додати Новий Товар',
            categories: categories,
            formData: {},
            error: req.query.error || null,
            query: req.query,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        next(error);
    }
});

router.post('/products', checkAdminAuth, cpUpload, csrfProtection, async (req, res) => {
    const categories = await Category.find().sort('order').lean();
    const formData = req.body;

    const mainImageFiles = req.files && req.files.imageFiles ? req.files.imageFiles : [];
    const livePhotoFile = req.files && req.files.livePhotoFile ? req.files.livePhotoFile[0] : null;

    if (req.uploadError) {
        await cleanupUploadedFiles(req.files);
        return res.status(400).render('admin/new-product', {
            pageTitle: 'Помилка - Додати Товар', categories, formData,
            error: req.uploadError, csrfToken: req.csrfToken()
        });
    }

    let fileValidationErrorMessage = '';
    if (req.fileValidationError) {
        if (req.fileValidationError.imageFiles) fileValidationErrorMessage += req.fileValidationError.imageFiles + " ";
        if (req.fileValidationError.livePhotoFile) fileValidationErrorMessage += req.fileValidationError.livePhotoFile;
    }

    if (fileValidationErrorMessage.trim() !== '') {
        await cleanupUploadedFiles(req.files);
        return res.status(400).render('admin/new-product', {
            pageTitle: 'Помилка - Додати Товар', categories, formData,
            error: fileValidationErrorMessage.trim(), csrfToken: req.csrfToken()
        });
    }

    if (mainImageFiles.length === 0) {
        await cleanupUploadedFiles(req.files);
        return res.status(400).render('admin/new-product', {
            pageTitle: 'Помилка - Додати Товар', categories, formData,
            error: 'Необхідно завантажити хоча б одне основне зображення товару.', csrfToken: req.csrfToken()
        });
    }

    try {
        const {
            name, description, price, maxPrice, category,
            tags, materials, colors, care_instructions, isFeatured,
            creation_time_info, status, metaDescription, sku
        } = req.body;

        let numPrice = parseFloat(price);
        if (isNaN(numPrice) || numPrice < 0) numPrice = 0;

        let numMaxPrice = (maxPrice !== undefined && maxPrice !== null && maxPrice !== '') ? parseFloat(maxPrice) : null;
        if (numMaxPrice !== null && isNaN(numMaxPrice)) numMaxPrice = null;

        if (!name || !description || (price === undefined || price === null || price === '') || !category || !creation_time_info) {
            await cleanupUploadedFiles(req.files);
            return res.status(400).render('admin/new-product', {
                pageTitle: 'Помилка - Додати Товар', categories, formData, error: 'validation', csrfToken: req.csrfToken()
            });
        }

        if (numMaxPrice !== null && numMaxPrice < numPrice) {
            await cleanupUploadedFiles(req.files);
            return res.status(400).render('admin/new-product', {
                pageTitle: 'Помилка - Додати Товар', categories, formData, error: 'price_validation', csrfToken: req.csrfToken()
            });
        }

        const processedImagesData = [];
        for (const file of mainImageFiles) {
            const originalPath = file.path;
            const baseFilename = path.parse(file.filename).name;
            const imageSetUrlsAndIds = { large: null, medium: null, thumb: null };

            const imageBuffer = await fs.readFile(originalPath);
            const imageProcessor = sharp(imageBuffer).rotate();

            const sizes = {
                large: { width: 1000, quality: 80 },
                medium: { width: 600, quality: 75 },
                thumb: { width: 300, quality: 70 }
            };

            for (const [sizeName, options] of Object.entries(sizes)) {
                const processedBuffer = await imageProcessor
                    .clone()
                    .resize({ width: options.width, withoutEnlargement: true })
                    .webp({ quality: options.quality })
                    .toBuffer();

                const publicIdForUpload = `${baseFilename}-${sizeName}-${Date.now()}`;
                const uploadResult = await new Promise((resolve, reject) => {
                    const uploadStream = cloudinary.uploader.upload_stream(
                        { folder: "products", public_id: publicIdForUpload, resource_type: "image", format: "webp" },
                        (error, result) => error ? reject(error) : resolve(result)
                    );
                    uploadStream.end(processedBuffer);
                });

                if (!uploadResult?.secure_url || !uploadResult?.public_id) {
                    throw new Error(`Помилка завантаження версії ${sizeName} в Cloudinary для ${file.originalname}`);
                }
                imageSetUrlsAndIds[sizeName] = { url: uploadResult.secure_url, public_id: uploadResult.public_id };
            }

            processedImagesData.push(imageSetUrlsAndIds);
        }

        let livePhotoUrlDb = null;
        let livePhotoPublicIdDb = null;
        if (livePhotoFile) {
            try {
                const uploadResult = await cloudinary.uploader.upload(livePhotoFile.path, {
                    folder: "products/live_photos",
                    resource_type: livePhotoFile.mimetype.startsWith('image/gif') ? "image" : "video",
                });
                if (uploadResult?.secure_url) {
                    livePhotoUrlDb = uploadResult.secure_url;
                    livePhotoPublicIdDb = uploadResult.public_id;
                }
            } catch (livePhotoError) {
                console.error(`[Admin Routes] POST: Помилка завантаження "живого" фото:`, livePhotoError.message);
            }
        }

        const processedTags = tags ? tags.split(',').map(tag => tag.trim()).filter(Boolean) : [];
        const processedMaterials = materials ? materials.split(',').map(m => m.trim()).filter(Boolean) : [];
        const processedColors = colors ? colors.split(',').map(c => c.trim()).filter(Boolean) : [];

        const newProduct = new Product({
            name: name.trim(),
            description,
            metaDescription: metaDescription ? metaDescription.trim() : null,
            price: numPrice,
            maxPrice: (numMaxPrice !== null && numMaxPrice >= numPrice) ? numMaxPrice : undefined,
            category,
            status: status || 'Під замовлення',
            images: processedImagesData,
            livePhotoUrl: livePhotoUrlDb,
            livePhotoPublicId: livePhotoPublicIdDb,
            tags: processedTags,
            materials: processedMaterials,
            colors: processedColors,
            care_instructions,
            creation_time_info,
            isFeatured: isFeatured === 'on'
        });

        if (sku && sku.trim() !== '') {
            newProduct.sku = sku.trim();
        }

        await newProduct.save();
        await cleanupUploadedFiles(req.files);
        clearProductCaches();

        res.redirect('/admin/products');
    } catch (error) {
        console.error('[Admin Routes] Загальна помилка в POST /admin/products:', error.message);
        await cleanupUploadedFiles(req.files);

        if (error.name === 'ValidationError') {
            const errorMsg = 'Помилка валідації: ' + Object.values(error.errors).map(el => el.message).join(' ');
            return res.status(400).render('admin/new-product', {
                pageTitle: 'Помилка - Додати Товар', categories, formData, error: errorMsg.trim(), csrfToken: req.csrfToken()
            });
        }
        return res.status(500).render('admin/new-product', {
            pageTitle: 'Помилка - Додати Товар', categories, formData,
            error: error.message || 'Сталася невідома помилка при обробці зображень.', csrfToken: req.csrfToken()
        });
    }
});

router.get('/products/:id/edit', checkAdminAuth, csrfProtection, async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.redirect('/admin/products?error=invalid_id');
        }
        const [product, categories] = await Promise.all([
            Product.findById(req.params.id).lean(),
            Category.find().sort('order').lean()
        ]);
        if (!product) return res.redirect('/admin/products?error=notfound');

        res.render('admin/edit-product', {
            pageTitle: `Редагувати: ${product.name}`,
            productData: product,
            categories: categories,
            errorMessage: req.query.error ? decodeURIComponent(req.query.error) : null,
            pageName: 'products',
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error('[Admin Routes] Помилка отримання товару для редагування:', error);
        next(error);
    }
});

router.put('/products/:id', checkAdminAuth, cpUpload, csrfProtection, async (req, res) => {
    const productId = req.params.id;
    const categories = await Category.find().sort('order').lean();

    const mainImagesReceived = req.files && req.files.imageFiles ? req.files.imageFiles : [];
    const livePhotoReceived = req.files && req.files.livePhotoFile ? req.files.livePhotoFile[0] : null;

    try {
        if (!mongoose.Types.ObjectId.isValid(productId)) {
            await cleanupUploadedFiles(req.files);
            return res.redirect('/admin/products?error=invalid_id_update');
        }

        const productToUpdate = await Product.findById(productId);
        if (!productToUpdate) {
            await cleanupUploadedFiles(req.files);
            return res.redirect('/admin/products?error=notfound_update');
        }

        if (req.uploadError || req.fileValidationError) {
            await cleanupUploadedFiles(req.files);
            const errMsg = req.uploadError
                || Object.values(req.fileValidationError || {}).join(' ').trim();
            return res.status(400).render('admin/edit-product', {
                pageTitle: `Помилка - Редагувати: ${productToUpdate.name}`,
                productData: productToUpdate.toObject(),
                categories,
                errorMessage: errMsg,
                csrfToken: req.csrfToken()
            });
        }

        const {
            name, description, price, maxPrice, category,
            tags, materials, colors, care_instructions, isFeatured,
            creation_time_info, status, metaDescription,
            images_to_delete, delete_live_photo, sku
        } = req.body;

        if (!name || !description || (price === undefined || price === '') || !category || !creation_time_info || !status) {
            await cleanupUploadedFiles(req.files);
            return res.redirect(`/admin/products/${productId}/edit?error=${encodeURIComponent('Будь ласка, заповніть усі обов\'язкові поля.')}`);
        }

        const currentNumPrice = parseFloat(price) || 0;
        const currentNumMaxPrice = maxPrice ? (parseFloat(maxPrice) || null) : null;

        if (currentNumMaxPrice !== null && currentNumPrice > currentNumMaxPrice) {
            await cleanupUploadedFiles(req.files);
            return res.redirect(`/admin/products/${productId}/edit?error=price_validation`);
        }

        productToUpdate.name = name.trim();
        productToUpdate.description = description;
        productToUpdate.metaDescription = metaDescription ? metaDescription.trim() : null;
        productToUpdate.sku = (sku && sku.trim() !== '') ? sku.trim() : undefined;
        productToUpdate.price = currentNumPrice;
        productToUpdate.maxPrice = (currentNumMaxPrice !== null && currentNumMaxPrice >= currentNumPrice) ? currentNumMaxPrice : undefined;
        productToUpdate.category = category;
        productToUpdate.status = status;
        productToUpdate.tags = tags ? tags.split(',').map(tag => tag.trim()).filter(Boolean) : [];
        productToUpdate.materials = materials ? materials.split(',').map(m => m.trim()).filter(Boolean) : [];
        productToUpdate.colors = colors ? colors.split(',').map(c => c.trim()).filter(Boolean) : [];
        productToUpdate.care_instructions = care_instructions;
        productToUpdate.creation_time_info = creation_time_info;
        productToUpdate.isFeatured = isFeatured === 'on';

        const newCloudinaryImagesData = [];
        for (const file of mainImagesReceived) {
            const baseFilename = path.parse(file.filename).name;
            const imageSetUrlsAndIds = { large: null, medium: null, thumb: null };
            try {
                const imageBuffer = await fs.readFile(file.path);
                const imageProcessor = sharp(imageBuffer).rotate();
                const sizes = {
                    large: { width: 1000, quality: 80 },
                    medium: { width: 600, quality: 75 },
                    thumb: { width: 300, quality: 70 }
                };

                for (const [sizeName, options] of Object.entries(sizes)) {
                    const processedBuffer = await imageProcessor
                        .clone()
                        .resize({ width: options.width, withoutEnlargement: true })
                        .webp({ quality: options.quality })
                        .toBuffer();

                    const publicIdForUpload = `${baseFilename}-${sizeName}-${Date.now()}`;
                    const uploadResult = await new Promise((resolve, reject) => {
                        cloudinary.uploader.upload_stream(
                            { folder: "products", public_id: publicIdForUpload, resource_type: "image", format: "webp" },
                            (error, result) => error ? reject(error) : resolve(result)
                        ).end(processedBuffer);
                    });
                    if (!uploadResult?.secure_url || !uploadResult?.public_id) {
                        throw new Error(`Помилка завантаження ${sizeName} для ${file.originalname}`);
                    }
                    imageSetUrlsAndIds[sizeName] = { url: uploadResult.secure_url, public_id: uploadResult.public_id };
                }

                if (imageSetUrlsAndIds.large && imageSetUrlsAndIds.medium && imageSetUrlsAndIds.thumb) {
                    newCloudinaryImagesData.push(imageSetUrlsAndIds);
                }
            } catch (fileProcessingError) {
                console.error(`[Admin Routes] PUT: Помилка обробки файлу ${file.originalname}:`, fileProcessingError.message);
            }
        }

        const publicIdsToDestroy = [];
        const finalImagesArray = [];

        if (Array.isArray(productToUpdate.images)) {
            const publicIdsToRemove = images_to_delete
                ? (Array.isArray(images_to_delete) ? images_to_delete : [images_to_delete])
                : [];

            for (const imgSet of productToUpdate.images) {
                if (!imgSet?.large?.public_id || !imgSet?.medium?.public_id || !imgSet?.thumb?.public_id) {
                    continue;
                }
                const currentSetIds = [imgSet.large.public_id, imgSet.medium.public_id, imgSet.thumb.public_id];

                const shouldDelete = publicIdsToRemove.some(idTriple =>
                    idTriple.split(',').some(idToDel => currentSetIds.includes(idToDel.trim()))
                );

                if (shouldDelete) {
                    publicIdsToDestroy.push(...currentSetIds);
                } else {
                    finalImagesArray.push(imgSet);
                }
            }
        }

        finalImagesArray.push(...newCloudinaryImagesData);

        if (finalImagesArray.length === 0) {
            await cleanupUploadedFiles(req.files);
            return res.render('admin/edit-product', {
                pageTitle: `Помилка - Редагувати: ${productToUpdate.name}`,
                productData: productToUpdate.toObject(),
                categories,
                errorMessage: 'Має бути хоча б одне основне зображення товару. Якщо ви видалили всі старі, завантажте нові.',
                csrfToken: req.csrfToken()
            });
        }

        if (publicIdsToDestroy.length > 0) {
            await Promise.all(
                publicIdsToDestroy.map(id =>
                    cloudinary.uploader.destroy(id).catch(e => console.error(`[Admin Routes] PUT: Помилка видалення ${id}:`, e.message))
                )
            );
        }

        productToUpdate.images = finalImagesArray;

        if (livePhotoReceived) {
            if (productToUpdate.livePhotoPublicId) {
                await cloudinary.uploader.destroy(productToUpdate.livePhotoPublicId, {
                    resource_type: productToUpdate.livePhotoUrl?.endsWith('.gif') ? 'image' : 'video'
                }).catch(e => console.error(`[Admin Routes] PUT: Помилка видалення старого live photo:`, e.message));
            }
            try {
                const liveUploadResult = await cloudinary.uploader.upload(livePhotoReceived.path, {
                    folder: "products/live_photos",
                    resource_type: livePhotoReceived.mimetype.startsWith('image/gif') ? "image" : "video",
                });
                productToUpdate.livePhotoUrl = liveUploadResult.secure_url;
                productToUpdate.livePhotoPublicId = liveUploadResult.public_id;
            } catch (livePhotoError) {
                console.error(`[Admin Routes] PUT: Помилка завантаження нового live photo:`, livePhotoError.message);
            }
        } else if (delete_live_photo === 'true' && productToUpdate.livePhotoPublicId) {
            await cloudinary.uploader.destroy(productToUpdate.livePhotoPublicId, {
                resource_type: productToUpdate.livePhotoUrl?.endsWith('.gif') ? 'image' : 'video'
            }).catch(e => console.error(`[Admin Routes] PUT: Помилка видалення live photo:`, e.message));
            productToUpdate.livePhotoUrl = null;
            productToUpdate.livePhotoPublicId = null;
        }

        productToUpdate.markModified('images');
        if (livePhotoReceived || delete_live_photo === 'true') {
            productToUpdate.markModified('livePhotoUrl');
            productToUpdate.markModified('livePhotoPublicId');
        }

        await productToUpdate.save();
        await cleanupUploadedFiles(req.files);
        clearProductCaches(productId);

        res.redirect('/admin/products');
    } catch (error) {
        console.error(`[Admin Routes] Загальна помилка в PUT /products/${productId}:`, error.message);
        await cleanupUploadedFiles(req.files);

        let errorMsgForRender = 'Сталася невідома помилка при оновленні товару.';
        if (error.name === 'ValidationError') {
            errorMsgForRender = error.errors?.images?.message
                || ('Помилка валідації: ' + Object.values(error.errors).map(el => el.message).join(' '));
        } else if (error.message) {
            errorMsgForRender = error.message;
        }

        const productDataForForm = (mongoose.Types.ObjectId.isValid(productId) && await Product.findById(productId).lean()) || req.body;
        return res.render('admin/edit-product', {
            pageTitle: `Помилка - Редагувати: ${productDataForForm.name || 'Товар'}`,
            productData: productDataForForm,
            categories,
            errorMessage: errorMsgForRender,
            csrfToken: req.csrfToken()
        });
    }
});

router.post('/products/:id/delete', checkAdminAuth, csrfProtection, async (req, res, next) => {
    const productId = req.params.id;
    try {
        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.redirect('/admin/products?error=invalid_id_delete');
        }
        const productToDelete = await Product.findById(productId);
        if (!productToDelete) {
            return res.redirect('/admin/products?error=notfound_delete');
        }

        const publicIdsToDelete = [];
        if (Array.isArray(productToDelete.images)) {
            productToDelete.images.forEach(imgSet => {
                if (imgSet?.large?.public_id) publicIdsToDelete.push(imgSet.large.public_id);
                if (imgSet?.medium?.public_id) publicIdsToDelete.push(imgSet.medium.public_id);
                if (imgSet?.thumb?.public_id) publicIdsToDelete.push(imgSet.thumb.public_id);
            });
        }

        if (publicIdsToDelete.length > 0) {
            await Promise.all(
                publicIdsToDelete.map(id =>
                    cloudinary.uploader.destroy(id).catch(e => console.error(`[Admin Routes] Помилка видалення ${id}:`, e.message))
                )
            );
        }

        if (productToDelete.livePhotoPublicId) {
            await cloudinary.uploader.destroy(productToDelete.livePhotoPublicId, {
                resource_type: productToDelete.livePhotoUrl?.endsWith('.gif') ? 'image' : 'video'
            }).catch(e => console.error(`[Admin Routes] Помилка видалення live photo:`, e.message));
        }

        await Product.findByIdAndDelete(productId);
        clearProductCaches(productId);

        res.redirect('/admin/products');
    } catch (error) {
        console.error(`[Admin Routes] Помилка видалення товару ${productId}:`, error);
        next(error);
    }
});

// ==================== AI ГЕНЕРАЦІЯ META DESCRIPTION ====================

router.post('/generate-meta-description', checkAdminAuth, csrfProtection, async (req, res) => {
    const { productName, productDescription } = req.body;

    if (!productName || !productDescription) {
        return res.status(400).json({ message: 'Назва та опис товару необхідні для генерації.' });
    }
    if (!process.env.GEMINI_API_KEY) {
        console.error('[AI Meta Gen] GEMINI_API_KEY не знайдено в .env');
        return res.status(500).json({ message: 'Сервіс генерації тимчасово недоступний (відсутній API ключ).' });
    }

    try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            safetySettings: [
                { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
                { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
                { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
                { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
            ]
        });

        const prompt = `Ти — копірайтер для української майстерні ручної роботи 'Вузлик до вузлика'.
Твоє завдання — створити емоційний та SEO-оптимізований мета-опис для товару.

Дані:
- Назва товару: "${productName}"
- Опис товару: "${productDescription}"

Вимоги до мета-опису:
- Тон: Пиши тепло, душевно, підкреслюючи унікальність та тепло ручної роботи.
- Ключові слова: Обов'язково використай ключові слова: "ручна робота", "вишивка", "купити в Україні".
- Заклик до дії (CTA): Заверши опис чітким закликом до дії.
- Довжина: Суворо від 140 до 158 символів.
- Надай відповідь тільки текстом мета-опису, без лапок, заголовків чи пояснень.`;

        const result = await model.generateContent(prompt);
        let aiResponseText = result.response.text().trim();

        if (aiResponseText.startsWith("```json")) aiResponseText = aiResponseText.substring(7);
        else if (aiResponseText.startsWith("```")) aiResponseText = aiResponseText.substring(3);
        if (aiResponseText.endsWith("```")) aiResponseText = aiResponseText.substring(0, aiResponseText.length - 3);

        let generatedMetaDescription = aiResponseText.trim();
        if (!generatedMetaDescription) {
            generatedMetaDescription = `Купуйте ексклюзивну вишивку "${productName}" ручної роботи. ${productDescription.substring(0, 60)}... Детальніше на сайті!`;
        }

        if (generatedMetaDescription.length > 160) {
            generatedMetaDescription = generatedMetaDescription.substring(0, 160).trim();
            const lastSpace = generatedMetaDescription.lastIndexOf(' ', 157);
            generatedMetaDescription = (lastSpace > 0 ? generatedMetaDescription.substring(0, lastSpace) : generatedMetaDescription.substring(0, 157)) + "...";
        }

        res.json({ metaDescription: generatedMetaDescription.trim() });
    } catch (error) {
        console.error('[Admin Routes] Помилка генерації мета-опису для товару:', error);
        let userMessage = 'Не вдалося згенерувати мета-опис.';
        if (error.message?.includes('SAFETY')) {
            userMessage = 'Генерація була заблокована через налаштування безпеки. Спробуйте змінити текст.';
        } else if (error.message?.includes('API key not valid')) {
            userMessage = 'Помилка конфігурації AI: недійсний API ключ.';
        }
        res.status(500).json({ message: userMessage });
    }
});

// Очистка временных файлов, если CSRF упал после загрузки multer
router.use(async (err, req, res, next) => {
    if (req.files) {
        await cleanupUploadedFiles(req.files);
    }
    next(err);
});

module.exports = router;