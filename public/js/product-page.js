document.addEventListener('DOMContentLoaded', () => {
    const mainImage = document.getElementById('mainProductImage');
    const mainImageWrapper = document.getElementById('mainImageWrapper');
    const thumbnails = Array.from(document.querySelectorAll('.thumbnail-item img'));
    const thumbnailItems = Array.from(document.querySelectorAll('.thumbnail-item'));
    const galleryCounter = document.getElementById('galleryCounter');

    const galleryImages = thumbnails.length > 0
        ? thumbnails.map(img => ({
            large: img.dataset.large || img.src,
            medium: img.dataset.medium || img.dataset.large || img.src,
            thumb: img.dataset.thumb || img.src,
            alt: img.alt.replace('Мініатюра', 'Фото')
        }))
        : (mainImage && mainImage.dataset.large ? [{
            large: mainImage.dataset.large,
            medium: mainImage.src,
            thumb: mainImage.src,
            alt: mainImage.alt
        }] : []);

    let currentIndex = 0;

    function selectImage(index) {
        if (!galleryImages.length || !mainImage) return;
        currentIndex = (index + galleryImages.length) % galleryImages.length;
        const imgData = galleryImages[currentIndex];

        mainImage.srcset = `${imgData.thumb} 300w, ${imgData.medium} 600w, ${imgData.large} 1000w`;
        mainImage.src = imgData.medium;
        mainImage.dataset.large = imgData.large;
        mainImage.alt = imgData.alt;

        thumbnailItems.forEach((item, i) => item.classList.toggle('active', i === currentIndex));
        if (galleryCounter) {
            galleryCounter.textContent = `${currentIndex + 1} / ${galleryImages.length}`;
        }
    }

    thumbnails.forEach((thumbnail, index) => {
        thumbnail.addEventListener('click', () => selectImage(index));
    });

    // ================= LIGHTBOX =================
    const lightbox = document.getElementById('productLightbox');
    const lightboxImg = document.getElementById('lightboxImg');
    const lightboxCounter = document.getElementById('lightboxCounter');
    const openLightboxBtn = document.getElementById('openLightboxBtn');
    const lightboxClose = document.getElementById('lightboxClose');
    const lightboxPrev = document.getElementById('lightboxPrev');
    const lightboxNext = document.getElementById('lightboxNext');

    function updateLightboxImage() {
        if (!lightboxImg || !galleryImages[currentIndex]) return;
        lightboxImg.src = galleryImages[currentIndex].large;
        lightboxImg.alt = galleryImages[currentIndex].alt;
        if (lightboxCounter) {
            lightboxCounter.textContent = `${currentIndex + 1} / ${galleryImages.length}`;
        }
    }

    function openLightbox() {
        if (!lightbox || !galleryImages.length) return;
        updateLightboxImage();
        lightbox.classList.add('is-open');
        lightbox.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    }

    function closeLightbox() {
        if (!lightbox) return;
        lightbox.classList.remove('is-open');
        lightbox.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    if (openLightboxBtn) openLightboxBtn.addEventListener('click', (e) => { e.stopPropagation(); openLightbox(); });
    if (mainImageWrapper && galleryImages.length > 0) {
        mainImageWrapper.addEventListener('click', openLightbox);
    }
    if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
    if (lightboxPrev) lightboxPrev.addEventListener('click', () => { selectImage(currentIndex - 1); updateLightboxImage(); });
    if (lightboxNext) lightboxNext.addEventListener('click', () => { selectImage(currentIndex + 1); updateLightboxImage(); });

    if (lightbox) {
        lightbox.addEventListener('click', (e) => {
            if (e.target === lightbox || e.target.classList.contains('lightbox-stage')) closeLightbox();
        });

        // Свайп на мобільних
        let touchStartX = 0;
        lightbox.addEventListener('touchstart', (e) => {
            touchStartX = e.changedTouches[0].screenX;
        }, { passive: true });
        lightbox.addEventListener('touchend', (e) => {
            if (galleryImages.length <= 1) return;
            const deltaX = e.changedTouches[0].screenX - touchStartX;
            if (Math.abs(deltaX) > 45) {
                selectImage(deltaX < 0 ? currentIndex + 1 : currentIndex - 1);
                updateLightboxImage();
            }
        }, { passive: true });
    }

    window.addEventListener('keydown', (e) => {
        if (!lightbox || !lightbox.classList.contains('is-open')) return;
        if (e.key === 'Escape') closeLightbox();
        else if (e.key === 'ArrowLeft' && galleryImages.length > 1) { selectImage(currentIndex - 1); updateLightboxImage(); }
        else if (e.key === 'ArrowRight' && galleryImages.length > 1) { selectImage(currentIndex + 1); updateLightboxImage(); }
    });

    // ================= СТЕППЕР КІЛЬКОСТІ =================
    const qtyInput = document.getElementById('product-qty-input');
    const qtyMinusBtn = document.getElementById('qtyMinusBtn');
    const qtyPlusBtn = document.getElementById('qtyPlusBtn');

    if (qtyInput && qtyMinusBtn && qtyPlusBtn) {
        const updateQtyButtons = () => {
            const val = parseInt(qtyInput.value, 10) || 1;
            qtyMinusBtn.disabled = val <= 1;
            qtyPlusBtn.disabled = val >= 99;
        };
        qtyMinusBtn.addEventListener('click', () => {
            const val = Math.max(1, (parseInt(qtyInput.value, 10) || 1) - 1);
            qtyInput.value = val;
            updateQtyButtons();
        });
        qtyPlusBtn.addEventListener('click', () => {
            const val = Math.min(99, (parseInt(qtyInput.value, 10) || 1) + 1);
            qtyInput.value = val;
            updateQtyButtons();
        });
        updateQtyButtons();
    }

    // ================= АКОРДЕОНИ ХАРАКТЕРИСТИК =================
    document.querySelectorAll('.product-acc-trigger').forEach(trigger => {
        trigger.addEventListener('click', () => {
            const item = trigger.closest('.product-acc-item');
            const isOpen = item.classList.toggle('is-open');
            trigger.setAttribute('aria-expanded', String(isOpen));
        });
    });

    // ================= ЛИПКА МОБІЛЬНА ПАНЕЛЬ КУПІВЛІ =================
    const actionArea = document.getElementById('productActionArea');
    const mobileStickyBar = document.getElementById('mobileStickyBuyBar');
    if (actionArea && mobileStickyBar && 'IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                const shouldShow = !entry.isIntersecting && entry.boundingClientRect.top < 0;
                mobileStickyBar.classList.toggle('is-visible', shouldShow);
                // inert: прихована панель недоступна ні для фокусу (Tab), ні для програм читання екрана
                mobileStickyBar.inert = !shouldShow;
            });
        }, { threshold: 0.1 });
        observer.observe(actionArea);
    }

    // ================= КАСТОМНЕ ЗАВАНТАЖЕННЯ ФАЙЛУ =================
    const customFileInput = document.getElementById('customFile');
    const customFileTriggerButton = document.querySelector('.trigger-file-upload');
    const customFileNameSpan = document.querySelector('.file-name');
    const customPreviewContainer = document.getElementById('imagePreviewContainer');
    const customImagePreview = document.getElementById('imagePreview');

    if (customFileTriggerButton && customFileInput) {
        customFileTriggerButton.addEventListener('click', () => customFileInput.click());
    }

    if (customFileInput && customFileNameSpan && customPreviewContainer && customImagePreview) {
        customFileInput.addEventListener('change', function() {
            const file = this.files[0];
            if (file) {
                customFileNameSpan.textContent = file.name;
                if (file.type.startsWith('image/')) {
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        customImagePreview.src = e.target.result;
                        customPreviewContainer.style.display = 'block';
                    };
                    reader.readAsDataURL(file);
                } else {
                    customImagePreview.src = '#';
                    customPreviewContainer.style.display = 'none';
                }
            } else {
                customFileNameSpan.textContent = 'Файл не вибрано';
                customImagePreview.src = '#';
                customPreviewContainer.style.display = 'none';
            }
        });
    }
});