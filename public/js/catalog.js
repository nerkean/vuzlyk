document.addEventListener('DOMContentLoaded', () => {
    const filterToggleButton = document.getElementById('mobile-filter-toggle');
    const closeFiltersButton = document.getElementById('close-filters-btn');
    const filterSidebar = document.getElementById('filter-sidebar');
    const productGrid = document.getElementById('product-grid-container');
    const paginationContainer = document.getElementById('pagination-container')?.querySelector('ul');
    const filterForm = document.getElementById('filter-form');
    const sortSelect = document.getElementById('sort-by');
    const productCountElement = document.getElementById('product-count-value');
    const loadingIndicator = document.getElementById('loading-indicator');
    const activeFiltersContainer = document.getElementById('active-filters-container');

    // Оптимізоване зображення Cloudinary (копія utils/helpers.js → cldImg): автоформат, автоякість, потрібна ширина
    function cldImg(url, width) {
        if (typeof url !== 'string' || !url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
        if (url.includes('/image/upload/f_auto') || url.includes('/image/upload/q_auto')) return url;
        const t = ['f_auto', 'q_auto:eco'];
        if (width) t.push('w_' + width, 'c_limit');
        return url.replace('/image/upload/', '/image/upload/' + t.join(',') + '/');
    }

    // «Живе фото» на сенсорних екранах (див. addProductCardHoverListeners)
    let liveObserver = null;
    const liveHandlers = new WeakMap();

    // Категорія береться з ЧПУ-адреси: /catalog/<slug> (для /catalog/all — без категорії)
    const pathCategory = (() => {
        const match = window.location.pathname.match(/^\/catalog\/([^/?#]+)/);
        if (!match) return null;
        const slug = decodeURIComponent(match[1]);
        return slug === 'all' ? null : slug;
    })();

    let selectedCurrency = 'UAH';
    let exchangeRates = { UAH: 1, USD: 1 / 41.0, EUR: 1 / 46.8 };
    let currencySymbols = { UAH: '₴', USD: '$', EUR: '€' };
    let currentPage = 1;
    let currentSort = 'default';
    let currentFilters = {};
    let isUserLoggedIn = false;
    let wishlistIds = new Set();

    if (productGrid) {
        isUserLoggedIn = productGrid.dataset.isLoggedIn === 'true';
        try {
            wishlistIds = new Set(JSON.parse(productGrid.dataset.wishlistIds || '[]'));
        } catch (e) {
            console.error('Error parsing wishlist IDs', e);
        }
        selectedCurrency = productGrid.dataset.currency || 'UAH';
        try {
            if (productGrid.dataset.rates) exchangeRates = JSON.parse(productGrid.dataset.rates) || exchangeRates;
            if (productGrid.dataset.symbols) currencySymbols = JSON.parse(productGrid.dataset.symbols) || currencySymbols;
        } catch (e) {
            console.error('Error parsing currency data from dataset:', e);
        }
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function formatPriceJS(product, targetCurrency, rates, symbols) {
        if (!product || typeof product.price !== 'number') {
            return 'Ціну не вказано';
        }
        const baseAmount = product.price;
        const currency = (targetCurrency && rates[targetCurrency] && symbols[targetCurrency])
            ? targetCurrency
            : 'UAH';
        const rate = rates[currency] || 1;
        const symbol = symbols[currency] || '₴';
        const fmt = (value) => {
            // як formatAmount у services/currency.js: «2 000», «17,07»
            const rounded = Math.round((Number(value) || 0) * 100) / 100;
            const digits = Number.isInteger(rounded) ? 0 : 2;
            return rounded.toLocaleString('uk-UA', { minimumFractionDigits: digits, maximumFractionDigits: 2 });
        };
        const convertedAmount = baseAmount * rate;

        let resultString = currency === 'UAH'
            ? `${fmt(convertedAmount)} ${symbol}`
            : `${symbol}${fmt(convertedAmount)}`;

        if (!product.isPriceNegotiable && typeof product.maxPrice === 'number' && product.maxPrice > baseAmount) {
            const convertedMaxAmount = product.maxPrice * rate;
            resultString += currency === 'UAH'
                ? ` – ${fmt(convertedMaxAmount)} ${symbol}`
                : ` – ${symbol}${fmt(convertedMaxAmount)}`;
        }
        return resultString;
    }

    function closeMobileFilters() {
        if (filterSidebar?.classList.contains('filter-sidebar-visible')) {
            filterSidebar.classList.remove('filter-sidebar-visible');
            if (filterToggleButton) filterToggleButton.setAttribute('aria-expanded', 'false');
        }
    }

    if (filterToggleButton && filterSidebar) {
        filterToggleButton.addEventListener('click', () => {
            filterSidebar.classList.toggle('filter-sidebar-visible');
            const isVisible = filterSidebar.classList.contains('filter-sidebar-visible');
            filterToggleButton.setAttribute('aria-expanded', String(isVisible));
        });
    }

    if (closeFiltersButton) {
        closeFiltersButton.addEventListener('click', closeMobileFilters);
    }

    function buildCleanQueryString(page, params, forApi = false) {
        const qp = new URLSearchParams();

        if (forApi && params.category) qp.set('category', params.category);

        for (const key in params) {
            if (key === 'category') continue;
            if (key === 'sort' && params[key] === 'default' && !forApi) continue;

            if (Array.isArray(params[key])) {
                params[key].forEach(value => {
                    if (value) qp.append(key, value);
                });
            } else if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
                qp.set(key, params[key]);
            }
        }

        if (forApi || page > 1) {
            qp.set('page', page);
        }
        if (forApi) {
            qp.set('limit', 12);
        }
        return qp.toString();
    }

    async function fetchAndRenderProducts(page = 1, params = {}, scroll = true, updateHistory = true) {
        if (loadingIndicator) loadingIndicator.style.display = 'block';
        if (productGrid) productGrid.innerHTML = '';
        if (paginationContainer) paginationContainer.innerHTML = '';

        const apiQuery = buildCleanQueryString(page, params, true);

        if (updateHistory) {
            const browserQuery = buildCleanQueryString(page, params, false);
            const newUrl = browserQuery ? `${window.location.pathname}?${browserQuery}` : window.location.pathname;
            window.history.pushState({ path: newUrl }, '', newUrl);
        }

        try {
            const response = await fetch(`/api/products?${apiQuery}`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();

            if (productCountElement) {
                productCountElement.textContent = data.totalProducts || 0;
            }

            renderProducts(data.products, data.currentPage);
            renderPagination(data.currentPage, data.totalPages);
            currentPage = data.currentPage;

            if (typeof AOS !== 'undefined') { AOS.refresh(); }

            if (scroll) {
                const sortControlsElement = document.querySelector('.sorting-controls');
                if (sortControlsElement) {
                    const headerOffset = document.querySelector('.site-header')?.offsetHeight || 80;
                    const elementPosition = sortControlsElement.getBoundingClientRect().top + window.pageYOffset;
                    window.scrollTo({ top: elementPosition - headerOffset, behavior: 'smooth' });
                }
            }
        } catch (error) {
            console.error('Error fetching products:', error);
            if (productGrid) {
                productGrid.innerHTML = '<p style="grid-column: 1 / -1; color: red; text-align:center;">Помилка завантаження товарів. Спробуйте оновити сторінку.</p>';
            }
        } finally {
            if (loadingIndicator) loadingIndicator.style.display = 'none';
        }
    }

    function renderProducts(products, pageNumForPriority) {
        if (!productGrid) return;

        if (!products || products.length === 0) {
            productGrid.innerHTML = '<p id="no-products-message" class="no-products-info">На жаль, товари за вашим запитом не знайдено. Спробуйте змінити або скинути фільтри.</p>';
            if (paginationContainer) paginationContainer.innerHTML = '';
            return;
        }

        let productHTML = '';
        products.forEach((product, index) => {
            const productId = product._id || '';
            const productUrl = `/product/${encodeURIComponent(product.slug || productId)}`;
            const productName = escapeHtml(product.name || 'Назва товару');

            let staticImgSrc = '/images/placeholder.svg';
            let secondaryImgSrc = null;
            if (product.images && product.images.length > 0) {
                const imgSet = product.images[0];
                if (imgSet?.medium?.url) staticImgSrc = imgSet.medium.url;
                else if (imgSet?.thumb?.url) staticImgSrc = imgSet.thumb.url;
                else if (typeof imgSet?.medium === 'string' && imgSet.medium.trim() !== '') staticImgSrc = imgSet.medium;
                else if (typeof imgSet?.thumb === 'string' && imgSet.thumb.trim() !== '') staticImgSrc = imgSet.thumb;

                if (product.images.length > 1) {
                    const imgSet2 = product.images[1];
                    if (imgSet2?.medium?.url) secondaryImgSrc = imgSet2.medium.url;
                    else if (imgSet2?.thumb?.url) secondaryImgSrc = imgSet2.thumb.url;
                }
            }

            const livePhotoUrl = product.livePhotoUrl || '';
            const livePhotoType = livePhotoUrl.endsWith('.gif')
                ? 'gif'
                : (livePhotoUrl.endsWith('.mp4') || livePhotoUrl.endsWith('.webm') ? 'video' : 'unknown');
            const isInStock = product.status === 'В наявності';
            const priceDisplayHTML = formatPriceJS(product, selectedCurrency, exchangeRates, currencySymbols);

            productHTML += `
                <article class="product-card ${(!livePhotoUrl && secondaryImgSrc) ? 'has-secondary-img' : ''}"
                         data-static-image-url="${escapeHtml(cldImg(staticImgSrc, 480))}"
                         ${livePhotoUrl ? `data-live-photo-url="${escapeHtml(livePhotoUrl)}" data-live-photo-type="${livePhotoType}"` : ''}
                         data-aos="fade-up" data-aos-delay="${(index % 4) * 50}" data-aos-once="true">
                    <div class="product-image-wrapper">
                        <span class="card-status-badge ${isInStock ? 'is-available' : 'is-preorder'}">
                            ${isInStock ? 'В наявності' : 'Під замовлення'}
                        </span>
                        <a href="${productUrl}" aria-label="Переглянути деталі товару ${productName}">
                            <img class="product-card-image static-image"
                                 src="${escapeHtml(cldImg(staticImgSrc, 480))}" alt="${productName} — ручна вишивка"
                                 width="300" height="400"
                                 ${(index === 0 && pageNumForPriority === 1) ? 'fetchpriority="high"' : 'loading="lazy"'}
                                 onerror="this.onerror=null; this.src='/images/placeholder.svg';">
                            ${(!livePhotoUrl && secondaryImgSrc) ? `
                                <img class="product-card-image secondary-hover-image"
                                     src="${escapeHtml(cldImg(secondaryImgSrc, 480))}" alt="Деталь ${productName}"
                                     width="300" height="400" loading="lazy"
                                     onerror="this.remove();">
                            ` : ''}
                            ${livePhotoUrl ? `
                            <div class="live-photo-container" style="display: none; position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-color: #fff;">
                                ${livePhotoType === 'gif' ? `
                                    <img class="product-card-image live-image-gif"
                                         src="" alt="Анімація ${productName}"
                                         style="width: 100%; height: 100%; object-fit: cover;">
                                ` : (livePhotoType === 'video' ? `
                                    <video class="product-card-image live-image-video"
                                           playsinline autoplay muted loop
                                           style="width: 100%; height: 100%; object-fit: cover;">
                                        <source src="" data-src-video="${escapeHtml(livePhotoUrl)}" type="${livePhotoUrl.endsWith('.mp4') ? 'video/mp4' : 'video/webm'}">
                                    </video>
                                ` : '')}
                            </div>
                            ` : ''}
                            <div class="product-overlay"><span class="view-details-btn">Детальніше</span></div>
                        </a>
                    </div>
                    <div class="product-info">
                        <button
                            class="wishlist-btn ${wishlistIds.has(productId) ? 'in-wishlist' : ''}"
                            data-product-id="${escapeHtml(productId)}"
                            aria-label="Додати в список бажань"
                            ${!isUserLoggedIn ? 'data-redirect-to-login="true"' : ''}
                        >
                            <i class="fa${wishlistIds.has(productId) ? 's' : 'r'} fa-heart"></i>
                        </button>
                        <a href="${productUrl}"><h3 title="${productName}">${productName}</h3></a>
                        <p class="price">${priceDisplayHTML}</p>
                        <button class="btn btn-tertiary add-to-cart-button" data-product-id="${escapeHtml(productId)}" aria-label="Додати ${productName} в кошик">
                            <svg class="icon icon-cart-plus" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 576 512" fill="currentColor"><path d="M0 24C0 10.7 10.7 0 24 0L69.5 0c22 0 41.5 12.8 50.6 32l411 0c26.3 0 45.5 25 38.6 50.4l-41 152.3c-8.5 31.4-37 53.3-69.5 53.3l-288.5 0 5.4 28.5c2.2 11.3 12.1 19.5 23.6 19.5L488 336c13.3 0 24 10.7 24 24s-10.7 24-24 24l-288.3 0c-34.6 0-64.3-24.6-70.7-58.5L77.4 54.5c-.7-3.8-4-6.5-7.9-6.5L24 48C10.7 48 0 37.3 0 24zM128 464a48 48 0 1 1 96 0 48 48 0 1 1 -96 0zm336-48a48 48 0 1 1 0 96 48 48 0 1 1 0-96zM252 160c0 11 9 20 20 20l44 0 0 44c0 11 9 20 20 20s20-9 20-20l0-44 44 0c11 0 20-9 20-20s-9-20-20-20l-44 0 0-44c0-11-9-20-20-20s-20 9-20 20l0 44-44 0c-11 0-20 9-20 20z"/></svg>
                            В кошик
                        </button>
                    </div>
                </article>
            `;
        });

        productGrid.innerHTML = productHTML;
        addProductCardHoverListeners();

        if (typeof AOS !== 'undefined') {
            AOS.refreshHard ? AOS.refreshHard() : AOS.refresh();
        }
    }

    function addProductCardHoverListeners() {
        if (!productGrid) return;
        const canHover = window.matchMedia('(hover: hover)').matches;
        if (!canHover && !liveObserver && 'IntersectionObserver' in window) {
            liveObserver = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    const handlers = liveHandlers.get(entry.target);
                    if (!handlers) return;
                    if (entry.isIntersecting && entry.intersectionRatio >= 0.6) handlers.showLive();
                    else handlers.hideLive();
                });
            }, { threshold: [0, 0.6] });
        }
        const productCards = productGrid.querySelectorAll('.product-card');
        productCards.forEach(card => {
            if (card.dataset.hoverBound === 'true') return;
            card.dataset.hoverBound = 'true';

            const staticImageEl = card.querySelector('.static-image');
            const livePhotoContainer = card.querySelector('.live-photo-container');
            const livePhotoUrl = card.dataset.livePhotoUrl;
            const livePhotoType = card.dataset.livePhotoType;

            if (livePhotoUrl && livePhotoContainer && staticImageEl) {
                let liveMediaElement = null;
                if (livePhotoType === 'gif') {
                    liveMediaElement = livePhotoContainer.querySelector('.live-image-gif');
                } else if (livePhotoType === 'video') {
                    liveMediaElement = livePhotoContainer.querySelector('.live-image-video');
                }

                if (liveMediaElement) {
                    const showLive = () => {
                        if (livePhotoType === 'gif') {
                            if (liveMediaElement.getAttribute('src') !== livePhotoUrl) {
                                liveMediaElement.setAttribute('src', livePhotoUrl);
                            }
                        } else if (livePhotoType === 'video') {
                            const sourceElement = liveMediaElement.querySelector('source');
                            if (sourceElement && sourceElement.getAttribute('src') !== livePhotoUrl) {
                                sourceElement.setAttribute('src', livePhotoUrl);
                                liveMediaElement.load();
                            } else if (!sourceElement && liveMediaElement.getAttribute('src') !== livePhotoUrl) {
                                liveMediaElement.setAttribute('src', livePhotoUrl);
                                liveMediaElement.load();
                            }
                            liveMediaElement.play().catch(() => {});
                        }
                        staticImageEl.style.opacity = '0';
                        livePhotoContainer.style.display = 'block';
                    };

                    const hideLive = () => {
                        if (livePhotoType === 'video' && liveMediaElement) {
                            liveMediaElement.pause();
                        }
                        livePhotoContainer.style.display = 'none';
                        staticImageEl.style.opacity = '1';
                    };

                    if (canHover) {
                        card.addEventListener('mouseenter', showLive);
                        card.addEventListener('mouseleave', hideLive);
                    } else if (liveObserver) {
                        // Телефон: наведення немає — «живе фото» вмикається, коли картка майже повністю на екрані
                        liveHandlers.set(card, { showLive, hideLive });
                        liveObserver.observe(card);
                    }
                }
            }
        });
    }

    function renderPagination(currentPageNum, totalPages) {
        if (!paginationContainer || totalPages <= 1) {
            if (paginationContainer) paginationContainer.innerHTML = '';
            return;
        }
        paginationContainer.innerHTML = '';
        const delta = 1;
        const range = [1];
        const rangeWithDots = [];

        let left = Math.max(2, currentPageNum - delta);
        let right = Math.min(totalPages - 1, currentPageNum + delta);
        if (currentPageNum - delta <= 2) right = Math.min(totalPages - 1, 1 + delta * 2);
        if (currentPageNum + delta >= totalPages - 1) left = Math.max(2, totalPages - delta * 2);
        left = Math.min(left, right);
        for (let i = left; i <= right; i++) range.push(i);
        range.push(totalPages);

        const uniqueRange = [...new Set(range)].sort((a, b) => a - b);
        let prev;
        uniqueRange.forEach(i => {
            if (prev) {
                if (i - prev === 2) rangeWithDots.push(prev + 1);
                else if (i - prev > 1) rangeWithDots.push('...');
            }
            rangeWithDots.push(i);
            prev = i;
        });

        const makeHref = (p) => {
            const qs = buildCleanQueryString(p, currentFilters, false);
            return qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
        };

        const fragment = document.createDocumentFragment();

        const prevLi = document.createElement('li');
        prevLi.className = `page-item ${currentPageNum === 1 ? 'disabled' : ''}`;
        prevLi.innerHTML = currentPageNum === 1
            ? `<span class="page-link prev" aria-disabled="true">&laquo;</span>`
            : `<a href="${makeHref(currentPageNum - 1)}" class="page-link prev" data-page="${currentPageNum - 1}" aria-label="Попередня">&laquo;</a>`;
        fragment.appendChild(prevLi);

        rangeWithDots.forEach(page => {
            const li = document.createElement('li');
            li.className = `page-item ${page === currentPageNum ? 'active' : ''} ${page === '...' ? 'disabled' : ''}`;
            li.innerHTML = page === '...'
                ? `<span class="page-link dots">...</span>`
                : `<a href="${makeHref(page)}" class="page-link" data-page="${page}" ${page === currentPageNum ? 'aria-current="page"' : ''}>${page}</a>`;
            fragment.appendChild(li);
        });

        const nextLi = document.createElement('li');
        nextLi.className = `page-item ${currentPageNum === totalPages ? 'disabled' : ''}`;
        nextLi.innerHTML = currentPageNum === totalPages
            ? `<span class="page-link next" aria-disabled="true">&raquo;</span>`
            : `<a href="${makeHref(currentPageNum + 1)}" class="page-link next" data-page="${currentPageNum + 1}" aria-label="Наступна">&raquo;</a>`;
        fragment.appendChild(nextLi);

        paginationContainer.appendChild(fragment);
    }

    function updateActiveFiltersDisplay() {
        if (!activeFiltersContainer || !filterForm) return;
        activeFiltersContainer.innerHTML = '';
        const checkedTags = filterForm.querySelectorAll('input[name="tags"]:checked');
        let hasActiveTags = false;

        checkedTags.forEach(checkbox => {
            const label = filterForm.querySelector(`label[for="${checkbox.id}"]`);
            const labelText = label ? label.textContent.trim() : checkbox.value;
            const tagValue = checkbox.value;
            if (labelText) {
                const tagElement = document.createElement('span');
                tagElement.className = 'active-filter-tag';
                tagElement.appendChild(document.createTextNode(labelText + ' '));

                const removeButton = document.createElement('button');
                removeButton.type = 'button';
                removeButton.className = 'remove-tag-btn';
                removeButton.dataset.tagValue = tagValue;
                removeButton.setAttribute('aria-label', `Видалити фільтр ${labelText}`);
                removeButton.innerHTML = '&times;';

                tagElement.appendChild(removeButton);
                activeFiltersContainer.appendChild(tagElement);
                hasActiveTags = true;
            }
        });
        activeFiltersContainer.style.display = hasActiveTags ? 'flex' : 'none';
    }

    function applyFiltersAndSort(page = 1, scroll = true) {
        const formData = filterForm ? new FormData(filterForm) : new FormData();
        currentFilters = {};

        if (pathCategory) currentFilters.category = pathCategory;

        const priceFrom = formData.get('price_from');
        const priceTo = formData.get('price_to');
        const statuses = formData.getAll('status');
        const tags = formData.getAll('tags');

        if (priceFrom) currentFilters.price_from = priceFrom;
        if (priceTo) currentFilters.price_to = priceTo;
        if (statuses.length > 0) currentFilters.status = statuses;
        if (tags.length > 0) currentFilters.tags = tags;

        if (sortSelect && sortSelect.value) {
            currentSort = sortSelect.value;
        }
        currentFilters.sort = currentSort;

        fetchAndRenderProducts(page, currentFilters, scroll, true);
        updateActiveFiltersDisplay();
    }

    if (filterForm) {
        filterForm.addEventListener('submit', (event) => {
            event.preventDefault();
            applyFiltersAndSort(1, true);
            if (window.innerWidth <= 992) closeMobileFilters();
        });

        filterForm.addEventListener('change', (event) => {
            if (event.target.type === 'checkbox' || event.target.type === 'number') {
                applyFiltersAndSort(1, true);
                if (window.innerWidth <= 992 && event.target.type === 'checkbox') {
                    setTimeout(closeMobileFilters, 300);
                }
            }
        });

        const clearFiltersButton = filterForm.querySelector('.clear-filters-btn');
        if (clearFiltersButton) {
            clearFiltersButton.addEventListener('click', () => {
                filterForm.reset();
                currentSort = 'default';
                if (sortSelect) sortSelect.value = 'default';
                applyFiltersAndSort(1, true);
                if (window.innerWidth <= 992) closeMobileFilters();
            });
        }
    }

    if (sortSelect) {
        sortSelect.addEventListener('change', () => applyFiltersAndSort(1, true));
    }

    if (paginationContainer) {
        paginationContainer.addEventListener('click', (event) => {
            const targetLink = event.target.closest('a[data-page], button[data-page]');
            if (targetLink && !targetLink.closest('.disabled') && !targetLink.closest('.active')) {
                event.preventDefault();
                const page = parseInt(targetLink.dataset.page, 10);
                if (!isNaN(page)) {
                    applyFiltersAndSort(page, true);
                }
            }
        });
    }

    if (activeFiltersContainer) {
        activeFiltersContainer.addEventListener('click', (event) => {
            const removeButton = event.target.closest('.remove-tag-btn');
            if (removeButton) {
                const tagValueToRemove = removeButton.dataset.tagValue;
                const checkboxToUncheck = filterForm?.querySelector(`input[name="tags"][value="${CSS.escape(tagValueToRemove)}"]`);
                if (checkboxToUncheck) {
                    checkboxToUncheck.checked = false;
                    applyFiltersAndSort(1, true);
                }
            }
        });
    }

    function syncStateFromUrl() {
        const urlParams = new URLSearchParams(window.location.search);
        const initialFilterParams = {};
        let pageFromUrl = 1;

        for (const [key, value] of urlParams.entries()) {
            if (key === 'page') {
                pageFromUrl = parseInt(value, 10) || 1;
            } else if (initialFilterParams[key]) {
                if (!Array.isArray(initialFilterParams[key])) {
                    initialFilterParams[key] = [initialFilterParams[key]];
                }
                initialFilterParams[key].push(value);
            } else {
                initialFilterParams[key] = value;
            }
        }
        currentPage = pageFromUrl;
        currentSort = initialFilterParams.sort || 'default';
        currentFilters = { ...initialFilterParams };
        delete currentFilters.category;
        if (pathCategory) currentFilters.category = pathCategory;

        if (filterForm) {
            filterForm.reset();
            if (currentFilters.price_from) filterForm.elements.price_from.value = currentFilters.price_from;
            if (currentFilters.price_to) filterForm.elements.price_to.value = currentFilters.price_to;
            if (currentFilters.status) {
                const statuses = Array.isArray(currentFilters.status) ? currentFilters.status : [currentFilters.status];
                statuses.forEach(s => {
                    const cb = filterForm.querySelector(`input[name="status"][value="${CSS.escape(s)}"]`);
                    if (cb) cb.checked = true;
                });
            }
            if (currentFilters.tags) {
                const tags = Array.isArray(currentFilters.tags) ? currentFilters.tags : [currentFilters.tags];
                tags.forEach(t => {
                    const cb = filterForm.querySelector(`input[name="tags"][value="${CSS.escape(t)}"]`);
                    if (cb) cb.checked = true;
                });
            }
        }
        if (sortSelect) sortSelect.value = currentSort;
        updateActiveFiltersDisplay();
    }

    // При первом открытии страницы используем уже отрендеренный сервером HTML (без лишнего AJAX-мигания)
    syncStateFromUrl();
    addProductCardHoverListeners();

    window.addEventListener('popstate', () => {
        syncStateFromUrl();
        fetchAndRenderProducts(currentPage, currentFilters, false, false);
    });
});