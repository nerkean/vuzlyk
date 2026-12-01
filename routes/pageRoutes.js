const express = require('express');
const csrf = require('csurf');
const axios = require('axios');

const { contactLimiter } = require('../middleware/rateLimiters');
const { createTransporter } = require('../services/mailer');
const { escapeHtml } = require('../utils/helpers');

const router = express.Router();
const csrfProtection = csrf({ cookie: true });

router.get('/about', csrfProtection, (req, res) => {
    res.render('about', {
        pageTitle: 'Про нас - Вузлик до вузлика',
        metaDescription: 'Дізнайтеся більше про майстерню ручної вишивки «Вузлик до вузлика» — наша історія, цінності та любов до кожного стібка.',
        csrfToken: req.csrfToken()
    });
});

router.get('/faq', csrfProtection, (req, res) => {
    res.render('faq', {
        pageTitle: 'Часті питання - Вузлик до вузлика',
        metaDescription: 'Відповіді на найпоширеніші питання про замовлення, доставку, оплату та догляд за виробами майстерні «Вузлик до вузлика».',
        csrfToken: req.csrfToken()
    });
});

router.get('/terms', csrfProtection, (req, res) => {
    res.render('terms-of-service', {
        pageTitle: 'Умови використання - Вузлик до вузлика',
        metaDescription: 'Правила та умови використання сайту майстерні ручної вишивки «Вузлик до вузлика».',
        csrfToken: req.csrfToken()
    });
});

router.get('/privacy-policy', csrfProtection, (req, res) => {
    res.render('privacy-policy', {
        pageTitle: 'Політика конфіденційності - Вузлик до вузлика',
        metaDescription: 'Інформація про те, як ми збираємо, використовуємо та захищаємо ваші персональні дані.',
        csrfToken: req.csrfToken()
    });
});

router.get('/contacts', csrfProtection, (req, res) => {
    res.render('contacts', {
        pageTitle: "Контакти - Вузлик до вузлика",
        query: req.query,
        formData: {},
        csrfToken: req.csrfToken()
    });
});

router.post('/contacts/send', contactLimiter, csrfProtection, async (req, res) => {
    const { name, email, phone, subject, message } = req.body;
    const recaptchaToken = req.body['g-recaptcha-response'];

    if (!name || !email || !message) {
        return res.render('contacts', {
            pageTitle: "Помилка відправки - Контакти",
            query: { error: 'Будь ласка, заповніть усі обов\'язкові поля.' },
            formData: { name, email, phone, subject, message },
            csrfToken: req.csrfToken()
        });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        return res.render('contacts', {
            pageTitle: "Помилка відправки - Контакти",
            query: { error: 'Будь ласка, введіть коректний email.' },
            formData: { name, email, phone, subject, message },
            csrfToken: req.csrfToken()
        });
    }

    if (!process.env.RECAPTCHA_V2_SECRET_KEY) {
        return res.render('contacts', {
            pageTitle: "Помилка відправки - Контакти",
            query: { error: 'Помилка конфігурації сервера reCAPTCHA.' },
            formData: { name, email, phone, subject, message },
            csrfToken: req.csrfToken()
        });
    }

    if (!recaptchaToken) {
        return res.render('contacts', {
            pageTitle: "Помилка відправки - Контакти",
            query: { error: 'Будь ласка, пройдіть перевірку "Я не робот".' },
            formData: { name, email, phone, subject, message },
            csrfToken: req.csrfToken()
        });
    }

    try {
        const secretKey = process.env.RECAPTCHA_V2_SECRET_KEY;
        const verificationURL = `https://www.google.com/recaptcha/api/siteverify?secret=${secretKey}&response=${recaptchaToken}&remoteip=${req.ip}`;
        const recaptchaResponse = await axios.post(verificationURL);

        if (!recaptchaResponse.data.success) {
            return res.render('contacts', {
                pageTitle: "Помилка відправки - Контакти",
                query: { error: 'Перевірка "Я не робот" не пройдена. Спробуйте ще раз.' },
                formData: { name, email, phone, subject, message },
                csrfToken: req.csrfToken()
            });
        }

        const safeName = escapeHtml(name);
        const safeEmail = escapeHtml(email);
        const safePhone = phone ? escapeHtml(phone) : 'Не вказано';
        const safeSubject = subject ? escapeHtml(subject) : 'Без теми';
        const safeMessage = escapeHtml(message);

        const mailSubject = subject ? `Повідомлення з сайту Вузлик: ${subject}` : `Нове повідомлення з контактної форми Вузлик від ${name}`;
        const mailText = `Ім'я: ${name}\nEmail: ${email}\nТелефон: ${phone || 'Не вказано'}\nТема: ${subject || 'Без теми'}\n\nПовідомлення:\n${message}`;
        const mailHtml = `<p><strong>Ім'я:</strong> ${safeName}</p><p><strong>Email:</strong> <a href="mailto:${safeEmail}">${safeEmail}</a></p><p><strong>Телефон:</strong> ${safePhone}</p><p><strong>Тема:</strong> ${safeSubject}</p><hr><p><strong>Повідомлення:</strong></p><p style="white-space: pre-wrap;">${safeMessage}</p>`;

        if (!process.env.SMTP_HOST || !process.env.EMAIL_USER || !process.env.EMAIL_PASS || !process.env.ADMIN_EMAIL) {
            return res.redirect('/contacts?error=' + encodeURIComponent('Помилка сервера. Не вдалося відправити повідомлення.'));
        }

        const transporter = createTransporter();

        await transporter.sendMail({
            from: `"${safeName} (Сайт Вузлик)" <${process.env.EMAIL_USER}>`,
            replyTo: email,
            to: process.env.ADMIN_EMAIL,
            subject: mailSubject,
            text: mailText,
            html: mailHtml,
        });

        res.redirect('/contacts?success=true');
    } catch (error) {
        return res.render('contacts', {
            pageTitle: "Помилка відправки - Контакти",
            query: { error: 'Сталася помилка при відправці повідомлення. Спробуйте пізніше.' },
            formData: { name, email, phone, subject, message },
            csrfToken: req.csrfToken()
        });
    }
});

module.exports = router;
