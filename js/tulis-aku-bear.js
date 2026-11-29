/* =====================================================
   SI BERUANG KECIL — 8 STAGE ANIMATED GIF RENDERER
   Menggunakan aset GIF animasi penuh per adegan pertumbuhan
   ===================================================== */

(function (global) {
    const STAGE_META = [
        { stage: 0, title: 'Tertidur Pulas', sub: 'Belum bangun', icon: '💤' },
        { stage: 1, title: 'Bayi', sub: 'baru lahir', icon: '🍼' },
        { stage: 2, title: 'Balita', sub: 'mulai merangkak', icon: '🐾' },
        { stage: 3, title: 'Anak-anak', sub: 'mulai berdiri', icon: '🌱' },
        { stage: 4, title: 'Remaja Awal', sub: 'lebih aktif', icon: '👋' },
        { stage: 5, title: 'Remaja', sub: 'mulai mandiri', icon: '🎒' },
        { stage: 6, title: 'Dewasa Muda', sub: 'berkembang', icon: '👍' },
        { stage: 7, title: 'Dewasa', sub: 'penuh percaya diri', icon: '✨' },
        { stage: 8, title: 'Tua', sub: 'bijaksana', icon: '🪄' }
    ];

    const VALID_MOODS = new Set(['sleeping', 'sad_sleep', 'idle', 'thinking', 'celebrating']);
    const _preloaded = new Set();

    function preloadGif(url) {
        if (!url || _preloaded.has(url) || typeof Image === 'undefined') return;
        _preloaded.add(url);
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
    }

    function resolveGifPath(stage, mood) {
        if (stage === 0 || mood === 'sleeping' || mood === 'sad_sleep') {
            return '/img/tulis-aku/bear-0.gif';
        }
        if (mood === 'celebrating') {
            return '/img/tulis-aku/bear-celebrate.gif';
        }
        return `/img/tulis-aku/bear-${stage}.gif`;
    }

    function warmNearbyGifs(stage) {
        preloadGif('/img/tulis-aku/bear-0.gif');
        preloadGif('/img/tulis-aku/bear-celebrate.gif');
        if (stage < 8) preloadGif(`/img/tulis-aku/bear-${stage + 1}.gif`);
        if (stage > 1) preloadGif(`/img/tulis-aku/bear-${stage - 1}.gif`);
    }

    function renderBearStage(containerEl, opts = {}) {
        if (!containerEl) return;
        const stage = Math.max(0, Math.min(8, Number(opts.stage) || 0));
        const rawMood = opts.mood || (stage === 0 ? 'sleeping' : 'idle');
        const mood = VALID_MOODS.has(rawMood) ? rawMood : 'idle';
        const src = resolveGifPath(stage, mood);
        const meta = STAGE_META[stage] || STAGE_META[0];
        const altText = mood === 'celebrating'
            ? `Si Beruang Kecil merayakan keberhasilan (${meta.title})`
            : `Si Beruang Kecil — ${meta.title} (${meta.sub})`;

        const existingStage = containerEl.querySelector('.ta-bear-stage');
        const existingImg = existingStage && existingStage.querySelector('.ta-bear-gif');
        if (existingImg && existingImg.getAttribute('data-gif-src') === src) {
            existingStage.className = `ta-bear-stage is-mood-${mood}`;
            existingImg.alt = altText;
            warmNearbyGifs(stage);
            return;
        }

        containerEl.innerHTML = `
            <div class="ta-bear-stage is-mood-${mood}">
                <img class="ta-bear-gif" src="${src}" data-gif-src="${src}" alt="${altText}" draggable="false" loading="eager" decoding="async" />
                <div class="ta-bear-think-pill" aria-hidden="true"><span></span><span></span><span></span></div>
            </div>
        `.trim();

        warmNearbyGifs(stage);
    }

    global.TulisAkuBear = {
        STAGE_META,
        renderBearStage
    };
})(window);
