const NodeCache = require('node-cache');

const cache = new NodeCache({ stdTTL: 300, checkperiod: 120 });

function deleteByPrefixes(prefixes) {
    const keys = cache.keys();
    const keysToDelete = keys.filter(key =>
        prefixes.some(prefix => key.startsWith(prefix))
    );
    if (keysToDelete.length > 0) {
        cache.del(keysToDelete);
    }
}

function clearProductCaches(productId = null) {
    const directKeys = ['featuredProducts', 'google_shopping_primary_feed', 'categories'];
    if (productId) {
        directKeys.push(`product_${productId}`);
    }
    cache.del(directKeys);
    deleteByPrefixes(['catalog_', 'api_products_', 'product_']);
}

function clearCategoryCaches() {
    cache.del(['categories']);
    deleteByPrefixes(['catalog_', 'api_products_']);
}

function clearBlogCaches() {
    cache.del(['recentPosts']);
    deleteByPrefixes(['blog_']);
}

module.exports = {
    cache,
    clearProductCaches,
    clearCategoryCaches,
    clearBlogCaches
};