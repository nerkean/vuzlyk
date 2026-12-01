const mongoose = require('mongoose');
const Product = require('../models/Product');
const Category = require('../models/Category');
const { DEFAULT_CATEGORIES } = require('./constants');

function connectDB(DB_URI) {
    mongoose.connect(DB_URI)
        .then(async () => {
            console.log('Успішно підключено до MongoDB');
            try {
                const count = await Category.countDocuments();
                if (count === 0) {
                    await Category.insertMany(DEFAULT_CATEGORIES);
                    console.log('Створено стандартні категорії каталогу');
                }

                try {
                const productsWithoutSlug = await Product.find({
                    $or: [{ slug: { $exists: false } }, { slug: null }, { slug: '' }]
                });
                for (const prod of productsWithoutSlug) {
                    await prod.save();
                }
                if (productsWithoutSlug.length > 0) {
                    console.log(`[SEO] Згенеровано ЧПУ (slug) для ${productsWithoutSlug.length} товарів`);
                }
            } catch (e) {
                console.error('[SEO] Помилка генерації slug для товарів:', e.message);
            }
            } catch (e) {
                console.error('Помилка перевірки категорій:', e.message);
            }
        })
        .catch(err => console.error('Помилка підключення до MongoDB:', err));

    mongoose.connection.on('error', err => {
        console.error('Помилка з\'єднання MongoDB:', err);
    });
}

module.exports = { connectDB };
