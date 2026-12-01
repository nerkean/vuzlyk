const mongoose = require('mongoose');
const Schema = mongoose.Schema;

function slugifyUk(text) {
  const uaToEn = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'h', 'ґ': 'g', 'д': 'd', 'е': 'e', 'є': 'ie', 'ж': 'zh',
    'з': 'z', 'и': 'y', 'і': 'i', 'ї': 'i', 'й': 'i', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n',
    'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts',
    'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ь': '', 'ю': 'iu', 'я': 'ia',
    "'": '', '’': '', '`': '', '«': '', '»': '', '"': ''
  };

  return String(text || '')
    .toLowerCase()
    .split('')
    .map(ch => (uaToEn[ch] !== undefined ? uaToEn[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/--+/g, '-');
}

const imageVersionSchema = new Schema({
  url: { type: String, required: true },
  public_id: { type: String, required: true }
}, { _id: false });

const imageSetSchema = new Schema({
  large: { type: imageVersionSchema, required: true },
  medium: { type: imageVersionSchema, required: true },
  thumb: { type: imageVersionSchema, required: true }
}, { _id: false });

const productSchema = new Schema({
  name: {
    type: String,
    required: [true, 'Назва товару є обов\'язковою']
  },
  slug: {
    type: String,
    unique: true,
    sparse: true,
    lowercase: true,
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Опис товару є обов\'язковим']
  },
  metaTitle: {
    type: String,
    trim: true,
    maxlength: [80, 'Meta Title не може перевищувати 80 символів']
  },
  metaDescription: {
    type: String,
    trim: true,
    maxlength: [170, 'Meta Description не може перевищувати 170 символів']
  },
  sku: {
    type: String,
    trim: true,
    sparse: true,
    unique: true
  },
  price: {
    type: Number,
    required: [true, 'Ціна товару є обов\'язковою'],
    min: [0, 'Ціна не може бути негативною']
  },
  maxPrice: {
    type: Number,
    min: [0, 'Ціна не може бути негативною'],
  },
  images: {
    type: [imageSetSchema],
    required: [true, 'Потрібно хоча б одне зображення'],
    validate: [
      val => Array.isArray(val) && val.length > 0 && val.every(
        imgSet => imgSet.large && imgSet.large.url && imgSet.large.public_id &&
                  imgSet.medium && imgSet.medium.url && imgSet.medium.public_id &&
                  imgSet.thumb && imgSet.thumb.url && imgSet.thumb.public_id
      ),
      'Має бути хоча б одне зображення з усіма розмірами, URL та public_id'
    ]
  },
  livePhotoUrl: {
    type: String,
    trim: true,
    default: null
  },
  livePhotoPublicId: {
    type: String,
    trim: true,
    default: null
  },
  category: {
    type: String,
    required: [true, 'Категорія є обов\'язковим'],
    default: 'Вишивка'
  },
  status: {
    type: String,
    enum: ['Під замовлення', 'В наявності'],
    default: 'Під замовлення'
  },
  tags: {
    type: [String],
    index: true
  },
  materials: [String],
  dimensions: {
    width: Number,
    height: Number,
    size_name: String
  },
  colors: [String],
  care_instructions: String,
  creation_time_info: {
    type: String,
    required: [true, 'Термін виготовлення є обов\'язковим']
  },
  isFeatured: {
    type: Boolean,
    default: false
  }
}, { timestamps: true });

// Автогенерация уникального ЧПУ (slug) при создании товара или отсутствии слага
productSchema.pre('save', async function(next) {
  if (this.slug && !this.isModified('name')) {
    return next();
  }
  if (!this.slug && this.name) {
    const baseSlug = slugifyUk(this.name) || this._id.toString();
    let candidate = baseSlug;
    let counter = 2;

    while (await this.constructor.exists({ slug: candidate, _id: { $ne: this._id } })) {
      candidate = `${baseSlug}-${counter}`;
      counter++;
    }
    this.slug = candidate;
  }
  next();
});

productSchema.set('toJSON', { virtuals: true });
productSchema.set('toObject', { virtuals: true });

productSchema.index({ category: 1 });
productSchema.index({ tags: 1 });
productSchema.index({ price: 1 });
productSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Product', productSchema);