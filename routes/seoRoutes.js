const express = require('express');
const { SitemapStream } = require('sitemap');

const Product = require('../models/Product');
const Post = require('../models/Post');
const Category = require('../models/Category');
const { cache } = require('../utils/cache');

const router = express.Router();

router.get('/sitemap.xml', async (req, res) => {
    res.header('Content-Type', 'application/xml');
    res.header('Content-Encoding', 'gzip');

    const baseUrl = process.env.BASE_URL || 'https://vuzlyk.com';
    const sitemapStream = new SitemapStream({ hostname: baseUrl });
    const pipeline = sitemapStream.pipe(require('zlib').createGzip());

    try {
        const staticLinks = [
            { url: '/', changefreq: 'daily', priority: 1.0 },
            { url: '/catalog', changefreq: 'daily', priority: 0.9 },
            { url: '/catalog/all', changefreq: 'daily', priority: 0.85 },
            { url: '/blog', changefreq: 'weekly', priority: 0.8 },
            { url: '/about', changefreq: 'monthly', priority: 0.7 },
            { url: '/faq', changefreq: 'monthly', priority: 0.6 },
            { url: '/contacts', changefreq: 'monthly', priority: 0.6 },
            { url: '/terms', changefreq: 'yearly', priority: 0.3 },
            { url: '/privacy-policy', changefreq: 'yearly', priority: 0.3 },
        ];
        staticLinks.forEach(link => sitemapStream.write(link));

        const [categories, products, posts] = await Promise.all([
            Category.find({}).select('slug updatedAt').lean(),
            Product.find({}).select('slug _id updatedAt').lean(),
            Post.find({ isPublished: true }).select('slug updatedAt').lean()
        ]);

        categories.forEach(cat => {
            sitemapStream.write({
                url: `/catalog/${cat.slug}`,
                changefreq: 'weekly',
                priority: 0.85,
                lastmod: cat.updatedAt,
            });
        });

        products.forEach(product => {
            sitemapStream.write({
                url: `/product/${product.slug || product._id}`,
                changefreq: 'weekly',
                priority: 0.8,
                lastmod: product.updatedAt,
            });
        });

        posts.forEach(post => {
            sitemapStream.write({
                url: `/blog/${post.slug}`,
                changefreq: 'monthly',
                priority: 0.7,
                lastmod: post.updatedAt,
            });
        });

        sitemapStream.end();
        pipeline.pipe(res).on('error', (e) => { throw e; });
    } catch (error) {
        res.status(500).end();
    }
});

router.get('/feeds/google-shopping.xml', async (req, res) => {
    try {
        const cacheKey = 'google_shopping_primary_feed';
        let feedContent = cache.get(cacheKey);

        if (!feedContent) {
            const products = await Product.find({}).lean();
            const baseUrl = process.env.BASE_URL || 'https://vuzlyk.com';

            let xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
<channel>
    <title>Вузлик до вузлика - Каталог товарів</title>
    <link>${baseUrl}</link>
    <description>Ексклюзивна ручна вишивка від майстерні "Вузлик до вузлика"</description>`;

            products.forEach(product => {
                if (!product.name || !product.price) return;

                let imageUrl = '';
                if (product.images && product.images.length > 0 && product.images[0].large) {
                    imageUrl = product.images[0].large.url;
                    if (!imageUrl.startsWith('http')) imageUrl = new URL(imageUrl, baseUrl).href;
                } else {
                    imageUrl = `${baseUrl}/images/placeholder.svg`;
                }

                const productLink = `${baseUrl}/product/${product.slug || product._id}`;
                const description = (product.description || product.name)
                    .replace(/<[^>]*>?/gm, '')
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;');

                const title = product.name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const productType = product.category ? `<g:product_type><![CDATA[${product.category}]]></g:product_type>` : '';

                let availability = 'in_stock';
                let availabilityDateXml = '';

                if (product.status === 'Під замовлення') {
                    availability = 'preorder';
                    const readyDate = new Date();
                    readyDate.setDate(readyDate.getDate() + 14);
                    availabilityDateXml = `<g:availability_date>${readyDate.toISOString()}</g:availability_date>`;
                }

                xml += `
    <item>
        <g:id>${product._id}</g:id>
        <g:title>${title}</g:title>
        <g:description>${description}</g:description>
        <g:link>${productLink}</g:link>
        <g:image_link>${imageUrl}</g:image_link>
        <g:condition>new</g:condition>
        <g:availability>${availability}</g:availability>
        ${availabilityDateXml}
        <g:price>${Number(product.price).toFixed(2)} UAH</g:price>
        <g:brand>Вузлик до вузлика</g:brand>
        <g:identifier_exists>no</g:identifier_exists>
        ${productType}
    </item>`;
            });

            xml += `
</channel>
</rss>`;

            feedContent = xml;
            cache.set(cacheKey, feedContent, 3600);
        }

        res.header('Content-Type', 'application/xml');
        res.send(feedContent);
    } catch (error) {
        console.error("Помилка генерації Основного фіда Google:", error);
        res.status(500).send('Помилка сервера при генерації фіда');
    }
});

module.exports = router;
