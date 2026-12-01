const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
    name: { 
        type: String, 
        required: true,
        trim: true
    },
    slug: { 
        type: String, 
        required: true, 
        unique: true,
        lowercase: true,
        trim: true
    },
    description: {
        type: String,
        trim: true
    },
    // SEO-текст під сіткою товарів на сторінці категорії (HTML). Якщо порожній —
    // використовується стандартний текст з config/categorySeoTexts.js
    seoText: {
        type: String,
        trim: true
    },
    order: { 
        type: Number, 
        default: 0 
    }
}, { timestamps: true });

module.exports = mongoose.model('Category', categorySchema);