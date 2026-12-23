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
export const DEFAULT_ORDER_WA = '08895615630';

export function formatAuthorDisplay(rawAuthors) {
    const raw = String(rawAuthors ?? '').trim();
    if (!raw) return '-';
    const endsWithDkk = /\bdkk\.?\s*$/i.test(raw);
    const cleaned = raw.replace(/\bdkk\.?\s*$/i, '').trim();
    const parts = cleaned
        .split(/[,;&/\n]+|\s+dan\s+/i)
        .map(s => s.trim())
        .filter(s => s && !/^dkk\.?$/i.test(s));
    if (parts.length === 0) return '-';
    if (parts.length === 1) return endsWithDkk ? `${parts[0]}, dkk.` : parts[0];
    if (parts.length === 2) return endsWithDkk ? `${parts[0]}, ${parts[1]}, dkk.` : `${parts[0]} & ${parts[1]}`;
    return `${parts[0]}, ${parts[1]}, dkk.`;
}

export function formatBlurbSingleParagraph(rawText, { maxSentences = 6, maxWords = 72 } = {}) {
    const collapsed = String(rawText ?? '')
        .replace(/\r?\n+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    if (!collapsed) {
        return { text: '', sentenceCount: 0, wordCount: 0, originalSentences: 0, originalWords: 0, wasTrimmed: false };
    }

    const sentences = (collapsed.match(/[^.!?]+(?:[.!?]+["”’)]*|$)/g) || [collapsed])
        .map(s => s.trim())
        .filter(Boolean);
    const countWords = (s) => s.split(/\s+/).filter(Boolean).length;
    const originalWords = countWords(collapsed);

    const selected = [];
    let wordTotal = 0;
    for (const s of sentences) {
        const sw = countWords(s);
        if (selected.length === 0) {
            selected.push(s);
            wordTotal += sw;
            continue;
        }
        if (selected.length >= maxSentences) break;
        if (wordTotal + sw > maxWords) break;
        selected.push(s);
        wordTotal += sw;
    }

    let finalText = selected.join(' ').trim();
    if (finalText && !/[.!?]["”’)]*$/.test(finalText)) {
        finalText += '.';
    }
    return {
        text: finalText,
        sentenceCount: selected.length,
        wordCount: countWords(finalText),
        originalSentences: sentences.length,
        originalWords,
        wasTrimmed: selected.length < sentences.length
    };
}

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

export const INDO_MONTHS = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export const BOOK_GENRES = [
    'Novel',
    'Novel Remaja (Teenlit)',
    'Novel Romansa',
    'Novel Fantasi',
    'Novel Misteri / Thriller',
    'Novel Horor',
    'Novel Sejarah',
    'Novel Religi / Islami',
    'Kumpulan Cerpen',
    'Antologi (Nulis Bareng)',
    'Puisi / Dialog Puisi',
    'Fiksi Mini',
    'Novelet',
    'Non-Fiksi / Motivasi',
    'Buku Ajar / Modul',
    'Esai / Opini',
    'Biografi / Memoar',
    'Buku Anak / Dongeng',
    'Komik / Ilustrasi'
];

export function generateNextCatalogCode(existingBooks = [], dateInput = new Date()) {
    const d = dateInput instanceof Date && !Number.isNaN(dateInput.getTime()) ? dateInput : new Date();
    const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
    const list = Array.isArray(existingBooks) ? existingBooks : [];
    let maxCaSeq = 0;
    for (const item of list) {
        const code = String(item?.kodeKatalog || '').trim();
        const m = code.match(/^CA-\d{6}-(\d+)$/i);
        if (m) {
            const n = parseInt(m[1], 10);
            if (Number.isFinite(n) && n > maxCaSeq && n < 99999) maxCaSeq = n;
        }
    }
    const nextSeq = (maxCaSeq > 0 ? Math.max(maxCaSeq, list.length) : list.length) + 1;
    return `CA-${ym}-${String(nextSeq).padStart(4, '0')}`;
}

export function generateCatalogCode(existingBooks = []) {
    return generateNextCatalogCode(existingBooks, new Date());
}

export function generateLocalFourHashtags(judul = '', jenis = 'Novel', blurb = '') {
    const cleanTag = (s) => '#' + String(s || '').replace(/[^a-zA-Z0-9]/g, '');
    const genreTokens = String(jenis || 'Novel').split(/[/()]+/).map(x => x.trim()).filter(Boolean);
    const firstGenre = genreTokens[0] || 'Novel';
    const genreTag = cleanTag(firstGenre.replace(/\s+/g, ''));

    const stop = new Set(['yang', 'dan', 'untuk', 'dari', 'dengan', 'dalam', 'pada', 'adalah', 'sebagai', 'akan', 'bisa', 'juga', 'atau', 'tidak', 'telah', 'oleh', 'agar', 'setiap', 'ini', 'itu', 'mereka', 'kita', 'kamu', 'saya', 'sebuah', 'tentang', 'secara', 'hanya', 'tetapi', 'namun', 'karena', 'jika', 'saat', 'lebih', 'sangat', 'bahwa']);
    const words = `${judul} ${blurb}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length >= 5 && !stop.has(w));
    const uniqueWords = [...new Set(words)];
    const picked = [];
    const seen = new Set();
    const pushTag = (t) => {
        const tag = cleanTag(t);
        const key = tag.toLowerCase();
        if (tag.length > 2 && !seen.has(key)) {
            seen.add(key);
            picked.push(tag);
        }
    };

    pushTag(genreTag);
    if (uniqueWords[0]) pushTag(uniqueWords[0].charAt(0).toUpperCase() + uniqueWords[0].slice(1));
    pushTag('PenerbitCendekia');
    pushTag('LiterasiIndonesia');
    if (picked.length < 4) pushTag('TerbitanBaru');
    if (picked.length < 4) pushTag('RekomendasiBuku');
    return picked.slice(0, 4).join(' ');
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
   CAPTION GENERATOR — FORMAT ORISINAL PENERBIT CENDEKIA AKSARA
   ============================================================ */
export function buildLaunchCaption(book = {}) {
    const title = String(book.judul || book.title || 'Judul Buku').trim();
    const genre = String(book.jenis || book.genre || 'Novel').trim();
    const author = String(book.penulis || book.author || 'Nama Penulis').trim();
    const igHandleRaw = String(book.igPenulis || '').trim().replace(/^@+/, '');
    const authorLine = igHandleRaw ? `${author} (@${igHandleRaw})` : author;
    const terbit = String(book.bulanTerbit || formatIndoMonthYear(book.tanggalTerbit)).trim();
    const isbn = String(book.isbn || '').trim();
    const qrcbn = String(book.qrcbn || book.casbn || '').trim();
    const pages = String(book.halaman || book.pages || '-').trim();
    const size = String(book.ukuran || book.size || '14x20 cm').trim();
    const coverType = String(book.jenisCover || 'softcover').trim();
    const contentType = String(book.jenisIsi || 'hitam putih').trim();
    const priceNum = Math.round(Number(book.harga || book.price) || 0);
    const priceStr = priceNum > 0 ? 'Rp' + priceNum.toLocaleString('id-ID') : 'Hubungi Redaksi';
    const poOn = Boolean(book.preorder?.enabled);
    const poPriceNum = Math.round(Number(book.preorder?.price) || 0);
    const poStart = String(book.preorder?.start || '').trim();
    const poEnd = String(book.preorder?.end || '').trim();
    const poPeriod = [poStart, poEnd].filter(Boolean).join(' – ');
    const priceBlock = poOn && poPriceNum > 0
        ? `• Harga Spesial PO : Rp${poPriceNum.toLocaleString('id-ID')} (Normal ${priceStr})${poPeriod ? `\n• Periode PO : ${poPeriod}` : ''}`
        : `• Harga Resmi : ${priceStr}${poOn && poPeriod ? `\n• Periode PO : ${poPeriod}` : ''}`;
    const wa = String(book.waPemesanan || DEFAULT_ORDER_WA).trim();
    const blurb = String(book.blurb || book.sinopsis || '').trim();

    const bonuses = [];
    if (book.addons?.bookmark?.enabled) bonuses.push(book.addons.bookmark.label || 'Bookmark');
    if (book.addons?.ganci?.enabled) bonuses.push(book.addons.ganci.label || 'Ganci');
    if (book.addons?.extra?.enabled) bonuses.push(book.addons.extra.label || 'Bonus Spesial');
    const bonusLine = bonuses.length ? `\n• Bonus Edisi : Free ${bonuses.join(' + ')}` : '';

    const codeParts = [];
    if (qrcbn) codeParts.push(`QRCBN ${qrcbn}`);
    if (isbn) codeParts.push(`ISBN ${isbn}`);
    const codeLine = codeParts.length ? `\n• Kode Katalog : ${codeParts.join(' | ')}` : '';

    const status = book.status || {};
    let marketLine = 'Segera hadir di Shopee & Tokopedia';
    if (status.sudahShopee && status.sudahTokopedia) {
        marketLine = `Tersedia di Shopee & Tokopedia${book.linkShopee ? ` (${book.linkShopee})` : ''}`;
    } else if (status.sudahShopee) {
        marketLine = `Tersedia di Shopee${book.linkShopee ? ` (${book.linkShopee})` : ''} • Tokopedia segera hadir`;
    } else if (status.sudahTokopedia) {
        marketLine = 'Tersedia di Tokopedia • Shopee segera hadir';
    }

    const orderFormLine = book.orderFormUrl ? `\n• Formulir Pemesanan : ${book.orderFormUrl}` : '';

    const rawTags = String(book.hashtags || '').match(/#[\p{L}\p{N}_]+/gu) || [];
    const uniqueTags = [];
    const seenTags = new Set();
    for (const t of rawTags) {
        const k = t.toLowerCase();
        if (!seenTags.has(k)) { seenTags.add(k); uniqueTags.push(t); }
        if (uniqueTags.length === 4) break;
    }
    const tags = uniqueTags.length ? uniqueTags.join(' ') : generateLocalFourHashtags(title, genre, blurb);
    const heading = poOn
        ? '✨ PRE-ORDER BUKU BARU — PENERBIT CENDEKIA AKSARA ✨'
        : '✨ TERBITAN BARU — PENERBIT CENDEKIA AKSARA ✨';

    return `${heading}

📖 ${title}
✍️ Karya: ${authorLine}

📌 Informasi Buku:
• Kategori : ${genre}
• Terbit   : ${terbit}
• Spesifikasi : ${pages} hlm | ${size} | ${coverType} (${contentType})${codeLine}
${priceBlock}${bonusLine}

📝 Sekilas Tentang Buku:
"${blurb || 'Sebuah karya pilihan yang diterbitkan secara eksklusif oleh Penerbit Cendekia Aksara.'}"

🛒 Pemesanan & Informasi Resmi:${orderFormLine}
• WhatsApp Redaksi : ${wa}
• Katalog & Verifikasi : https://www.edu-cendekia.my.id
• Kanal Marketplace : ${marketLine}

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

function truncateLineToWidth(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 3 && ctx.measureText(out + '...').width > maxWidth) {
        out = out.slice(0, -1);
    }
    return out.trimEnd() + '...';
}

function drawBookSpineCrease(ctx, x, y, w, h) {
    ctx.save();
    const spine = ctx.createLinearGradient(x, y, x + Math.max(18, w * 0.08), y);
    spine.addColorStop(0, 'rgba(0,0,0,0.22)');
    spine.addColorStop(0.28, 'rgba(255,255,255,0.20)');
    spine.addColorStop(0.55, 'rgba(0,0,0,0.08)');
    spine.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = spine;
    ctx.fillRect(x, y, Math.max(18, w * 0.08), h);
    ctx.restore();
}

function drawMinimalPosterHeader(ctx, palette, logoImg) {
    const cx = 76, cy = 72;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = palette.ribbonBg || '#003366';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (logoImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 21, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverFit(ctx, logoImg, cx - 21, cy - 21, 42, 42, 0.5);
        ctx.restore();
    } else {
        ctx.fillStyle = palette.ribbonBg || '#003366';
        ctx.font = '800 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CA', cx, cy + 1);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.ink;
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Penerbit Cendekia Aksara', 112, cy + 1);
    ctx.restore();
}

function drawMinimalPosterFooter(ctx, palette, align = 'right') {
    ctx.save();
    ctx.fillStyle = palette.muted;
    ctx.globalAlpha = 0.85;
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'alphabetic';
    if (align === 'left') {
        ctx.textAlign = 'left';
        ctx.fillText('www.edu-cendekia.my.id', 68, 1306);
    } else {
        ctx.textAlign = 'right';
        ctx.fillText('www.edu-cendekia.my.id', 1012, 1306);
    }
    ctx.restore();
}

function drawDotGrid(ctx, startX, startY, cols, rows, gap, radius, color) {
    ctx.save();
    ctx.fillStyle = color;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            ctx.beginPath();
            ctx.arc(startX + c * gap, startY + r * gap, radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

function isDarkPalette(palette) {
    const hex = String(palette?.bg || '#ffffff').replace('#', '');
    if (hex.length !== 6) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 110;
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
   RENDER POSTER SLIDE 1 (1080 x 1350) — MINIMALIS ORISINAL CENDEKIA AKSARA
   Tenang & lapang: logo kiri atas, teks langsung di kanvas (tanpa kotak),
   cover utama kanan, cover #2 miring kiri bawah tanpa bingkai putih, footer web saja
   ============================================================ */
export function drawPosterSlide1(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const authorDisplay = formatAuthorDisplay(cfg.penulis || 'Nama Penulis');

    // 1. Latar bersih penuh
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // 2. Satu aksen geometris melengkung lembut di kiri-atas (tanpa ramai)
    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(760, 0);
    ctx.quadraticCurveTo(460, 210, 0, 560);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Header minimalis (logo kecil + Penerbit Cendekia Aksara)
    drawMinimalPosterHeader(ctx, p, assets.logoImg);

    // 4. Slot Cover #2 — Pojok kiri bawah, miring +9°, TANPA outline/bingkai putih
    ctx.save();
    ctx.translate(212, 1225);
    ctx.rotate(9 * Math.PI / 180);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 12;
    if (assets.coverImg) {
        drawImageCoverFit(ctx, assets.coverImg, -255, -197, 510, 395, 0.08);
    } else {
        drawBookPlaceholder(ctx, -255, -197, 510, 395, cfg.judul || 'Judul Buku', authorDisplay);
    }
    ctx.restore();

    // 5. Slot Cover #1 — Cover utama kanan (efek buku fisik + spine crease)
    const coverX = 542, coverY = 214, coverW = 452, coverH = 668;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.26)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetX = -10;
    ctx.shadowOffsetY = 18;
    if (assets.coverImg) {
        drawImageCoverFit(ctx, assets.coverImg, coverX, coverY, coverW, coverH, 0.5);
    } else {
        drawBookPlaceholder(ctx, coverX, coverY, coverW, coverH, cfg.judul || 'Upload Cover', authorDisplay);
    }
    ctx.shadowColor = 'transparent';
    drawBookSpineCrease(ctx, coverX, coverY, coverW, coverH);
    ctx.restore();

    const bmOn = Boolean(cfg.addons?.bookmark?.enabled);
    const gcOn = Boolean(cfg.addons?.ganci?.enabled);
    const exOn = Boolean(cfg.addons?.extra?.enabled);

    // 6. Add-on Bookmark (miring -12° di tepi kiri-bawah cover utama)
    if (bmOn) {
        ctx.save();
        ctx.translate(536, 776);
        ctx.rotate(-12 * Math.PI / 180);
        const bw = 126, bh = 405;
        ctx.shadowColor = 'rgba(15, 23, 42, 0.26)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetX = 6;
        ctx.shadowOffsetY = 12;
        const bmImg = assets.bookmarkImg || assets.coverImg;
        if (bmImg) {
            drawImageCoverFit(ctx, bmImg, -bw / 2, -bh / 2, bw, bh, 0.35);
        } else {
            ctx.fillStyle = p.ribbonBg;
            ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
        }
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillRect(-20, bh / 2 - 42, 40, 30);
        ctx.fillStyle = p.ribbonBg;
        ctx.font = '800 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CA', 0, bh / 2 - 27);
        ctx.restore();
    }

    // 7. Add-on Ganci / Keychain
    if (gcOn) {
        const gImg = assets.ganciImg || assets.coverImg;
        if (bmOn) {
            drawKeychainMockup(ctx, 785, 1058, 86, gImg, assets.logoImg);
        } else {
            drawKeychainMockup(ctx, 558, 978, 90, gImg, assets.logoImg);
        }
    }

    // 8. Add-on Extra (stiker / postcard / bonus custom)
    if (exOn) {
        const exX = bmOn && gcOn ? 622 : 932;
        const exY = bmOn && gcOn ? 1065 : 1075;
        const exW = 130, exH = 152;
        ctx.save();
        ctx.translate(exX, exY);
        ctx.rotate(6 * Math.PI / 180);
        ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = '#ffffff';
        roundedRectPath(ctx, -exW / 2, -exH / 2, exW, exH, 12);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.save();
        roundedRectPath(ctx, -exW / 2 + 6, -exH / 2 + 6, exW - 12, exH - 32, 8);
        ctx.clip();
        const exImg = assets.extraImg || assets.coverImg;
        if (exImg) {
            drawImageCoverFit(ctx, exImg, -exW / 2 + 6, -exH / 2 + 6, exW - 12, exH - 32, 0.5);
        } else {
            ctx.fillStyle = p.accent2;
            ctx.fillRect(-exW / 2, -exH / 2, exW, exH);
        }
        ctx.restore();
        ctx.fillStyle = '#1e293b';
        ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(cfg.addons?.extra?.label || 'Bonus').slice(0, 14), 0, exH / 2 - 13);
        ctx.restore();
    }

    // 9. Blok Teks Kiri: Panel Glassmorphism ("glaze / gelas") untuk Tagline & Penulis
    const textX = 68;
    const textMaxW = bmOn ? 390 : 434;
    const dark = isDarkPalette(p);
    const poOn = Boolean(cfg.preorder?.enabled);
    const poPrice = Math.max(0, Math.round(Number(cfg.preorder?.price) || 0));
    const poRange = formatPreorderDateRange(cfg.preorder?.start, cfg.preorder?.end);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Hitung ukuran nama penulis terlebih dahulu agar tinggi panel glass pas
    const authorPadX = 24;
    const authorInnerW = textMaxW - authorPadX * 2;
    let authorFont = 36;
    ctx.font = `800 ${authorFont}px "Plus Jakarta Sans", sans-serif`;
    let authorLines = wrapTextLines(ctx, authorDisplay, authorInnerW);
    if (authorLines.length > 1) {
        authorFont = 30;
        ctx.font = `800 ${authorFont}px "Plus Jakarta Sans", sans-serif`;
        authorLines = wrapTextLines(ctx, authorDisplay, authorInnerW).slice(0, 2);
    }
    const glassY = 266;
    const glassH = 74 + authorLines.length * (authorFont + 6);

    // Glassmorphism frosted panel (glaze effect)
    ctx.save();
    ctx.shadowColor = dark ? 'rgba(0,0,0,0.28)' : 'rgba(15, 23, 42, 0.10)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    roundedRectPath(ctx, textX, glassY, textMaxW, glassH, 22);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.52)';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Lapisan kilap gelas lembut diagonal
    const sheen = ctx.createLinearGradient(textX, glassY, textX + textMaxW, glassY + glassH);
    sheen.addColorStop(0, dark ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.62)');
    sheen.addColorStop(0.55, dark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.18)');
    sheen.addColorStop(1, dark ? 'rgba(255,255,255,0.01)' : 'rgba(255,255,255,0.04)');
    roundedRectPath(ctx, textX, glassY, textMaxW, glassH, 22);
    ctx.fillStyle = sheen;
    ctx.fill();

    // Rim cahaya tepi kaca
    ctx.lineWidth = 2;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.88)';
    ctx.stroke();

    // Tagline di dalam panel glass
    ctx.fillStyle = p.ribbonBg;
    ctx.font = '800 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(String(cfg.tagline || 'karya terbaru').toUpperCase(), textX + authorPadX, glassY + 34, authorInnerW);

    // Nama Penulis di dalam panel glass
    ctx.fillStyle = p.ink;
    ctx.font = `800 ${authorFont}px "Plus Jakarta Sans", sans-serif`;
    authorLines.forEach((ln, idx) => {
        ctx.fillText(idx === 1 ? truncateLineToWidth(ctx, ln, authorInnerW) : ln, textX + authorPadX, glassY + 74 + idx * (authorFont + 6));
    });
    ctx.restore();

    let curY = glassY + glassH + 26;

    // Badge PRE-ORDER (muncul hanya jika add-on Pre-Order aktif)
    if (poOn) {
        ctx.save();
        const poText = poRange ? `PRE-ORDER  •  ${poRange}` : 'PRE-ORDER';
        ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
        const poW = Math.min(textMaxW, ctx.measureText(poText).width + 32);
        ctx.fillStyle = p.ribbonBg;
        roundedRectPath(ctx, textX, curY, poW, 38, 19);
        ctx.fill();
        ctx.fillStyle = p.ribbonText || '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(truncateLineToWidth(ctx, poText, poW - 18), textX + poW / 2, curY + 19);
        ctx.restore();
        curY += 62;
    } else {
        curY += 16;
    }

    // Genre pill jelas (terpisah dari halaman & cover — tanpa ukuran cm)
    ctx.save();
    const genreLabel = String(cfg.jenis || 'Novel').trim();
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    const gPillW = Math.min(textMaxW, ctx.measureText(genreLabel).width + 30);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.14)' : p.accent1;
    roundedRectPath(ctx, textX, curY, gPillW, 42, 12);
    ctx.fill();
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateLineToWidth(ctx, genreLabel, gPillW - 24), textX + 15, curY + 21);
    ctx.restore();
    curY += 68;

    // Metadata ringkas: halaman & jenis cover saja (tanpa ukuran)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = p.muted;
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${cfg.halaman || '148'} halaman  •  ${cfg.jenisCover || 'Softcover'}`, textX, curY, textMaxW);
    curY += 62;

    // Harga Proporsional ("Plus Jakarta Sans" 800) + Coretan Diskon Pre-Order
    const normalNum = Math.max(0, Math.round(Number(cfg.harga) || 0));
    const normalStr = 'Rp' + normalNum.toLocaleString('id-ID');
    let priceBottomY = curY;

    if (poOn && poPrice > 0) {
        // Harga normal tercoret
        ctx.save();
        ctx.font = '600 30px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = p.muted;
        ctx.fillText(normalStr, textX, curY);
        const nw = ctx.measureText(normalStr).width;
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(textX - 2, curY - 9);
        ctx.lineTo(textX + nw + 4, curY - 12);
        ctx.stroke();
        ctx.restore();

        // Harga Pre-Order besar & tegas
        const poStr = 'Rp' + poPrice.toLocaleString('id-ID');
        let poFont = 64;
        ctx.font = `800 ${poFont}px "Plus Jakarta Sans", sans-serif`;
        while (ctx.measureText(poStr).width > textMaxW && poFont > 40) {
            poFont -= 4;
            ctx.font = `800 ${poFont}px "Plus Jakarta Sans", sans-serif`;
        }
        ctx.fillStyle = p.ink;
        ctx.fillText(poStr, textX, curY + poFont + 2);
        priceBottomY = curY + poFont + 38;
    } else {
        let pFont = 64;
        ctx.font = `800 ${pFont}px "Plus Jakarta Sans", sans-serif`;
        while (ctx.measureText(normalStr).width > textMaxW && pFont > 40) {
            pFont -= 4;
            ctx.font = `800 ${pFont}px "Plus Jakarta Sans", sans-serif`;
        }
        ctx.fillStyle = p.ink;
        ctx.fillText(normalStr, textX, curY + 26);
        priceBottomY = curY + 62;
    }

    // Bonus line hanya muncul jika add-on aktif atau bonusText diisi
    let bonusLine = String(cfg.bonusText || '').trim();
    if (!bonusLine) {
        const list = [];
        if (bmOn) list.push(String(cfg.addons.bookmark.label || 'bookmark').toLowerCase());
        if (gcOn) list.push(String(cfg.addons.ganci.label || 'ganci').toLowerCase());
        if (exOn) list.push(String(cfg.addons.extra.label || 'bonus').toLowerCase());
        if (list.length) bonusLine = '+ Free ' + list.join(' & ');
    }
    if (bonusLine) {
        ctx.fillStyle = p.ribbonBg;
        ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLineToWidth(ctx, bonusLine, textMaxW), textX, priceBottomY);
    }

    // 10. Footer minimalis: website saja (pojok kanan bawah, bersih dari cover kiri bawah)
    drawMinimalPosterFooter(ctx, p, 'right');
}

/* ============================================================
   RENDER POSTER SLIDE 2 (1080 x 1350) — MINIMALIS ORISINAL CENDEKIA AKSARA
   Cover #3 kanan tanpa bingkai, blurb 1 paragraf utuh per kalimat di kiri,
   footer website saja
   ============================================================ */
export function drawPosterSlide2(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const authorDisplay = formatAuthorDisplay(cfg.penulis || 'Nama Penulis');

    // 1. Latar bersih penuh
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // 2. Aksen lengkung lembut kanan atas & kiri bawah (minimalis)
    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(1080, 0);
    ctx.lineTo(420, 0);
    ctx.quadraticCurveTo(680, 230, 1080, 480);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.accent2;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(0, 1350);
    ctx.lineTo(540, 1350);
    ctx.quadraticCurveTo(260, 1180, 0, 960);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Header minimalis (logo kecil + Penerbit Cendekia Aksara)
    drawMinimalPosterHeader(ctx, p, assets.logoImg);

    // 4. Slot Cover #3 — Kanan tengah, TANPA bingkai putih
    const cx = 646, cy = 380, cw = 362, ch = 536;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
    ctx.shadowBlur = 38;
    ctx.shadowOffsetX = -10;
    ctx.shadowOffsetY = 16;
    if (assets.coverImg) {
        drawImageCoverFit(ctx, assets.coverImg, cx, cy, cw, ch, 0.5);
    } else {
        drawBookPlaceholder(ctx, cx, cy, cw, ch, cfg.judul || 'Cover Buku', authorDisplay);
    }
    ctx.shadowColor = 'transparent';
    drawBookSpineCrease(ctx, cx, cy, cw, ch);
    ctx.restore();

    // 5. Blurb / Tentang Buku — Kiri tengah, MAKSIMAL 1 PARAGRAF utuh per kalimat
    const rawBlurb = cfg.blurb || cfg.sinopsis || 'Sebuah perjalanan kata yang menghadirkan refleksi mendalam tentang harapan, persahabatan, dan keberanian melangkah. Diterbitkan secara eksklusif oleh Penerbit Cendekia Aksara untuk menemani setiap ruang baca Anda.';
    const blurbInfo = formatBlurbSingleParagraph(rawBlurb, { maxSentences: 7, maxWords: 80 });
    const blurbText = blurbInfo.text;

    const textX = 76;
    const maxW = 508;
    const maxH = 560;
    let fontSize = 33;
    let lines = [];
    let lineHeight = 48;
    while (fontSize >= 20) {
        ctx.font = `500 ${fontSize}px "Lora", "Playfair Display", Georgia, serif`;
        lineHeight = Math.round(fontSize * 1.48);
        lines = wrapTextLines(ctx, blurbText, maxW);
        if (lines.length * lineHeight <= maxH) break;
        fontSize -= 2;
    }

    const totalH = lines.length * lineHeight;
    const startY = 648 - totalH / 2 + fontSize * 0.72;

    // Garis aksen pendek di atas paragraf
    ctx.fillStyle = p.ribbonBg;
    ctx.fillRect(textX, startY - fontSize - 26, 54, 4);

    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `500 ${fontSize}px "Lora", "Playfair Display", Georgia, serif`;
    lines.forEach((ln, idx) => {
        ctx.fillText(ln, textX, startY + idx * lineHeight);
    });

    // Atribusi tenang di bawah blurb
    const attrY = startY + lines.length * lineHeight + 28;
    ctx.fillStyle = p.muted;
    ctx.font = 'italic 500 20px "Lora", Georgia, serif';
    ctx.fillText(truncateLineToWidth(ctx, `— ${cfg.judul || 'Judul Buku'} (${authorDisplay})`, maxW), textX, attrY);

    // 5b. Blok QR Formulir Pemesanan Otomatis di bawah Cover #3 (muncul jika sudah dipublikasikan)
    if (assets.orderQrImg) {
        const dark2 = isDarkPalette(p);
        const qx = 646, qy = 946, qw = 362, qh = 148;
        ctx.save();
        ctx.shadowColor = dark2 ? 'rgba(0,0,0,0.28)' : 'rgba(15, 23, 42, 0.10)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        roundedRectPath(ctx, qx, qy, qw, qh, 18);
        ctx.fillStyle = dark2 ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.72)';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 2;
        ctx.strokeStyle = dark2 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.92)';
        ctx.stroke();

        // Area putih QR Code agar selalu mudah dipindai
        ctx.fillStyle = '#ffffff';
        roundedRectPath(ctx, qx + 14, qy + 14, 120, 120, 10);
        ctx.fill();
        ctx.drawImage(assets.orderQrImg, qx + 18, qy + 18, 112, 112);

        const tx = qx + 150;
        const tMax = qw - 166;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = p.ribbonBg;
        ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(cfg.preorder?.enabled ? 'PRE-ORDER SEKARANG' : 'PESAN SEKARANG', tx, qy + 48, tMax);

        ctx.fillStyle = p.muted;
        ctx.font = '500 13.5px "Plus Jakarta Sans", sans-serif';
        wrapTextLines(ctx, 'Pindai QR untuk mengisi formulir pemesanan resmi', tMax).slice(0, 2).forEach((ln, i) => {
            ctx.fillText(ln, tx, qy + 72 + i * 18);
        });

        const shortSlug = String(cfg.orderFormSlug || '').trim();
        ctx.fillStyle = p.ink;
        ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLineToWidth(ctx, shortSlug ? `edu-cendekia.my.id/f/${shortSlug}` : 'www.edu-cendekia.my.id', tMax), tx, qy + 122);
        ctx.restore();
    }

    // 6. Footer minimalis: website saja (pojok kiri bawah)
    drawMinimalPosterFooter(ctx, p, 'left');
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

    // 2. Bingkai ornamen ganda guilloché geometris + roset sudut
    ctx.save();
    ctx.strokeStyle = '#0f2440';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, 1192, 1706);
    ctx.strokeStyle = '#b4924c';
    ctx.lineWidth = 3;
    ctx.strokeRect(32, 32, 1176, 1690);
    ctx.lineWidth = 2;
    ctx.strokeRect(76, 76, 1088, 1602);

    ctx.strokeStyle = 'rgba(155, 118, 52, 0.55)';
    ctx.lineWidth = 1.6;
    const step = 28;
    for (let x = 44; x < 1196; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 54);
        ctx.lineTo(x + step / 2, 39);
        ctx.lineTo(x + step, 54);
        ctx.lineTo(x + step / 2, 69);
        ctx.closePath();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x, 1700);
        ctx.lineTo(x + step / 2, 1685);
        ctx.lineTo(x + step, 1700);
        ctx.lineTo(x + step / 2, 1715);
        ctx.closePath();
        ctx.stroke();
    }
    for (let y = 76; y < 1678; y += step) {
        ctx.beginPath();
        ctx.moveTo(54, y);
        ctx.lineTo(39, y + step / 2);
        ctx.lineTo(54, y + step);
        ctx.lineTo(69, y + step / 2);
        ctx.closePath();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(1186, y);
        ctx.lineTo(1171, y + step / 2);
        ctx.lineTo(1186, y + step);
        ctx.lineTo(1201, y + step / 2);
        ctx.closePath();
        ctx.stroke();
    }

    // Roset sudut ganda formal (4 sudut)
    const corners = [[76, 76], [1164, 76], [76, 1678], [1164, 1678]];
    corners.forEach(([cx, cy]) => {
        ctx.fillStyle = '#0f2440';
        ctx.fillRect(cx - 10, cy - 10, 20, 20);
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 14, cy - 14, 28, 28);
        ctx.fillStyle = '#d4af37';
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fill();
    });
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

    // Garis ganda formal penuh dari ujung ke ujung (x: 96..1144)
    ctx.strokeStyle = '#0f2440';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(96, 398);
    ctx.lineTo(1144, 398);
    ctx.stroke();
    ctx.strokeStyle = '#b4924c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, 405);
    ctx.lineTo(1144, 405);
    ctx.stroke();

    // Paragraf pengantar
    ctx.fillStyle = '#1f2937';
    ctx.font = '500 19.5px "Lora", Georgia, serif';
    const intro = isBuku
        ? 'Sebagai bukti pengesahan dan pencatatan karya sastra maupun literasi yang diterbitkan secara resmi melalui Penerbit Cendekia Aksara, dengan ini menerangkan bahwa:'
        : 'Sebagai bentuk pengakuan resmi atas dedikasi, kontribusi, dan penerbitan karya tulis bersama Penerbit Cendekia Aksara, dengan ini menerangkan bahwa:';
    const introLines = wrapTextLines(ctx, intro, 1020).slice(0, 2);
    introLines.forEach((ln, i) => ctx.fillText(ln, 620, 442 + i * 28));

    // 7. Tabel Metadata Terstruktur (garis penuh ujung ke ujung + anti-tumpuk QR)
    const tableLeft = 96;
    const tableRight = 1144;
    const tableW = tableRight - tableLeft;
    const labelX = 114;
    const colonX = 456;
    const valX = 478;
    const valMaxW = tableRight - valX - 16;
    const hasMouOrLisensi = Boolean(cfg.nomorMou || cfg.nomorLisensi);
    const authorDisplay = formatAuthorDisplay(cfg.penulis);

    // Budget vertikal ketat agar baris terakhir + kalimat penutup selalu berhenti <= 1225 (jauh di atas QR y=1280)
    const rowPad = hasMouOrLisensi ? 9 : 11;
    const lineH = 24;
    let curY = 508;

    const drawRow = (label, value, bold = false) => {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.font = '500 18px "Lora", Georgia, serif';
        ctx.fillStyle = '#1f2937';
        const lblLines = wrapTextLines(ctx, label, colonX - labelX - 14).slice(0, 2);
        ctx.fillText(':', colonX, curY);
        lblLines.forEach((l, i) => ctx.fillText(l, labelX, curY + i * lineH));

        ctx.font = `${bold ? '700' : '500'} 18px "Lora", Georgia, serif`;
        ctx.fillStyle = '#0f172a';
        let vLines = wrapTextLines(ctx, String(value || '-'), valMaxW);
        if (vLines.length > 2) {
            vLines = [vLines[0], truncateLineToWidth(ctx, vLines.slice(1).join(' '), valMaxW)];
        }
        vLines.forEach((v, i) => ctx.fillText(v, valX, curY + i * lineH));

        const blockBottom = curY + (Math.max(lblLines.length, vLines.length) - 1) * lineH + 9;
        ctx.strokeStyle = 'rgba(180, 146, 76, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tableLeft, blockBottom);
        ctx.lineTo(tableRight, blockBottom);
        ctx.stroke();

        curY = blockBottom + lineH + rowPad - 8;
    };

    const drawSectionHead = (text) => {
        const barTop = curY - 19;
        ctx.fillStyle = 'rgba(15, 36, 64, 0.065)';
        ctx.fillRect(tableLeft, barTop, tableW, 30);
        ctx.strokeStyle = '#b4924c';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(tableLeft, barTop + 30);
        ctx.lineTo(tableRight, barTop + 30);
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.font = '700 17.5px "Cinzel", "Lora", Georgia, serif';
        ctx.fillStyle = '#0f2440';
        ctx.fillText(text, labelX, barTop + 21);
        curY = barTop + 56;
    };

    drawRow('Nomor & Tanggal', `${cfg.nomorSertifikat || 'CA-CERT/2026/001'}, ${formatIndoDate(cfg.tanggalSertifikat)}`, true);

    drawSectionHead('I.  IDENTITAS PENULIS / PENCIPTA');
    drawRow('Nama', authorDisplay, true);
    drawRow('Alamat', cfg.alamatPenulis || 'Indonesia');
    drawRow('Kewarganegaraan', cfg.kewarganegaraan || 'Indonesia');

    drawSectionHead('II.  IDENTITAS PENERBIT');
    drawRow('Nama Lembaga', cfg.publisherName || DEFAULT_PUBLISHER_NAME, true);
    drawRow('Alamat', cfg.publisherAddress || DEFAULT_PUBLISHER_ADDR);
    drawRow('Status Penerbit', 'Penerbit Resmi Terdaftar (PT Cendekia Aksara Edukasi)');

    drawSectionHead('III.  KETERANGAN KARYA TERBITAN');
    drawRow('Jenis Karya', cfg.jenis || 'Novel / Karya Sastra', true);
    drawRow('Judul Karya / Buku', cfg.judul || '-', true);
    drawRow('Spesifikasi Terbitan', `${cfg.halaman || '-'} halaman | ${cfg.ukuran || '14x20 cm'} | ${cfg.jenisCover || 'Softcover'}`);
    drawRow('Tanggal & Kota Terbit', `${cfg.bulanTerbit || formatIndoMonthYear(cfg.tanggalTerbit)}, ${cfg.tempatTerbit || 'Temanggung'}`);
    drawRow('Nomor QRCBN / ISBN', [cfg.qrcbn ? `QRCBN: ${cfg.qrcbn}` : '', cfg.isbn ? `ISBN: ${cfg.isbn}` : ''].filter(Boolean).join('  •  ') || 'Dalam proses penerbitan');
    if (hasMouOrLisensi) {
        drawRow('Ref. MOU / Lisensi', [cfg.nomorMou, cfg.nomorLisensi].filter(Boolean).join('  •  '));
    }
    drawRow('Status Legalitas', cfg.statusLegalitas || 'Sah, Terarsip & Dilegalisir Dewan Redaksi', true);

    // 8. Pernyataan pengesahan bawah (dipastikan selalu <= 1225 sebelum QR y=1280)
    const closingY = Math.min(Math.max(curY + 8, 1148), 1185);
    ctx.textAlign = 'left';
    ctx.font = '500 17.5px "Lora", Georgia, serif';
    ctx.fillStyle = '#1f2937';
    const closing = 'Dokumen ini diterbitkan secara sah berdasarkan arsip resmi Penerbit Cendekia Aksara dan dapat diverifikasi keasliannya kapan saja dengan memindai kode QR di bawah ini.';
    wrapTextLines(ctx, closing, tableW).slice(0, 2).forEach((ln, i) => ctx.fillText(ln, tableLeft, closingY + i * 25));

    // Garis pemisah tipis penuh sebelum blok QR & TTD
    ctx.strokeStyle = 'rgba(180, 146, 76, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tableLeft, 1252);
    ctx.lineTo(tableRight, 1252);
    ctx.stroke();

    // 9. Blok QR Verifikasi Kiri
    const qrY = 1280;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#b4924c';
    ctx.lineWidth = 3;
    ctx.fillRect(114, qrY, 186, 186);
    ctx.strokeRect(114, qrY, 186, 186);
    if (assets.qrImg) {
        ctx.drawImage(assets.qrImg, 122, qrY + 8, 170, 170);
    } else {
        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'center';
        ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('QR VERIFIKASI', 207, qrY + 95);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Pindai QR untuk cek arsip', 207, qrY + 206);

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

    // 11. Footer Legalitas CASE (garis penuh ujung ke ujung)
    ctx.strokeStyle = '#0f2440';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 1554);
    ctx.lineTo(1144, 1554);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180, 146, 76, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(96, 1560);
    ctx.lineTo(1144, 1560);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#003366';
    roundedRectPath(ctx, 96, 1580, 206, 56, 8);
    ctx.fill();
    ctx.fillStyle = '#d4af37';
    ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CASE VERIFIED', 118, 1605);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Cendekia Aksara Sign Elektronik', 118, 1623);

    ctx.fillStyle = '#475569';
    ctx.font = '500 12.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Catatan Keabsahan:', 324, 1590);
    ctx.fillText('1. Sertifikat ini diterbitkan secara resmi oleh PT Cendekia Aksara Edukasi dan tercatat di sistem arsip digital.', 324, 1610);
    ctx.fillText('2. Keaslian dokumen dapat dibuktikan dengan memindai QR Code menuju https://www.edu-cendekia.my.id/verifikasi-naskah.', 324, 1629);
    ctx.fillText('3. Segala bentuk pemalsuan nomor sertifikat atau perubahan data tanpa izin Dewan Redaksi dinyatakan tidak sah.', 324, 1648);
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

    // Bingkai ganda ornamen emas/aksen + braket sudut filigree
    ctx.save();
    ctx.strokeStyle = '#c59d2f';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(28, 28, 1544, 1075);
    ctx.strokeStyle = p.ribbonBg;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, 1516, 1047);
    ctx.globalAlpha = 1;

    // Ornamen braket siku & berlian 4 sudut
    const drawCornerFiligree = (x, y, sx, sy) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(sx, sy);
        ctx.strokeStyle = '#c59d2f';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 68);
        ctx.lineTo(0, 0);
        ctx.lineTo(68, 0);
        ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(10, 46);
        ctx.lineTo(10, 10);
        ctx.lineTo(46, 10);
        ctx.stroke();
        ctx.fillStyle = '#c59d2f';
        ctx.beginPath();
        ctx.moveTo(18, 18);
        ctx.lineTo(25, 11);
        ctx.lineTo(32, 18);
        ctx.lineTo(25, 25);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    };
    drawCornerFiligree(54, 54, 1, 1);
    drawCornerFiligree(1546, 54, -1, 1);
    drawCornerFiligree(54, 1077, 1, -1);
    drawCornerFiligree(1546, 1077, -1, -1);
    ctx.restore();

    // Segel Emas Legalisir Medali (kanan atas)
    ctx.save();
    ctx.translate(1456, 148);
    // Pita kembar di bawah medali
    ctx.fillStyle = '#9e7c20';
    ctx.beginPath();
    ctx.moveTo(-28, 36);
    ctx.lineTo(-42, 106);
    ctx.lineTo(-22, 92);
    ctx.lineTo(-6, 106);
    ctx.lineTo(-4, 36);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(4, 36);
    ctx.lineTo(6, 106);
    ctx.lineTo(22, 92);
    ctx.lineTo(42, 106);
    ctx.lineTo(28, 36);
    ctx.closePath();
    ctx.fill();
    // Pinggiran bergerigi (scalloped gold foil)
    const spikes = 22;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? 58 : 50;
        const ang = (i * Math.PI) / spikes;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const foil = ctx.createLinearGradient(-56, -56, 56, 56);
    foil.addColorStop(0, '#f3da7b');
    foil.addColorStop(0.5, '#c8a02e');
    foil.addColorStop(1, '#9c781a');
    ctx.fillStyle = foil;
    ctx.fill();
    ctx.strokeStyle = '#7d5f12';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Lingkaran dalam segel
    ctx.fillStyle = '#0f2440';
    ctx.beginPath();
    ctx.arc(0, 0, 41, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f3da7b';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#f3da7b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TERLEGALISIR', 0, -10);
    ctx.font = '900 13px "Cinzel", Georgia, serif';
    ctx.fillText('CASE', 0, 5);
    ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('RESMI • CA', 0, 20);
    ctx.restore();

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

    // QR verifikasi berbingkai emas di bawah pill
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c59d2f';
    ctx.lineWidth = 2.5;
    ctx.fillRect(cx + 114, cy + ch + 100, 138, 138);
    ctx.strokeRect(cx + 114, cy + ch + 100, 138, 138);
    if (assets.qrImg) {
        ctx.drawImage(assets.qrImg, cx + 122, cy + ch + 108, 122, 122);
    }
    ctx.fillStyle = p.ink;
    ctx.font = '800 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TERLEGALISIR DIGITAL • CASE', cx + 183, cy + ch + 256);
    ctx.fillStyle = p.muted;
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cfg.nomorSertifikat || 'Verifikasi Resmi CASE', cx + 183, cy + ch + 276);

    // Kolom kanan: Tipografi Sertifikat Estetik
    const rightCenterX = 1045;

    // Roset radial halus di belakang logo atas
    ctx.save();
    ctx.translate(rightCenterX, 132);
    ctx.strokeStyle = '#c59d2f';
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1.6;
    for (let r = 52; r <= 72; r += 10) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
    }
    for (let a = 0; a < 12; a++) {
        ctx.save();
        ctx.rotate((a * Math.PI) / 6);
        ctx.beginPath();
        ctx.moveTo(0, -48);
        ctx.lineTo(0, -82);
        ctx.stroke();
        ctx.restore();
    }
    ctx.restore();

    // Header Logo + Badge
    ctx.save();
    if (assets.logoImg) {
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#c59d2f';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rightCenterX, 132, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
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

    // Nama Utama (Penulis >2 diringkas dkk., atau Judul Buku sesuai kategori)
    const authorDisplayNF = formatAuthorDisplay(cfg.penulis);
    const primaryDisplay = isBuku ? (cfg.judul || 'Judul Buku') : authorDisplayNF;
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
            ? `Karya tulis oleh ${authorDisplayNF} yang telah resmi dikurasi dan diterbitkan oleh ${DEFAULT_PUBLISHER_BRAND} pada ${cfg.bulanTerbit || formatIndoMonthYear(cfg.tanggalTerbit)}.`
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

    // Tanda tangan + stempel bulat redaksi tipis
    const sy = 842;
    ctx.fillStyle = p.muted;
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${cfg.tempatTerbit || 'Temanggung'}, ${formatIndoDate(cfg.tanggalSertifikat)}`, rightCenterX, sy);

    ctx.save();
    ctx.translate(rightCenterX - 108, sy + 64);
    ctx.rotate(-12 * Math.PI / 180);
    ctx.strokeStyle = 'rgba(0, 51, 102, 0.24)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 41, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0, 51, 102, 0.28)';
    ctx.font = '800 8.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CENDEKIA AKSARA', 0, -9);
    ctx.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TERVERIFIKASI', 0, 6);
    ctx.font = '600 7.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CASE • REDAKSI', 0, 20);
    ctx.restore();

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

function formatPreorderDateRange(startStr, endStr) {
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const fmt = (s) => {
        if (!s) return '';
        const d = new Date(s + 'T00:00:00');
        if (Number.isNaN(d.getTime())) return s;
        return `${d.getDate()} ${shortMonths[d.getMonth()]} ${d.getFullYear()}`;
    };
    const a = fmt(startStr);
    const b = fmt(endStr);
    if (a && b) return `${a} – ${b}`;
    return a || b || '';
}

export async function loadLegalArchivesForSync() {
    const [mouSnap, lisSnap] = await Promise.all([
        getDocs(collection(db, 'arsip_mou_naskah')).catch(() => null),
        getDocs(collection(db, 'arsip_lisensi')).catch(() => null)
    ]);
    const mouList = mouSnap
        ? mouSnap.docs.map(d => {
            const x = d.data() || {};
            return {
                id: d.id,
                nomor: x.nomor_surat || '',
                judul: x.judul_naskah || '',
                penulis: x.penulis_nama || '',
                tanggal: x.tanggal || '',
                ts: toMillis(x.created_at)
            };
        }).sort((a, b) => b.ts - a.ts)
        : [];
    const lisensiList = lisSnap
        ? lisSnap.docs.map(d => {
            const x = d.data() || {};
            return {
                id: d.id,
                nomor: x.nomor || '',
                judul: x.judul_karya || '',
                penulis: x.penulis || '',
                tanggal: '',
                ts: toMillis(x.tanggalGenerate)
            };
        }).sort((a, b) => b.ts - a.ts)
        : [];
    return { mouList, lisensiList };
}

export function triggerDataUrlDownload(dataUrl, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
}
