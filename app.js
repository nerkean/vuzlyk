require('dotenv').config();
const express = require('express');
const path = require('path');
const session = require('express-session');
const compression = require('compression');
const MongoStore = require('connect-mongo');
const methodOverride = require('method-override');
const cloudinary = require('cloudinary').v2;
const cookieParser = require('cookie-parser');

const { connectDB } = require('./config/db');
const passport = require('./config/passport');
const helmetMiddleware = require('./config/helmet');
const { startCurrencyUpdates, formatPrice } = require('./services/currency');
const setLocals = require('./middleware/locals');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandlers');

const app = express();

app.locals.formatPrice = formatPrice;
// Хелпери оптимізації зображень Cloudinary — доступні в усіх шаблонах
const { cldImg, cldSrcset, formatDescription } = require('./utils/helpers');
app.locals.cldImg = cldImg;
app.locals.cldSrcset = cldSrcset;
app.locals.formatDescription = formatDescription;

// Мінімізовані CSS (public/dist/css) з'являються лише після `npm run build`.
// Якщо їх немає — partials/head.ejs віддає вихідні /css/..., щоб сайт не лишився без стилів.
app.locals.cssBuilt = require('fs').existsSync(path.join(__dirname, 'public', 'dist', 'css', 'common.css'));
if (process.env.NODE_ENV === 'production' && !app.locals.cssBuilt) {
    console.warn('[build] public/dist/css не зібрано — віддаються немінімізовані CSS. Запустіть: npm run build');
}
// У проді CSS сторінки вбудовується в HTML (<style>), щоб не блокувати відмальовку — див. utils/inlineCss.js
app.locals.getInlineCss = require('./utils/inlineCss').getInlineCss;

app.set('trust proxy', 1);
const PORT = process.env.PORT || 5500;
const DB_URI = process.env.MONGODB_URI;

connectDB(DB_URI);

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
});

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(compression());
// Кешування статики в браузері. Специфічні шляхи мають йти ПЕРЕД загальним express.static,
// інакше загальний обробник віддасть файл першим (з max-age=0).
const isProd = process.env.NODE_ENV === 'production';
if (isProd) {
    app.use('/fonts', express.static(path.join(__dirname, 'public', 'fonts'), {
        immutable: true,
        maxAge: '1y'
    }));
    app.use('/dist', express.static(path.join(__dirname, 'public', 'dist'), {
        maxAge: '30d'
    }));
}
app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: isProd ? '7d' : 0
}));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(methodOverride('_method'));
app.use(helmetMiddleware);

app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
        mongoUrl: DB_URI,
        collectionName: 'sessions',
        ttl: 60 * 60 * 24 * 7
    }),
    cookie: {
        secure: process.env.NODE_ENV === 'production',
        maxAge: 1000 * 60 * 60 * 24 * 7,
        httpOnly: true,
        sameSite: 'lax'
    }
}));

app.use(passport.initialize());
app.use(passport.session());

if (process.env.NODE_ENV === 'production') {
    app.use((req, res, next) => {
        if (req.headers['x-forwarded-proto'] !== 'https') {
            return res.redirect(['https://', req.get('Host'), req.originalUrl].join(''));
        }
        next();
    });
}

startCurrencyUpdates();

app.use(setLocals);

// ==================== МАРШРУТИ ====================
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const blogAdminRoutes = require('./routes/blogAdminRoutes');
const blogRoutes = require('./routes/blogRoutes');

app.use('/', authRoutes);
app.use('/admin', adminRoutes);
app.use('/admin/blog', blogAdminRoutes);
app.use('/blog', blogRoutes);
app.use('/', require('./routes/shopRoutes'));
app.use('/', require('./routes/cartRoutes'));
app.use('/', require('./routes/pageRoutes'));
app.use('/', require('./routes/seoRoutes'));

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, () => {
    console.log(`Сервер запущено на порту ${PORT}`);
});
