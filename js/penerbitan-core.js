/* ==========================================================================
   CENDEKIA AKSARA — CORE ENGINE REDAKSI & PENERBITAN
   Koleksi terisolasi: publishing_catalog, publishing_posters, publishing_certificates
   Render Canvas HD anti-CORS untuk Poster 2-Slide & Sertifikat Formal/Nonformal.
   ========================================================================== */

import { db } from '/js/firebase-config.js';
import {
    collection,
    doc,
    getDoc,
    getDocs,
    addDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

export const COLLECTIONS = {
    catalog: 'publishing_catalog',
    posters: 'publishing_posters',
    certificates: 'publishing_certificates'
};

export const LOCAL_LOGO_PATH = '/img/icon-512x512.png';
export const DEFAULT_PUBLISHER_NAME = 'PT Cendekia Aksara Edukasi';
export const DEFAULT_PUBLISHER_BRAND = 'Penerbit Cendekia Aksara';
export const DEFAULT_PUBLISHER_ADDR = 'Dusun Delok, Kedu, Kab. Temanggung, Jawa Tengah 56252';
export const DEFAULT_SIGNER_NAME = 'Mukhamad Bayu Aji Tolafudin';
export const DEFAULT_SIGNER_TITLE = 'Direktur / Ketua Dewan Redaksi';
export const DEFAULT_ORDER_WA = '0896-8530-9651';

export const PUBLISHING_PALETTES = [
    {
        id: 'warm-peach',
        name: 'Warm Peach',
        bg: '#f3f3f1',
        accent1: '#f2dac4',
        accent2: '#e4d5c3',
        ink: '#232320',
        muted: '#4a4a45',
        ribbonBg: '#8b907f',
        ribbonText: '#ffffff'
    },
    {
        id: 'cream-espresso',
        name: 'Cream Espresso',
        bg: '#f7f4ef',
        accent1: '#decab5',
        accent2: '#cdb399',
        ink: '#2c221b',
        muted: '#5c4a3d',
        ribbonBg: '#7a5c46',
        ribbonText: '#ffffff'
    },
    {
        id: 'blush-rose',
        name: 'Blush Rose',
        bg: '#faf6f7',
        accent1: '#f4d7dd',
        accent2: '#e5c2cb',
        ink: '#311e25',
        muted: '#61434e',
        ribbonBg: '#9a6875',
        ribbonText: '#ffffff'
    },
    {
        id: 'cendekia-navy',
        name: 'Cendekia Navy',
        bg: '#f4f7fb',
        accent1: '#dbe7f6',
        accent2: '#c2d6f0',
        ink: '#0f2440',
        muted: '#3b5270',
        ribbonBg: '#003366',
        ribbonText: '#ffffff'
    },
    {
        id: 'sage-botanical',
        name: 'Sage Botanical',
        bg: '#f4f6f3',
        accent1: '#d8e4d4',
        accent2: '#c1d2bc',
        ink: '#1f2b22',
        muted: '#485b4c',
        ribbonBg: '#5e7360',
        ribbonText: '#ffffff'
    },
    {
        id: 'lavender-mist',
        name: 'Lavender Mist',
        bg: '#f7f5fa',
        accent1: '#e4dcf4',
        accent2: '#d2c4eb',
        ink: '#251e37',
        muted: '#53476f',
        ribbonBg: '#6d5b94',
        ribbonText: '#ffffff'
    },
    {
        id: 'terracotta-sand',
        name: 'Terracotta',
        bg: '#f8f4f0',
        accent1: '#f2cfb8',
        accent2: '#e5baa0',
        ink: '#332016',
        muted: '#664838',
        ribbonBg: '#a65c3b',
        ribbonText: '#ffffff'
    },
    {
        id: 'editorial-noir',
        name: 'Editorial Noir',
        bg: '#1c1f24',
        accent1: '#2b303a',
        accent2: '#39404e',
        ink: '#f5f2eb',
        muted: '#cbd2dc',
        ribbonBg: '#d4af37',
        ribbonText: '#111827'
    }
];

export function getPaletteById(id) {
    return PUBLISHING_PALETTES.find(p => p.id === id) || PUBLISHING_PALETTES[0];
}

export function escHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function formatRp(num) {
    const n = Math.round(Number(num) || 0);
    return 'Rp ' + n.toLocaleString('id-ID');
}

export function formatPosterPrice(num) {
    const clean = Math.max(0, Math.round(Number(num) || 0));
    const formatted = clean.toLocaleString('id-ID');
    const dotIdx = formatted.lastIndexOf('.');
    if (dotIdx > 0) {
        return {
            main: 'Rp' + formatted.slice(0, dotIdx),
            tail: formatted.slice(dotIdx) + ',-',
            full: `Rp${formatted},-`
        };
    }
    return {
        main: 'Rp' + formatted,
        tail: ',-',
        full: `Rp${formatted},-`
    };
}

export function formatIndoMonthYear(dateInput) {
    const months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    if (!dateInput) {
        const now = new Date();
        return `${months[now.getMonth()]} ${now.getFullYear()}`;
    }
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return String(dateInput);
    return `${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatIndoDate(dateInput) {
    const months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const d = dateInput ? new Date(dateInput) : new Date();
    if (Number.isNaN(d.getTime())) return String(dateInput || '-');
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function toMillis(val) {
    if (!val) return 0;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val.toMillis === 'function') return val.toMillis();
    if (val.seconds) return val.seconds * 1000;
    const p = Date.parse(val);
    return Number.isFinite(p) ? p : 0;
}

export function generateCatalogCode() {
    const now = new Date();
    const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const rnd = Math.floor(1000 + Math.random() * 8999);
    return `PB-${ym}-${rnd}`;
}

export function generateCertificateNumber(category = 'penulis', seq = null) {
    const now = new Date();
    const yr = now.getFullYear();
    const prefix = category === 'buku' ? 'BK' : 'PNL';
    const num = seq !== null ? String(seq).padStart(3, '0') : String(Math.floor(100 + Math.random() * 899));
    return `CA-CERT/${prefix}/${yr}/${num}`;
}

/* ============================================================
   IMAGE HELPERS (KOMPRESI BASE64 + LOADER ANTI-CORS)
   ============================================================ */
export function compressImageFile(file, maxWidth = 760, quality = 0.84, maxBytes = 240000) {
    return new Promise((resolve, reject) => {
        if (!file) return reject(new Error('File gambar tidak ditemukan.'));
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Format gambar tidak valid.'));
            img.onload = () => {
                const ratio = Math.min(1, maxWidth / Math.max(img.width, 1));
                const w = Math.max(1, Math.round(img.width * ratio));
                const h = Math.max(1, Math.round(img.height * ratio));
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);

                let q = quality;
                let dataUrl = c.toDataURL('image/jpeg', q);
                while (dataUrl.length > maxBytes && q > 0.35) {
                    q -= 0.08;
                    dataUrl = c.toDataURL('image/jpeg', q);
                }
                resolve(dataUrl);
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

export function loadImageSafe(src) {
    return new Promise((resolve) => {
        if (!src || typeof src !== 'string') return resolve(null);
        const img = new Image();
        if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
            img.crossOrigin = 'anonymous';
        }
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

export function generateQrDataUrl(text, size = 260) {
    return new Promise((resolve) => {
        if (typeof window === 'undefined' || typeof window.QRCode === 'undefined') {
            return resolve(null);
        }
        const holder = document.createElement('div');
        holder.style.position = 'fixed';
        holder.style.left = '-9999px';
        holder.style.top = '-9999px';
        document.body.appendChild(holder);
        try {
            new window.QRCode(holder, {
                text: String(text || 'https://www.edu-cendekia.my.id'),
                width: size,
                height: size,
                colorDark: '#0f172a',
                colorLight: '#ffffff',
                correctLevel: window.QRCode.CorrectLevel.M
            });
            setTimeout(() => {
                const c = holder.querySelector('canvas');
                const im = holder.querySelector('img');
                const out = c ? c.toDataURL('image/png') : (im ? im.src : null);
                holder.remove();
                resolve(out);
            }, 140);
        } catch (_) {
            holder.remove();
            resolve(null);
        }
    });
}

/* ============================================================
   EKSTRAKSI PALET WARNA OTOMATIS DARI COVER BUKU
   ============================================================ */
function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return '#' + [clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

function mixRgb(a, b, t) {
    return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t
    ];
}

export async function extractPaletteFromImage(dataUrl) {
    const img = await loadImageSafe(dataUrl);
    if (!img) return { ...PUBLISHING_PALETTES[0] };
    try {
        const c = document.createElement('canvas');
        c.width = 40;
        c.height = 40;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 40, 40);
        const pixels = ctx.getImageData(0, 0, 40, 40).data;

        const buckets = new Map();
        for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], a = pixels[i + 3];
            if (a < 180) continue;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (lum > 240 || lum < 25) continue;
            const br = Math.round(r / 24) * 24;
            const bg = Math.round(g / 24) * 24;
            const bb = Math.round(b / 24) * 24;
            const sat = Math.max(r, g, b) - Math.min(r, g, b);
            const weight = 1 + (sat / 90);
            const key = `${br},${bg},${bb}`;
            const cur = buckets.get(key) || { r: 0, g: 0, b: 0, w: 0 };
            cur.r += r * weight;
            cur.g += g * weight;
            cur.b += b * weight;
            cur.w += weight;
            buckets.set(key, cur);
        }

        const sorted = Array.from(buckets.values()).sort((x, y) => y.w - x.w);
        const dom = sorted[0]
            ? [sorted[0].r / sorted[0].w, sorted[0].g / sorted[0].w, sorted[0].b / sorted[0].w]
            : [160, 140, 120];
        const sec = sorted[2]
            ? [sorted[2].r / sorted[2].w, sorted[2].g / sorted[2].w, sorted[2].b / sorted[2].w]
            : mixRgb(dom, [215, 195, 175], 0.4);

        const white = [247, 246, 243];
        const dark = [30, 32, 30];
        const bgRgb = mixRgb(white, dom, 0.08);
        const acc1Rgb = mixRgb(white, sec, 0.28);
        const acc2Rgb = mixRgb(white, dom, 0.22);
        const ribRgb = mixRgb(dom, dark, 0.26);

        return {
            id: 'auto-cover',
            name: 'Auto dari Cover',
            bg: rgbToHex(...bgRgb),
            accent1: rgbToHex(...acc1Rgb),
            accent2: rgbToHex(...acc2Rgb),
            ink: '#222422',
            muted: '#4b504b',
            ribbonBg: rgbToHex(...ribRgb),
            ribbonText: '#ffffff'
        };
    } catch (_) {
        return { ...PUBLISHING_PALETTES[0] };
    }
}

/* ============================================================
   CAPTION GENERATOR (FORMAT SIAP POST IG / WA / MARKETPLACE)
   ============================================================ */
export function buildLaunchCaption(book = {}) {
    const title = String(book.judul || book.title || 'Judul Buku').trim();
    const genre = String(book.jenis || book.genre || 'Novel').trim();
    const author = String(book.penulis || book.author || 'Nama Penulis').trim();
    const igHandleRaw = String(book.igPenulis || '').trim().replace(/^@+/, '');
    const igLine = igHandleRaw ? `@${igHandleRaw}\n` : '';
    const terbit = String(book.bulanTerbit || formatIndoMonthYear(book.tanggalTerbit)).trim();
    const isbn = String(book.isbn || '').trim();
    const qrcbn = String(book.qrcbn || book.casbn || '').trim();
    const pages = String(book.halaman || book.pages || '-').trim();
    const size = String(book.ukuran || book.size || '14x20 cm').trim();
    const priceNum = Math.round(Number(book.harga || book.price) || 0);
    const priceStr = priceNum > 0 ? 'Rp' + priceNum.toLocaleString('id-ID') : 'Hubungi Admin';
    const wa = String(book.waPemesanan || DEFAULT_ORDER_WA).trim();
    const blurb = String(book.blurb || book.sinopsis || '').trim();

    const bonuses = [];
    if (book.addons?.bookmark?.enabled) bonuses.push(book.addons.bookmark.label || 'Bookmark');
    if (book.addons?.ganci?.enabled) bonuses.push(book.addons.ganci.label || 'Ganci');
    if (book.addons?.extra?.enabled) bonuses.push(book.addons.extra.label || 'Bonus Spesial');
    const bonusLine = bonuses.length ? `Bonus: Free ${bonuses.join(' + ')}\n` : '';

    const codeLines = [];
    if (isbn) codeLines.push(`ISBN: ${isbn}`);
    if (qrcbn) codeLines.push(`QRCBN: ${qrcbn}`);
    const codeBlock = codeLines.length ? codeLines.join('\n') + '\n' : '';

    const status = book.status || {};
    let marketLine = 'Segera tersedia di Shopee dan Tokopedia';
    if (status.sudahShopee && status.sudahTokopedia) {
        marketLine = `Tersedia di Shopee & Tokopedia${book.linkShopee ? `\nLink Shopee: ${book.linkShopee}` : ''}`;
    } else if (status.sudahShopee) {
        marketLine = `Tersedia di Shopee${book.linkShopee ? `: ${book.linkShopee}` : ''}\nSegera tersedia di Tokopedia`;
    } else if (status.sudahTokopedia) {
        marketLine = `Tersedia di Tokopedia\nSegera tersedia di Shopee`;
    }

    const genreSlug = genre.toLowerCase().replace(/[^a-z0-9]/g, '') || 'literasi';
    const extraTags = String(book.hashtags || '').trim();
    const baseTags = `#cendekiaaksara #bukubaru #${genreSlug} #penerbitcendekia #bacabuku`;
    const tags = extraTags ? `${baseTags} ${extraTags}` : baseTags;

    return `>>> BUKU BARU (BISA PESAN SEKARANG) <<<

Judul: ${title}
Jenis/genre: ${genre}
Penulis: ${author}
${igLine}Terbit: ${terbit}
${codeBlock}Tebal: ${pages} hlm
Ukuran: ${size}
Harga: ${priceStr}
${bonusLine}
PEMESANAN
WA ${wa}
${marketLine}

BLURB
${blurb || 'Tuliskan blurb atau sinopsis singkat buku di sini.'}

${tags}`;
}

/* ============================================================
   CANVAS UTILS (COVER FIT, ROUNDED RECT, WORD WRAP)
   ============================================================ */
function roundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

function drawImageCoverFit(ctx, img, x, y, w, h, alignY = 0.5) {
    if (!img) return;
    const imgRatio = img.width / Math.max(img.height, 1);
    const boxRatio = w / Math.max(h, 1);
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (imgRatio > boxRatio) {
        sw = img.height * boxRatio;
        sx = (img.width - sw) / 2;
    } else {
        sh = img.width / boxRatio;
        sy = (img.height - sh) * alignY;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapTextLines(ctx, text, maxWidth) {
    const paragraphs = String(text || '').split(/\r?\n/);
    const lines = [];
    for (const para of paragraphs) {
        const words = para.split(/\s+/).filter(Boolean);
        if (words.length === 0) {
            lines.push('');
            continue;
        }
        let line = words[0];
        for (let i = 1; i < words.length; i++) {
            const test = line + ' ' + words[i];
            if (ctx.measureText(test).width > maxWidth) {
                lines.push(line);
                line = words[i];
            } else {
                line = test;
            }
        }
        lines.push(line);
    }
    return lines;
}

function drawBookPlaceholder(ctx, x, y, w, h, title = 'Upload Cover', author = '') {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#475569');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 18, y + 18, w - 36, h - 36);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 28px "Playfair Display", Georgia, serif';
    const lines = wrapTextLines(ctx, title || 'Cover Buku', w - 70).slice(0, 3);
    const baseY = y + h * 0.45 - (lines.length - 1) * 18;
    lines.forEach((ln, i) => ctx.fillText(ln, x + w / 2, baseY + i * 36));
    if (author) {
        ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.fillText(author, x + w / 2, y + h * 0.65);
    }
}

function drawBrandRibbon(ctx, palette, logoImg) {
    const rx = 28, ry = 1098, rw = 94, rh = 252;
    ctx.save();
    ctx.fillStyle = palette.ribbonBg || '#8b907f';
    ctx.fillRect(rx, ry, rw, rh);

    // Lingkaran logo resmi Cendekia Aksara
    const cx = rx + rw / 2;
    const cy = ry + 48;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fill();

    if (logoImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 26, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverFit(ctx, logoImg, cx - 26, cy - 26, 52, 52, 0.5);
        ctx.restore();
    } else {
        ctx.fillStyle = palette.ribbonBg || '#003366';
        ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CA', cx, cy + 1);
    }

    // Teks vertikal ala pita penerbit referensi
    ctx.fillStyle = palette.ribbonText || '#ffffff';
    ctx.font = '700 22px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rows = ['CE', 'ND', 'E', 'KIA', 'AKS'];
    rows.forEach((txt, i) => {
        ctx.fillText(txt, cx, ry + 108 + i * 28);
    });
    ctx.restore();
}

function drawKeychainMockup(ctx, cx, cy, radius, img, logoImg) {
    ctx.save();

    // Cincin logam atas gantungan kunci
    const ringY = cy - radius - 42;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, ringY, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx - 2, ringY - 2, 20, -Math.PI * 0.9, -Math.PI * 0.1);
    ctx.stroke();

    // Pengait logam kecil
    ctx.fillStyle = '#cbd5e1';
    roundedRectPath(ctx, cx - 8, ringY + 18, 16, 26, 6);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Cakram ganci bulat + shadow
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Isi gambar lingkaran ganci
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 9, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
        drawImageCoverFit(ctx, img, cx - radius + 9, cy - radius + 9, (radius - 9) * 2, (radius - 9) * 2, 0.35);
    } else {
        ctx.fillStyle = '#334155';
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
        ctx.fillStyle = '#fff';
        ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('GANCI', cx, cy);
    }
    // Efek kilap akrilik ringan
    const gloss = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    gloss.addColorStop(0, 'rgba(255,255,255,0.28)');
    gloss.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    gloss.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = gloss;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();

    // Lubang mata ayam kecil atas
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy - radius + 16, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Mini watermark logo
    if (logoImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy + radius - 22, 13, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fill();
        ctx.clip();
        drawImageCoverFit(ctx, logoImg, cx - 12, cy + radius - 34, 24, 24, 0.5);
        ctx.restore();
    }

    ctx.restore();
}

/* ============================================================
   RENDER POSTER SLIDE 1 (1080 x 1350)
   Mengadopsi siluet editorial referensi 1 + 3 slot cover otomatis + add-on dinamis
   ============================================================ */
export function drawPosterSlide1(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const p = cfg.palette || PUBLISHING_PALETTES[0];

    // 1. Latar penuh
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // 2. Bidang geometris sudut kanan-atas (menyerupai potongan diagonal lembut)
    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1080, 0);
    ctx.lineTo(1080, 620);
    ctx.lineTo(820, 320);
    ctx.lineTo(395, 155);
    ctx.lineTo(0, 128);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Slot Cover #2 — Pojok Kanan Bawah (miring, otomatis dari cover yg sama)
    ctx.save();
    ctx.translate(845, 1225);
    ctx.rotate(-10 * Math.PI / 180);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetX = -6;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-265, -205, 530, 410);
    ctx.shadowColor = 'transparent';
    if (assets.coverImg) {
        drawImageCoverFit(ctx, assets.coverImg, -265, -205, 530, 410, 0.08);
    } else {
        drawBookPlaceholder(ctx, -265, -205, 530, 410, cfg.judul || 'Judul Buku', cfg.penulis || '');
    }
    ctx.restore();

    // 4. Slot Cover #1 — Kiri Tengah (cover utama)
    const coverX = 82, coverY = 292, coverW = 438, coverH = 648;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetX = 12;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(coverX, coverY, coverW, coverH);
    ctx.shadowColor = 'transparent';
    if (assets.coverImg) {
        drawImageCoverFit(ctx, assets.coverImg, coverX, coverY, coverW, coverH, 0.5);
    } else {
        drawBookPlaceholder(ctx, coverX, coverY, coverW, coverH, cfg.judul || 'Upload Cover', cfg.penulis || '');
    }
    ctx.restore();

    const bmOn = Boolean(cfg.addons?.bookmark?.enabled);
    const gcOn = Boolean(cfg.addons?.ganci?.enabled);
    const exOn = Boolean(cfg.addons?.extra?.enabled);

    // 5. Add-on Bookmark (mockup pembatas buku miring 14° di samping kanan-bawah cover)
    if (bmOn) {
        ctx.save();
        ctx.translate(520, 790);
        ctx.rotate(14 * Math.PI / 180);
        const bw = 136, bh = 442;
        ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetX = 8;
        ctx.shadowOffsetY = 12;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
        ctx.shadowColor = 'transparent';
        const bmImg = assets.bookmarkImg || assets.coverImg;
        if (bmImg) {
            drawImageCoverFit(ctx, bmImg, -bw / 2, -bh / 2, bw, bh, 0.35);
        } else {
            ctx.fillStyle = p.ribbonBg;
            ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
        }
        // Label mini logo di bawah bookmark
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fillRect(-20, bh / 2 - 44, 40, 34);
        ctx.fillStyle = p.ribbonBg;
        ctx.font = '800 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CA', 0, bh / 2 - 27);
        ctx.restore();
    }

    // 6. Add-on Ganci / Keychain (lingkaran realistis dengan ring logam)
    if (gcOn) {
        const gImg = assets.ganciImg || assets.coverImg;
        if (bmOn) {
            drawKeychainMockup(ctx, 355, 1088, 92, gImg, assets.logoImg);
        } else {
            drawKeychainMockup(ctx, 515, 925, 98, gImg, assets.logoImg);
        }
    }

    // 7. Add-on Extra (Stiker / Postcard / Custom)
    if (exOn) {
        const exX = bmOn && gcOn ? 185 : 220;
        const exY = 995;
        const exW = 136, exH = 160;
        ctx.save();
        ctx.translate(exX, exY);
        ctx.rotate(-7 * Math.PI / 180);
        ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = '#ffffff';
        roundedRectPath(ctx, -exW / 2, -exH / 2, exW, exH, 14);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.save();
        roundedRectPath(ctx, -exW / 2 + 7, -exH / 2 + 7, exW - 14, exH - 34, 9);
        ctx.clip();
        const exImg = assets.extraImg || assets.coverImg;
        if (exImg) {
            drawImageCoverFit(ctx, exImg, -exW / 2 + 7, -exH / 2 + 7, exW - 14, exH - 34, 0.5);
        } else {
            ctx.fillStyle = p.accent2;
            ctx.fillRect(-exW / 2, -exH / 2, exW, exH);
        }
        ctx.restore();
        ctx.fillStyle = '#1e293b';
        ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(cfg.addons?.extra?.label || 'Bonus').slice(0, 14), 0, exH / 2 - 14);
        ctx.restore();
    }

    // 8. Blok Teks Kanan (bergeser adaptif jika Bookmark aktif agar tidak tabrakan)
    const authorTextX = 568;
    const metaTextX = bmOn ? 635 : (gcOn ? 630 : 568);
    const metaMaxW = 1036 - metaTextX;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Label kecil "sebuah buku karya"
    ctx.fillStyle = p.muted;
    ctx.font = '500 32px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cfg.tagline || 'sebuah buku karya', authorTextX, 456);

    // Nama Penulis (wrap jika panjang)
    ctx.fillStyle = p.ink;
    let authorFont = 52;
    ctx.font = `700 ${authorFont}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
    let authorLines = wrapTextLines(ctx, cfg.penulis || 'Nama Penulis', 1036 - authorTextX);
    if (authorLines.length > 2 || ctx.measureText(authorLines[0]).width > 460) {
        authorFont = 42;
        ctx.font = `700 ${authorFont}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
        authorLines = wrapTextLines(ctx, cfg.penulis || 'Nama Penulis', 1036 - authorTextX).slice(0, 2);
    }
    authorLines.forEach((ln, idx) => {
        ctx.fillText(ln, authorTextX, 504 + idx * (authorFont + 4));
    });

    // Metadata spesifikasi buku
    const specY = 674;
    const jenisStr = String(cfg.jenis || 'novel').toLowerCase();
    ctx.font = '500 30px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = p.muted;
    const prefixJenis = 'jenis ';
    ctx.fillText(prefixJenis, metaTextX, specY);
    const prefixW = ctx.measureText(prefixJenis).width;
    ctx.font = '700 31px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = p.ink;
    ctx.fillText(jenisStr.slice(0, 26), metaTextX + prefixW, specY);

    ctx.font = '500 30px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = p.muted;
    const halText = `${cfg.halaman || '100'}halaman | ${cfg.ukuran || '14x20cm'}`;
    ctx.fillText(halText, metaTextX, specY + 38, metaMaxW);

    const specBottom = `${String(cfg.jenisCover || 'softcover').toLowerCase()} | ${String(cfg.jenisIsi || 'hitam putih').toLowerCase()}`;
    ctx.fillText(specBottom, metaTextX, specY + 76, metaMaxW);

    // Harga Besar
    const priceInfo = formatPosterPrice(cfg.harga || 0);
    const priceY = 868;
    let mainSize = 98;
    let tailSize = 54;
    ctx.font = `700 ${mainSize}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
    const measureTotalPrice = (ms, ts) => {
        ctx.font = `700 ${ms}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
        const mw = ctx.measureText(priceInfo.main).width;
        ctx.font = `700 ${ts}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
        const tw = ctx.measureText(priceInfo.tail).width;
        return mw + tw;
    };
    while (measureTotalPrice(mainSize, tailSize) > metaMaxW && mainSize > 52) {
        mainSize -= 4;
        tailSize = Math.round(mainSize * 0.56);
    }
    ctx.fillStyle = p.ink;
    ctx.font = `700 ${mainSize}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
    const mw = ctx.measureText(priceInfo.main).width;
    ctx.fillText(priceInfo.main, metaTextX, priceY);
    ctx.font = `700 ${tailSize}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(priceInfo.tail, metaTextX + mw + 2, priceY);

    // Baris Bonus Add-on di bawah harga
    let bonusLine = String(cfg.bonusText || '').trim();
    if (!bonusLine) {
        const list = [];
        if (bmOn) list.push(String(cfg.addons.bookmark.label || 'bookmark').toLowerCase());
        if (gcOn) list.push(String(cfg.addons.ganci.label || 'ganci').toLowerCase());
        if (exOn) list.push(String(cfg.addons.extra.label || 'bonus').toLowerCase());
        if (list.length) bonusLine = '+free ' + list.join(' & ');
    }
    if (bonusLine) {
        ctx.fillStyle = p.ink;
        ctx.font = '600 28px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(bonusLine, 1020, priceY + 42, metaMaxW);
        ctx.textAlign = 'left';
    }

    // 9. Pita Logo Cendekia Aksara Pojok Kiri-Bawah
    drawBrandRibbon(ctx, p, assets.logoImg);
}

/* ============================================================
   RENDER POSTER SLIDE 2 (1080 x 1350)
   Cover kiri + Blurb/Sinopsis serif tengah-kanan + aksen diagonal
   ============================================================ */
export function drawPosterSlide2(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const p = cfg.palette || PUBLISHING_PALETTES[0];

    // 1. Latar penuh
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // 2. Aksen diagonal kiri atas (lapis 2 warna seperti referensi 2)
    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(830, 0);
    ctx.lineTo(0, 560);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.accent2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(540, 0);
    ctx.lineTo(0, 360);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Aksen diagonal kanan bawah
    ctx.save();
    ctx.fillStyle = p.accent2;
    ctx.beginPath();
    ctx.moveTo(1080, 1350);
    ctx.lineTo(440, 1350);
    ctx.lineTo(1080, 1085);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 4. Slot Cover #3 (Kiri Tengah — otomatis dari cover yang sama)
    const cx = 68, cy = 382, cw = 366, ch = 540;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetX = 10;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.shadowColor = 'transparent';
    if (assets.coverImg) {
        drawImageCoverFit(ctx, assets.coverImg, cx, cy, cw, ch, 0.5);
    } else {
        drawBookPlaceholder(ctx, cx, cy, cw, ch, cfg.judul || 'Cover Buku', cfg.penulis || '');
    }
    ctx.restore();

    // 5. Blurb / Sinopsis (Kanan Tengah, auto-fit font)
    const blurbRaw = String(cfg.blurb || cfg.sinopsis || 'Tuliskan blurb atau sinopsis singkat buku agar tampil rapi di slide kedua ini.').trim();
    const areaCenterX = 748;
    const maxW = 530;
    const maxH = 620;

    let fontSize = 36;
    let lines = [];
    let lineHeight = 52;
    while (fontSize >= 20) {
        ctx.font = `500 ${fontSize}px "Lora", "Playfair Display", Georgia, serif`;
        lineHeight = Math.round(fontSize * 1.42);
        lines = wrapTextLines(ctx, blurbRaw, maxW);
        if (lines.length * lineHeight <= maxH) break;
        fontSize -= 2;
    }

    const totalH = lines.length * lineHeight;
    let startY = 656 - totalH / 2 + lineHeight * 0.72;
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `500 ${fontSize}px "Lora", "Playfair Display", Georgia, serif`;
    lines.forEach((ln, idx) => {
        ctx.fillText(ln, areaCenterX, startY + idx * lineHeight);
    });

    // 6. Pita Logo Cendekia Aksara Pojok Kiri-Bawah
    drawBrandRibbon(ctx, p, assets.logoImg);
}

/* ============================================================
   RENDER SERTIFIKAT FORMAL (1240 x 1754 — A4 PORTRAIT)
   100% Identitas Resmi PT Cendekia Aksara Edukasi (Non-Instansi Pemerintah)
   ============================================================ */
export function drawFormalCertificate(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    canvas.width = 1240;
    canvas.height = 1754;
    const ctx = canvas.getContext('2d');
    const isBuku = cfg.certCategory === 'buku';

    // 1. Latar perkamen klasik krem lembut
    const bgGrad = ctx.createRadialGradient(620, 820, 120, 620, 877, 1100);
    bgGrad.addColorStop(0, '#fdfaf1');
    bgGrad.addColorStop(0.65, '#f6eed9');
    bgGrad.addColorStop(1, '#eadbb9');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1240, 1754);

    // 2. Bingkai ornamen ganda guilloché geometris
    ctx.save();
    ctx.strokeStyle = '#b4924c';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 28, 1184, 1698);
    ctx.lineWidth = 2;
    ctx.strokeRect(70, 70, 1100, 1614);

    ctx.strokeStyle = 'rgba(155, 118, 52, 0.55)';
    ctx.lineWidth = 1.6;
    const step = 28;
    // Top & Bottom diamond chain
    for (let x = 44; x < 1196; x += step) {
        // Top
        ctx.beginPath();
        ctx.moveTo(x, 49);
        ctx.lineTo(x + step / 2, 34);
        ctx.lineTo(x + step, 49);
        ctx.lineTo(x + step / 2, 64);
        ctx.closePath();
        ctx.stroke();
        // Bottom
        ctx.beginPath();
        ctx.moveTo(x, 1705);
        ctx.lineTo(x + step / 2, 1690);
        ctx.lineTo(x + step, 1705);
        ctx.lineTo(x + step / 2, 1720);
        ctx.closePath();
        ctx.stroke();
    }
    // Left & Right diamond chain
    for (let y = 70; y < 1684; y += step) {
        ctx.beginPath();
        ctx.moveTo(49, y);
        ctx.lineTo(34, y + step / 2);
        ctx.lineTo(49, y + step);
        ctx.lineTo(64, y + step / 2);
        ctx.closePath();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(1191, y);
        ctx.lineTo(1176, y + step / 2);
        ctx.lineTo(1191, y + step);
        ctx.lineTo(1206, y + step / 2);
        ctx.closePath();
        ctx.stroke();
    }
    ctx.restore();

    // 3. Pita gelombang puncak atas (guilloché wave sage-emas)
    ctx.save();
    for (let i = 0; i < 16; i++) {
        const yOff = i * 6.5;
        ctx.beginPath();
        ctx.moveTo(140, 74 + yOff * 0.4);
        ctx.bezierCurveTo(360, 175 + yOff, 500, 260 + yOff, 620, 250 + yOff);
        ctx.bezierCurveTo(740, 260 + yOff, 880, 175 + yOff, 1100, 74 + yOff * 0.4);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(94, 128, 108, 0.24)' : 'rgba(180, 146, 76, 0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    ctx.restore();

    // 4. Watermark mandala konsentris di tengah halaman
    ctx.save();
    ctx.translate(620, 910);
    ctx.strokeStyle = 'rgba(165, 130, 68, 0.14)';
    ctx.lineWidth = 2.5;
    for (let r = 120; r <= 430; r += 44) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
    }
    for (let a = 0; a < 16; a++) {
        ctx.save();
        ctx.rotate((a * Math.PI) / 8);
        ctx.beginPath();
        ctx.ellipse(0, -290, 48, 130, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(165, 130, 68, 0.11)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
    }
    if (assets.logoImg) {
        ctx.globalAlpha = 0.08;
        ctx.drawImage(assets.logoImg, -155, -155, 310, 310);
    }
    ctx.restore();

    // 5. Logo Medali Cendekia Aksara di atas Kop
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#b4924c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(620, 168, 66, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (assets.logoImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(620, 168, 56, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverFit(ctx, assets.logoImg, 564, 112, 112, 112, 0.5);
        ctx.restore();
    }
    ctx.restore();

    // 6. Kop Lembaga & Judul Sertifikat
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f2440';
    ctx.font = '800 24px "Cinzel", "Playfair Display", Georgia, serif';
    ctx.fillText(String(cfg.publisherName || DEFAULT_PUBLISHER_NAME).toUpperCase(), 620, 274);
    ctx.font = '700 20px "Cinzel", "Playfair Display", Georgia, serif';
    ctx.fillStyle = '#7c5f28';
    ctx.fillText('DEWAN REDAKSI & PENERBITAN CENDEKIA AKSARA', 620, 304);

    // Judul Besar
    ctx.fillStyle = '#111827';
    ctx.font = '900 44px "Cinzel", "Playfair Display", Georgia, serif';
    ctx.fillText(
        isBuku ? 'SERTIFIKAT PENERBITAN KARYA' : 'SERTIFIKAT PENULIS RESMI',
        620,
        378
    );

    // Garis aksen emas tipis
    ctx.strokeStyle = '#b4924c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(260, 398);
    ctx.lineTo(980, 398);
    ctx.stroke();

    // Paragraf pengantar
    ctx.fillStyle = '#1f2937';
    ctx.font = '500 21px "Lora", Georgia, serif';
    const intro = isBuku
        ? 'Sebagai bukti pengesahan dan pencatatan karya sastra maupun literasi yang diterbitkan secara resmi melalui Penerbit Cendekia Aksara, dengan ini menerangkan bahwa:'
        : 'Sebagai bentuk pengakuan resmi atas dedikasi, kontribusi, dan penerbitan karya tulis bersama Penerbit Cendekia Aksara, dengan ini menerangkan bahwa:';
    const introLines = wrapTextLines(ctx, intro, 980);
    introLines.forEach((ln, i) => ctx.fillText(ln, 620, 444 + i * 31));

    // 7. Tabel Metadata Terstruktur (sejajar seperti format formal)
    const labelX = 118;
    const colonX = 485;
    const valX = 510;
    const valMaxW = 610;
    let curY = 532;

    const drawRow = (label, value, bold = false) => {
        ctx.textAlign = 'left';
        ctx.font = '500 20px "Lora", Georgia, serif';
        ctx.fillStyle = '#1f2937';
        const lblLines = wrapTextLines(ctx, label, colonX - labelX - 18);
        ctx.fillText(':', colonX, curY);
        lblLines.forEach((l, i) => ctx.fillText(l, labelX, curY + i * 28));

        ctx.font = `${bold ? '700' : '500'} 20px "Lora", Georgia, serif`;
        ctx.fillStyle = '#0f172a';
        const vLines = wrapTextLines(ctx, String(value || '-'), valMaxW);
        vLines.forEach((v, i) => ctx.fillText(v, valX, curY + i * 28));

        curY += Math.max(lblLines.length, vLines.length) * 28 + 14;
    };

    const drawSectionHead = (text) => {
        curY += 6;
        ctx.textAlign = 'left';
        ctx.font = '700 21px "Lora", Georgia, serif';
        ctx.fillStyle = '#0f2440';
        ctx.fillText(text, labelX, curY);
        curY += 32;
    };

    drawRow('Nomor & Tanggal Sertifikat', `${cfg.nomorSertifikat || 'CA-CERT/2026/001'}, ${formatIndoDate(cfg.tanggalSertifikat)}`, true);

    drawSectionHead('Penulis / Pencipta');
    drawRow('Nama', cfg.penulis || '-', true);
    drawRow('Alamat', cfg.alamatPenulis || 'Indonesia');
    drawRow('Kewarganegaraan', cfg.kewarganegaraan || 'Indonesia');

    drawSectionHead('Penerbit / Pemegang Hak Terbit');
    drawRow('Nama', cfg.publisherName || DEFAULT_PUBLISHER_NAME, true);
    drawRow('Alamat', cfg.publisherAddress || DEFAULT_PUBLISHER_ADDR);
    drawRow('Status Penerbit', 'Penerbit Resmi Terdaftar (PT Cendekia Aksara Edukasi)');

    drawSectionHead('Keterangan Karya Terbitan');
    drawRow('Jenis Karya', cfg.jenis || 'Novel / Karya Sastra', true);
    drawRow('Judul Karya / Buku', cfg.judul || '-', true);
    drawRow('Spesifikasi Terbitan', `${cfg.halaman || '-'} halaman | ${cfg.ukuran || '14x20 cm'} | ${cfg.jenisCover || 'Softcover'}`);
    drawRow('Tanggal & Tempat Terbit', `${cfg.bulanTerbit || formatIndoMonthYear(cfg.tanggalTerbit)}, ${cfg.tempatTerbit || 'Temanggung'}`);
    drawRow('Nomor QRCBN / ISBN', [cfg.qrcbn ? `QRCBN: ${cfg.qrcbn}` : '', cfg.isbn ? `ISBN: ${cfg.isbn}` : ''].filter(Boolean).join('  •  ') || 'Dalam proses penerbitan');
    if (cfg.nomorMou || cfg.nomorLisensi) {
        drawRow('Referensi MOU / Lisensi', [cfg.nomorMou, cfg.nomorLisensi].filter(Boolean).join('  •  '));
    }
    drawRow('Status Legalitas', cfg.statusLegalitas || 'Sah, Terarsip & Dilegalisir Dewan Redaksi', true);

    // 8. Pernyataan pengesahan bawah
    curY = Math.max(curY + 12, 1145);
    ctx.textAlign = 'left';
    ctx.font = '500 19px "Lora", Georgia, serif';
    ctx.fillStyle = '#1f2937';
    const closing = 'Dokumen ini diterbitkan secara sah berdasarkan arsip resmi Penerbit Cendekia Aksara dan dapat diverifikasi keasliannya kapan saja dengan memindai kode QR di bawah ini.';
    wrapTextLines(ctx, closing, 1004).forEach((ln, i) => ctx.fillText(ln, labelX, curY + i * 28));

    // 9. Blok QR Verifikasi Kiri
    const qrY = 1275;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#b4924c';
    ctx.lineWidth = 3;
    ctx.fillRect(118, qrY, 186, 186);
    ctx.strokeRect(118, qrY, 186, 186);
    if (assets.qrImg) {
        ctx.drawImage(assets.qrImg, 126, qrY + 8, 170, 170);
    } else {
        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'center';
        ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('QR VERIFIKASI', 211, qrY + 95);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Pindai QR untuk cek arsip', 211, qrY + 206);

    // 10. Blok Tanda Tangan Kanan + Cap Redaksi Tipis
    const sigCenterX = 875;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 20px "Lora", Georgia, serif';
    ctx.fillText(`a.n. ${DEFAULT_PUBLISHER_BRAND.toUpperCase()}`, sigCenterX, qrY + 14);
    ctx.font = '700 18px "Lora", Georgia, serif';
    ctx.fillStyle = '#0f2440';
    wrapTextLines(ctx, cfg.signerTitle || DEFAULT_SIGNER_TITLE, 420).forEach((ln, i) => {
        ctx.fillText(ln, sigCenterX, qrY + 46 + i * 24);
    });

    // Cap bulat tipis penerbit
    ctx.save();
    ctx.translate(sigCenterX - 115, qrY + 132);
    ctx.rotate(-12 * Math.PI / 180);
    ctx.strokeStyle = 'rgba(0, 51, 102, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0, 51, 102, 0.30)';
    ctx.font = '800 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CENDEKIA AKSARA', 0, -10);
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TERVERIFIKASI', 0, 8);
    ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('DIVISI REDAKSI', 0, 24);
    ctx.restore();

    if (assets.signatureImg) {
        ctx.drawImage(assets.signatureImg, sigCenterX - 115, qrY + 80, 230, 96);
    }

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(sigCenterX - 175, qrY + 186);
    ctx.lineTo(sigCenterX + 175, qrY + 186);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 20px "Lora", Georgia, serif';
    ctx.fillText(cfg.signerName || DEFAULT_SIGNER_NAME, sigCenterX, qrY + 214);
    ctx.fillStyle = '#475569';
    ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cfg.signerId || 'Dewan Redaksi • PT Cendekia Aksara Edukasi', sigCenterX, qrY + 238);

    // 11. Footer Legalitas CASE
    ctx.strokeStyle = 'rgba(180, 146, 76, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(118, 1560);
    ctx.lineTo(1122, 1560);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#003366';
    roundedRectPath(ctx, 118, 1580, 198, 56, 8);
    ctx.fill();
    ctx.fillStyle = '#d4af37';
    ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CASE VERIFIED', 138, 1605);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Cendekia Aksara Sign Elektronik', 138, 1623);

    ctx.fillStyle = '#475569';
    ctx.font = '500 12.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Catatan Keabsahan:', 338, 1590);
    ctx.fillText('1. Sertifikat ini diterbitkan secara resmi oleh PT Cendekia Aksara Edukasi dan tercatat di sistem arsip digital.', 338, 1610);
    ctx.fillText('2. Keaslian dokumen dapat dibuktikan dengan memindai QR Code menuju https://www.edu-cendekia.my.id/verifikasi-naskah.html.', 338, 1629);
    ctx.fillText('3. Segala bentuk pemalsuan nomor sertifikat atau perubahan data tanpa izin Dewan Redaksi dinyatakan tidak sah.', 338, 1648);
}

/* ============================================================
   RENDER SERTIFIKAT NONFORMAL (1600 x 1131 — LANDSCAPE CUSTOM GAYA BUKU)
   ============================================================ */
export function drawNonformalCertificate(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    canvas.width = 1600;
    canvas.height = 1131;
    const ctx = canvas.getContext('2d');
    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const isBuku = cfg.certCategory === 'buku';

    // Latar penuh sesuai palet buku
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1600, 1131);

    // Aksen geometris lembut sudut kiri-atas & kanan-bawah
    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(740, 0);
    ctx.lineTo(420, 1131);
    ctx.lineTo(0, 1131);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.accent2;
    ctx.beginPath();
    ctx.moveTo(1600, 0);
    ctx.lineTo(1260, 0);
    ctx.lineTo(1600, 310);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(1600, 1131);
    ctx.lineTo(1160, 1131);
    ctx.lineTo(1600, 820);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Bingkai halus dalam
    ctx.strokeStyle = p.ribbonBg;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, 1528, 1059);
    ctx.globalAlpha = 1;

    // Kolom kiri: Mockup Cover Buku + QR kecil
    const cx = 118, cy = 170, cw = 365, ch = 540;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
    ctx.shadowBlur = 38;
    ctx.shadowOffsetX = 12;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.shadowColor = 'transparent';
    if (assets.coverImg) {
        drawImageCoverFit(ctx, assets.coverImg, cx, cy, cw, ch, 0.5);
    } else {
        drawBookPlaceholder(ctx, cx, cy, cw, ch, cfg.judul || 'Judul Buku', cfg.penulis || '');
    }
    ctx.restore();

    // Pill jenis buku di bawah cover
    ctx.save();
    ctx.fillStyle = p.ribbonBg;
    roundedRectPath(ctx, cx, cy + ch + 28, cw, 48, 24);
    ctx.fill();
    ctx.fillStyle = p.ribbonText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(String(cfg.jenis || 'Karya Sastra').toUpperCase().slice(0, 24), cx + cw / 2, cy + ch + 52);
    ctx.restore();

    // QR verifikasi di bawah pill
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx + 118, cy + ch + 104, 130, 130);
    if (assets.qrImg) {
        ctx.drawImage(assets.qrImg, cx + 124, cy + ch + 110, 118, 118);
    }
    ctx.fillStyle = p.muted;
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cfg.nomorSertifikat || 'Verifikasi Resmi CASE', cx + 183, cy + ch + 254);

    // Kolom kanan: Tipografi Sertifikat Estetik
    const rightCenterX = 1045;

    // Header Logo + Badge
    ctx.save();
    if (assets.logoImg) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(rightCenterX, 132, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rightCenterX, 132, 36, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverFit(ctx, assets.logoImg, rightCenterX - 36, 96, 72, 72, 0.5);
    }
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = p.ribbonBg;
    ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`APRESIASI KARYA • ${DEFAULT_PUBLISHER_BRAND.toUpperCase()}`, rightCenterX, 206);

    ctx.fillStyle = p.ink;
    ctx.font = '900 66px "Playfair Display", Georgia, serif';
    ctx.fillText(isBuku ? 'Sertifikat Buku' : 'Sertifikat Penulis', rightCenterX, 290);

    ctx.fillStyle = p.ribbonBg;
    ctx.fillRect(rightCenterX - 110, 318, 220, 4);

    ctx.fillStyle = p.muted;
    ctx.font = '500 24px "Lora", Georgia, serif';
    ctx.fillText(cfg.openingText || (isBuku ? 'Dengan penuh bangga mengesahkan terbitnya karya:' : 'Diberikan dengan penuh kebanggaan kepada:'), rightCenterX, 384);

    // Nama Utama (Penulis atau Judul Buku sesuai kategori)
    const primaryDisplay = isBuku ? (cfg.judul || 'Judul Buku') : (cfg.penulis || 'Nama Penulis');
    let nameSize = 68;
    ctx.font = `700 ${nameSize}px "Playfair Display", Georgia, serif`;
    while (ctx.measureText(primaryDisplay).width > 820 && nameSize > 38) {
        nameSize -= 4;
        ctx.font = `700 ${nameSize}px "Playfair Display", Georgia, serif`;
    }
    ctx.fillStyle = p.ink;
    ctx.fillText(primaryDisplay, rightCenterX, 476);

    // Garis bawah nama
    ctx.strokeStyle = p.ribbonBg;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rightCenterX - 310, 502);
    ctx.lineTo(rightCenterX + 310, 502);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Deskripsi apresiasi
    const appreciation = cfg.appreciationText || (
        isBuku
            ? `Karya tulis oleh ${cfg.penulis || 'Penulis'} yang telah resmi dikurasi dan diterbitkan oleh ${DEFAULT_PUBLISHER_BRAND} pada ${cfg.bulanTerbit || formatIndoMonthYear(cfg.tanggalTerbit)}.`
            : `Atas dedikasi dan keberhasilannya melahirkan serta menerbitkan buku berjudul "${cfg.judul || 'Judul Buku'}" bersama ${DEFAULT_PUBLISHER_BRAND}.`
    );
    ctx.fillStyle = p.muted;
    ctx.font = '500 25px "Lora", Georgia, serif';
    const appLines = wrapTextLines(ctx, appreciation, 780).slice(0, 4);
    appLines.forEach((ln, i) => ctx.fillText(ln, rightCenterX, 566 + i * 38));

    // Info QRCBN / ISBN / Tanggal
    const metaParts = [];
    if (cfg.qrcbn) metaParts.push(`QRCBN: ${cfg.qrcbn}`);
    if (cfg.isbn) metaParts.push(`ISBN: ${cfg.isbn}`);
    metaParts.push(`Terbit: ${cfg.bulanTerbit || formatIndoMonthYear(cfg.tanggalTerbit)}`);
    ctx.fillStyle = p.ink;
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(metaParts.join('   •   '), rightCenterX, 748);

    // Tanda tangan
    const sy = 842;
    ctx.fillStyle = p.muted;
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${cfg.tempatTerbit || 'Temanggung'}, ${formatIndoDate(cfg.tanggalSertifikat)}`, rightCenterX, sy);
    if (assets.signatureImg) {
        ctx.drawImage(assets.signatureImg, rightCenterX - 110, sy + 18, 220, 86);
    }
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(rightCenterX - 175, sy + 114);
    ctx.lineTo(rightCenterX + 175, sy + 114);
    ctx.stroke();
    ctx.fillStyle = p.ink;
    ctx.font = '700 22px "Playfair Display", Georgia, serif';
    ctx.fillText(cfg.signerName || DEFAULT_SIGNER_NAME, rightCenterX, sy + 148);
    ctx.fillStyle = p.muted;
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cfg.signerTitle || DEFAULT_SIGNER_TITLE, rightCenterX, sy + 174);
}

/* ============================================================
   FIRESTORE CRUD — ISOLATED PUBLISHING COLLECTIONS
   ============================================================ */
export async function loadPublishingCatalog() {
    const snap = await getDocs(collection(db, COLLECTIONS.catalog));
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return list.sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
}

export async function getCatalogBookById(bookId) {
    if (!bookId) return null;
    const snap = await getDoc(doc(db, COLLECTIONS.catalog, bookId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function saveCatalogBook(payload, existingId = null) {
    const nowMs = Date.now();
    const data = {
        ...payload,
        updatedAtMs: nowMs,
        updatedAt: serverTimestamp()
    };
    if (existingId) {
        await setDoc(doc(db, COLLECTIONS.catalog, existingId), data, { merge: true });
        return existingId;
    }
    data.kodeKatalog = data.kodeKatalog || generateCatalogCode();
    data.createdAtMs = nowMs;
    data.createdAt = serverTimestamp();
    const ref = await addDoc(collection(db, COLLECTIONS.catalog), data);
    return ref.id;
}

export async function patchCatalogBook(bookId, patch) {
    if (!bookId) return;
    await setDoc(doc(db, COLLECTIONS.catalog, bookId), {
        ...patch,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp()
    }, { merge: true });
}

export async function deleteCatalogBook(bookId) {
    if (!bookId) return;
    await deleteDoc(doc(db, COLLECTIONS.catalog, bookId));
}

export async function importLegacyPublishingSources() {
    const existing = await loadPublishingCatalog();
    const titleKeys = new Set(existing.map(b => String(b.judul || '').trim().toLowerCase()).filter(Boolean));
    let importedCount = 0;

    const tryAdd = async (candidate) => {
        const key = String(candidate.judul || '').trim().toLowerCase();
        if (!key || titleKeys.has(key)) return;
        titleKeys.add(key);
        await saveCatalogBook({
            kodeKatalog: candidate.kodeKatalog || generateCatalogCode(),
            judul: candidate.judul,
            penulis: candidate.penulis || 'Tim Penulis Cendekia',
            igPenulis: candidate.igPenulis || '',
            jenis: candidate.jenis || 'Novel',
            halaman: candidate.halaman || '',
            ukuran: candidate.ukuran || '14x20 cm',
            jenisCover: candidate.jenisCover || 'softcover',
            jenisIsi: candidate.jenisIsi || 'hitam putih',
            harga: Number(candidate.harga) || 0,
            bulanTerbit: candidate.bulanTerbit || formatIndoMonthYear(),
            qrcbn: candidate.qrcbn || '',
            isbn: candidate.isbn || '',
            nomorMou: candidate.nomorMou || '',
            nomorLisensi: candidate.nomorLisensi || '',
            nomorHakCipta: candidate.nomorHakCipta || '',
            blurb: candidate.blurb || '',
            coverBase64: candidate.coverBase64 || '',
            paletteId: 'warm-peach',
            waPemesanan: DEFAULT_ORDER_WA,
            linkShopee: '',
            terjual: Number(candidate.terjual) || 0,
            addons: {
                bookmark: { enabled: false, label: 'bookmark', image: '' },
                ganci: { enabled: false, label: 'ganci', image: '' },
                extra: { enabled: false, label: 'stiker', image: '' }
            },
            status: {
                sudahTerbit: Boolean(candidate.sudahTerbit),
                sudahShopee: false,
                sudahTokopedia: false,
                sudahQrcbn: Boolean(candidate.qrcbn || candidate.isbn),
                sudahHakCipta: Boolean(candidate.nomorHakCipta),
                sudahMou: Boolean(candidate.nomorMou),
                sudahLisensi: Boolean(candidate.nomorLisensi),
                posterDibuat: false,
                sertifikatPenulis: 'belum',
                sertifikatBuku: 'belum'
            },
            importedFrom: candidate.importedFrom || 'legacy'
        });
        importedCount++;
    };

    try {
        const snap = await getDocs(collection(db, 'casbn_books'));
        for (const d of snap.docs) {
            const x = d.data() || {};
            await tryAdd({
                judul: x.title || x.judul,
                penulis: x.author || x.penulis,
                jenis: x.category || 'Novel',
                halaman: x.pages || '',
                ukuran: x.size || '14x20 cm',
                jenisCover: x.format || 'softcover',
                harga: parseInt(String(x.price || '').replace(/\D/g, ''), 10) || 0,
                qrcbn: x.casbn || '',
                isbn: x.isbn || '',
                blurb: x.description || '',
                coverBase64: x.coverBase64 || '',
                sudahTerbit: x.status === 'published',
                importedFrom: 'casbn_books'
            });
        }
    } catch (_) {}

    try {
        const snap = await getDocs(collection(db, 'published_books'));
        for (const d of snap.docs) {
            const x = d.data() || {};
            await tryAdd({
                judul: x.title || x.judul,
                penulis: x.author || x.penulis,
                jenis: x.type || 'Buku',
                halaman: x.pages || '',
                qrcbn: x.casbn || '',
                isbn: x.isbn || '',
                blurb: x.synopsis || x.description || '',
                coverBase64: x.cover || '',
                sudahTerbit: true,
                importedFrom: 'published_books'
            });
        }
    } catch (_) {}

    try {
        const snap = await getDocs(collection(db, 'royalty_books'));
        for (const d of snap.docs) {
            const x = d.data() || {};
            await tryAdd({
                judul: x.judul || x.title,
                penulis: Array.isArray(x.authors) ? x.authors.join(', ') : (x.author || ''),
                terjual: Number(x.terjual) || 0,
                sudahTerbit: true,
                importedFrom: 'royalty_books'
            });
        }
    } catch (_) {}

    return importedCount;
}

export async function loadPosterArchives() {
    const snap = await getDocs(collection(db, COLLECTIONS.posters));
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function savePosterArchive(record, existingId = null) {
    const nowMs = Date.now();
    const data = {
        ...record,
        updatedAtMs: nowMs,
        updatedAt: serverTimestamp()
    };
    if (existingId) {
        await setDoc(doc(db, COLLECTIONS.posters, existingId), data, { merge: true });
        return existingId;
    }
    data.createdAtMs = nowMs;
    data.createdAt = serverTimestamp();
    const ref = await addDoc(collection(db, COLLECTIONS.posters), data);
    return ref.id;
}

export async function deletePosterArchive(posterId) {
    if (!posterId) return;
    await deleteDoc(doc(db, COLLECTIONS.posters, posterId));
}

export async function loadCertificateArchives() {
    const snap = await getDocs(collection(db, COLLECTIONS.certificates));
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function saveCertificateArchive(record, existingId = null) {
    const nowMs = Date.now();
    const data = {
        ...record,
        updatedAtMs: nowMs,
        updatedAt: serverTimestamp()
    };
    if (existingId) {
        await setDoc(doc(db, COLLECTIONS.certificates, existingId), data, { merge: true });
        return existingId;
    }
    data.createdAtMs = nowMs;
    data.createdAt = serverTimestamp();
    const ref = await addDoc(collection(db, COLLECTIONS.certificates), data);
    return ref.id;
}

export async function updateCertificateReceiptStatus(certId, bookId, certCategory, nextStatus) {
    await updateDoc(doc(db, COLLECTIONS.certificates, certId), {
        receiptStatus: nextStatus,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp()
    });
    if (bookId) {
        const field = certCategory === 'buku' ? 'status.sertifikatBuku' : 'status.sertifikatPenulis';
        await updateDoc(doc(db, COLLECTIONS.catalog, bookId), {
            [field]: nextStatus,
            updatedAtMs: Date.now(),
            updatedAt: serverTimestamp()
        }).catch(() => {});
    }
}

export async function deleteCertificateArchive(certId) {
    if (!certId) return;
    await deleteDoc(doc(db, COLLECTIONS.certificates, certId));
}

export function triggerDataUrlDownload(dataUrl, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
}
