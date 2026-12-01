const express = require('express');
const passport = require('passport');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const csrf = require('csurf');

const User = require('../models/User');
const Order = require('../models/Order');
const Verification = require('../models/Verification');
const Product = require('../models/Product');

const csrfProtection = csrf({ cookie: true });
const router = express.Router();

function isSafeRedirect(url) {
    return typeof url === 'string'
        && url.startsWith('/')
        && !url.startsWith('//')
        && !url.startsWith('/\\');
}

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.ip + (req.body.email ? String(req.body.email).toLowerCase() : ''),
    handler: (req, res) => {
        console.warn(`Rate limit exceeded for LOGIN by IP ${req.ip}`);
        res.redirect('/login?error=ratelimit');
    }
});

const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.ip,
    handler: (req, res) => {
        console.warn(`Rate limit exceeded for REGISTER by IP ${req.ip}`);
        res.redirect('/register?error=' + encodeURIComponent('Забагато спроб реєстрації з цієї IP-адреси, будь ласка, спробуйте пізніше.'));
    }
});

const verifyCodeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 7,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.ip + (req.session.verificationEmail || ''),
    handler: (req, res) => {
        console.warn(`Rate limit exceeded for VERIFY CODE by IP ${req.ip}`);
        res.redirect('/verify-email?error=' + encodeURIComponent('Забагато спроб введення коду верифікації, спробуйте пізніше.'));
    }
});

const passwordChangeLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.ip + (req.user ? req.user._id : ''),
    handler: (req, res) => {
        console.warn(`Rate limit exceeded for PASSWORD CHANGE by IP ${req.ip}`);
        res.redirect('/profile?error=' + encodeURIComponent('Забагато спроб зміни пароля, будь ласка, спробуйте пізніше.'));
    }
});

const resendVerificationLimiter = rateLimit({
    windowMs: 30 * 60 * 1000,
    max: 3,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.session.verificationEmail || req.ip,
    handler: (req, res) => {
        console.warn(`Rate limit exceeded for RESEND VERIFICATION by IP ${req.ip}`);
        res.redirect('/verify-email?error=' + encodeURIComponent('Забагато спроб повторної відправки коду. Будь ласка, спробуйте пізніше.'));
    }
});

async function sendVerificationEmail(email, code) {
    if (!process.env.SMTP_HOST || !process.env.SMTP_PORT || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        console.error('ПОМИЛКА: Email credentials або SMTP налаштування не встановлені в .env');
        throw new Error('Налаштування для відправки email відсутні.');
    }

    const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT, 10),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS,
        },
    });

    const mailOptions = {
        from: `"Вузлик до вузлика" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: 'Код підтвердження реєстрації 🧵 Вузлик до вузлика',
        html: `
        <!DOCTYPE html>
        <html lang="uk">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="margin: 0; padding: 0; background-color: #F4F2EE; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
            <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #F4F2EE; padding: 40px 15px;">
                <tr>
                    <td align="center">
                        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.04);">
                            <tr>
                                <td align="center" style="padding: 35px 20px; border-bottom: 1px solid #EAE6DF; background-color: #ffffff;">
                                    <h1 style="margin: 0; color: #111111; font-size: 26px; font-weight: 800; letter-spacing: -0.5px;">
                                        <img src="https://vuzlyk.com/images/logo.png" alt="Лого" width="40" height="40" style="vertical-align: middle; margin-right: 12px; border-radius: 8px;">
                                        <span style="vertical-align: middle;">Вузлик до вузлика</span>
                                    </h1>
                                </td>
                            </tr>
                            <tr>
                                <td align="center" style="padding: 40px 30px; background-color: #ffffff;">
                                    <h2 style="margin: 0 0 20px 0; color: #111111; font-size: 22px; font-weight: 600;">Вітаємо у світі естетики!</h2>
                                    <p style="margin: 0 0 30px 0; color: #666666; font-size: 16px; line-height: 1.6;">
                                        Ми раді бачити вас серед поціновувачів ручної вишивки. Щоб завершити створення вашого особистого кабінету, будь ласка, використайте цей код:
                                    </p>
                                    <div style="background-color: #fdfaf6; border: 2px dashed #e1c8a0; border-radius: 12px; padding: 30px 20px; margin-bottom: 30px;">
                                        <p style="margin: 0; font-size: 36px; font-weight: bold; color: #b9936c; letter-spacing: 10px;">${code}</p>
                                    </div>
                                    <p style="margin: 0; color: #888888; font-size: 14px; line-height: 1.5;">
                                        Цей код діє протягом <strong>15 хвилин</strong>.<br>
                                        Якщо ви не реєструвалися на нашому сайті, просто проігноруйте цей лист.
                                    </p>
                                </td>
                            </tr>
                            <tr>
                                <td align="center" style="padding: 30px; background-color: #faf9f7; border-top: 1px solid #EAE6DF;">
                                    <p style="margin: 0 0 15px 0; color: #666666; font-size: 15px;">
                                        З теплом та натхненням,<br>
                                        <strong style="color: #111111;">Майстерня «Вузлик до вузлика»</strong>
                                    </p>
                                    <p style="margin: 0; color: #aaaaaa; font-size: 12px; line-height: 1.4;">
                                        Це автоматичне повідомлення.<br>
                                        Відправлено з адреси: ${process.env.EMAIL_USER}
                                    </p>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
            </table>
        </body>
        </html>`,
        text: `Вітаємо у світі естетики "Вузлик до вузлика"!\n\nЩоб завершити створення вашого особистого кабінету, будь ласка, використайте цей код:\n\n${code}\n\nЦей код діє протягом 15 хвилин.\nЯкщо ви не реєструвалися на нашому сайті, просто проігноруйте цей лист.\n\nЗ теплом та натхненням,\nМайстерня «Вузлик до вузлика»`
    };

    try {
        await transporter.sendMail(mailOptions);
    } catch (error) {
        console.error(`[Email Service] Помилка відправки коду на ${email}:`, error);
        throw new Error('Помилка відправки email з кодом підтвердження. Спробуйте пізніше.');
    }
}

function isLoggedIn(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    if (isSafeRedirect(req.originalUrl)) {
        req.session.returnTo = req.originalUrl;
    }
    res.redirect('/login');
}

router.get('/register', csrfProtection, (req, res) => {
    res.render('register', {
        pageTitle: 'Реєстрація',
        errors: req.query.error ? [{ msg: decodeURIComponent(req.query.error) }] : [],
        name: req.query.name || '',
        email: req.query.email || '',
        query: req.query,
        csrfToken: req.csrfToken()
    });
});

router.post('/register', registerLimiter, csrfProtection,
    [
        body('email', 'Будь ласка, введіть дійсний email').isEmail().normalizeEmail(),
        body('name', 'Ім\'я не може бути порожнім').notEmpty().trim(),
        body('password', 'Пароль повинен містити мінімум 5 символів').isLength({ min: 5 }),
        body('password').custom((value) => {
            if (!/[A-Z]/.test(value)) {
                throw new Error('Пароль повинен містити принаймні одну велику літеру.');
            }
            if (!/[0-9]/.test(value)) {
                throw new Error('Пароль повинен містити принаймні одну цифру.');
            }
            return true;
        }),
        body('confirmPassword').custom((value, { req }) => {
            if (value !== req.body.password) {
                throw new Error('Паролі не співпадають');
            }
            return true;
        }),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.render('register', {
                pageTitle: 'Помилка Реєстрації',
                errors: errors.array().map(err => ({ msg: err.msg })),
                name: req.body.name || '',
                email: req.body.email || '',
                query: req.query,
                csrfToken: req.csrfToken()
            });
        }

        const { email, password, name } = req.body;

        try {
            const lowerCaseEmail = email.toLowerCase();
            const existingUser = await User.findOne({ email: lowerCaseEmail });
            if (existingUser) {
                return res.render('register', {
                    pageTitle: 'Помилка Реєстрації',
                    errors: [{ msg: 'Цей email вже зареєстровано. <a href="/login">Увійти?</a>' }],
                    name,
                    email,
                    query: req.query,
                    csrfToken: req.csrfToken()
                });
            }

            await Verification.deleteMany({ email: lowerCaseEmail });

            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(password, salt);
            const verificationCode = crypto.randomInt(100000, 999999).toString();
            const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

            const newVerification = new Verification({
                email: lowerCaseEmail,
                name,
                hashedPassword,
                verificationCode,
                expiresAt
            });
            await newVerification.save();

            await sendVerificationEmail(lowerCaseEmail, verificationCode);

            req.session.verificationEmail = lowerCaseEmail;
            res.redirect('/verify-email');
        } catch (error) {
            console.error('Помилка під час реєстрації:', error);
            const catchErrors = [];
            if (error.code === 11000) {
                catchErrors.push({ msg: 'Помилка збереження даних верифікації. Спробуйте ще раз.' });
            } else if (error.message && error.message.includes('email')) {
                catchErrors.push({ msg: error.message });
            } else {
                catchErrors.push({ msg: 'Виникла серверна помилка. Спробуйте пізніше.' });
            }
            res.render('register', {
                pageTitle: 'Помилка Реєстрації',
                errors: catchErrors,
                name,
                email,
                query: req.query,
                csrfToken: req.csrfToken()
            });
        }
    }
);

router.get('/verify-email', csrfProtection, (req, res) => {
    const email = req.session.verificationEmail;
    if (!email) {
        return res.redirect('/register');
    }
    res.render('verify-email', {
        pageTitle: 'Підтвердження Email',
        email,
        error: req.query.error ? decodeURIComponent(req.query.error) : null,
        success: req.query.success ? decodeURIComponent(req.query.success) : null,
        csrfToken: req.csrfToken()
    });
});

router.get('/resend-verification', resendVerificationLimiter, async (req, res) => {
    const email = req.session.verificationEmail;

    if (!email) {
        return res.redirect('/register?error=' + encodeURIComponent('Активна сесія верифікації відсутня. Будь ласка, зареєструйтеся знову.'));
    }

    try {
        const verificationData = await Verification.findOne({ email });

        if (!verificationData) {
            delete req.session.verificationEmail;
            return res.redirect('/register?error=' + encodeURIComponent('Запит на верифікацію не знайдено або його термін минув. Зареєструйтеся знову.'));
        }

        const newVerificationCode = crypto.randomInt(100000, 999999).toString();
        verificationData.verificationCode = newVerificationCode;
        verificationData.expiresAt = new Date(Date.now() + 15 * 60 * 1000);
        verificationData.createdAt = new Date();
        await verificationData.save();

        await sendVerificationEmail(email, newVerificationCode);

        res.redirect('/verify-email?success=' + encodeURIComponent('Новий код підтвердження було відправлено на вашу пошту.'));
    } catch (error) {
        console.error(`Помилка повторної відправки коду для ${email}:`, error);
        const userErrorMessage = error.message?.includes('email')
            ? 'Сервіс відправки email тимчасово недоступний.'
            : 'Не вдалося повторно відправити код. Спробуйте пізніше.';
        res.redirect(`/verify-email?error=${encodeURIComponent(userErrorMessage)}`);
    }
});

router.post('/verify-code', verifyCodeLimiter, csrfProtection, async (req, res) => {
    const { code } = req.body;
    const email = req.session.verificationEmail;

    if (!code || !email) {
        return res.redirect('/verify-email?error=' + encodeURIComponent('Відсутній код або email сесії.'));
    }

    try {
        const verificationData = await Verification.findOne({ email });

        if (!verificationData) {
            return res.redirect('/verify-email?error=' + encodeURIComponent('Запис верифікації не знайдено. Спробуйте зареєструватися знову.'));
        }

        if (verificationData.expiresAt < new Date()) {
            await Verification.deleteOne({ email });
            return res.redirect('/verify-email?error=' + encodeURIComponent('Термін дії коду минув. Спробуйте зареєструватися знову.'));
        }

        if (verificationData.verificationCode !== String(code).trim()) {
            return res.redirect('/verify-email?error=' + encodeURIComponent('Неправильний код підтвердження.'));
        }

        const newUser = new User({
            name: verificationData.name,
            email: verificationData.email,
            password: verificationData.hashedPassword
        });
        await newUser.save();

        await Verification.deleteOne({ email });
        delete req.session.verificationEmail;

        const savedReturnTo = isSafeRedirect(req.session.returnTo) ? req.session.returnTo : '/profile';
        delete req.session.returnTo;

        req.login(newUser, (err) => {
            if (err) {
                console.error('Помилка автоматичного входу після верифікації:', err);
                return res.redirect('/login?message=' + encodeURIComponent('Акаунт створено! Будь ласка, увійдіть.'));
            }
            res.redirect(savedReturnTo);
        });
    } catch (error) {
        console.error('Помилка під час перевірки коду:', error);
        if (error.code === 11000) {
            res.redirect('/login?message=' + encodeURIComponent('Цей email вже зареєстровано. Будь ласка, увійдіть.'));
        } else {
            res.redirect('/verify-email?error=' + encodeURIComponent('Серверна помилка при перевірці коду.'));
        }
    }
});

router.get('/login', csrfProtection, (req, res) => {
    let loginError = null;
    if (req.query.error === '1') {
        loginError = 'Неправильний email або пароль.';
    } else if (req.query.error === 'ratelimit') {
        loginError = 'Забагато спроб входу з цієї IP-адреси, будь ласка, спробуйте знову через 15 хвилин.';
    }

    if (req.query.redirect && !req.session.returnTo && isSafeRedirect(req.query.redirect)) {
        req.session.returnTo = req.query.redirect;
    }

    res.render('login', {
        pageTitle: 'Вхід',
        error: loginError,
        query: req.query,
        message: req.query.message ? decodeURIComponent(req.query.message) : null,
        csrfToken: req.csrfToken()
    });
});

router.post('/login', loginLimiter, csrfProtection, passport.authenticate('local', {
    failureRedirect: '/login?error=1',
    failureMessage: false
}), (req, res) => {
    const redirectUrl = isSafeRedirect(req.session.returnTo) ? req.session.returnTo : '/';
    delete req.session.returnTo;
    res.redirect(redirectUrl);
});

router.get('/profile', csrfProtection, isLoggedIn, async (req, res, next) => {
    try {
        const userOrders = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();

        res.render('profile', {
            pageTitle: 'Мій профіль',
            user: req.user,
            orders: userOrders,
            query: req.query,
            success: req.query.success ? decodeURIComponent(req.query.success) : null,
            error: req.query.error ? decodeURIComponent(req.query.error) : null,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error("Помилка завантаження даних профілю:", error);
        next(error);
    }
});

router.put('/profile/update', isLoggedIn, csrfProtection, async (req, res, next) => {
    const { name } = req.body;
    const userId = req.user._id;

    if (!name || name.trim().length === 0) {
        return res.redirect('/profile?error=' + encodeURIComponent('Ім\'я не може бути порожнім.'));
    }

    try {
        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { name: name.trim() },
            { new: true, runValidators: true }
        );

        if (!updatedUser) {
            return res.redirect('/profile?error=' + encodeURIComponent('Не вдалося знайти користувача.'));
        }

        req.login(updatedUser, (err) => {
            if (err) return next(err);
            res.redirect('/profile?success=' + encodeURIComponent('Ім\'я успішно оновлено!'));
        });
    } catch (error) {
        console.error(`Error updating profile for user ${userId}:`, error);
        let errorMsg = 'Помилка оновлення профілю.';
        if (error.name === 'ValidationError') {
            errorMsg = Object.values(error.errors).map(el => el.message).join(' ');
        }
        res.redirect('/profile?error=' + encodeURIComponent(errorMsg));
    }
});

router.post('/profile/change-password', passwordChangeLimiter, isLoggedIn, csrfProtection, async (req, res) => {
    const { currentPassword, newPassword, confirmNewPassword } = req.body;
    const userId = req.user._id;

    if (req.user.googleId) {
        return res.redirect('/profile?error=' + encodeURIComponent('Зміна пароля недоступна для Google акаунтів.'));
    }
    if (!currentPassword || !newPassword || !confirmNewPassword) {
        return res.redirect('/profile?error=' + encodeURIComponent('Будь ласка, заповніть усі поля для зміни пароля.'));
    }
    if (newPassword !== confirmNewPassword) {
        return res.redirect('/profile?error=' + encodeURIComponent('Нові паролі не співпадають.'));
    }
    if (newPassword.length < 5) {
        return res.redirect('/profile?error=' + encodeURIComponent('Новий пароль повинен містити принаймні 5 символів.'));
    }
    if (!/[A-Z]/.test(newPassword)) {
        return res.redirect('/profile?error=' + encodeURIComponent('Новий пароль повинен містити принаймні одну велику літеру.'));
    }
    if (!/[0-9]/.test(newPassword)) {
        return res.redirect('/profile?error=' + encodeURIComponent('Новий пароль повинен містити принаймні одну цифру.'));
    }

    try {
        const user = await User.findById(userId);
        if (!user) {
            return res.redirect('/profile?error=' + encodeURIComponent('Не вдалося знайти користувача.'));
        }

        const isMatch = await user.comparePassword(currentPassword);
        if (!isMatch) {
            return res.redirect('/profile?error=' + encodeURIComponent('Поточний пароль введено неправильно.'));
        }

        user.password = newPassword;
        await user.save();

        res.redirect('/profile?success=' + encodeURIComponent('Пароль успішно змінено!'));
    } catch (error) {
        console.error(`Error changing password for user ${userId}:`, error);
        let errorMsg = 'Помилка зміни пароля.';
        if (error.name === 'ValidationError') {
            errorMsg = Object.values(error.errors).map(el => el.message).join(' ');
        }
        res.redirect('/profile?error=' + encodeURIComponent(errorMsg));
    }
});

router.get('/logout', (req, res, next) => {
    req.logout((err) => {
        if (err) {
            console.error('Помилка при виході користувача:', err);
            return next(err);
        }
        req.session.destroy(destroyErr => {
            if (destroyErr) console.error("Помилка при знищенні сесії користувача:", destroyErr);
            res.clearCookie('connect.sid');
            res.redirect('/');
        });
    });
});

router.get('/auth/google', passport.authenticate('google', {
    scope: ['profile', 'email']
}));

router.get('/auth/google/callback', passport.authenticate('google', {
    failureRedirect: '/login',
}), (req, res) => {
    const redirectUrl = isSafeRedirect(req.session.returnTo) ? req.session.returnTo : '/';
    delete req.session.returnTo;
    res.redirect(redirectUrl);
});

router.get('/wishlist', isLoggedIn, csrfProtection, async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id).populate('wishlist').lean();
        const wishlistItems = (user?.wishlist || []).filter(Boolean);

        res.render('wishlist', {
            pageTitle: 'Список бажань',
            wishlist: wishlistItems,
            wishlistIds: new Set(wishlistItems.map(p => p._id.toString())),
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error("Помилка завантаження списку бажань:", error);
        next(error);
    }
});

router.post('/wishlist/toggle/:productId', isLoggedIn, csrfProtection, async (req, res) => {
    try {
        const productId = req.params.productId;
        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({ success: false, message: 'Неправильний ID товару' });
        }

        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Користувача не знайдено' });
        }

        const productIndex = user.wishlist.findIndex(id => id.toString() === productId);

        if (productIndex > -1) {
            user.wishlist.splice(productIndex, 1);
            await user.save();
            res.json({ success: true, inWishlist: false });
        } else {
            const exists = await Product.exists({ _id: productId });
            if (!exists) {
                return res.status(404).json({ success: false, message: 'Товар не знайдено' });
            }
            user.wishlist.push(productId);
            await user.save();
            res.json({ success: true, inWishlist: true });
        }
    } catch (error) {
        console.error('Помилка зміни списку бажань:', error);
        res.status(500).json({ success: false, message: 'Помилка сервера' });
    }
});

module.exports = router;