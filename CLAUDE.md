# CLAUDE.md — «Вузлик до вузлика» (vuzlyk.com)

Интернет-магазин украинской вышивки ручной работы (мастерская мамы владельца репозитория).
Сайт на **украинском языке**, комментарии в коде — смесь русского и украинского.
Общение с владельцем — на русском.

> Этот файл — быстрая карта проекта для новых сессий Claude. В конце — **журнал изменений**,
> его нужно пополнять после каждой заметной правки.

---

## 1. Технический стек

| Слой | Технологии |
|---|---|
| Runtime | Node.js ≥ 18, CommonJS |
| Сервер | **Express 5** (`app.js` ~110 строк + модули `config/`, `services/`, `middleware/`, 8 роутеров) |
| Шаблоны | **EJS** (server-side rendering), `views/` |
| БД | **MongoDB** через Mongoose 8; сессии в Mongo (`connect-mongo`, коллекция `sessions`, TTL 7 дней) |
| Авторизация | Passport: Local (email+пароль, bcrypt) и Google OAuth 2.0; email-верификация 6-значным кодом |
| Админка | Отдельный вход по `ADMIN_USER`/`ADMIN_PASSWORD` из `.env` → `req.session.isAdmin` (не связан с `User.role`) |
| Картинки | **Cloudinary** (загрузка), **sharp** (ресайз в 3 размера: large/medium/thumb), **multer** (временные файлы в `os.tmpdir()`) |
| AI | Google Gemini (`gemini-2.5-flash`) — генерация meta-description товаров и meta-тегов статей блога в админке |
| Почта | nodemailer (SMTP из `.env`) — письма о заказе (админу+клиенту), форма контактов, коды верификации |
| Уведомления | Telegram-бот (`sendTelegramOrderNotification` в `app.js`) о новых заказах |
| Доставка | Прокси к API Новой Почты `POST /api/novaposhta` (белый список методов, rate-limit) |
| Валюты | UAH/USD/EUR, курсы НБУ обновляются каждые 6 ч; цены в БД **всегда в гривнах** |
| Безопасность | helmet (большой CSP), csurf (cookie-mode), express-rate-limit, reCAPTCHA v2 на контактах, HTTPS-редирект в prod |
| Кэш | `node-cache` в памяти (`utils/cache.js`) |
| SEO | sitemap.xml (gzip), Google Shopping фид, JSON-LD (Product, Article, Breadcrumb), ЧПУ-slug, robots.txt |
| Фронтенд | Vanilla JS, Swiper (только главная), AOS, GSAP (about), Zdog, Font Awesome (локальный урезанный), шрифты Montserrat/Roboto (локальные) |
| Сборка | **esbuild** бандлит `main.js` → `dist/main.bundle.js` и `home-slider.js` → `dist/home-slider.bundle.js`; `scripts/build-css.js` минифицирует CSS в `dist/css/` (в проде отдаются они) |
| Тесты | Нет |

## 2. Команды

**Деплой: Render** — сам выполняет `npm install && npm run build`, затем запускает сервер. Поэтому `public/dist/` в git не хранится.
Всё, что нужно сборке, должно быть в `dependencies` (не devDependencies): `esbuild`, `clean-css`.

```bash
npm run dev      # nodemon app.js + esbuild --watch для main.js (параллельно)
npm start        # node app.js (prod)
npm run build    # build:js (esbuild: main.js + home-slider.js → dist/*.bundle.js) + build:css (scripts/build-css.js: public/css/*.css → dist/css/*.css мин., + dist/swiper.min.css)
npm run build:icons  # пересобрать урезанный Font Awesome (см. «Иконки» в разделе 5)
```
Порт: `PORT` из `.env` (по умолчанию 5500). `build.js` (terser по всем js) — старый скрипт, в `package.json` не используется.

## 3. Структура

```
app.js                 — точка входа (~110 строк): express, статика, сессии, порядок middleware и подключение роутеров
config/
  db.js                — connectDB(): подключение к Mongo + создание стандартных категорий + генерация недостающих slug
  passport.js          — Local и Google стратегии, serialize/deserialize
  helmet.js            — helmet + весь CSP (сюда добавлять новые внешние домены)
  constants.js         — DEFAULT_CATEGORIES
  categorySeoTexts.js  — стандартные SEO-тексты категорий (если в БД seoText пуст); токен {{custom_url}} → «Своя вишивка»
services/
  currency.js          — курсы НБУ (getRates, startCurrencyUpdates), formatPrice, AVAILABLE_CURRENCIES, CURRENCY_SYMBOLS
  telegram.js          — sendTelegramOrderNotification
  mailer.js            — createTransporter() (SMTP из .env)
middleware/
  locals.js            — глобальные res.locals для шаблонов (категории, валюта, корзина, user...)
  rateLimiters.js      — npProxyLimiter, orderLimiter, contactLimiter
  errorHandlers.js     — notFoundHandler (404), errorHandler (CSRF/500)
emails/orderEmails.js  — buildOrderEmails(orderData, shortOrderId) → HTML писем админу и клиенту
routes/
  shopRoutes.js        — /, /product/:id, /catalog, /api/products, /api/search-suggestions, /search
  cartRoutes.js        — /cart*, /api/cart, /checkout, /api/novaposhta, /order/place, /order/request-sent
  pageRoutes.js        — /about, /faq, /terms, /privacy-policy, /contacts, POST /contacts/send
  seoRoutes.js         — /sitemap.xml, /feeds/google-shopping.xml
  authRoutes.js        — /register, /verify-email, /verify-code, /resend-verification, /login, /logout,
                         /profile (+ /profile/update PUT, /profile/change-password), /auth/google*, /wishlist*
  adminRoutes.js       — /admin/login|logout, /admin/categories, /admin/orders (+статус, удаление),
                         /admin/products (CRUD + загрузка фото/«живого фото»), /admin/generate-meta-description
  blogAdminRoutes.js   — /admin/blog CRUD статей, /admin/blog/generate-meta-tags, /admin/blog/html-guide
  blogRoutes.js        — /blog (пагинация по 5), /blog/:slug (+счётчик просмотров, JSON-LD)
models/                — Product, Category, Order, User, Post, Verification
utils/cache.js         — общий NodeCache + clearProductCaches / clearCategoryCaches / clearBlogCaches
utils/helpers.js       — escapeHtml, escapeRegex, cldImg/cldSrcset (Cloudinary), formatDescription (опис товару → HTML); в шаблонах через app.locals
views/                 — EJS-страницы; partials/head.ejs (общий <head>), header.ejs, footer.ejs; admin/, admin/blog/, blog/
public/css/            — по файлу на страницу + common.css (дизайн-токены в :root)
public/js/ui/          — модули main.js: core (escapeHtml, getCsrfToken, formatPriceJS, showToast, cldImg), page-transitions,
                         fly-to-cart, share, recently-viewed, stitch-divider, gift-quiz
public/js/             — main.js (бандлится, все страницы; импортирует public/js/ui/*), home-slider.js (бандлится, только главная: Swiper),
                         остальные (catalog, checkout, product-page, faq, login, password-validation,
                         footer-animation) подключаются напрямую <script>
public/css/icons.css   — урезанный Font Awesome 6.2.0 (генерируется scripts/build-icons.js, руками не править)
scripts/build-icons.js — сборка icons.css + public/fonts/fa-*-subset.woff2
scripts/build-css.js   — минификация public/css → public/dist/css + dist/swiper.min.css
public/vendor/aos/     — AOS 2.3.4 (css+js) локально, вместо cdnjs
public/vendor/swiper/  — swiper.min.css (core+fade+pagination) — обычный файл проекта, НЕ сборка
public/dist/           — сборка (`npm run build`): *.bundle.js, css/*.css (мин.). В git НЕ хранится — собирается на Render
public/images/, public/fonts/
```

Порядок подключения роутеров в `app.js`: auth → /admin → /admin/blog → /blog → shop → cart → pages → seo → 404 → error.
Каждый роутер создаёт свой `csrfProtection = csrf({ cookie: true })`.

### Публичные маршруты магазина
`/` · `/catalog` (страница категорий; любые старые `?category=`/`?page=`/фильтры → 301 на ЧПУ) ·
`/catalog/all` (все товары) и `/catalog/:slug` (категория; неизвестный slug → 404) — 12/стр, `?page=`, фильтры цена/статус/теги, сортировка, SEO-текст под сеткой ·
`/product/:id` (принимает slug или ObjectId → 301 на slug) · `/cart`, `/api/cart`, `POST /cart/add|update|remove` (корзина в сессии) ·
`/checkout`, `POST /order/place`, `/order/request-sent` · `/search`, `/api/search-suggestions`, `/api/products` ·
`/about`, `/faq`, `/terms`, `/privacy-policy`, `/contacts`, `POST /contacts/send` ·
`/sitemap.xml`, `/feeds/google-shopping.xml`, `POST /api/novaposhta`.

## 4. Модели (кратко)

- **Product**: name, slug (авто-транслит из name, уникальный), description (HTML), price (+опц. maxPrice → «от…до»), images[{large,medium,thumb}{url,public_id}] (обязательно ≥1), livePhotoUrl/PublicId (gif/mp4/webm), category (**строка = Category.name**, не ObjectId!), status `'Під замовлення' | 'В наявності'`, tags, materials, colors, dimensions, care_instructions, creation_time_info (обяз.), isFeatured, sku, metaTitle/metaDescription.
- **Category**: name, slug, description (meta), seoText (HTML под товарами), order. При пустой коллекции создаются 6 `DEFAULT_CATEGORIES` (`config/constants.js`).
  В админке (`/admin/categories/:id/edit`) редактируются только description, seoText, order — **name и slug менять нельзя** (name = связь с `Product.category`, slug = URL).
- **Order**: contactInfo, shipping{method,city,warehouse,address}, items[{productId,name,quantity,price}], customDescription, comments, status `Новий|В обробці|Узгоджено|Виконано|Скасовано`, totalAmount, userId?
- **User**: email, password (bcrypt в pre-save), googleId, name, role, profilePicture, defaultContactInfo, defaultShippingInfo, wishlist[Product].
- **Post**: title, slug (авто), summary, content (HTML), imageUrl/PublicId, tags, isPublished/publishedAt, meta*, views.
- **Verification**: временная запись регистрации (TTL-индекс по expiresAt, 15 мин).

## 5. Важные особенности и соглашения

- **Бизнес-модель «заявка», а не онлайн-оплата**: заказ сохраняется в БД, уходит письмо + Telegram, дальше мама связывается с клиентом вручную.
- **«Своя вишивка»** — специальный товар с id `CUSTOM_PRODUCT_ID` (fallback `68060e0fe39ed348e8785150` захардкожен в app.js и header.ejs).
- При оформлении заказа **цены пересчитываются из БД** (сессии не доверяем) — не ломать.
- Глобальный middleware в app.js на каждый запрос кладёт в `res.locals`: categories (с случайной картинкой товара, кэш 1 ч), wishlistIds, currentUser, isAdmin, cartItemCount, selectedCurrency, exchangeRates, currencySymbols, formatPrice, baseUrl, appVersion (cache-busting `?v=`), ключи GA/Maps/reCAPTCHA.
- Цена форматируется `formatPrice(amountUAH, currency, rates, symbols)` → «2 000 ₴», «$16,99» (разряды пробелом, копейки только если есть; `formatAmount` в `services/currency.js`). Копии логики: `formatPriceJS`/`formatAmount` в `main.js` и `fmt` в `catalog.js`. Диапазон «от–до» — через тире «–».
- **Кэш**: после изменения товаров/категорий/статей в админке обязательно вызывать соответствующий `clear*Caches()` из `utils/cache.js`. Ключи: `featuredProducts`, `recentPosts`, `categories`, `catalog_*`, `api_products_*`, `product_*`, `google_shopping_primary_feed`.
- CSRF: формы и AJAX передают токен (в AJAX — из `<meta name="csrf-token">`). Для multipart-маршрутов порядок `cpUpload` → `csrfProtection`, и есть error-middleware, удаляющий временные файлы.
- Стили: дизайн-токены в `public/css/common.css :root` (тёплая бежево-коричневая палитра, акцент `#B5895E`). Подключение CSS — только через `views/partials/head.ejs` (common + `styles` страницы).
- **Контраст (WCAG AA ≥ 4,5:1)**: `--color-accent` (#B5895E) — только для фона/иконок/рамок, **не для текста** и не как фон под белым текстом
  (3,1:1). Для текста: `--color-text` / `--color-text-light` / `--color-text-muted` (#736B63) / `--color-accent-dark` (#805C38 —
  проходит даже на бежевых плашках #E9E1D6). Не приглушать текст через `opacity`. Ссылки внутри текста — с подчёркиванием.
  Иконка без текста — `aria-label`; если внутри есть видимый текст/число, `aria-label` должен его содержать (или вместо него
  `.visually-hidden`-span). `aria-label` на `<div>/<span>` — только с `role` (img/group). Скрытое, но с кнопками — `inert`, не `aria-hidden`.
  Проверка: axe-core + puppeteer-core по живому сайту с подменой /dist, /css, /js локальными файлами (скрипт в scratchpad, не в проекте).
- **Если `public/dist/css` не собран**, сервер при старте это видит (`app.locals.cssBuilt`) и отдаёт исходные `/css/...` + warning в консоль (прод).
- **После любых правок `public/css/*.css` или `public/js/main.js`/`home-slider.js` — `npm run build`**: в проде отдаются минифицированные копии из `public/dist/` (dev использует исходники).
- **Шрифты**: локальные вариативные woff2 в `public/fonts` (`montserrat-var-cyrillic`, `montserrat-var-latin-min`, `roboto-var-*`), один файл = все насыщенности (Montserrat 300–800, Roboto 300–700). `@font-face` в конце `common.css`.
  `*-latin-min.woff2` — урезанные латинские наборы (базовая латиница, цифры, «», тире, ʼ, €…), делает `scripts/build-latin-fonts.js`
  из исходных `*-latin.woff2` (они в проекте больше не подключаются); unicode-range в CSS должен совпадать со скриптом. Google Fonts на публичных страницах не используется (только в админке).
- **Кэш браузера** (prod): `/fonts` — 1 год immutable, `/dist` — 30 дней, остальная статика — 7 дней. Заменённую картинку с тем же именем пользователи могут видеть старой до 7 дней → лучше давать новое имя файла.
- **Анимации AOS** (2.3.4, локально в `public/vendor/aos/`) не ставить на элементы первого экрана (шапки, галерея товара, первый ряд карточек) — это задерживает LCP. Для карточек используется условие по `index`.
- **Общий `<head>`** — `views/partials/head.ejs`. Все 23 публичные страницы подключают его на месте `<title>`
  (после скриптлетов, вычисляющих переменные): `include('partials/head', { head: { title, description, robots, canonical,
  ogImage, ogType, styles: [...], aos: true, preconnect: [...] } })`. Партиал выводит charset/viewport/title/description/robots/
  canonical/csrf, favicon, preload шрифтов, CSS (common + styles; в проде — **встроены в HTML** `<style>` из /dist/css/ через
  `getInlineCss` (`utils/inlineCss.js`, кэш в памяти, относительные url() → абсолютные; нет файла → `<link>`); в dev — `<link>`),
  icons.css и AOS асинхронно,
  OG/Twitter (только если есть canonical и не noindex), Google Analytics + Ads (только прод, отложенная загрузка).
  Своё (JSON-LD, preload главного фото, article:*, keywords, reCAPTCHA) страница пишет ПОСЛЕ include.
  Новая страница = только этот include + свои теги. Админка его не использует.
- **Аналитика**: gtag на всех публичных страницах (прод). Событие `generate_lead` — на `order-request-sent` (заявка)
  и `contacts?success=true`. Конверсии Google Ads (AW-17036727455) не настроены — нужен label из кабинета Ads.
- **Фото товаров (Cloudinary)** — в шаблонах всегда через `cldImg(url, width, quality)` / `cldSrcset(url, [w...], quality)`:
  добавляет `f_auto,q_auto[:eco],w_N,c_limit`. Карточки — `cldImg(src, 480)` (eco), плитки категорий — 700,
  страница товара — источник `large`, ширины 300/600/1000, качество `'auto'` (детализация вышивки).
  В браузере копия функции — в `public/js/catalog.js`. Preload картинки обязан давать тот же URL, что и `<img>`.
  Замер на 10 реальных фото каталога: 954 → 531 КБ. Примечание: Cloudinary для части снимков отдаёт JPEG даже при f_auto.
- **Описание товара** выводится через `formatDescription(product.description)`: обычный текст из админки → абзацы, подзаголовки
  (строки «Щось:»), списки (●/•/-/–/*/✔, в т.ч. через пустые строки), «1.» → нумерованный список, «Ключ: значение» → жирный ключ;
  невидимые символы (zero-width space) вычищаются. Если в описании уже есть HTML-блоки — выводится как раньше (
 → <br>).
- **Карточки товаров**: название обрезается до 2 строк (`-webkit-line-clamp`), полное — в `title`.
- **Логотип**: в шапке/подвале `/images/logo-96.webp` (6 КБ); `/images/logo.webp` (512px) — для JSON-LD; `logo.png` — для писем.
- **Иконки** — локальный урезанный Font Awesome 6.2.0 (`/css/icons.css`, ~116 иконок, шрифты `fa-*-subset.woff2`).
  CDN Font Awesome больше не используется. **Новая иконка `fa-...` не отобразится, пока не пересобрать набор:**
  `npm i --no-save @fortawesome/fontawesome-free@6.2.0 subset-font@2` (один раз) → `npm run build:icons`.
  Скрипт сам находит все `fa-*` в `views/` и `public/js/`. Иконки внутри статей блога (HTML в БД) он не видит.
  `font-display: swap` (скрипт ставит сам), `fa-solid-900-subset.woff2` предзагружается в `partials/head.ejs`.
- **Swiper** только в `home-slider.js` → `dist/home-slider.bundle.js`, подключён лишь в `index.ejs`; CSS Swiper — `/vendor/swiper/swiper.min.css` (обычный файл, не зависит от сборки).
  Ради LCP на телефонах: бандл подгружается скриптом **после события load**, Swiper инициализируется тогда же; первый слайд —
  обычная `<img>` (видна без Swiper), слайды 2–3 — `data-src`/`data-srcset`, `src` им ставит `home-slider.js`.
  Главное (LCP) изображение страницы — через опцию `preloadImage` в `partials/head` (preload в самом начале `<head>`, до встроенного CSS).
- **Отзывы о товарах** — решено НЕ делать (2026-12-01): мало трафика, пустой блок вредит. Отзывы собирать в Google Business Profile.
- **Мобильные правила** собраны в конце `common.css` (блок «МОБІЛЬНА ВЕРСІЯ»). Брейкпоинты: 992 / 768 / 576 / 480.
  Не использовать AOS `fade-left/right` без учёта мобильных (уже переопределено глобально), не ставить `overflow-x: hidden` на html/body.
  Проверка мобильной версии без БД: puppeteer-core с установленным Chrome на живом сайте + подмена /css, /dist, /js локальными файлами.
- **Картинки в `public/images`**: заливать в `.webp`, ширина не больше ~1200 px. Для пережатия есть `sharp` (в зависимостях); на Windows вызывать `sharp.cache(false)` и читать файл в буфер, иначе файл блокируется.
- **Интерфейсные «украшения» (2026-12-01)**, всё в `public/js/ui/`:
  - *Переходы между страницами* — CSS `@view-transition` (common.css); шапка — свой слой; фото картки → `#mainProductImage`
    (имя `product-photo`, ставится по клику в page-transitions.js; имя должно быть уникальным, иначе переход отменяется).
  - *Полёт в корзину* — fly-to-cart.js, вызывается в обработчике «В кошик» в main.js до `updateCartView` и открытия шторки.
    Мини-корзина (шторка) существовала и раньше (`renderCartDrawer` в main.js).
  - *«Поділитися»* — `.product-share-btn` на товаре (Web Share API, иначе копирование ссылки).
  - *«Ви нещодавно переглядали»* — `partials/recently-viewed.ejs` (товар, корзина), история в localStorage, «Своя вишивка» не сохраняется.
  - *Орнамент под `.section-title`* — стежки + ❖, «прошиваются» при прокрутке (класс `.stitch-pending`, stitch-divider.js).
  - *«Підберемо подарунок за 3 питання»* — секция `#pidibraty-podarunok` на главной, gift-quiz.js: ответы → теги (объект `TAGS`,
    **должен совпадать с тегами товаров в админке**) + бюджет → `/api/products`; пусто → без тегов → без бюджета.
  Все анимации уважают `prefers-reduced-motion`.
- Админ-шаблоны используют `admin.css`; редактирование статей — сырым HTML (есть шпаргалка `/admin/blog/html-guide`).

### Переменные окружения (`.env`, не коммитится)
`MONGODB_URI, SESSION_SECRET, PORT, NODE_ENV, BASE_URL, ADMIN_USER, ADMIN_PASSWORD, ADMIN_EMAIL,
CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET, EMAIL_USER, EMAIL_PASS, SMTP_HOST, SMTP_PORT, SMTP_SECURE,
GOOGLE_CLIENT_ID/SECRET, GEMINI_API_KEY, GA_MEASUREMENT_ID, Maps_API_KEY (или GOOGLE_MAPS_API_KEY),
RECAPTCHA_V2_SITE_KEY/SECRET_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, NP_API_KEY, CUSTOM_PRODUCT_ID`

## 6. Замеченные проблемы / техдолг (на 2026-12-01, ничего пока не исправлено)

1. **`utils/` не закоммичен** (`?? utils/` в git status), а `app.js` и роуты его импортируют → свежий клон/деплой упадёт с `Cannot find module './utils/cache'`. Также ~62 изменённых файла не закоммичены.
2. ~~`public/dist/` в `.gitignore`, но старые бандлы отслеживались~~ — решено 2026-12-01: dist в git не нужен (Render собирает сам).
   Старые файлы dist ещё числятся в git — убрать из индекса: `git rm -r --cached public/dist` (файлы на диске останутся).
3. ~~Google Shopping фид проверяет `status === 'Продано'`~~ — исправлено 2026-12-01.
4. `checkAdminAuth` продублирован в `adminRoutes.js` и `blogAdminRoutes.js`; `slugify`-транслит продублирован в `Product.js` и `Post.js` (и они немного отличаются); логика фильтров каталога продублирована в `/catalog` и `/api/products`; nodemailer-транспорт создаётся заново в 3 местах.
5. `/blog/:slug` — `Post.findByIdAndUpdate` для просмотров на каждый заход ботов тоже; slug статьи **меняется при смене заголовка** (ломает старые ссылки, нет 301).
6. reCAPTCHA-проверка шлёт секрет в query string; `csurf` — deprecated пакет.
7. ~~Font Awesome целиком с CDN~~ — заменён урезанной локальной сборкой 2026-12-01. (AOS и Google Fonts — тоже исправлено.)
10. Неиспользуемые картинки в `public/images` (`field.webp` 1,9 МБ, `material.jpg`, `aksesyaru.webp`, `vyshyvka.webp`,
    старые `owl*.png`, `present.png`, `process_1_1.jpg`) — не удалены, т.к. на них могут ссылаться статьи блога в БД.
    Перед удалением проверить `Post.content` в базе.
8. Пароль: минимум 5 символов (слабовато). Тестов нет.
9. `build.js` — неиспользуемый скрипт.

---

## 7. Журнал изменений (Claude)

Формат: `ГГГГ-ММ-ДД — что сделано — затронутые файлы`.

- **2026-12-01** — Первичный полный разбор проекта, создан этот `CLAUDE.md`. Код не менялся. — `CLAUDE.md`
- **2026-12-01** — Рефакторинг: `app.js` (1665 строк) разбит на модули без изменения логики (код перенесён как есть;
  единственное — повторяющееся создание nodemailer-транспорта заменено на `createTransporter()`). `app.js` → 111 строк.
  Проверено: синтаксис всех файлов, все импорты на месте, лишних нет. **Не проверено запуском** (нужна БД) — при первом
  `npm run dev` пройтись по главной, каталогу, товару, корзине, оформлению заказа, контактам, sitemap.
  — `app.js`, новые `config/*`, `services/*`, `middleware/*`, `emails/orderEmails.js`, `utils/helpers.js`,
  `routes/{shop,cart,page,seo}Routes.js`
- **2026-12-01** — SEO/скорость, этап 1 («быстрые победы»). Не проверено запуском.
  - Кэш статики: исправлен порядок `express.static` (раньше всё отдавалось с max-age=0). — `app.js`
  - Шрифты: убран `@import` Google Fonts, старые статические woff2 заменены вариативными (сохранены 500/600/800),
    обновлены preload в 23 шаблонах. — `public/css/common.css`, `public/fonts/*`, `views/*.ejs`
  - Картинки: пережаты `ukraine`, `family` (до 1000px), `present`, `process_1..3`, `Brovary`, `maystrynya`, `field-400w`;
    `owl.png`, `owl2.png`, `present.png`→`present-box.webp`, `process_1_1.jpg` сконвертированы в webp, ссылки обновлены
    (`views/index.ejs`, `views/about.ejs`). Итого ~4,9 МБ → ~0,9 МБ. Оригиналы остались в git.
  - AOS убран с первого экрана (товар, каталог, категории, блог, поиск, контакты); `aos@next` с unpkg → cdnjs 2.3.4.
  - Разметка товара: цена всегда в UAH, добавлен `hasMerchantReturnPolicy` (MerchantReturnNotPermitted, по terms). — `routes/shopRoutes.js`
  - Фид Google Shopping: `g:identifier_exists=no`, цена через `toFixed(2)` (раньше «1250.5.00»), убрана проверка 'Продано'. — `routes/seoRoutes.js`
  - Пересобран `public/dist` (`npm run build`): JS-бандл 221 → 103 КБ (раньше лежала несжатая dev-сборка).
- **2026-12-01** — SEO, этап 2: ЧПУ категорий + SEO-тексты.
  - `/catalog?category=slug` → `/catalog/slug` (301 со всех старых адресов, параметры page/sort/фильтры сохраняются);
    «Все товары» → `/catalog/all`; неизвестная категория → 404. Ключ кэша каталога теперь содержит slug. — `routes/shopRoutes.js`
  - `catalog.ejs`: canonical/пагинация/крошки на новых адресах, крошки и для «Все товары», цена в ItemList всегда UAH,
    блок `.catalog-seo-text` (только стр. 1 без фильтров). Стили — `public/css/catalog-page.css`.
  - `catalog.js`: категория берётся из пути `/catalog/<slug>`, в адрес браузера не дублируется, в API передаётся.
  - Все ссылки на категории обновлены: header, footer, index, categories, 404, search-results, product-detail, sitemap, admin.
    В sitemap добавлен `/catalog/all`.
  - `Category.seoText` + редактирование категории в админке (description, seoText, order; кнопка «вставить стандартный текст»).
  - Стандартные тексты для 6 категорий и «all» — `config/categorySeoTexts.js` (только факты с сайта; **владельцу проверить**).
  - Проверено: шаблоны рендерятся на тестовых данных, редиректы — на тестовом Express. Полным запуском с БД не проверено.
- **2026-12-01** — Мобильная версия, этап 3. Аудит живого vuzlyk.com на 375px (puppeteer-core + установленный Chrome,
  инструмент во временной папке, не в проекте); проверка правок — живой HTML + подмена CSS/JS локальными файлами.
  - Горизонтальная прокрутка на «Про нас» (446px) и «Контакти» (480px): причина — AOS fade-left/right сдвигали блоки
    на 100px за экран. На ≤768px — только вертикальный сдвиг; плюс `main { overflow-x: clip }` (не hidden — ломает sticky).
  - `.container` на ≤576px: `width: 100%` (было 92% + 16px паддинги → 313px контента на 375px).
  - Сетка товаров на ≤576px — 2 колонки, компактные карточки (каталог 9774 → 4432px высоты). Правило продублировано
    в `catalog-page.css`, т.к. он подключается после common.css и перебивал сетку.
  - Шапка на ≤480px: иконка «Список бажань» скрыта (класс `.header-wishlist`), пункт добавлен в бокове меню.
  - Поля ввода на ≤768px — 16px (`!important`, иначе перебиваются селекторами страниц): iPhone больше не зумит.
  - Ссылки футера — зона нажатия ~40px; плашки `.section-eyebrow` — 12px на мобильном.
  - Страница товара на ≤992px: колонки `display: contents` + `order` → фото → категория/название/статус → цена/кнопка → описание.
    — `public/css/product-page.css`
  - «Живе фото» в каталоге на сенсорных экранах: IntersectionObserver вместо mouseenter (включается при ≥60% видимости).
    — `public/js/catalog.js`
  - Исправлено «3-5 робочих днів робочих днів»: суффикс добавляется только если в поле нет «дн». — `views/product-detail.ejs`
  - Пересобран `public/dist`.
  - Локально (http://localhost) сохранение товара в админке падало с `ERR_SSL_PROTOCOL_ERROR`: CSP-директива helmet
    `upgrade-insecure-requests` переводила редирект после fetch на https. Теперь директива только при NODE_ENV=production.
    — `config/helmet.js`
  - **Контент для владельца**: в описании товара «Маленький моряк» остался служебный текст
    «(опціонально, якщо це так: наприклад, французькими вузликами…)» — исправить в админке.
- **2026-12-01** — Облегчение фронтенда, этап 4. (Отзывы решено не делать — см. раздел 5.)
  - Font Awesome: CDN `all.min.css` (99 КБ CSS + ~277 КБ шрифтов) → локальный `public/css/icons.css` (20 КБ)
    + `public/fonts/fa-{solid,regular,brands}-*-subset.woff2` (15 КБ), 116 иконок. Ссылки заменены в 33 шаблонах (42 тега).
    Скрипт сборки — `scripts/build-icons.js`, `npm run build:icons`.
    Проверено: 269 иконок на 11 публичных страницах живого сайта рендерятся идентично CDN-версии.
  - Swiper вынесен из `main.js` в `public/js/home-slider.js`: общий бандл на всех страницах 103 → 17,6 КБ,
    слайдер (83 КБ) грузится только на главной. Удалена мёртвая inline-инициализация Swiper в `index.ejs`.
    `package.json`: build:js/watch:js собирают оба entry. Проверено: слайдер крутится, меню открывается, ошибок JS нет.
- **2026-12-01** — Общий `<head>` + блокирующие запросы (этап 5).
  - `views/partials/head.ejs`; 23 публичных шаблона переведены на него скриптом (резервная копия views была во временной папке).
    Проверено: все 37 шаблонов компилируются, 23 страницы рендерятся на тестовых данных (по одному charset/title/robots,
    canonical/OG где нужно, gtag везде); тестовый сервер в прод-режиме + Chrome: отрисовку блокируют только свои CSS,
    сторонних нет, шрифты/иконки/слайдер работают, ошибок нет.
  - Убраны сторонние блокирующие CSS: Swiper (jsdelivr, ~780 мс) → `dist/swiper.min.css`, AOS (cdnjs) → `public/vendor/aos/`
    (aos.js сверен по SRI-хешу). Скрипт AOS в 9 шаблонах → локальный.
  - Прод: CSS минифицирован (`scripts/build-css.js`, 261 → 194 КБ до gzip). `main.js` больше не импортирует CSS;
    `dist/main.bundle.css` удалён. Раньше главная в проде грузила CSS асинхронно (риск «прыжка» без стилей) — теперь штатно.
  - Аналитика: раньше gtag был только на 9 страницах (не было на корзине, оформлении, «заявка отправлена»…) — теперь везде,
    с отложенной загрузкой. Добавлено событие `generate_lead`. Удалён старый отложенный загрузчик gtag в `index.ejs`.
- **2026-12-01** — Lighthouse на проде (этап 6).
  - Фото Cloudinary: хелперы `cldImg`/`cldSrcset` (`utils/helpers.js`, `app.locals`), применены в карточках (catalog, index,
    похожие товары, search-results, wishlist, AJAX-карточки в catalog.js), плитках категорий, галерее и preload товара/каталога.
    Проверено на тестовом сервере с реальными фото из Cloudinary: всё грузится, дублей нет, preload используется.
  - Логотип 667px/39 КБ в шапке и подвале → `logo-96.webp` 6 КБ. Создан отсутствовавший `/images/logo.webp` (на него
    ссылался JSON-LD главной, «Про нас», контактов, блога — был 404).
  - Иконочные шрифты: `font-display: block` → `swap` (+ правка в `scripts/build-icons.js`), preload solid-шрифта.
  - Google Business Profile у владельца уже есть (подтверждён); рекомендации по нему даны в чате.
- **2026-12-01** — Пропали картинки первого блока главной: `/dist/swiper.min.css` → 404 (HTML), браузер отверг стиль.
  Причина: `public/dist` был очищен, а стили Swiper лежали в сборке, которую dev-режим не создаёт.
  - Стили Swiper → `public/vendor/swiper/swiper.min.css` (обычный файл); `scripts/build-css.js` их больше не собирает.
  - Фолбэк: нет `dist/css/common.css` → `head.ejs` отдаёт исходные CSS (`app.locals.cssBuilt`, проверка при старте).
  - `.gitignore`: `dist/` → `/dist/`, убран `public/dist/` — иначе `home-slider.bundle.js` и `dist/css/*` не попали бы
    на сервер при выкладке через git (слайдер на проде сломался бы). Проверено: dev / прод / прод без dist/css — слайдер и стили ок.
- **2026-12-01** — Деплой на Render (`npm install && npm run build`) → `public/dist/` снова в `.gitignore` (предыдущая правка отменена).
  `clean-css` добавлен в `dependencies` явно (его использует `scripts/build-css.js`, раньше был лишь транзитивным).
  Проверено: удалён `public/dist` → `NODE_ENV=production npm run build` создаёт все нужные файлы.
- **2026-12-01** — Освежение дизайна (этап 7). Важно: живой vuzlyk.com — старая версия; локальная главная уже переработана
  владельцем (отзывы, FAQ, процесс заказа) — первый экран и главную не трогал. Отзывы решено не менять.
  - Цены: «700 ₴», «2 000–2 500 ₴» вместо «700.00 ₴» (сервер + main.js + catalog.js + шаблоны).
  - Описание товара: `formatDescription` + стили (`product-page.css`); проверено на реальных описаниях с сайта.
  - Блок доверия под «Додати в кошик» (ручна робота / доставка / подарункове пакування) — только факты из FAQ/«Про нас».
  - «Вам також може сподобатися» на десктопе — сетка на всю ширину (правило в конце `product-page.css`).
  - Карточки: название в 2 строки + `title` (catalog, index, wishlist, похожие, AJAX).
  - «Про нас» → «Чому обирають»: список → 5 карточек с иконками в ряд (`about.ejs`, `about-page.css`).
  - Читаемость текста проверена замером (16–17px, #5F5953, контраст ~6:1) — менять не потребовалось.
  - Проверено скриншотами локальных шаблонов (десктоп 1440 + мобильный 390) с реальными фото.

- **2026-12-01** — Lighthouse «запрещённые атрибуты ARIA»: `aria-label` на `<div>` без роли. Звёзды рейтинга → `role="img"`;
  этапы заказа (корзина/оформление/заявка), счётчик количества, активные фильтры → `role="group"`; у подписи мастера
  `aria-label` убран (текст «В. Юрченко» и так виден). — `views/{index,about,cart,checkout,order-request-sent,product-detail,catalog}.ejs`
- **2026-12-01** — Lighthouse, каталог:
  - Первое фото каталога: `<%=` экранировал атрибут → `loading="&quot;lazy&quot;"`, `fetchpriority="high"` не работал. `<%=` → `<%-`. — `views/catalog.ejs`
  - Контраст: `--color-text-muted` #8C847B (3,7:1) → #736B63 (5,2:1 на белом, 4,8:1 на фоне). — `public/css/common.css`
  - CSP `img-src` + `https:` — пиксель Google Ads ходит на страновые домены (google.nl и т.п.) и блокировался. — `config/helmet.js`
  - Не трогали: блокирующий CSS (60 мс, свои 13 КБ — норма), принудительная компоновка (2 мс).
- **2026-12-01** — Lighthouse, страница товара:
  - Липкая мобильная панель «В кошик»: `aria-hidden="true"` с кнопкой внутри → `inert` (и в JS `mobileStickyBar.inert`). — `views/product-detail.ejs`, `public/js/product-page.js`
  - Контраст `.btn-primary`: фон `--color-accent` (белый текст 3,1:1) → `--color-accent-dark` #8C643E (5,2:1), hover #7A5634.
    Затрагивает основные кнопки на всём сайте. Hero-кнопка главной (градиент) не менялась. — `public/css/common.css`
- **2026-12-01** — Аудит доступности всего сайта (axe-core, 16 страниц × десктоп/мобильный, живой HTML + локальные CSS).
  - `--color-accent-dark` #8C643E → #805C38 (плашки `.section-eyebrow`, `.step-badge`, `.btn-tertiary` были 4,0–4,35:1); hover `.btn-primary` → #6B4A2C. — `common.css`
  - «Про нас», неактивные этапы: `opacity: .65` (2,9:1) → цвет `--color-text-muted`, opacity 1. — `about-page.css`
  - Ссылки в описании товара подчёркнуты. — `product-page.css`
  - Шапка: валюта `aria-label="₴ UAH — змінити валюту"`, кошик — `.visually-hidden` «Кошик, товарів:» вместо `aria-label`
    (имя должно содержать видимое число). 404: убран лишний `aria-label` у «Знайти». — `partials/header.ejs`, `404.ejs`
  - После правок повторный аудит: замечаний по контрасту 0; оставшиеся 4 — HTML-правки, ещё не выложенные на живой сайт.
- **2026-12-01** — Lighthouse «блокирующие запросы» (главная: 3 CSS, ~390 мс): в проде CSS страницы (common + styles, включая
  swiper) встраивается в HTML `<style>` — `utils/inlineCss.js` (читает файл один раз, кэш в памяти, url(../../fonts) → /fonts),
  `app.locals.getInlineCss`, `views/partials/head.ejs`. Dev — по-прежнему `<link>`. Критический CSS сознательно не делали
  (сложно с SSR, риск CLS, выигрыш ~50–100 мс). Проверено: 5 страниц в прод-режиме на тестовых данных + Chrome —
  блокирующих запросов 0, шрифты/иконки/слайдер работают, ошибок нет. Важно: после правки CSS на проде нужен перезапуск
  (Render делает при деплое).
- **2026-12-01** — LCP главной на телефоне (Lighthouse 3,2 с, цель < 2,5 с). LCP = 1-й слайд; упирается в объём данных до него (~390 КБ).
  - Слайды 2–3 без `src` до load (−58 КБ до LCP); Swiper-бандл грузится и запускается после load (−84 КБ и его CPU). — `views/index.ejs`, `public/js/home-slider.js`
  - Латинские шрифты урезаны 79 → 53 КБ (`scripts/build-latin-fonts.js`, проверено: насыщенности 300/500/800 совпадают с исходными). — `public/fonts/*-latin-min.woff2`, `common.css`
  - `partials/head`: опция `preloadImage` — preload LCP-картинки до встроенного CSS; применено на главной, товаре, каталоге.
  - Проверено на тестовом сервере (прод-режим, эмуляция телефона): слайдер и автопрокрутка работают, ошибок нет. Итоговый LCP — замерить Lighthouse после деплоя.
  - Кэш картинок 7 дней (замечание Lighthouse) не меняли: на LCP не влияет, см. раздел 5 «Кэш браузера».
- **2026-12-01** — Новые возможности и анимации (подробно — раздел 5 «Интерфейсные украшения»): переходы между страницами,
  полёт товара в корзину, «Поділитися», «Ви нещодавно переглядали», прошивающийся орнамент заголовков, квиз подарка на главной.
  Хелперы из main.js вынесены в `public/js/ui/core.js`. Иконки пересобраны (+baby, ring, cake-candles, user-group, face-smile).
  main.bundle.js 17 → 29 КБ (≈ +4 КБ gzip, defer). Проверено на тестовом сервере (десктоп 1350 + мобильный 390, мок /api/products):
  все функции работают, ошибок JS нет, axe по новым блокам — 0 замечаний. С реальной базой не проверено (квиз — реальные теги!).
