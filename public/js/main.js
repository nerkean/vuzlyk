// Swiper (слайдер головної) винесено в public/js/home-slider.js — окремий бандл лише для головної
// CSS не імпортується в бандл: common.css підключається через views/partials/head.ejs (у проді — dist/common.min.css)

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function getCsrfToken() {
    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    return csrfMeta ? csrfMeta.getAttribute('content') : '';
}

// «2 000 ₴», «17,07 $»: розряди через пробіл, копійки — лише якщо вони є
function formatAmount(value) {
    const rounded = Math.round((Number(value) || 0) * 100) / 100;
    const digits = Number.isInteger(rounded) ? 0 : 2;
    return rounded.toLocaleString('uk-UA', { minimumFractionDigits: digits, maximumFractionDigits: 2 });
}

function formatPriceJS(amountUAH, targetCurrency, rates, symbols) {
    const baseAmount = typeof amountUAH === 'number' ? amountUAH : parseFloat(amountUAH) || 0;
    const currency = (targetCurrency && rates && rates[targetCurrency] && symbols && symbols[targetCurrency])
        ? targetCurrency
        : 'UAH';
    const rate = (rates && rates[currency]) || 1;
    const symbol = (symbols && symbols[currency]) || '₴';

    const formattedAmount = formatAmount(baseAmount * rate);
    return currency === 'UAH' ? `${formattedAmount} ${symbol}` : `${symbol}${formattedAmount}`;
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const iconClass = type === 'success'
        ? 'fa-solid fa-circle-check'
        : (type === 'error' ? 'fa-solid fa-circle-exclamation' : 'fa-solid fa-heart');

    const toast = document.createElement('div');
    toast.className = `site-toast toast-${type}`;
    toast.innerHTML = `<i class="${iconClass}"></i><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('is-visible'));

    setTimeout(() => {
        toast.classList.remove('is-visible');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function updateCartView(data) {
    const cartCountElement = document.querySelector('.header-cart .cart-count');
    const drawerCountElement = document.getElementById('cart-drawer-count');
    const subtotalElement = document.querySelector('.cart-summary .subtotal-amount');
    const totalElement = document.querySelector('.cart-summary .total-amount');

    if (typeof data.cartItemCount !== 'undefined') {
        if (cartCountElement) {
            cartCountElement.textContent = data.cartItemCount;
            cartCountElement.classList.remove('updated');
            void cartCountElement.offsetWidth;
            cartCountElement.classList.add('updated');
        }
        if (drawerCountElement) {
            drawerCountElement.textContent = data.cartItemCount;
        }
    }

    if (subtotalElement && typeof data.subtotal !== 'undefined') {
        subtotalElement.textContent = formatPriceJS(data.subtotal, data.selectedCurrency, data.exchangeRates, data.currencySymbols);
    }
    if (totalElement && typeof data.total !== 'undefined') {
        totalElement.textContent = formatPriceJS(data.total, data.selectedCurrency, data.exchangeRates, data.currencySymbols);
    }

    if (data.cartItemCount === 0 && window.location.pathname === '/cart') {
        window.location.reload();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const navToggleBtn = document.getElementById('mobile-nav-toggle');
    const mainNavMenu = document.getElementById('main-nav-menu');
    const sideMenu = document.getElementById('side-menu-panel');
    const closeMenuBtn = document.getElementById('close-menu-btn');
    const siteOverlay = document.getElementById('site-overlay');

    // Елементи шторки кошика
    const cartDrawer = document.getElementById('cart-drawer');
    const closeCartDrawerBtn = document.getElementById('close-cart-drawer');
    const cartDrawerBody = document.getElementById('cart-drawer-body');
    const cartDrawerFooter = document.getElementById('cart-drawer-footer');
    const cartDrawerTotal = document.getElementById('cart-drawer-total');
    const headerCartLink = document.querySelector('.header-cart');

    function closeMenu() {
        if (!sideMenu) return;
        sideMenu.classList.remove('is-open');
        sideMenu.setAttribute('aria-hidden', 'true');
        if (navToggleBtn) navToggleBtn.setAttribute('aria-expanded', 'false');
        if (!cartDrawer?.classList.contains('is-open') && siteOverlay) {
            siteOverlay.classList.remove('is-visible');
        }
    }

    function openMenu() {
        if (!sideMenu) return;
        closeCartDrawer(false);
        sideMenu.classList.add('is-open');
        sideMenu.removeAttribute('aria-hidden');
        if (siteOverlay) siteOverlay.classList.add('is-visible');
        if (navToggleBtn) navToggleBtn.setAttribute('aria-expanded', 'true');
    }

    function renderCartDrawer(data) {
        if (!cartDrawerBody || !cartDrawerFooter) return;
        const items = Array.isArray(data.cartItems) ? data.cartItems : [];

        if (items.length === 0) {
            cartDrawerBody.innerHTML = `
                <div class="cart-drawer-empty">
                    <div class="cart-drawer-empty-icon"><i class="fa-solid fa-bag-shopping"></i></div>
                    <p>Ваш кошик порожній</p>
                    <span>Оберіть готову вишивку з колекції або замовте власний ескіз</span>
                    <a href="/catalog" class="btn btn-primary btn-sm">Перейти до каталогу</a>
                </div>
            `;
            cartDrawerFooter.style.display = 'none';
            return;
        }

        cartDrawerBody.innerHTML = items.map(item => {
            const itemUrl = `/product/${encodeURIComponent(item.slug || item.productId)}`;
            const linePrice = formatPriceJS(item.lineTotal, data.selectedCurrency, data.exchangeRates, data.currencySymbols);
            return `
                <div class="drawer-item" data-product-id="${escapeHtml(item.productId)}">
                    <a href="${itemUrl}">
                        <img src="${escapeHtml(item.image || '/images/placeholder.svg')}" alt="${escapeHtml(item.name)}" class="drawer-item-img" onerror="this.onerror=null; this.src='/images/placeholder.svg';">
                    </a>
                    <div class="drawer-item-info">
                        <div class="drawer-item-top">
                            <a href="${itemUrl}" class="drawer-item-name">${escapeHtml(item.name)}</a>
                            <button type="button" class="drawer-remove-btn" data-product-id="${escapeHtml(item.productId)}" aria-label="Видалити з кошика">
                                <i class="fa-regular fa-trash-can"></i>
                            </button>
                        </div>
                        <div class="drawer-item-bottom">
                            <div class="drawer-qty">
                                <button type="button" class="drawer-qty-btn drawer-minus" data-product-id="${escapeHtml(item.productId)}" data-qty="${item.quantity - 1}" ${item.quantity <= 1 ? 'disabled' : ''} aria-label="Зменшити кількість">−</button>
                                <span class="drawer-qty-val">${item.quantity}</span>
                                <button type="button" class="drawer-qty-btn drawer-plus" data-product-id="${escapeHtml(item.productId)}" data-qty="${item.quantity + 1}" ${item.quantity >= 99 ? 'disabled' : ''} aria-label="Збільшити кількість">+</button>
                            </div>
                            <span class="drawer-item-price">${linePrice}</span>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        if (cartDrawerTotal) {
            cartDrawerTotal.textContent = formatPriceJS(data.total, data.selectedCurrency, data.exchangeRates, data.currencySymbols);
        }
        cartDrawerFooter.style.display = 'block';
    }

    async function loadCartDrawerData() {
        if (!cartDrawerBody) return;
        cartDrawerBody.innerHTML = '<div class="cart-drawer-loading">Завантаження кошика...</div>';
        try {
            const response = await fetch('/api/cart');
            if (!response.ok) throw new Error('Cart fetch failed');
            const data = await response.json();
            updateCartView(data);
            renderCartDrawer(data);
        } catch (err) {
            cartDrawerBody.innerHTML = '<div class="cart-drawer-loading">Не вдалося завантажити кошик.</div>';
        }
    }

    function openCartDrawer(data = null) {
        if (!cartDrawer) return;
        closeMenu();
        cartDrawer.classList.add('is-open');
        cartDrawer.setAttribute('aria-hidden', 'false');
        if (siteOverlay) siteOverlay.classList.add('is-visible');
        document.body.style.overflow = 'hidden';

        if (data && Array.isArray(data.cartItems)) {
            renderCartDrawer(data);
        } else {
            loadCartDrawerData();
        }
    }

    function closeCartDrawer(hideOverlay = true) {
        if (!cartDrawer) return;
        cartDrawer.classList.remove('is-open');
        cartDrawer.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        if (hideOverlay && !sideMenu?.classList.contains('is-open') && siteOverlay) {
            siteOverlay.classList.remove('is-visible');
        }
    }

    if (navToggleBtn && sideMenu && closeMenuBtn && siteOverlay) {
        navToggleBtn.addEventListener('click', openMenu);
        closeMenuBtn.addEventListener('click', closeMenu);
    }

    if (closeCartDrawerBtn) {
        closeCartDrawerBtn.addEventListener('click', () => closeCartDrawer(true));
    }

    if (siteOverlay) {
        siteOverlay.addEventListener('click', () => {
            closeMenu();
            closeCartDrawer(true);
        });
    }

    if (headerCartLink && cartDrawer) {
        headerCartLink.addEventListener('click', (e) => {
            if (window.location.pathname === '/cart' || window.location.pathname === '/checkout') return;
            e.preventDefault();
            openCartDrawer();
        });
    }

    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (cartDrawer?.classList.contains('is-open')) closeCartDrawer(true);
            if (sideMenu?.classList.contains('is-open')) closeMenu();
        }
    });

    // Дії всередині шторки кошика (+/- та видалення)
    if (cartDrawerBody) {
        cartDrawerBody.addEventListener('click', async (event) => {
            const qtyBtn = event.target.closest('.drawer-qty-btn');
            const removeBtn = event.target.closest('.drawer-remove-btn');
            const csrfToken = getCsrfToken();

            if (qtyBtn && !qtyBtn.disabled) {
                const productId = qtyBtn.dataset.productId;
                const newQty = parseInt(qtyBtn.dataset.qty, 10);
                const row = qtyBtn.closest('.drawer-item');
                if (!productId || isNaN(newQty) || newQty < 1) return;

                if (row) row.style.opacity = '0.55';
                try {
                    const response = await fetch('/cart/update', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'CSRF-Token': csrfToken },
                        body: JSON.stringify({ productId, quantity: newQty })
                    });
                    const data = await response.json();
                    if (response.ok && data.success) {
                        updateCartView(data);
                        renderCartDrawer(data);
                    } else {
                        showToast(data.message || 'Помилка оновлення кошика', 'error');
                        if (row) row.style.opacity = '1';
                    }
                } catch (err) {
                    showToast('Не вдалося оновити кількість', 'error');
                    if (row) row.style.opacity = '1';
                }
            }

            if (removeBtn) {
                const productId = removeBtn.dataset.productId;
                const row = removeBtn.closest('.drawer-item');
                if (!productId) return;

                if (row) row.style.opacity = '0.45';
                try {
                    const response = await fetch('/cart/remove', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'CSRF-Token': csrfToken },
                        body: JSON.stringify({ productId })
                    });
                    const data = await response.json();
                    if (response.ok && data.success) {
                        updateCartView(data);
                        renderCartDrawer(data);
                        showToast('Товар видалено з кошика', 'info');
                    } else {
                        showToast(data.message || 'Помилка видалення', 'error');
                        if (row) row.style.opacity = '1';
                    }
                } catch (err) {
                    showToast('Не вдалося видалити товар', 'error');
                    if (row) row.style.opacity = '1';
                }
            }
        });
    }

    if (navToggleBtn && mainNavMenu && !sideMenu) {
        navToggleBtn.addEventListener('click', () => {
            const isOpen = mainNavMenu.classList.toggle('nav-open');
            navToggleBtn.setAttribute('aria-expanded', isOpen);
        });
    }

    setTimeout(() => {
        try {
            if (typeof AOS !== 'undefined') {
                AOS.init({ once: true, duration: 600, easing: 'ease-out-cubic', offset: 50 });
            }
        } catch (e) {
            console.error('Error initializing AOS:', e);
        }
    }, 300);

    // Додавання в кошик (з підтримкою кількості зі сторінки товару + авто-відкриття шторки)
    document.body.addEventListener('click', async (event) => {
        const addToCartButton = event.target.closest('.add-to-cart-button, .btn-tertiary[data-product-id]');
        if (!addToCartButton || addToCartButton.disabled) return;
        if (event.target.closest('.cart-item-quantity') || event.target.closest('.remove-item-btn')) return;

        event.preventDefault();
        const productId = addToCartButton.dataset.productId;
        let quantity = 1;
        if (addToCartButton.dataset.useQtyInput === 'true') {
            const qtyInput = document.getElementById('product-qty-input');
            const parsed = qtyInput ? parseInt(qtyInput.value, 10) : 1;
            if (!isNaN(parsed) && parsed >= 1 && parsed <= 99) quantity = parsed;
        }

        const originalButtonText = addToCartButton.innerHTML;
        const csrfToken = getCsrfToken();

        addToCartButton.classList.add('loading');
        addToCartButton.disabled = true;

        try {
            const response = await fetch('/cart/add', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'CSRF-Token': csrfToken
                },
                body: JSON.stringify({ productId, quantity })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                if (response.status === 403) throw new Error('Помилка безпеки. Оновіть сторінку.');
                throw new Error(errorData.message || `Помилка: ${response.status}`);
            }

            const data = await response.json();

            if (data.success) {
                updateCartView(data);
                addToCartButton.classList.remove('loading');
                addToCartButton.classList.add('success');
                addToCartButton.innerHTML = 'Додано ✔';

                if (cartDrawer && window.location.pathname !== '/cart') {
                    openCartDrawer(data);
                } else {
                    showToast('Товар додано до кошика', 'success');
                }

                setTimeout(() => {
                    addToCartButton.classList.remove('success');
                    addToCartButton.innerHTML = originalButtonText;
                    addToCartButton.disabled = false;
                }, 1600);
            } else {
                throw new Error(data.message || 'Невідома помилка');
            }
        } catch (error) {
            console.error('Error adding item to cart:', error);
            addToCartButton.classList.remove('loading');
            addToCartButton.classList.add('error');
            addToCartButton.innerHTML = 'Помилка!';
            showToast(error.message || 'Не вдалося додати товар', 'error');

            setTimeout(() => {
                addToCartButton.classList.remove('error');
                addToCartButton.innerHTML = originalButtonText;
                addToCartButton.disabled = false;
            }, 2500);
        }
    });

    // Логіка сторінки кошика (/cart)
    const cartItemsList = document.querySelector('.cart-items-list');
    if (cartItemsList) {
        cartItemsList.addEventListener('click', async (event) => {
            const target = event.target;
            const quantityBtn = target.closest('.quantity-btn');
            const removeBtn = target.closest('.remove-item-btn');
            const csrfToken = getCsrfToken();

            if (quantityBtn) {
                const quantityInput = quantityBtn.closest('.cart-item-quantity').querySelector('.quantity-input');
                const productId = quantityInput.dataset.productId;
                if (!productId) return;

                let currentQuantity = parseInt(quantityInput.value, 10);
                if (quantityBtn.classList.contains('plus-btn')) currentQuantity++;
                else if (quantityBtn.classList.contains('minus-btn')) currentQuantity--;

                if (currentQuantity < 1 || currentQuantity > 99) return;
                quantityInput.value = currentQuantity;

                try {
                    const response = await fetch('/cart/update', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'CSRF-Token': csrfToken },
                        body: JSON.stringify({ productId, quantity: currentQuantity })
                    });

                    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
                    const data = await response.json();
                    if (data.success) {
                        const itemRow = quantityBtn.closest('.cart-item');
                        const lineTotalElement = itemRow.querySelector('.cart-item-total');
                        if (lineTotalElement && typeof data.itemLineTotal === 'number') {
                            lineTotalElement.textContent = formatPriceJS(data.itemLineTotal, data.selectedCurrency, data.exchangeRates, data.currencySymbols);
                        }
                        updateCartView(data);
                    } else {
                        showToast(data.message || 'Помилка оновлення', 'error');
                        window.location.reload();
                    }
                } catch (error) {
                    console.error('Error updating quantity:', error);
                    showToast('Помилка оновлення кількості', 'error');
                    window.location.reload();
                }
            }

            if (removeBtn) {
                const productId = removeBtn.dataset.productId;
                const itemRow = removeBtn.closest('.cart-item');
                if (!productId || !itemRow) return;

                itemRow.style.opacity = '0.5';
                try {
                    const response = await fetch('/cart/remove', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'CSRF-Token': csrfToken },
                        body: JSON.stringify({ productId })
                    });

                    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
                    const data = await response.json();
                    if (data.success) {
                        itemRow.remove();
                        updateCartView(data);
                        showToast('Товар видалено з кошика', 'info');
                    } else {
                        itemRow.style.opacity = '1';
                        showToast(data.message || 'Помилка видалення', 'error');
                    }
                } catch (error) {
                    itemRow.style.opacity = '1';
                    console.error('Error removing item:', error);
                    showToast('Помилка видалення товару', 'error');
                }
            }
        });
    }

    // Пошук
    const searchToggleButton = document.querySelector('.search-toggle');
    const searchOverlay = document.getElementById('search-overlay');
    const searchCloseButton = document.getElementById('search-overlay-close');
    const searchInput = document.getElementById('search-input');
    const searchResultsContainer = document.getElementById('search-results-container');

    if (searchToggleButton && searchOverlay && searchCloseButton) {
        const openSearch = () => {
            searchOverlay.classList.add('is-active');
            setTimeout(() => searchInput.focus(), 350);
        };

        const closeSearch = () => {
            searchOverlay.classList.remove('is-active');
            searchInput.value = '';
            searchResultsContainer.innerHTML = '';
            searchResultsContainer.style.display = 'none';
        };

        searchToggleButton.addEventListener('click', openSearch);
        searchCloseButton.addEventListener('click', closeSearch);
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && searchOverlay.classList.contains('is-active')) closeSearch();
        });

        let searchTimeout;
        searchInput.addEventListener('input', () => {
            const query = searchInput.value.trim();
            clearTimeout(searchTimeout);

            if (query.length < 2) {
                searchResultsContainer.innerHTML = '';
                searchResultsContainer.style.display = 'none';
                return;
            }

            searchTimeout = setTimeout(async () => {
                try {
                    const response = await fetch(`/api/search-suggestions?q=${encodeURIComponent(query)}`);
                    if (!response.ok) throw new Error('Network response was not ok');
                    const results = await response.json();
                    displaySearchResults(results);
                } catch (error) {
                    console.error('Search error:', error);
                    searchResultsContainer.innerHTML = '<div class="no-results-message">Помилка пошуку...</div>';
                    searchResultsContainer.style.display = 'block';
                }
            }, 300);
        });

        const displaySearchResults = (results) => {
            searchResultsContainer.innerHTML = '';
            if (results.length === 0) {
                searchResultsContainer.innerHTML = '<div class="no-results-message">Нічого не знайдено</div>';
            } else {
                results.forEach(item => {
                    const itemElement = document.createElement('a');
                    itemElement.href = item.url;
                    itemElement.classList.add('search-result-item');
                    const imageSrc = escapeHtml(item.image || '/images/placeholder.svg');
                    const itemName = escapeHtml(item.name);
                    const itemType = item.type === 'product' ? 'Товар' : 'Стаття';

                    itemElement.innerHTML = `
                        <img src="${imageSrc}" alt="Зображення ${itemName}">
                        <div class="result-item-info">
                            <div class="item-name">${itemName}</div>
                            <div class="item-type">${itemType}</div>
                        </div>
                    `;
                    searchResultsContainer.appendChild(itemElement);
                });
            }
            searchResultsContainer.style.display = 'block';
        };
    }

    // Список бажань + Toast
    document.body.addEventListener('click', async (event) => {
        const button = event.target.closest('.wishlist-btn, .remove-from-wishlist');
        if (!button) return;

        if (button.dataset.redirectToLogin === 'true') {
            window.location.href = '/login?redirect=' + encodeURIComponent(window.location.pathname);
            return;
        }

        event.preventDefault();
        const productId = button.dataset.productId;
        if (!productId) return;

        try {
            const response = await fetch(`/wishlist/toggle/${productId}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'CSRF-Token': getCsrfToken()
                }
            });

            if (response.status === 401) {
                window.location.href = '/login';
                return;
            }

            const result = await response.json();

            if (result.success) {
                const allWishlistBtns = document.querySelectorAll(`.wishlist-btn[data-product-id="${productId}"]`);
                allWishlistBtns.forEach(btn => {
                    if (result.inWishlist) {
                        btn.classList.add('in-wishlist');
                        btn.innerHTML = '<i class="fas fa-heart"></i>';
                    } else {
                        btn.classList.remove('in-wishlist');
                        btn.innerHTML = '<i class="far fa-heart"></i>';
                    }
                });

                showToast(
                    result.inWishlist ? 'Додано до списку бажань' : 'Видалено зі списку бажань',
                    result.inWishlist ? 'success' : 'info'
                );

                if (button.classList.contains('remove-from-wishlist')) {
                    const productCard = button.closest('.product-card');
                    if (productCard) {
                        productCard.remove();
                        if (document.querySelectorAll('.product-card').length === 0) location.reload();
                    }
                }
            } else {
                showToast(result.message || 'Сталася помилка', 'error');
            }
        } catch (error) {
            console.error('Wishlist toggle error:', error);
            showToast('Помилка з\'єднання', 'error');
        }
    });

    const submenuToggle = document.querySelector('.side-menu-nav-list .has-submenu > a');
    if (submenuToggle) {
        submenuToggle.addEventListener('click', function(event) {
            if (this.parentElement.classList.contains('has-submenu')) event.preventDefault();
            this.parentElement.classList.toggle('is-open');
        });
    }

    // Завантаження файлів для кастомного замовлення
    function initCheckoutCustomFields() {
        const fileInput = document.getElementById('customFileCheckout');
        const fileTriggerButton = document.querySelector('.trigger-file-upload-checkout');
        const fileNameSpan = document.querySelector('.file-name-checkout');
        const previewContainer = document.getElementById('imagePreviewContainerCheckout');
        const imagePreview = document.getElementById('imagePreviewCheckout');

        if (!fileInput || !fileTriggerButton || !fileNameSpan || !previewContainer || !imagePreview) return;

        fileTriggerButton.addEventListener('click', () => fileInput.click());

        fileInput.addEventListener('change', function() {
            const file = this.files[0];
            if (file) {
                fileNameSpan.textContent = file.name;
                if (file.type.startsWith('image/')) {
                    const reader = new FileReader();
                    reader.onload = function(e) {
                        imagePreview.src = e.target.result;
                        previewContainer.style.display = 'block';
                    };
                    reader.readAsDataURL(file);
                } else {
                    imagePreview.src = '#';
                    previewContainer.style.display = 'none';
                }
            } else {
                fileNameSpan.textContent = 'Файл не вибрано';
                imagePreview.src = '#';
                previewContainer.style.display = 'none';
            }
        });
    }

    initCheckoutCustomFields();
});