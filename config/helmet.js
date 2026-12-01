const helmet = require('helmet');

// Заголовки безпеки та Content-Security-Policy
module.exports = helmet({
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            "script-src": [
                "'self'", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://unpkg.com",
                "https://www.googletagmanager.com", "https://www.google-analytics.com", "https://ssl.google-analytics.com",
                "https://maps.googleapis.com", "https://maps.gstatic.com", "*.google.com", "*.google.com.ua",
                "*.googleadservices.com", "https://www.googleadservices.com", "*.doubleclick.net",
                "https://tpc.googlesyndication.com", "https://pagead2.googlesyndication.com",
                "https://www.google.com/recaptcha/", "https://www.gstatic.com",
                "'unsafe-inline'"
            ],
            "script-src-attr": ["'unsafe-inline'"],
            "style-src": [
                "'self'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com",
                "https://unpkg.com", "https://fonts.gstatic.com", "https://maps.googleapis.com", "'unsafe-inline'"
            ],
            "font-src": ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com", "https://maps.gstatic.com", "data:"],
            // "https:" — пиксели Google Ads ходять на країнні домени (google.nl, google.de, google.pl…),
            // перелічити всі неможливо. Картинки код не виконують, тож ризик мінімальний.
            "img-src": [
                "'self'", "data:", "https:", "https://res.cloudinary.com", "https://www.google-analytics.com", "*.google.com",
                "https://www.google.com", "https://www.google.com.ua", "*.google.com.ua", "*.googleadservices.com",
                "https://www.googleadservices.com", "*.doubleclick.net", "*.googlesyndication.com",
                "https://pagead2.googlesyndication.com", "https://googleads.g.doubleclick.net",
                "https://www.googletagmanager.com", "https://maps.googleapis.com", "https://maps.gstatic.com",
                "https://csi.gstatic.com", "maps.google.com", "https://www.gstatic.com"
            ],
            "media-src": ["'self'", "https://res.cloudinary.com"],
            "connect-src": [
                "'self'", "https://res.cloudinary.com", "https://www.google-analytics.com", "*.google-analytics.com",
                "https://www.googletagmanager.com", "*.google.com", "https://www.google.com", "https://www.google.com.ua",
                "*.google.com.ua", "*.googleadservices.com", "https://www.googleadservices.com", "*.doubleclick.net",
                "*.googlesyndication.com", "https://pagead2.googlesyndication.com", "https://googleads.g.doubleclick.net",
                "https://maps.googleapis.com", "https://maps.google.com", "*.cerebrospinal.googleapis.com", "https://www.gstatic.com",
                "https://api.novaposhta.ua"
            ],
            "frame-src": [
                "'self'", "https://www.googletagmanager.com", "*.google.com", "https://maps.google.com",
                "*.doubleclick.net", "https://bid.g.doubleclick.net", "https://www.google.com/recaptcha/",
                "https://recaptcha.google.com/"
            ],
            "object-src": ["'none'"],
            "worker-src": ["'self'"],
            "form-action": ["'self'"],
            // На проді переводимо всі запити на https. Локально (http://localhost) ця директива
            // ламала редіректи після fetch (напр. збереження товару → https://localhost → ERR_SSL_PROTOCOL_ERROR)
            "upgrade-insecure-requests": process.env.NODE_ENV === 'production' ? [] : null,
        }
    },
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    crossOriginEmbedderPolicy: { policy: "unsafe-none" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    }
});
