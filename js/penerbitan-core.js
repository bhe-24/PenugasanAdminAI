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
    certificates: 'publishing_certificates',
    generalPosters: 'publishing_general_posters',
    posterSchedules: 'publishing_poster_schedules'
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

export function extractFirstAuthor(rawAuthors) {
    const raw = String(rawAuthors ?? '').trim();
    if (!raw) return 'Penulis';
    const cleaned = raw.replace(/\bdkk\.?\s*$/i, '').trim();
    const parts = cleaned
        .split(/[,;&/\n]+|\s+dan\s+/i)
        .map(s => s.trim())
        .filter(s => s && !/^dkk\.?$/i.test(s));
    return parts[0] || 'Penulis';
}

export function sanitizeFilePart(str, fallback = 'Tanpa Nama', maxLen = 56) {
    const cleaned = String(str ?? '')
        .normalize('NFKC')
        .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
        .replace(/[_\s]+/g, ' ')
        .trim()
        .replace(/^\.+|\.+$/g, '')
        .trim();
    if (!cleaned) return fallback;
    return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
}

export function buildPublishingFilename({ prefix, title, authors, suffix = '', ext = 'png' } = {}) {
    const pfx = sanitizeFilePart(prefix || 'FILE', 'FILE', 36).replace(/\s+/g, '_').toUpperCase();
    const judul = sanitizeFilePart(title, 'Tanpa Judul', 56);
    const penulis1 = sanitizeFilePart(extractFirstAuthor(authors), 'Penulis', 40);
    const sfx = suffix ? sanitizeFilePart(suffix, '', 30).replace(/\s+/g, '_') : '';
    const parts = [pfx, judul, penulis1];
    if (sfx) parts.push(sfx);
    return `${parts.join('_')}.${String(ext || 'png').replace(/^\.+/, '')}`;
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
        const renderSize = Math.max(1024, Math.round(Number(size) || 0));
        const holder = document.createElement('div');
        holder.style.position = 'fixed';
        holder.style.left = '-9999px';
        holder.style.top = '-9999px';
        document.body.appendChild(holder);
        try {
            new window.QRCode(holder, {
                text: String(text || 'https://www.edu-cendekia.my.id'),
                width: renderSize,
                height: renderSize,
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
    const stage = String(book.posterStage || 'produksi').toLowerCase();
    const heading = stage === 'praproduksi'
        ? '✨ SEGERA TERBIT — PT CENDEKIA AKSARA EDUKASI ✨'
        : stage === 'pascaproduksi'
            ? '📖 INTIP ISI BUKU — PT CENDEKIA AKSARA EDUKASI ✨'
            : (poOn
                ? '✨ PRE-ORDER BUKU BARU — PT CENDEKIA AKSARA EDUKASI ✨'
                : '✨ TELAH TERBIT — PT CENDEKIA AKSARA EDUKASI ✨');

    if (stage === 'praproduksi') {
        return `${heading}

📖 ${title}
✍️ Karya: ${authorLine}
🏷️ Kategori: ${genre}

📝 Cuplikan Sinopsis:
"${blurb || 'Sebuah karya terbaru yang segera hadir dari PT Cendekia Aksara Edukasi.'}"

🔔 Nantikan tanggal terbit resmi & informasi pemesanannya segera!
• Instagram / Katalog : https://www.edu-cendekia.my.id
• WhatsApp Redaksi : ${wa}

${tags}`;
    }

    if (stage === 'pascaproduksi') {
        return `${heading}

📖 ${title}
✍️ Karya: ${authorLine}

👀 Intip tampilan isi halaman dalam buku "${title}" yang telah diracik secara rapi oleh tim redaksi PT Cendekia Aksara Edukasi!

📌 Spesifikasi & Harga:
• Kategori : ${genre}
• Spesifikasi : ${pages} hlm | ${size} | ${coverType} (${contentType})${codeLine}
${priceBlock}${bonusLine}

🛒 Dapatkan buku ini sekarang:${orderFormLine}
• WhatsApp Redaksi : ${wa}
• Katalog & Verifikasi : https://www.edu-cendekia.my.id
• Kanal Marketplace : ${marketLine}

${tags}`;
    }

    return `${heading}

📖 ${title}
✍️ Karya: ${authorLine}

📌 Informasi Buku:
• Kategori : ${genre}
• Terbit   : ${terbit}
• Spesifikasi : ${pages} hlm | ${size} | ${coverType} (${contentType})${codeLine}
${priceBlock}${bonusLine}

📝 Sekilas Tentang Buku:
"${blurb || 'Sebuah karya pilihan yang diterbitkan secara eksklusif oleh PT Cendekia Aksara Edukasi.'}"

🛒 Pemesanan & Informasi Resmi:${orderFormLine}
• WhatsApp Redaksi : ${wa}
• Katalog & Verifikasi : https://www.edu-cendekia.my.id
• Kanal Marketplace : ${marketLine}

${tags}`;
}

/* ============================================================
   CANVAS UTILS (COVER FIT, ROUNDED RECT, WORD WRAP)
   ============================================================ */
export function roundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

export function drawImageCoverFit(ctx, img, x, y, w, h, alignY = 0.5) {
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

export function wrapTextLines(ctx, text, maxWidth) {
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

export function truncateLineToWidth(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 3 && ctx.measureText(out + '...').width > maxWidth) {
        out = out.slice(0, -1);
    }
    return out.trimEnd() + '...';
}

/* ============================================================
   HD RENDER ENGINE (SUPER HD EXPORT + SHADOW SCALING)
   ============================================================ */
export const HD_EXPORT_TARGET_SCALE = 3;
const HD_MAX_CANVAS_PIXELS = 16000000;
const HD_MAX_CANVAS_SIDE = 8192;
export const CANVAS_BASE_SIZE = {
    poster: { w: 1080, h: 1350 },
    story: { w: 1080, h: 1920 },
    formal: { w: 1240, h: 1754 },
    nonformal: { w: 1600, h: 1131 }
};

export function getSafeExportScale(baseW, baseH, target = HD_EXPORT_TARGET_SCALE) {
    const byArea = Math.sqrt(HD_MAX_CANVAS_PIXELS / Math.max(1, baseW * baseH));
    const bySide = HD_MAX_CANVAS_SIDE / Math.max(baseW, baseH);
    return Math.max(1, Math.min(target, byArea, bySide));
}

function installShadowScaling(ctx, scale) {
    const proto = Object.getPrototypeOf(ctx);
    ['shadowBlur', 'shadowOffsetX', 'shadowOffsetY'].forEach((prop) => {
        const desc = Object.getOwnPropertyDescriptor(proto, prop);
        if (!desc || typeof desc.set !== 'function' || typeof desc.get !== 'function') return;
        Object.defineProperty(ctx, prop, {
            configurable: true,
            enumerable: true,
            get() { return desc.get.call(this) / scale; },
            set(v) { desc.set.call(this, (Number(v) || 0) * scale); }
        });
    });
}

export function setupScaledCanvas(canvas, baseW, baseH, renderScale = 1) {
    const s = Math.max(1, Number(renderScale) || 1);
    canvas.width = Math.round(baseW * s);
    canvas.height = Math.round(baseH * s);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = 'high'; } catch (_) {}
    installShadowScaling(ctx, s);
    return ctx;
}

export function renderHdCanvas(drawFn, baseW, baseH, cfg = {}, assets = {}, targetScale = HD_EXPORT_TARGET_SCALE) {
    const scale = getSafeExportScale(baseW, baseH, targetScale);
    const off = document.createElement('canvas');
    drawFn(off, { ...cfg, renderScale: scale }, assets);
    return off;
}

export function downloadCanvasHd(canvas, filename, type = 'image/png', quality = 0.98) {
    return new Promise((resolve) => {
        const finish = (url, revoke) => {
            const a = document.createElement('a');
            a.download = filename;
            a.href = url;
            document.body.appendChild(a);
            a.click();
            a.remove();
            if (revoke) setTimeout(() => URL.revokeObjectURL(url), 8000);
            resolve(true);
        };
        if (typeof canvas.toBlob === 'function') {
            canvas.toBlob((blob) => {
                if (!blob) return finish(canvas.toDataURL(type, quality), false);
                finish(URL.createObjectURL(blob), true);
            }, type, quality);
        } else {
            finish(canvas.toDataURL(type, quality), false);
        }
    });
}

/* ============================================================
   ORNAMEN RESMI SERTIFIKAT (GUILLOCHÉ, BATIK, SEGEL, MIKROTEKS)
   ============================================================ */
export function colorWithAlpha(color, alpha) {
    const c = String(color || '').trim();
    let m = c.match(/^#([0-9a-f]{3})$/i);
    if (m) {
        const [r, g, b] = m[1].split('').map(h => parseInt(h + h, 16));
        return `rgba(${r},${g},${b},${alpha})`;
    }
    m = c.match(/^#([0-9a-f]{6})$/i);
    if (m) {
        const n = parseInt(m[1], 16);
        return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
    }
    return `rgba(15,36,64,${alpha})`;
}

function fillDiamond(ctx, x, y, size, fill, stroke = null, lineWidth = 1) {
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function strokeSpiral(ctx, cx, cy, radius, startRad, turns = 1.4, dir = 1) {
    const steps = 48;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const r = radius * (1 - 0.82 * t);
        const a = startRad + dir * t * turns * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
}

export function drawGuillocheRosette(ctx, cx, cy, opts = {}) {
    const {
        radius = 100, innerRadius = 30, petals = 16, strands = 8, layers = 2,
        color = 'rgba(180,146,76,0.55)', lineWidth = 0.7
    } = opts;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    const band = (radius - innerRadius) / Math.max(1, layers);
    for (let L = 0; L < layers; L++) {
        const rMid = innerRadius + band * (L + 0.5);
        const amp = band * 0.5;
        const pet = petals + L * Math.max(2, Math.round(petals / 3));
        const steps = Math.max(360, pet * 30);
        for (let k = 0; k < strands; k++) {
            const phase = (k / strands) * Math.PI * 2;
            ctx.beginPath();
            for (let i = 0; i <= steps; i++) {
                const t = (i / steps) * Math.PI * 2;
                const r = rMid + amp * Math.sin(pet * t + phase) * (0.82 + 0.18 * Math.cos(2 * pet * t - phase));
                const x = Math.cos(t) * r;
                const y = Math.sin(t) * r;
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.stroke();
        }
    }
    ctx.restore();
}

function drawGuillocheRibbon(ctx, pathFn, opts = {}) {
    const {
        strands = 5, amp = 12, waves = 20, steps = 700, taper = true,
        colors = ['rgba(180,146,76,0.55)'], lineWidth = 0.8
    } = opts;
    const pts = [];
    for (let i = 0; i <= steps; i++) pts.push(pathFn(i / steps));
    const normals = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(steps, i + 1)];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        return { x: -dy / len, y: dx / len };
    });
    ctx.save();
    ctx.lineWidth = lineWidth;
    let ci = 0;
    for (let k = 0; k < strands; k++) {
        const phase = (k / strands) * Math.PI * 2;
        for (const dir of [1, -1]) {
            ctx.strokeStyle = colors[ci++ % colors.length];
            ctx.beginPath();
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const env = taper ? Math.pow(Math.sin(Math.PI * t), 0.7) : 1;
                const off = dir * amp * env * Math.sin(t * waves * Math.PI * 2 + phase);
                const x = pts[i].x + normals[i].x * off;
                const y = pts[i].y + normals[i].y * off;
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
    }
    ctx.restore();
}

function drawGuillocheBand(ctx, x1, y1, x2, y2, opts = {}) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const wavelength = opts.wavelength || 24;
    drawGuillocheRibbon(ctx, (t) => ({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t }), {
        ...opts,
        taper: false,
        waves: Math.max(1, Math.round(len / wavelength)),
        steps: Math.max(200, Math.round(len / 2))
    });
}

function drawKawungMotif(ctx, cx, cy, size, opts = {}) {
    const { fill = 'rgba(180,146,76,0.5)', stroke = null, seed = null, dot = null, lineWidth = 1 } = opts;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(Math.PI / 4 + i * (Math.PI / 2));
        ctx.beginPath();
        ctx.ellipse(0, -size * 0.5, size * 0.27, size * 0.46, 0, 0, Math.PI * 2);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
        if (seed) {
            ctx.beginPath();
            ctx.ellipse(0, -size * 0.58, size * 0.07, size * 0.16, 0, 0, Math.PI * 2);
            ctx.fillStyle = seed;
            ctx.fill();
        }
        ctx.restore();
    }
    if (dot) {
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.09, 0, Math.PI * 2);
        ctx.fillStyle = dot;
        ctx.fill();
    }
    ctx.restore();
}

export function drawKawungPattern(ctx, x, y, w, h, gap, opts = {}) {
    const size = gap * 0.72;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    for (let yy = y; yy <= y + h + gap; yy += gap) {
        for (let xx = x; xx <= x + w + gap; xx += gap) {
            drawKawungMotif(ctx, xx, yy, size, opts);
        }
    }
    ctx.restore();
}

function drawMegaMendung(ctx, cx, cy, scale = 1, opts = {}) {
    const {
        flip = false,
        colors = ['#1d3a5f', '#efe3c4', '#b4924c', '#f6eed9', '#2b4c78', '#efe3c4'],
        alpha = 0.92,
        outline = '#0f2440'
    } = opts;
    const cloud = (s) => {
        ctx.beginPath();
        ctx.moveTo(-100 * s, 18 * s);
        ctx.bezierCurveTo(-124 * s, -8 * s, -100 * s, -46 * s, -64 * s, -36 * s);
        ctx.bezierCurveTo(-62 * s, -72 * s, -16 * s, -80 * s, 0, -50 * s);
        ctx.bezierCurveTo(16 * s, -84 * s, 72 * s, -74 * s, 64 * s, -34 * s);
        ctx.bezierCurveTo(100 * s, -44 * s, 124 * s, -8 * s, 100 * s, 18 * s);
        ctx.bezierCurveTo(70 * s, 32 * s, 32 * s, 20 * s, 0, 28 * s);
        ctx.bezierCurveTo(-32 * s, 20 * s, -70 * s, 32 * s, -100 * s, 18 * s);
        ctx.closePath();
    };
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flip ? -scale : scale, scale);
    ctx.globalAlpha = alpha;
    for (let k = 0; k < colors.length; k++) {
        ctx.save();
        ctx.translate(0, -12 * (k / colors.length));
        cloud(1 - k * 0.15);
        ctx.fillStyle = colors[k];
        ctx.fill();
        if (k === 0) { ctx.strokeStyle = outline; ctx.lineWidth = 1.4 / scale; ctx.stroke(); }
        ctx.restore();
    }
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    ctx.moveTo(100, 18);
    ctx.bezierCurveTo(132, 30, 150, 10, 140, -8);
    ctx.stroke();
    strokeSpiral(ctx, 132, -4, 10, 0, 1.2, -1);
    ctx.restore();
}

function drawLaurelArc(ctx, cx, cy, radius, startDeg, endDeg, opts = {}) {
    const { color = '#b4924c', leafLen = 15, leafW = 5.5, count = 10, stemWidth = 1.4 } = opts;
    const a0 = (startDeg * Math.PI) / 180;
    const a1 = (endDeg * Math.PI) / 180;
    const dirSign = a1 >= a0 ? 1 : -1;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, a0, a1, dirSign < 0);
    ctx.stroke();
    for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const a = a0 + (a1 - a0) * t;
        const px = cx + Math.cos(a) * radius;
        const py = cy + Math.sin(a) * radius;
        const heading = a + dirSign * (Math.PI / 2);
        const k = 0.6 + 0.4 * Math.sin(Math.PI * t);
        const L = leafLen * k;
        const W = leafW * k;
        [-1, 1].forEach((side) => {
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(heading - Math.PI / 2 + side * 0.6);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(W, L * 0.5, 0, L);
            ctx.quadraticCurveTo(-W, L * 0.5, 0, 0);
            ctx.fill();
            ctx.restore();
        });
    }
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius, leafW * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function drawTextOnArc(ctx, text, cx, cy, radius, centerDeg, opts = {}) {
    const {
        font = '800 9px "Plus Jakarta Sans", sans-serif', color = '#f3da7b',
        bottom = false, letterSpacing = 1.12, maxAngleDeg = 160
    } = opts;
    const chars = Array.from(String(text || ''));
    if (!chars.length) return;
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let widths = chars.map(ch => ctx.measureText(ch).width * letterSpacing);
    let totalAng = widths.reduce((s, w) => s + w, 0) / radius;
    const maxAng = (maxAngleDeg * Math.PI) / 180;
    if (totalAng > maxAng) {
        const m = font.match(/(\d+(?:\.\d+)?)px/);
        if (m) {
            const newSize = (parseFloat(m[1]) * maxAng) / totalAng;
            ctx.font = font.replace(m[0], `${newSize.toFixed(2)}px`);
            widths = chars.map(ch => ctx.measureText(ch).width * letterSpacing);
            totalAng = widths.reduce((s, w) => s + w, 0) / radius;
        }
    }
    const dir = bottom ? -1 : 1;
    let ang = (centerDeg * Math.PI) / 180 - dir * totalAng / 2;
    chars.forEach((ch, i) => {
        const half = widths[i] / 2 / radius;
        ang += dir * half;
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
        ctx.rotate(ang + dir * (Math.PI / 2));
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        ang += dir * half;
    });
    ctx.restore();
}

function drawGoldFoilSeal(ctx, cx, cy, R, opts = {}) {
    const {
        logoImg = null, topText = 'PT CENDEKIA AKSARA EDUKASI', bottomText = 'SERTIFIKAT RESMI',
        centerLines = ['RESMI', 'CASE'], ribbons = true, ribbonColor = '#0f2440', ringColor = '#0f2440'
    } = opts;
    ctx.save();
    ctx.translate(cx, cy);
    if (ribbons) {
        [-1, 1].forEach((s) => {
            ctx.beginPath();
            ctx.moveTo(s * R * 0.12, R * 0.5);
            ctx.lineTo(s * R * 0.58, R * 0.38);
            ctx.lineTo(s * R * 0.78, R * 1.72);
            ctx.lineTo(s * R * 0.52, R * 1.52);
            ctx.lineTo(s * R * 0.34, R * 1.78);
            ctx.closePath();
            ctx.fillStyle = ribbonColor;
            ctx.fill();
            ctx.strokeStyle = '#c9a23a';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(232,203,120,0.8)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(s * R * 0.36, R * 0.55);
            ctx.lineTo(s * R * 0.56, R * 1.6);
            ctx.stroke();
        });
    }
    const spikes = 44;
    ctx.beginPath();
    for (let i = 0; i <= spikes * 2; i++) {
        const a = (i * Math.PI) / spikes;
        const r = i % 2 === 0 ? R : R * 0.93;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    const foil = ctx.createLinearGradient(-R, -R, R, R);
    foil.addColorStop(0, '#f6e08e');
    foil.addColorStop(0.35, '#d4af37');
    foil.addColorStop(0.6, '#f3da7b');
    foil.addColorStop(1, '#9c781a');
    ctx.fillStyle = foil;
    ctx.fill();
    ctx.strokeStyle = '#7d5f12';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(125,95,18,0.45)';
    ctx.lineWidth = 0.6;
    for (let i = 0; i < 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8);
        ctx.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9);
        ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.79, 0, Math.PI * 2);
    ctx.fillStyle = ringColor;
    ctx.fill();
    ctx.strokeStyle = '#f3da7b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.58, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.stroke();
    const fs = Math.max(6, R * 0.125);
    drawTextOnArc(ctx, topText, 0, 0, R * 0.685, -90, { font: `800 ${fs}px "Plus Jakarta Sans", sans-serif`, color: '#f3da7b', maxAngleDeg: 150 });
    drawTextOnArc(ctx, bottomText, 0, 0, R * 0.685, 90, { font: `800 ${fs}px "Plus Jakarta Sans", sans-serif`, color: '#f3da7b', bottom: true, maxAngleDeg: 150 });
    fillDiamond(ctx, -R * 0.685, 0, fs * 0.38, '#f3da7b');
    fillDiamond(ctx, R * 0.685, 0, fs * 0.38, '#f3da7b');
    const inner = ctx.createRadialGradient(-R * 0.15, -R * 0.2, R * 0.05, 0, 0, R * 0.6);
    inner.addColorStop(0, '#fbefc0');
    inner.addColorStop(0.6, '#e0bd55');
    inner.addColorStop(1, '#b08a2a');
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = inner;
    ctx.fill();
    drawGuillocheRosette(ctx, 0, 0, { radius: R * 0.54, innerRadius: R * 0.22, petals: 12, strands: 6, layers: 2, color: 'rgba(125,95,18,0.5)', lineWidth: 0.5 });
    if (logoImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.27, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverFit(ctx, logoImg, -R * 0.27, -R * 0.27, R * 0.54, R * 0.54, 0.5);
        ctx.restore();
    } else if (Array.isArray(centerLines) && centerLines.length) {
        ctx.fillStyle = '#0f2440';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${R * 0.17}px "Cinzel", Georgia, serif`;
        const gap = R * 0.22;
        const startY = -((centerLines.length - 1) * gap) / 2;
        centerLines.forEach((ln, i) => ctx.fillText(String(ln), 0, startY + i * gap));
    }
    ctx.restore();
}

function drawInkStamp(ctx, cx, cy, R, opts = {}) {
    const {
        color = 'rgba(22,58,120,0.55)', topText = 'PT CENDEKIA AKSARA EDUKASI', bottomText = 'DEWAN REDAKSI',
        centerTop = 'TERVERIFIKASI', centerMain = 'CASE', centerBottom = 'PENERBIT RESMI', rotateDeg = -12
    } = opts;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rotateDeg * Math.PI) / 180);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.6, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95, 0.7, 0, Math.PI * 2);
        ctx.fill();
    }
    const fs = Math.max(6, R * 0.15);
    drawTextOnArc(ctx, topText, 0, 0, R * 0.75, -90, { font: `800 ${fs}px "Plus Jakarta Sans", sans-serif`, color, maxAngleDeg: 150 });
    drawTextOnArc(ctx, bottomText, 0, 0, R * 0.75, 90, { font: `800 ${fs}px "Plus Jakarta Sans", sans-serif`, color, bottom: true, maxAngleDeg: 110 });
    fillDiamond(ctx, -R * 0.75, 0, fs * 0.35, color);
    fillDiamond(ctx, R * 0.75, 0, fs * 0.35, color);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${R * 0.13}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(centerTop, 0, -R * 0.26);
    ctx.font = `900 ${R * 0.26}px "Cinzel", Georgia, serif`;
    ctx.fillText(centerMain, 0, R * 0.02);
    ctx.font = `700 ${R * 0.11}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(centerBottom, 0, R * 0.3);
    ctx.restore();
}

function drawOrnateDivider(ctx, cx, cy, halfW, opts = {}) {
    const { color = '#b4924c', accent = '#0f2440', wedges = true, lineWidth = 1.3 } = opts;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    [-1, 1].forEach((s) => {
        if (wedges && halfW > 70) {
            ctx.beginPath();
            ctx.moveTo(cx + s * 62, cy - 1.8);
            ctx.lineTo(cx + s * halfW, cy);
            ctx.lineTo(cx + s * 62, cy + 1.8);
            ctx.closePath();
            ctx.fill();
            fillDiamond(ctx, cx + s * (halfW * 0.72), cy, 2.6, color);
        }
        ctx.beginPath();
        ctx.moveTo(cx + s * 12, cy);
        ctx.bezierCurveTo(cx + s * 26, cy - 15, cx + s * 44, cy - 15, cx + s * 50, cy - 5);
        ctx.stroke();
        strokeSpiral(ctx, cx + s * 45, cy - 6, 6, s > 0 ? 0 : Math.PI, 1.1, s > 0 ? -1 : 1);
        ctx.beginPath();
        ctx.moveTo(cx + s * 12, cy);
        ctx.bezierCurveTo(cx + s * 26, cy + 15, cx + s * 44, cy + 15, cx + s * 50, cy + 5);
        ctx.stroke();
        strokeSpiral(ctx, cx + s * 45, cy + 6, 6, s > 0 ? 0 : Math.PI, 1.1, s > 0 ? 1 : -1);
        ctx.beginPath();
        ctx.arc(cx + s * 58, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();
    });
    fillDiamond(ctx, cx, cy, 9, accent, color, 1.2);
    fillDiamond(ctx, cx, cy, 3.6, color);
    ctx.restore();
}

function drawCornerFlourish(ctx, x, y, sx, sy, size, color = '#c59d2f') {
    const k = size / 100;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx * k, sy * k);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.4 / k;
    ctx.beginPath(); ctx.moveTo(0, 96); ctx.lineTo(0, 0); ctx.lineTo(96, 0); ctx.stroke();
    ctx.lineWidth = 1.1 / k;
    ctx.beginPath(); ctx.moveTo(8, 70); ctx.lineTo(8, 8); ctx.lineTo(70, 8); ctx.stroke();
    ctx.lineWidth = 1.5 / k;
    ctx.beginPath(); ctx.moveTo(16, 16); ctx.bezierCurveTo(42, 10, 66, 26, 58, 44); ctx.stroke();
    strokeSpiral(ctx, 50, 40, 9, 0, 1.3, 1);
    ctx.beginPath(); ctx.moveTo(16, 16); ctx.bezierCurveTo(10, 42, 26, 66, 44, 58); ctx.stroke();
    strokeSpiral(ctx, 40, 50, 9, Math.PI / 2, 1.3, -1);
    ctx.beginPath(); ctx.moveTo(58, 44); ctx.bezierCurveTo(72, 40, 82, 22, 96, 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(44, 58); ctx.bezierCurveTo(40, 72, 22, 82, 20, 96); ctx.stroke();
    [[78, 12, 0.3], [12, 78, Math.PI / 2 - 0.3]].forEach(([lx, ly, rot]) => {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, 9, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    });
    drawKawungMotif(ctx, 30, 30, 10, { fill: color });
    ctx.restore();
}

function drawTumpalVertical(ctx, x, yStart, yEnd, dir = 1, opts = {}) {
    const { tooth = 26, depth = 11, color = 'rgba(180,146,76,0.55)', lineWidth = 0.9 } = opts;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    for (let y = yStart; y + tooth <= yEnd; y += tooth) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dir * depth, y + tooth / 2); ctx.lineTo(x, y + tooth); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, y + tooth * 0.25); ctx.lineTo(x + dir * depth * 0.5, y + tooth / 2); ctx.lineTo(x, y + tooth * 0.75); ctx.stroke();
        ctx.beginPath(); ctx.arc(x + dir * depth * 0.25, y + tooth / 2, 1.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
}

function drawMicrotextLine(ctx, x1, x2, y, text = 'PT CENDEKIA AKSARA EDUKASI', opts = {}) {
    const { size = 5.2, color = 'rgba(15,36,64,0.55)' } = opts;
    ctx.save();
    ctx.font = `700 ${size}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.beginPath();
    ctx.rect(x1, y - size, x2 - x1, size * 2);
    ctx.clip();
    const unit = `${text} • `;
    const w = Math.max(10, ctx.measureText(unit).width);
    for (let x = x1; x < x2; x += w) ctx.fillText(unit, x, y);
    ctx.restore();
}

function drawSecurityWaveField(ctx, x, y, w, h, opts = {}) {
    const { gap = 14, amp = 5, color1 = 'rgba(140,110,50,0.075)', color2 = 'rgba(60,110,100,0.06)', lineWidth = 0.6 } = opts;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.lineWidth = lineWidth;
    let i = 0;
    for (let yy = y - gap; yy < y + h + gap; yy += gap, i++) {
        [[color1, 0, 46], [color2, Math.PI, 31]].forEach(([col, ph, f]) => {
            ctx.strokeStyle = col;
            ctx.beginPath();
            for (let xx = x; xx <= x + w; xx += 6) {
                const yv = yy + amp * Math.sin(xx / f + i * 0.42 + ph) + amp * 0.45 * Math.sin(xx / (f * 0.37) - i * 0.8);
                if (xx === x) ctx.moveTo(xx, yv); else ctx.lineTo(xx, yv);
            }
            ctx.stroke();
        });
    }
    ctx.restore();
}

export function isHardcoverBook(jenisCover) {
    return /hard\s*-?\s*cover|hardboard|\bhard\b/i.test(String(jenisCover || ''));
}

export function drawPhysicalBookMockup(ctx, x, y, w, h, img, cfg = {}, authorDisplay = '', opts = {}) {
    const hard = opts.isHardcover !== undefined ? Boolean(opts.isHardcover) : isHardcoverBook(cfg?.jenisCover);
    const alignY = opts.alignY ?? 0.5;
    const shadowBlur = opts.shadowBlur ?? (hard ? 46 : 38);
    const shadowOffsetX = opts.shadowOffsetX ?? -10;
    const shadowOffsetY = opts.shadowOffsetY ?? (hard ? 22 : 16);
    const title = cfg?.judul || 'Upload Cover';

    ctx.save();
    if (hard) {
        // Hardcover: casing board kaku belakang + blok kertas 3D + front board tegas + French-joint hinge groove
        const overhangR = Math.max(10, Math.round(w * 0.032));
        const overhangB = Math.max(8, Math.round(h * 0.017));
        const leafInsetR = Math.max(3, Math.round(overhangR * 0.22));
        const leafInsetB = Math.max(3, Math.round(overhangB * 0.30));

        // 1. Bayangan berat casing keras
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
        ctx.shadowBlur = shadowBlur;
        ctx.shadowOffsetX = shadowOffsetX;
        ctx.shadowOffsetY = shadowOffsetY;
        roundedRectPath(ctx, x - 3, y - 2, w + overhangR + 3, h + overhangB + 2, 4);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.restore();

        // 2. Papan belakang hardcover gelap menonjol (rigid overhang board)
        const boardGrad = ctx.createLinearGradient(x + w, y, x + w + overhangR, y + h + overhangB);
        boardGrad.addColorStop(0, '#1e293b');
        boardGrad.addColorStop(0.55, '#0f172a');
        boardGrad.addColorStop(1, '#020617');
        roundedRectPath(ctx, x - 2, y - 2, w + overhangR + 2, h + overhangB + 2, 4);
        ctx.fillStyle = boardGrad;
        ctx.fill();

        // 3. Blok kertas krem tebal (3D page block) di antara papan depan & belakang
        const px = x + w - 2;
        const py = y + 3;
        const pw = Math.max(6, overhangR - leafInsetR + 1);
        const ph = h + overhangB - leafInsetB - 4;
        const pageRightGrad = ctx.createLinearGradient(px, 0, px + pw, 0);
        pageRightGrad.addColorStop(0, '#e8e0cf');
        pageRightGrad.addColorStop(0.5, '#f6f1e4');
        pageRightGrad.addColorStop(1, '#d3c9b4');
        ctx.fillStyle = pageRightGrad;
        ctx.fillRect(px, py, pw, ph);

        // Blok kertas bawah
        const bx = x + 6;
        const by = y + h - 2;
        const bw = w + pw - 8;
        const bh = Math.max(5, overhangB - leafInsetB + 1);
        const pageBotGrad = ctx.createLinearGradient(0, by, 0, by + bh);
        pageBotGrad.addColorStop(0, '#d8cfb9');
        pageBotGrad.addColorStop(0.55, '#f5f0e2');
        pageBotGrad.addColorStop(1, '#c9bea7');
        ctx.fillStyle = pageBotGrad;
        ctx.fillRect(bx, by, bw, bh);

        // Garis serat lembaran kertas halus
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 88, 66, 0.24)';
        ctx.lineWidth = 0.9;
        for (let lx = px + 2.5; lx < px + pw - 1; lx += 2.6) {
            ctx.beginPath();
            ctx.moveTo(lx, py + 2);
            ctx.lineTo(lx, py + ph - 2);
            ctx.stroke();
        }
        for (let ly = by + 2; ly < by + bh - 1; ly += 2.2) {
            ctx.beginPath();
            ctx.moveTo(bx + 2, ly);
            ctx.lineTo(bx + bw - 2, ly);
            ctx.stroke();
        }
        ctx.restore();

        // 4. Papan depan cover (front hardboard) tegas
        ctx.save();
        roundedRectPath(ctx, x, y, w, h, 3);
        ctx.clip();
        if (img) {
            drawImageCoverFit(ctx, img, x, y, w, h, alignY);
        } else {
            drawBookPlaceholder(ctx, x, y, w, h, title, authorDisplay);
        }

        // Efek punggung kaku kiri + French-joint hinge groove khas Hardcover
        const spineW = Math.max(10, w * 0.032);
        const spineGrad = ctx.createLinearGradient(x, 0, x + spineW, 0);
        spineGrad.addColorStop(0, 'rgba(0,0,0,0.42)');
        spineGrad.addColorStop(0.45, 'rgba(255,255,255,0.22)');
        spineGrad.addColorStop(1, 'rgba(0,0,0,0.18)');
        ctx.fillStyle = spineGrad;
        ctx.fillRect(x, y, spineW, h);

        const grooveX = x + Math.max(22, w * 0.068);
        const grooveGrad = ctx.createLinearGradient(grooveX - 6, 0, grooveX + 10, 0);
        grooveGrad.addColorStop(0, 'rgba(0,0,0,0)');
        grooveGrad.addColorStop(0.32, 'rgba(0,0,0,0.34)');
        grooveGrad.addColorStop(0.50, 'rgba(0,0,0,0.52)');
        grooveGrad.addColorStop(0.68, 'rgba(255,255,255,0.34)');
        grooveGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grooveGrad;
        ctx.fillRect(grooveX - 6, y, 16, h);

        // Kilau bevel laminasi papan keras di tepi atas & kanan
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x + 1, y + h - 1);
        ctx.lineTo(x + 1, y + 1);
        ctx.lineTo(x + w - 1, y + 1);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(15,23,42,0.40)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + w - 1, y + 1);
        ctx.lineTo(x + w - 1, y + h - 1);
        ctx.lineTo(x + 1, y + h - 1);
        ctx.stroke();
        ctx.restore();

        // Rim tipis di sekeliling papan depan
        roundedRectPath(ctx, x, y, w, h, 3);
        ctx.strokeStyle = 'rgba(15,23,42,0.28)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
    } else {
        // Softcover: ramping, tipis, lipatan lentur halus
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
        ctx.shadowBlur = shadowBlur;
        ctx.shadowOffsetX = shadowOffsetX;
        ctx.shadowOffsetY = shadowOffsetY;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, w, h);
        ctx.restore();

        // Sisi tipis lembaran kertas kanan
        ctx.fillStyle = '#ede7d9';
        ctx.fillRect(x + w, y + 2, 3, h - 3);

        if (img) {
            drawImageCoverFit(ctx, img, x, y, w, h, alignY);
        } else {
            drawBookPlaceholder(ctx, x, y, w, h, title, authorDisplay);
        }
        drawBookSpineCrease(ctx, x, y, w, h);
    }
    ctx.restore();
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

export function drawMinimalPosterHeader(ctx, palette, logoImg, rightBadgeText = '', headerY = 72) {
    const cx = 76, cy = headerY;
    const dark = isDarkPalette(palette);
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
    ctx.fillText(DEFAULT_PUBLISHER_NAME, 112, cy + 1);

    if (rightBadgeText) {
        ctx.font = '800 14px "Plus Jakarta Sans", sans-serif';
        const padX = 18;
        const bw = Math.min(280, Math.ceil(ctx.measureText(rightBadgeText).width + padX * 2));
        const bh = 38;
        const bx = 1012 - bw;
        const by = cy - bh / 2;
        drawGlassPanel(ctx, bx, by, bw, bh, bh / 2, dark, { shadowBlur: 14, shadowY: 4 });
        ctx.fillStyle = palette.ribbonBg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(rightBadgeText, bx + bw / 2, cy + 1, bw - 14);
    }
    ctx.restore();
}

export function drawMinimalPosterFooter(ctx, palette, align = 'right', footerY = 1306) {
    ctx.save();
    ctx.fillStyle = palette.muted;
    ctx.globalAlpha = 0.85;
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'alphabetic';
    if (align === 'left') {
        ctx.textAlign = 'left';
        ctx.fillText('www.edu-cendekia.my.id', 68, footerY);
    } else {
        ctx.textAlign = 'right';
        ctx.fillText('www.edu-cendekia.my.id', 1012, footerY);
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

export function isDarkPalette(palette) {
    const hex = String(palette?.bg || '#ffffff').replace('#', '');
    if (hex.length !== 6) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 110;
}

export function drawGlassPanel(ctx, x, y, w, h, r = 18, dark = false, opts = {}) {
    ctx.save();
    ctx.shadowColor = opts.shadowColor || (dark ? 'rgba(0,0,0,0.32)' : 'rgba(15, 23, 42, 0.11)');
    ctx.shadowBlur = opts.shadowBlur ?? 22;
    ctx.shadowOffsetX = opts.shadowX ?? 0;
    ctx.shadowOffsetY = opts.shadowY ?? 8;
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = opts.fill || (dark ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.52)');
    ctx.fill();
    ctx.shadowColor = 'transparent';

    if (opts.tint) {
        ctx.save();
        roundedRectPath(ctx, x, y, w, h, r);
        ctx.clip();
        ctx.globalAlpha = opts.tintAlpha ?? 0.12;
        ctx.fillStyle = opts.tint;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
    }

    const sheen = ctx.createLinearGradient(x, y, x + w, y + h);
    sheen.addColorStop(0, dark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.68)');
    sheen.addColorStop(0.5, dark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.18)');
    sheen.addColorStop(1, dark ? 'rgba(255,255,255,0.01)' : 'rgba(255,255,255,0.04)');
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = sheen;
    ctx.fill();

    ctx.lineWidth = opts.borderWidth ?? 1.8;
    ctx.strokeStyle = opts.borderColor || (dark ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.90)');
    ctx.stroke();
    ctx.restore();
}

export function drawGlassPill(ctx, x, y, text, palette, opts = {}) {
    const dark = isDarkPalette(palette);
    const font = opts.font || '800 16px "Plus Jakarta Sans", sans-serif';
    const padX = opts.padX ?? 18;
    const h = opts.height ?? 38;
    const maxW = opts.maxW ?? 440;
    const dotColor = opts.dotColor || '';
    const dotSpace = dotColor ? 16 : 0;

    ctx.save();
    ctx.font = font;
    const rawW = ctx.measureText(String(text || '')).width;
    const w = Math.min(maxW, Math.max(opts.minW ?? 0, Math.ceil(rawW + padX * 2 + dotSpace)));
    const drawX = opts.alignRight ? (x + maxW - w) : x;

    drawGlassPanel(ctx, drawX, y, w, h, opts.radius ?? Math.round(h / 2), dark, {
        tint: opts.tint || '',
        tintAlpha: opts.tintAlpha ?? 0.14,
        shadowBlur: opts.shadowBlur ?? 16,
        shadowY: opts.shadowY ?? 5
    });

    if (dotColor) {
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(drawX + padX + 4, y + h / 2, 4.5, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = opts.textColor || palette.ink;
    ctx.font = font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const availW = Math.max(20, w - padX * 2 - dotSpace);
    ctx.fillText(truncateLineToWidth(ctx, String(text || ''), availW), drawX + padX + dotSpace, y + h / 2 + 0.5);
    ctx.restore();
    return { x: drawX, y, width: w, height: h };
}

function drawAutoFitAuthorGlass(ctx, x, y, maxW, tagline, authorDisplay, palette, opts = {}) {
    const dark = isDarkPalette(palette);
    const padX = opts.padX ?? 22;
    const innerMaxW = Math.max(80, maxW - padX * 2);
    const tagStr = String(tagline || 'karya terbaru').toUpperCase();
    const tagFont = opts.tagFont || '800 13.5px "Plus Jakarta Sans", sans-serif';
    let authorFont = opts.fontLarge ?? 34;

    ctx.save();
    ctx.font = `800 ${authorFont}px "Plus Jakarta Sans", sans-serif`;
    let authorLines = wrapTextLines(ctx, authorDisplay, innerMaxW);
    if (authorLines.length > 1) {
        authorFont = opts.fontSmall ?? 27;
        ctx.font = `800 ${authorFont}px "Plus Jakarta Sans", sans-serif`;
        authorLines = wrapTextLines(ctx, authorDisplay, innerMaxW).slice(0, 2);
    }

    ctx.font = tagFont;
    const tagW = ctx.measureText(tagStr).width;
    ctx.font = `800 ${authorFont}px "Plus Jakarta Sans", sans-serif`;
    let maxLineW = 0;
    authorLines.forEach(ln => {
        maxLineW = Math.max(maxLineW, ctx.measureText(ln).width);
    });

    const boxW = Math.min(maxW, Math.max(opts.minW ?? 156, Math.ceil(Math.max(tagW, maxLineW) + padX * 2)));
    const boxH = 58 + authorLines.length * (authorFont + 6);
    const drawX = opts.alignRight ? (x + maxW - boxW) : x;

    drawGlassPanel(ctx, drawX, y, boxW, boxH, opts.radius ?? 20, dark, {
        shadowBlur: 22,
        shadowY: 9
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = palette.ribbonBg;
    ctx.font = tagFont;
    ctx.fillText(truncateLineToWidth(ctx, tagStr, boxW - padX * 2), drawX + padX, y + 30);

    ctx.fillStyle = palette.ink;
    ctx.font = `800 ${authorFont}px "Plus Jakarta Sans", sans-serif`;
    authorLines.forEach((ln, idx) => {
        const safeLine = idx === 1 ? truncateLineToWidth(ctx, ln, boxW - padX * 2) : ln;
        ctx.fillText(safeLine, drawX + padX, y + 66 + idx * (authorFont + 6));
    });
    ctx.restore();
    return { x: drawX, y, width: boxW, height: boxH };
}

export function drawShopeeIcon(ctx, x, y, size = 44) {
    ctx.save();
    ctx.translate(x, y);
    const s = size;
    // Gagang tas belanja
    ctx.strokeStyle = '#EE4D2D';
    ctx.lineWidth = Math.max(2.5, s * 0.09);
    ctx.beginPath();
    ctx.arc(s / 2, s * 0.28, s * 0.19, Math.PI, 0, false);
    ctx.stroke();

    // Badan tas Shopee oranye
    roundedRectPath(ctx, s * 0.1, s * 0.28, s * 0.8, s * 0.66, s * 0.14);
    ctx.fillStyle = '#EE4D2D';
    ctx.fill();

    // Huruf S putih tegas
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(s * 0.46)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('S', s / 2, s * 0.63);
    ctx.restore();
}

export function drawWhatsAppIcon(ctx, x, y, size = 44) {
    ctx.save();
    const cx = x + size / 2;
    const cy = y + size / 2;
    const rad = size * 0.44;
    ctx.fillStyle = '#25D366';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    // Ekor gelembung chat
    ctx.beginPath();
    ctx.moveTo(x + size * 0.2, y + size * 0.72);
    ctx.lineTo(x + size * 0.08, y + size * 0.94);
    ctx.lineTo(x + size * 0.34, y + size * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(size * 0.30)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WA', cx, cy + 1);
    ctx.restore();
}

export function drawWebIcon(ctx, x, y, size = 44, color = '#003366') {
    ctx.save();
    const cx = x + size / 2;
    const cy = y + size / 2;
    const rad = size * 0.44;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(1.8, size * 0.055);
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.60, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, cy, rad * 0.28, rad * 0.60, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - rad * 0.60, cy);
    ctx.lineTo(cx + rad * 0.60, cy);
    ctx.stroke();
    ctx.restore();
}

function drawImageContainCentered(ctx, img, x, y, w, h) {
    if (!img) return;
    const imgRatio = img.width / Math.max(img.height, 1);
    const boxRatio = w / Math.max(h, 1);
    let dw = w, dh = h, dx = x, dy = y;
    if (imgRatio > boxRatio) {
        dh = w / imgRatio;
        dy = y + (h - dh) / 2;
    } else {
        dw = h * imgRatio;
        dx = x + (w - dw) / 2;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
}

function drawOpenPagePlaceholder(ctx, x, y, w, h, side, cfg, palette) {
    ctx.save();
    ctx.fillStyle = '#fcfaf5';
    ctx.fillRect(x, y, w, h);

    // Running header kecil
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px "Lora", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const headerTxt = side === 'left'
        ? truncateLineToWidth(ctx, String(cfg.judul || 'Judul Buku').toUpperCase(), w - 70)
        : truncateLineToWidth(ctx, String(formatAuthorDisplay(cfg.penulis || 'Penulis')).toUpperCase(), w - 70);
    ctx.fillText(headerTxt, x + w / 2, y + 38);
    ctx.fillStyle = 'rgba(148,163,184,0.35)';
    ctx.fillRect(x + 42, y + 48, w - 84, 1);

    let ly = y + 84;
    if (side === 'right') {
        ctx.fillStyle = palette.ribbonBg || '#003366';
        ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('BAB I', x + w / 2, ly);
        ly += 28;
        ctx.fillStyle = '#1e293b';
        ctx.font = '700 22px "Playfair Display", Georgia, serif';
        ctx.fillText(truncateLineToWidth(ctx, cfg.judul || 'Awal Cerita', w - 72), x + w / 2, ly);
        ly += 38;
    }

    // Garis teks simulasi layout buku
    ctx.fillStyle = 'rgba(51,65,85,0.16)';
    for (let i = 0; i < (side === 'right' ? 11 : 14); i++) {
        if (i === 5 || i === 10) { ly += 12; continue; }
        const indent = (i === 0 || i === 6) ? 20 : 0;
        const lineW = (i === 4 || i === 9 || i === 13) ? (w - 110) * 0.68 : (w - 84 - indent);
        roundedRectPath(ctx, x + 42 + indent, ly, Math.max(40, lineW), 6, 3);
        ctx.fill();
        ly += 22;
    }

    // Badge petunjuk unggah
    const badgeW = w - 88;
    const badgeH = 44;
    const bx = x + 44;
    const by = y + h - 108;
    roundedRectPath(ctx, bx, by, badgeW, badgeH, 10);
    ctx.fillStyle = 'rgba(241,245,249,0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(side === 'left' ? 'Unggah Layout Halaman Kiri' : 'Unggah Layout Halaman Kanan', bx + badgeW / 2, by + badgeH / 2);

    // Nomor halaman bawah
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px "Lora", Georgia, serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(side === 'left' ? '14' : '15', x + w / 2, y + h - 26);
    ctx.restore();
}

function drawOpenBookSpreadMockup(ctx, cx, cy, pageW, pageH, angleDeg, leftImg, rightImg, cfg, palette) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angleDeg * Math.PI) / 180);

    const hard = isHardcoverBook(cfg?.jenisCover);
    const coverPadX = hard ? 24 : 14;
    const coverPadY = hard ? 18 : 12;
    const totalCoverW = pageW * 2 + coverPadX * 2;
    const totalCoverH = pageH + coverPadY * 2;

    // 1. Bayangan buku terbuka jatuh di permukaan
    ctx.save();
    ctx.shadowColor = hard ? 'rgba(15, 23, 42, 0.38)' : 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = hard ? 54 : 46;
    ctx.shadowOffsetX = 10;
    ctx.shadowOffsetY = hard ? 30 : 26;
    roundedRectPath(ctx, -totalCoverW / 2, -totalCoverH / 2, totalCoverW, totalCoverH, hard ? 6 : 10);
    ctx.fillStyle = hard ? '#162033' : (palette.ribbonBg || '#334155');
    ctx.fill();
    ctx.restore();

    // Rim gelap tegas / bevel papan keras bila Hardcover
    ctx.save();
    roundedRectPath(ctx, -totalCoverW / 2, -totalCoverH / 2, totalCoverW, totalCoverH, hard ? 6 : 10);
    ctx.fillStyle = hard ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.22)';
    ctx.fill();
    if (hard) {
        ctx.strokeStyle = 'rgba(212,175,55,0.45)';
        ctx.lineWidth = 2;
        roundedRectPath(ctx, -totalCoverW / 2 + 5, -totalCoverH / 2 + 5, totalCoverW - 10, totalCoverH - 10, 4);
        ctx.stroke();
    }
    ctx.restore();

    // 2. Tumpukan kertas kiri-kanan-bawah (efek tebal novel fisik)
    const stackColors = hard ? ['#c8bfaa', '#d8d0be', '#e7e0d2', '#f3eee3'] : ['#dcd5c7', '#e8e2d6', '#f2ede2'];
    stackColors.forEach((col, i) => {
        const idxRev = stackColors.length - 1 - i;
        const inset = idxRev * (hard ? 3.5 : 3);
        const bottomDrop = (stackColors.length - i) * (hard ? 2.9 : 2.5);
        ctx.fillStyle = col;
        ctx.fillRect(-pageW - inset, -pageH / 2 + 2, pageW * 2 + inset * 2, pageH + bottomDrop);
    });

    // 3. Halaman Kiri (sumber mandiri leftImg)
    ctx.save();
    ctx.beginPath();
    ctx.rect(-pageW, -pageH / 2, pageW, pageH);
    ctx.clip();
    ctx.fillStyle = '#fcfaf5';
    ctx.fillRect(-pageW, -pageH / 2, pageW, pageH);
    if (leftImg) {
        drawImageContainCentered(ctx, leftImg, -pageW + 6, -pageH / 2 + 6, pageW - 12, pageH - 12);
    } else {
        drawOpenPagePlaceholder(ctx, -pageW, -pageH / 2, pageW, pageH, 'left', cfg, palette);
    }
    ctx.restore();

    // 4. Halaman Kanan (sumber mandiri rightImg)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, -pageH / 2, pageW, pageH);
    ctx.clip();
    ctx.fillStyle = '#fcfaf5';
    ctx.fillRect(0, -pageH / 2, pageW, pageH);
    if (rightImg) {
        drawImageContainCentered(ctx, rightImg, 6, -pageH / 2 + 6, pageW - 12, pageH - 12);
    } else {
        drawOpenPagePlaceholder(ctx, 0, -pageH / 2, pageW, pageH, 'right', cfg, palette);
    }
    ctx.restore();

    // 5. Efek bayangan lengkung lipatan tengah (spine gutter realism)
    const gutter = ctx.createLinearGradient(-56, 0, 56, 0);
    gutter.addColorStop(0, 'rgba(0,0,0,0)');
    gutter.addColorStop(0.32, 'rgba(15,23,42,0.06)');
    gutter.addColorStop(0.46, 'rgba(15,23,42,0.22)');
    gutter.addColorStop(0.50, 'rgba(15,23,42,0.34)');
    gutter.addColorStop(0.54, 'rgba(15,23,42,0.18)');
    gutter.addColorStop(0.68, 'rgba(15,23,42,0.04)');
    gutter.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gutter;
    ctx.fillRect(-56, -pageH / 2, 112, pageH);

    // Kilap kertas lengkung halus
    const pageLightL = ctx.createLinearGradient(-pageW, 0, -pageW * 0.25, 0);
    pageLightL.addColorStop(0, 'rgba(255,255,255,0.18)');
    pageLightL.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = pageLightL;
    ctx.fillRect(-pageW, -pageH / 2, pageW, pageH);

    const pageLightR = ctx.createLinearGradient(pageW * 0.25, 0, pageW, 0);
    pageLightR.addColorStop(0, 'rgba(255,255,255,0)');
    pageLightR.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    ctx.fillStyle = pageLightR;
    ctx.fillRect(0, -pageH / 2, pageW, pageH);

    // Garis tipis lipatan jilid tengah
    ctx.strokeStyle = 'rgba(15,23,42,0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -pageH / 2);
    ctx.lineTo(0, pageH / 2);
    ctx.stroke();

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
   RENDER POSTER PRAPRODUKSI (1080 x 1350) — 1 SLIDE ("SEGERA TERBIT")
   Hanya menampilkan: Judul, Penulis (glass auto-fit), Cover, & Cuplikan/Blurb
   ============================================================ */
export function drawPosterPraproduksi(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    const ctx = setupScaledCanvas(canvas, 1080, 1350, cfg.renderScale);
    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const dark = isDarkPalette(p);
    const authorDisplay = formatAuthorDisplay(cfg.penulis || 'Nama Penulis');

    // 1. Latar bersih + dua aksen lengkung lembut
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(740, 0);
    ctx.quadraticCurveTo(420, 220, 0, 520);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.accent2;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(1080, 1350);
    ctx.lineTo(540, 1350);
    ctx.quadraticCurveTo(800, 1140, 1080, 900);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 2. Header resmi: logo + PT Cendekia Aksara Edukasi + glass pill kanan
    drawMinimalPosterHeader(ctx, p, assets.logoImg, 'SEGERA TERBIT');

    // 3. Cover Buku — Kiri atas besar + efek fisik Softcover/Hardcover
    const coverX = 76, coverY = 166, coverW = 428, coverH = 632;
    drawPhysicalBookMockup(ctx, coverX, coverY, coverW, coverH, assets.coverImg, cfg, authorDisplay, {
        alignY: 0.5,
        shadowOffsetX: 10,
        shadowOffsetY: 18,
        shadowBlur: 42
    });

    // 4. Info Kanan (Judul + Glass SEGERA TERBIT + Auto-fit Glass Penulis + Glass Genre)
    const rx = 546;
    const rMaxW = 466;
    let curY = 212;

    drawGlassPill(ctx, rx, curY, 'SEGERA TERBIT', p, {
        font: '800 16px "Plus Jakarta Sans", sans-serif',
        height: 40,
        padX: 18,
        dotColor: p.ribbonBg,
        textColor: p.ribbonBg,
        maxW: rMaxW
    });
    curY += 66;

    // Judul Buku besar & tegas
    const titleStr = String(cfg.judul || 'Judul Buku').trim();
    let titleFont = 54;
    let titleLines = [];
    while (titleFont >= 34) {
        ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
        titleLines = wrapTextLines(ctx, titleStr, rMaxW);
        if (titleLines.length <= 3) break;
        titleFont -= 4;
    }
    titleLines = titleLines.slice(0, 3);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
    titleLines.forEach((ln, idx) => {
        ctx.fillText(truncateLineToWidth(ctx, ln, rMaxW), rx, curY + titleFont * 0.8 + idx * Math.round(titleFont * 1.12));
    });
    curY += titleLines.length * Math.round(titleFont * 1.12) + 28;

    // Panel Glass Penulis (Auto-fit snug sesuai panjang nama)
    const authorBox = drawAutoFitAuthorGlass(ctx, rx, curY, rMaxW, cfg.tagline || 'karya', authorDisplay, p, {
        fontLarge: 34,
        fontSmall: 26,
        minW: 156
    });
    curY += authorBox.height + 24;

    // Pill Genre Glass (info ringan saja — tanpa harga/spesifikasi)
    if (cfg.jenis) {
        drawGlassPill(ctx, rx, curY, String(cfg.jenis).trim(), p, {
            font: '700 20px "Plus Jakarta Sans", sans-serif',
            height: 44,
            padX: 20,
            maxW: rMaxW
        });
    }

    // 5. Kartu Glass Cuplikan / Blurb Bawah (1 paragraf utuh)
    const bx = 76, by = 852, bw = 928, bh = 382;
    drawGlassPanel(ctx, bx, by, bw, bh, 26, dark, { shadowBlur: 28, shadowY: 12 });

    // Label kecil "CUPLIKAN SINOPSIS"
    ctx.fillStyle = p.ribbonBg;
    ctx.fillRect(bx + 42, by + 38, 44, 4);
    ctx.font = '800 15px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('CUPLIKAN SINOPSIS', bx + 98, by + 45);

    const rawBlurb = cfg.blurb || cfg.sinopsis || 'Sebuah karya terbaru yang tengah dipersiapkan dengan penuh ketelitian untuk menemani perjalanan membaca Anda. Nantikan kehadiran resminya bersama PT Cendekia Aksara Edukasi.';
    const blurbText = formatBlurbSingleParagraph(rawBlurb, { maxSentences: 6, maxWords: 78 }).text;

    const bTextW = bw - 84;
    const bMaxH = bh - 140;
    let bFont = 29;
    let bLines = [];
    let bLH = 44;
    while (bFont >= 19) {
        ctx.font = `500 ${bFont}px "Lora", Georgia, serif`;
        bLH = Math.round(bFont * 1.48);
        bLines = wrapTextLines(ctx, blurbText, bTextW);
        if (bLines.length * bLH <= bMaxH) break;
        bFont -= 2;
    }

    const bTotalH = bLines.length * bLH;
    const bStartY = by + 82 + (bMaxH - bTotalH) / 2 + bFont * 0.78;
    ctx.fillStyle = p.ink;
    ctx.font = `500 ${bFont}px "Lora", Georgia, serif`;
    bLines.forEach((ln, idx) => {
        ctx.fillText(ln, bx + 42, bStartY + idx * bLH);
    });

    ctx.fillStyle = p.muted;
    ctx.font = 'italic 600 18px "Lora", Georgia, serif';
    ctx.fillText('Nantikan terbit resminya hanya di PT Cendekia Aksara Edukasi', bx + 42, by + bh - 34, bTextW);

    // 6. Footer website saja
    drawMinimalPosterFooter(ctx, p, 'right');
}

/* ============================================================
   RENDER POSTER PRODUKSI SLIDE 1 (1080 x 1350) — "TELAH TERBIT"
   Semua info dalam panel glass, penulis auto-fit, QR form order di bawah cover
   ============================================================ */
export function drawPosterSlide1(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    const ctx = setupScaledCanvas(canvas, 1080, 1350, cfg.renderScale);
    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const dark = isDarkPalette(p);
    const authorDisplay = formatAuthorDisplay(cfg.penulis || 'Nama Penulis');

    // 1. Latar bersih penuh
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // 2. Aksen geometris lembut kiri atas
    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(760, 0);
    ctx.quadraticCurveTo(460, 210, 0, 560);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Header resmi: logo + PT Cendekia Aksara Edukasi
    drawMinimalPosterHeader(ctx, p, assets.logoImg, '1 / 2');

    // 4. Slot Cover #2 — Pojok kiri bawah, miring +9°, fisik Softcover/Hardcover
    ctx.save();
    ctx.translate(212, 1225);
    ctx.rotate(9 * Math.PI / 180);
    drawPhysicalBookMockup(ctx, -255, -197, 510, 395, assets.coverImg, cfg, authorDisplay, {
        alignY: 0.08,
        shadowOffsetX: 6,
        shadowOffsetY: 12,
        shadowBlur: 32
    });
    ctx.restore();

    // 5. Slot Cover #1 — Cover utama kanan (efek buku fisik Softcover/Hardcover)
    const coverX = 548, coverY = 182, coverW = 446, coverH = 656;
    drawPhysicalBookMockup(ctx, coverX, coverY, coverW, coverH, assets.coverImg, cfg, authorDisplay, {
        alignY: 0.5,
        shadowOffsetX: -10,
        shadowOffsetY: 18,
        shadowBlur: 40
    });

    const bmOn = Boolean(cfg.addons?.bookmark?.enabled);
    const gcOn = Boolean(cfg.addons?.ganci?.enabled);
    const exOn = Boolean(cfg.addons?.extra?.enabled);

    // 6. Add-on Bookmark (miring -12° di tepi kiri-bawah cover utama)
    if (bmOn) {
        ctx.save();
        ctx.translate(536, 748);
        ctx.rotate(-12 * Math.PI / 180);
        const bw = 122, bh = 388;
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
            drawKeychainMockup(ctx, 790, 998, 82, gImg, assets.logoImg);
        } else {
            drawKeychainMockup(ctx, 646, 976, 84, gImg, assets.logoImg);
        }
    }

    // 8. Add-on Extra (stiker / postcard / bonus custom)
    if (exOn) {
        const exX = gcOn ? 928 : 922;
        const exY = gcOn ? 1002 : 982;
        const exW = 124, exH = 146;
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

    // 9. Blok Teks Kiri — Judul + Glass "TELAH TERBIT" + Glass Author (auto-fit) + Glass Genre/Spec + Harga
    const textX = 68;
    const textMaxW = bmOn ? 388 : 444;
    const poOn = Boolean(cfg.preorder?.enabled);
    const poPrice = Math.max(0, Math.round(Number(cfg.preorder?.price) || 0));
    const poRange = formatPreorderDateRange(cfg.preorder?.start, cfg.preorder?.end);

    let curY = 182;

    // Judul Buku di kiri atas
    const titleStr = String(cfg.judul || 'Judul Buku').trim();
    let titleFont = 42;
    let titleLines = [];
    while (titleFont >= 28) {
        ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
        titleLines = wrapTextLines(ctx, titleStr, textMaxW);
        if (titleLines.length <= 2) break;
        titleFont -= 3;
    }
    titleLines = titleLines.slice(0, 2);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
    titleLines.forEach((ln, idx) => {
        ctx.fillText(truncateLineToWidth(ctx, ln, textMaxW), textX, curY + titleFont * 0.8 + idx * Math.round(titleFont * 1.12));
    });
    curY += titleLines.length * Math.round(titleFont * 1.12) + 18;

    // Pill glass "TELAH TERBIT" tepat di bawah judul (+ PO pill bila aktif)
    const statusPill = drawGlassPill(ctx, textX, curY, 'TELAH TERBIT', p, {
        font: '800 14.5px "Plus Jakarta Sans", sans-serif',
        height: 36,
        padX: 16,
        dotColor: '#059669',
        textColor: p.ink,
        maxW: textMaxW
    });
    if (poOn) {
        const poShort = poRange ? `PO • ${poRange}` : 'PRE-ORDER';
        const availAfter = textMaxW - statusPill.width - 10;
        if (availAfter >= 135) {
            drawGlassPill(ctx, textX + statusPill.width + 10, curY, poShort, p, {
                font: '800 13.5px "Plus Jakarta Sans", sans-serif',
                height: 36,
                padX: 14,
                tint: p.ribbonBg,
                tintAlpha: 0.16,
                textColor: p.ribbonBg,
                maxW: availAfter
            });
            curY += 54;
        } else {
            curY += 46;
            drawGlassPill(ctx, textX, curY, poRange ? `PRE-ORDER • ${poRange}` : 'PRE-ORDER', p, {
                font: '800 14px "Plus Jakarta Sans", sans-serif',
                height: 36,
                padX: 16,
                tint: p.ribbonBg,
                tintAlpha: 0.16,
                textColor: p.ribbonBg,
                maxW: textMaxW
            });
            curY += 54;
        }
    } else {
        curY += 56;
    }

    // Panel Glass Tagline & Penulis (AUTO-FIT mengikuti panjang nama!)
    const authorBox = drawAutoFitAuthorGlass(ctx, textX, curY, textMaxW, cfg.tagline || 'karya terbaru', authorDisplay, p, {
        fontLarge: 34,
        fontSmall: 26,
        minW: 152
    });
    curY += authorBox.height + 20;

    // Glass Pill Genre (latar glass serasi seperti panel nama)
    const genreLabel = String(cfg.jenis || 'Novel').trim();
    drawGlassPill(ctx, textX, curY, genreLabel, p, {
        font: '700 20px "Plus Jakarta Sans", sans-serif',
        height: 44,
        padX: 18,
        tint: p.accent1,
        tintAlpha: dark ? 0.14 : 0.28,
        textColor: p.ink,
        maxW: textMaxW
    });
    curY += 58;

    // Glass Pill Spesifikasi ringkas (halaman & jenis cover)
    const specLabel = `${cfg.halaman || '148'} halaman  •  ${cfg.jenisCover || 'Softcover'}`;
    drawGlassPill(ctx, textX, curY, specLabel, p, {
        font: '600 18px "Plus Jakarta Sans", sans-serif',
        height: 40,
        padX: 16,
        textColor: p.muted,
        maxW: textMaxW
    });
    curY += 66;

    // Harga Proporsional ("Plus Jakarta Sans" 800) + Coretan Diskon Pre-Order
    const normalNum = Math.max(0, Math.round(Number(cfg.harga) || 0));
    const normalStr = 'Rp' + normalNum.toLocaleString('id-ID');
    let priceBottomY = curY;

    if (poOn && poPrice > 0) {
        ctx.save();
        ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = p.muted;
        ctx.fillText(normalStr, textX, curY);
        const nw = ctx.measureText(normalStr).width;
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(textX - 2, curY - 9);
        ctx.lineTo(textX + nw + 4, curY - 11);
        ctx.stroke();
        ctx.restore();

        const poStr = 'Rp' + poPrice.toLocaleString('id-ID');
        let poFont = 60;
        ctx.font = `800 ${poFont}px "Plus Jakarta Sans", sans-serif`;
        while (ctx.measureText(poStr).width > textMaxW && poFont > 38) {
            poFont -= 4;
            ctx.font = `800 ${poFont}px "Plus Jakarta Sans", sans-serif`;
        }
        ctx.fillStyle = p.ink;
        ctx.fillText(poStr, textX, curY + poFont + 2);
        priceBottomY = curY + poFont + 20;
    } else {
        let pFont = 60;
        ctx.font = `800 ${pFont}px "Plus Jakarta Sans", sans-serif`;
        while (ctx.measureText(normalStr).width > textMaxW && pFont > 38) {
            pFont -= 4;
            ctx.font = `800 ${pFont}px "Plus Jakarta Sans", sans-serif`;
        }
        ctx.fillStyle = p.ink;
        ctx.fillText(normalStr, textX, curY + 26);
        priceBottomY = curY + 46;
    }

    // Bonus pill glass hanya muncul jika add-on aktif atau bonusText diisi
    let bonusLine = String(cfg.bonusText || '').trim();
    if (!bonusLine) {
        const list = [];
        if (bmOn) list.push(String(cfg.addons.bookmark.label || 'bookmark').toLowerCase());
        if (gcOn) list.push(String(cfg.addons.ganci.label || 'ganci').toLowerCase());
        if (exOn) list.push(String(cfg.addons.extra.label || 'bonus').toLowerCase());
        if (list.length) bonusLine = '+ Free ' + list.join(' & ');
    }
    if (bonusLine) {
        drawGlassPill(ctx, textX, priceBottomY, bonusLine, p, {
            font: '700 17px "Plus Jakarta Sans", sans-serif',
            height: 36,
            padX: 16,
            tint: p.ribbonBg,
            tintAlpha: 0.14,
            textColor: p.ribbonBg,
            maxW: textMaxW
        });
    }

    // 10. Kartu Glass QR Pembelian Form di Slide 1 (sebelah cover bawah kanan)
    if (assets.orderQrImg) {
        const hasLowerAddon = gcOn || exOn;
        const qx = 548;
        const qw = 446;
        const qy = hasLowerAddon ? 1142 : 918;
        const qh = hasLowerAddon ? 128 : 156;
        const qrSize = hasLowerAddon ? 100 : 124;

        drawGlassPanel(ctx, qx, qy, qw, qh, 20, dark, { shadowBlur: 22, shadowY: 8 });

        const qrPad = Math.round((qh - qrSize) / 2);
        ctx.fillStyle = '#ffffff';
        roundedRectPath(ctx, qx + qrPad, qy + qrPad, qrSize, qrSize, 10);
        ctx.fill();
        ctx.drawImage(assets.orderQrImg, qx + qrPad + 4, qy + qrPad + 4, qrSize - 8, qrSize - 8);

        const qtx = qx + qrPad + qrSize + 18;
        const qtMax = qw - (qrPad + qrSize + 32);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = p.ribbonBg;
        ctx.font = `800 ${hasLowerAddon ? 14.5 : 16}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(poOn ? 'SCAN PRE-ORDER' : 'SCAN FORM ORDER', qtx, qy + (hasLowerAddon ? 38 : 48), qtMax);

        ctx.fillStyle = p.muted;
        ctx.font = `500 ${hasLowerAddon ? 12.5 : 13.5}px "Plus Jakarta Sans", sans-serif`;
        wrapTextLines(ctx, 'Pesan cepat lewat formulir resmi QRIS & ongkir otomatis.', qtMax).slice(0, 2).forEach((ln, i) => {
            ctx.fillText(ln, qtx, qy + (hasLowerAddon ? 60 : 72) + i * 17);
        });

        const shortSlug = String(cfg.orderFormSlug || '').trim();
        ctx.fillStyle = p.ink;
        ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLineToWidth(ctx, shortSlug ? `edu-cendekia.my.id/f/${shortSlug}` : 'www.edu-cendekia.my.id/formulir', qtMax), qtx, qy + qh - (hasLowerAddon ? 20 : 26));
    }

    // 11. Footer minimalis: website saja
    drawMinimalPosterFooter(ctx, p, 'right');
}

/* ============================================================
   RENDER POSTER PRODUKSI SLIDE 2 (1080 x 1350) — BLURB + QR ORDER + SHOPEE
   Bagian bawah diperluas menampilkan QR pemesanan & daftar kanal resmi (Shopee, WA, Web)
   ============================================================ */
export function drawPosterSlide2(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    const ctx = setupScaledCanvas(canvas, 1080, 1350, cfg.renderScale);
    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const dark = isDarkPalette(p);
    const authorDisplay = formatAuthorDisplay(cfg.penulis || 'Nama Penulis');
    const poOn = Boolean(cfg.preorder?.enabled);

    // 1. Latar bersih penuh
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // 2. Aksen lengkung lembut kanan atas & kiri bawah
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

    // 3. Header resmi: logo + PT Cendekia Aksara Edukasi
    drawMinimalPosterHeader(ctx, p, assets.logoImg, '2 / 2');

    // 4. Slot Cover #3 — Kanan atas (efek fisik Softcover/Hardcover)
    const cx = 656, cy = 166, cw = 356, ch = 524;
    drawPhysicalBookMockup(ctx, cx, cy, cw, ch, assets.coverImg, cfg, authorDisplay, {
        alignY: 0.5,
        shadowOffsetX: -10,
        shadowOffsetY: 16,
        shadowBlur: 38
    });

    // 5. Kartu Glass Blurb / Tentang Buku — Kiri atas (maksimal 1 paragraf utuh)
    const bx = 68, by = 166, bw = 556, bh = 524;
    drawGlassPanel(ctx, bx, by, bw, bh, 24, dark, { shadowBlur: 24, shadowY: 10 });

    ctx.fillStyle = p.ribbonBg;
    ctx.fillRect(bx + 36, by + 38, 44, 4);
    ctx.font = '800 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('TENTANG BUKU', bx + 92, by + 44);

    const rawBlurb = cfg.blurb || cfg.sinopsis || 'Sebuah perjalanan kata yang menghadirkan refleksi mendalam tentang harapan, persahabatan, dan keberanian melangkah. Diterbitkan secara eksklusif oleh PT Cendekia Aksara Edukasi untuk menemani setiap ruang baca Anda.';
    const blurbInfo = formatBlurbSingleParagraph(rawBlurb, { maxSentences: 7, maxWords: 80 });
    const blurbText = blurbInfo.text;

    const maxW = bw - 72;
    const maxH = bh - 150;
    let fontSize = 29;
    let lines = [];
    let lineHeight = 42;
    while (fontSize >= 19) {
        ctx.font = `500 ${fontSize}px "Lora", "Playfair Display", Georgia, serif`;
        lineHeight = Math.round(fontSize * 1.46);
        lines = wrapTextLines(ctx, blurbText, maxW);
        if (lines.length * lineHeight <= maxH) break;
        fontSize -= 2;
    }

    const totalH = lines.length * lineHeight;
    const startY = by + 76 + (maxH - totalH) / 2 + fontSize * 0.76;
    ctx.fillStyle = p.ink;
    ctx.font = `500 ${fontSize}px "Lora", "Playfair Display", Georgia, serif`;
    lines.forEach((ln, idx) => {
        ctx.fillText(ln, bx + 36, startY + idx * lineHeight);
    });

    // Atribusi tenang di bawah blurb
    ctx.fillStyle = p.muted;
    ctx.font = 'italic 500 19px "Lora", Georgia, serif';
    ctx.fillText(truncateLineToWidth(ctx, `— ${cfg.judul || 'Judul Buku'} (${authorDisplay})`, maxW), bx + 36, by + bh - 34);

    // 6. Panel Glass Bawah Diperluas: QR Pembelian Form (Kiri) + Kanal Resmi Shopee/WA/Web (Kanan)
    const px = 68, py = 740, pw = 944, ph = 502;
    drawGlassPanel(ctx, px, py, pw, ph, 26, dark, { shadowBlur: 28, shadowY: 12 });

    // Divider halus tengah
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.10)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 422, py + 42);
    ctx.lineTo(px + 422, py + ph - 42);
    ctx.stroke();
    ctx.restore();

    // Kolom Kiri: QR Formulir Pemesanan Lebih Besar & Jelas
    const qCenterX = px + 211;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = p.ribbonBg;
    ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(poOn ? 'SCAN FORMULIR PRE-ORDER' : 'SCAN FORMULIR PEMESANAN', qCenterX, py + 62);

    const qrBoxSize = 236;
    const qrX = qCenterX - qrBoxSize / 2;
    const qrY = py + 86;
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.14)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#ffffff';
    roundedRectPath(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 18);
    ctx.fill();
    ctx.restore();

    if (assets.orderQrImg) {
        ctx.drawImage(assets.orderQrImg, qrX + 12, qrY + 12, qrBoxSize - 24, qrBoxSize - 24);
    } else {
        ctx.fillStyle = '#64748b';
        ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('QR Formulir Resmi', qCenterX, qrY + qrBoxSize / 2);
    }

    const shortSlug = String(cfg.orderFormSlug || '').trim();
    const formUrlTxt = shortSlug ? `edu-cendekia.my.id/f/${shortSlug}` : 'www.edu-cendekia.my.id/formulir';
    ctx.font = '700 13.5px "Plus Jakarta Sans", sans-serif';
    const urlPillW = Math.min(368, Math.ceil(ctx.measureText(formUrlTxt).width + 32));
    drawGlassPanel(ctx, qCenterX - urlPillW / 2, qrY + qrBoxSize + 20, urlPillW, 38, 19, dark, { shadowBlur: 10, shadowY: 3 });
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateLineToWidth(ctx, formUrlTxt, urlPillW - 20), qCenterX, qrY + qrBoxSize + 39);

    ctx.fillStyle = p.muted;
    ctx.textBaseline = 'alphabetic';
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Pembayaran QRIS Otomatis &', qCenterX, qrY + qrBoxSize + 84);
    ctx.fillText('Cek Ongkir Langsung (J&T / JNE / POS)', qCenterX, qrY + qrBoxSize + 105);

    // Kolom Kanan: Tersedia di Shopee & Kanal Resmi
    const rx = px + 458;
    const rw = pw - 494;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = p.ribbonBg;
    ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TERSEDIA DI KANAL RESMI', rx, py + 62);

    const shopeeOn = Boolean(cfg.status?.sudahShopee);
    const channels = [
        {
            type: 'shopee',
            title: 'Shopee',
            sub: shopeeOn ? 'Tersedia Sekarang • Cendekia Aksara' : 'Cendekia Aksara Official Shop',
            badge: shopeeOn ? 'AKTIF' : 'OFFICIAL',
            badgeColor: '#EE4D2D'
        },
        {
            type: 'wa',
            title: 'WhatsApp Redaksi',
            sub: String(cfg.waPemesanan || DEFAULT_ORDER_WA).trim(),
            badge: 'CHAT',
            badgeColor: '#16a34a'
        },
        {
            type: 'web',
            title: 'Website & Katalog',
            sub: 'www.edu-cendekia.my.id',
            badge: 'RESMI',
            badgeColor: p.ribbonBg || '#003366'
        }
    ];

    let rowY = py + 88;
    channels.forEach(ch => {
        const rowH = 92;
        drawGlassPanel(ctx, rx, rowY, rw, rowH, 16, dark, {
            fill: dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.62)',
            shadowBlur: 12,
            shadowY: 4
        });

        const iconX = rx + 18;
        const iconY = rowY + (rowH - 46) / 2;
        if (ch.type === 'shopee') drawShopeeIcon(ctx, iconX, iconY, 46);
        else if (ch.type === 'wa') drawWhatsAppIcon(ctx, iconX, iconY, 46);
        else drawWebIcon(ctx, iconX, iconY, 46, p.ribbonBg || '#003366');

        ctx.fillStyle = p.ink;
        ctx.font = '800 20px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(ch.title, iconX + 60, rowY + 41, rw - 178);

        ctx.fillStyle = p.muted;
        ctx.font = '600 14.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLineToWidth(ctx, ch.sub, rw - 178), iconX + 60, rowY + 66);

        // Mini pill kanan
        ctx.font = '800 11.5px "Plus Jakarta Sans", sans-serif';
        const bW = Math.ceil(ctx.measureText(ch.badge).width + 20);
        roundedRectPath(ctx, rx + rw - bW - 16, rowY + (rowH - 26) / 2, bW, 26, 13);
        ctx.fillStyle = ch.badgeColor;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch.badge, rx + rw - bW / 2 - 16, rowY + rowH / 2 + 0.5);

        rowY += rowH + 16;
    });

    // Baris info tambahan ringkas (Pre-Order / Edisi)
    const noteStr = poOn && formatPreorderDateRange(cfg.preorder?.start, cfg.preorder?.end)
        ? `Periode PO: ${formatPreorderDateRange(cfg.preorder?.start, cfg.preorder?.end)} • J&T / JNE / POS`
        : `${cfg.halaman || '148'} halaman • ${cfg.jenisCover || 'Softcover'} • J&T / JNE / POS`;
    ctx.fillStyle = p.muted;
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(truncateLineToWidth(ctx, noteStr, rw), rx, py + ph - 34);

    // 7. Footer minimalis: website saja (pojok kiri bawah)
    drawMinimalPosterFooter(ctx, p, 'left');
}

/* ============================================================
   RENDER POSTER PASCAPRODUKSI (1080 x 1350) — 1 SLIDE ("INTIP ISI BUKU")
   Judul kiri atas, Penulis (auto-fit glass) & Harga di kanan atas,
   Buku novel terbuka miring 2 halaman (kiri & kanan beda sumber)
   ============================================================ */
export function drawPosterPascaproduksi(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    const ctx = setupScaledCanvas(canvas, 1080, 1350, cfg.renderScale);
    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const dark = isDarkPalette(p);
    const authorDisplay = formatAuthorDisplay(cfg.penulis || 'Nama Penulis');

    // 1. Latar bersih + aksen lembut
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    ctx.save();
    ctx.fillStyle = p.accent1;
    ctx.beginPath();
    ctx.moveTo(1080, 0);
    ctx.lineTo(380, 0);
    ctx.quadraticCurveTo(640, 260, 1080, 560);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.accent2;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(0, 1350);
    ctx.lineTo(620, 1350);
    ctx.quadraticCurveTo(260, 1140, 0, 860);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 2. Header resmi: logo + PT Cendekia Aksara Edukasi
    drawMinimalPosterHeader(ctx, p, assets.logoImg, 'INTIP ISI BUKU');

    // 3. Kiri Atas: Glass spec pill + Judul Buku besar
    const lx = 68;
    const lMaxW = 544;
    let ly = 152;

    const topPillTxt = `${cfg.jenis || 'Novel'}  •  ${cfg.halaman || '148'} hlm  •  ${cfg.jenisCover || 'Softcover'}`;
    drawGlassPill(ctx, lx, ly, topPillTxt, p, {
        font: '700 16px "Plus Jakarta Sans", sans-serif',
        height: 38,
        padX: 16,
        dotColor: p.ribbonBg,
        maxW: lMaxW
    });
    ly += 60;

    const titleStr = String(cfg.judul || 'Judul Buku').trim();
    let titleFont = 52;
    let titleLines = [];
    while (titleFont >= 32) {
        ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
        titleLines = wrapTextLines(ctx, titleStr, lMaxW);
        if (titleLines.length <= 3) break;
        titleFont -= 4;
    }
    titleLines = titleLines.slice(0, 3);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
    titleLines.forEach((ln, idx) => {
        ctx.fillText(truncateLineToWidth(ctx, ln, lMaxW), lx, ly + titleFont * 0.8 + idx * Math.round(titleFont * 1.12));
    });

    // Sub-keterangan tenang di bawah judul
    const subY = ly + titleLines.length * Math.round(titleFont * 1.12) + 22;
    drawGlassPill(ctx, lx, subY, 'Cuplikan Layout Halaman Dalam', p, {
        font: '600 15.5px "Plus Jakarta Sans", sans-serif',
        height: 34,
        padX: 14,
        textColor: p.muted,
        maxW: lMaxW
    });

    // 4. Kanan Atas (di samping judul): Glass Penulis auto-fit + Glass Harga
    const rx = 626;
    const rMaxW = 386;
    const authorBox = drawAutoFitAuthorGlass(ctx, rx, 152, rMaxW, cfg.tagline || 'karya', authorDisplay, p, {
        alignRight: true,
        fontLarge: 28,
        fontSmall: 22,
        minW: 148,
        padX: 20
    });

    const poOn = Boolean(cfg.preorder?.enabled);
    const poPrice = Math.max(0, Math.round(Number(cfg.preorder?.price) || 0));
    const normalNum = Math.max(0, Math.round(Number(cfg.harga) || 0));
    const showPriceNum = poOn && poPrice > 0 ? poPrice : normalNum;
    const priceMainTxt = 'Rp' + showPriceNum.toLocaleString('id-ID');

    ctx.save();
    ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
    const priceTextW = ctx.measureText(priceMainTxt).width;
    const priceLabelTxt = poOn && poPrice > 0 ? `HARGA PO (Normal Rp${normalNum.toLocaleString('id-ID')})` : 'HARGA RESMI';
    ctx.font = '800 11.5px "Plus Jakarta Sans", sans-serif';
    const lblTextW = ctx.measureText(priceLabelTxt).width;
    const priceBoxW = Math.min(rMaxW, Math.max(158, Math.ceil(Math.max(priceTextW, lblTextW) + 40)));
    const priceBoxH = 78;
    const priceBoxX = rx + rMaxW - priceBoxW;
    const priceBoxY = authorBox.y + authorBox.height + 16;

    drawGlassPanel(ctx, priceBoxX, priceBoxY, priceBoxW, priceBoxH, 18, dark, {
        tint: p.ribbonBg,
        tintAlpha: 0.14,
        shadowBlur: 18,
        shadowY: 7
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = p.ribbonBg;
    ctx.font = '800 11.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(truncateLineToWidth(ctx, priceLabelTxt, priceBoxW - 36), priceBoxX + 18, priceBoxY + 26);

    ctx.fillStyle = p.ink;
    ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(truncateLineToWidth(ctx, priceMainTxt, priceBoxW - 36), priceBoxX + 18, priceBoxY + 62);
    ctx.restore();

    // 5. Mockup Novel Terbuka 2 Halaman Miring (kanan-bawah, kiri & kanan beda sumber gambar!)
    drawOpenBookSpreadMockup(
        ctx,
        594,
        848,
        404,
        578,
        -6.5,
        assets.layoutLeftImg || null,
        assets.layoutRightImg || null,
        cfg,
        p
    );

    // 6. Strip glass bawah bersih tanpa tabrakan dengan buku miring
    const stripY = 1238, stripH = 68;
    drawGlassPanel(ctx, 68, stripY, 944, stripH, 20, dark, { shadowBlur: 18, shadowY: 6 });
    drawShopeeIcon(ctx, 88, stripY + 13, 42);
    ctx.fillStyle = p.ink;
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Tersedia di Shopee & Formulir Resmi Cendekia', 142, stripY + stripH / 2 + 1, 520);

    ctx.fillStyle = p.muted;
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('www.edu-cendekia.my.id', 990, stripY + stripH / 2 + 1);
}

/* ============================================================
   RENDER SERTIFIKAT FORMAL (1240 x 1754 — A4 PORTRAIT)
   100% Identitas Resmi PT Cendekia Aksara Edukasi (Non-Instansi Pemerintah)
   ============================================================ */
export function drawFormalCertificate(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    const ctx = setupScaledCanvas(canvas, 1240, 1754, cfg.renderScale);
    const isBuku = cfg.certCategory === 'buku';
    const NAVY = '#0f2440';
    const GOLD = '#b4924c';
    const GOLD_LT = '#e8cb78';

    // 1. Latar perkamen + batik kawung samar + gelombang pengaman guilloché
    const bgGrad = ctx.createRadialGradient(620, 820, 120, 620, 877, 1100);
    bgGrad.addColorStop(0, '#fdfaf1');
    bgGrad.addColorStop(0.65, '#f6eed9');
    bgGrad.addColorStop(1, '#eadbb9');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1240, 1754);
    drawKawungPattern(ctx, 76, 76, 1088, 1602, 62, { fill: 'rgba(180,146,76,0.05)', seed: 'rgba(253,250,241,0.5)' });
    drawSecurityWaveField(ctx, 76, 76, 1088, 1602);

    // 2. Watermark roset guilloché besar + logo samar
    drawGuillocheRosette(ctx, 620, 930, { radius: 390, innerRadius: 160, petals: 24, strands: 7, layers: 3, color: 'rgba(165,130,68,0.11)', lineWidth: 0.8 });
    drawGuillocheRosette(ctx, 620, 930, { radius: 150, innerRadius: 40, petals: 12, strands: 6, layers: 2, color: 'rgba(165,130,68,0.10)', lineWidth: 0.7 });
    if (assets.logoImg) {
        ctx.save();
        ctx.globalAlpha = 0.07;
        ctx.drawImage(assets.logoImg, 480, 790, 280, 280);
        ctx.restore();
    }

    // 3. Bingkai pita navy + tali guilloché emas + blok sudut kawung
    const bandGrad = ctx.createLinearGradient(0, 0, 1240, 1754);
    bandGrad.addColorStop(0, '#0b1c33');
    bandGrad.addColorStop(0.5, '#173459');
    bandGrad.addColorStop(1, '#0b1c33');
    ctx.save();
    ctx.beginPath();
    ctx.rect(24, 24, 1192, 1706);
    ctx.rect(64, 64, 1112, 1626);
    ctx.fillStyle = bandGrad;
    ctx.fill('evenodd');
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 1192, 1706);
    ctx.strokeRect(64, 64, 1112, 1626);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(29, 29, 1182, 1696);
    ctx.strokeRect(59, 59, 1122, 1636);
    ctx.restore();
    const rope = { amp: 7, wavelength: 22, strands: 3, colors: ['rgba(232,203,120,0.95)', 'rgba(196,160,74,0.8)'], lineWidth: 1 };
    drawGuillocheBand(ctx, 66, 44, 1174, 44, rope);
    drawGuillocheBand(ctx, 66, 1710, 1174, 1710, rope);
    drawGuillocheBand(ctx, 44, 66, 44, 1688, rope);
    drawGuillocheBand(ctx, 1196, 66, 1196, 1688, rope);
    [[44, 44], [1196, 44], [44, 1710], [1196, 1710]].forEach(([x, y]) => {
        ctx.save();
        ctx.fillStyle = NAVY;
        ctx.fillRect(x - 20, y - 20, 40, 40);
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x - 17, y - 17, 34, 34);
        ctx.restore();
        drawKawungMotif(ctx, x, y, 14, { fill: GOLD_LT, seed: NAVY, dot: GOLD_LT });
    });
    ctx.save();
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(72, 72, 1096, 1610);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(76, 76, 1088, 1602);
    ctx.restore();
    drawMicrotextLine(ctx, 72, 1168, 68, 'PT CENDEKIA AKSARA EDUKASI • SERTIFIKAT RESMI PENERBIT CENDEKIA AKSARA', { size: 4.4, color: 'rgba(15,36,64,0.6)' });
    drawMicrotextLine(ctx, 72, 1168, 1686, 'DOKUMEN TERLEGALISIR • CASE VERIFIED • WWW.EDU-CENDEKIA.MY.ID', { size: 4.4, color: 'rgba(15,36,64,0.6)' });
    drawTumpalVertical(ctx, 76, 124, 1530, 1);
    drawTumpalVertical(ctx, 1164, 124, 1530, -1);

    // 4. Awan Mega Mendung di kedua sudut atas
    drawMegaMendung(ctx, 182, 150, 0.62);
    drawMegaMendung(ctx, 1058, 150, 0.62, { flip: true });

    // 5. Pita guilloché melengkung berliuk di bawah lambang (2 lapis)
    const ribbonBase = (t) => {
        const x = 250 + 740 * t;
        const u = (x - 620) / 370;
        return { x, y: 112 + 132 * (1 - u * u) };
    };
    drawGuillocheRibbon(ctx, ribbonBase, { strands: 6, amp: 15, waves: 16, steps: 900, colors: ['rgba(180,146,76,0.6)', 'rgba(94,128,108,0.5)', 'rgba(15,36,64,0.3)'], lineWidth: 0.8 });
    drawGuillocheRibbon(ctx, (t) => { const p = ribbonBase(t); return { x: p.x, y: p.y + 22 }; }, { strands: 4, amp: 6, waves: 34, steps: 900, colors: ['rgba(180,146,76,0.5)', 'rgba(15,36,64,0.25)'], lineWidth: 0.6 });

    // 6a. Medali lambang: roset guilloché + daun salam + segel bergerigi + teks melingkar
    const MX = 620;
    const MY = 180;
    drawGuillocheRosette(ctx, MX, MY, { radius: 102, innerRadius: 76, petals: 30, strands: 8, layers: 1, color: 'rgba(180,146,76,0.65)', lineWidth: 0.6 });
    drawLaurelArc(ctx, MX, MY, 93, 100, 220, { color: GOLD, leafLen: 15, leafW: 5.5, count: 11 });
    drawLaurelArc(ctx, MX, MY, 93, 80, -40, { color: GOLD, leafLen: 15, leafW: 5.5, count: 11 });
    ctx.save();
    ctx.translate(MX, MY);
    const sealSpikes = 40;
    ctx.beginPath();
    for (let i = 0; i <= sealSpikes * 2; i++) {
        const a = (i * Math.PI) / sealSpikes;
        const r = i % 2 === 0 ? 81 : 75;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    const medalFoil = ctx.createLinearGradient(-80, -80, 80, 80);
    medalFoil.addColorStop(0, '#f6e08e');
    medalFoil.addColorStop(0.4, '#c9a23a');
    medalFoil.addColorStop(0.65, '#f1d77a');
    medalFoil.addColorStop(1, '#94721c');
    ctx.fillStyle = medalFoil;
    ctx.fill();
    ctx.strokeStyle = '#7d5f12';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 73, 0, Math.PI * 2);
    ctx.fillStyle = NAVY;
    ctx.fill();
    ctx.strokeStyle = '#f3da7b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 61, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    drawTextOnArc(ctx, 'PT CENDEKIA AKSARA EDUKASI', MX, MY, 67, -90, { font: '800 8.6px "Plus Jakarta Sans", sans-serif', color: '#f3da7b', maxAngleDeg: 150 });
    drawTextOnArc(ctx, 'DEWAN REDAKSI & PENERBITAN', MX, MY, 67, 90, { font: '800 8.6px "Plus Jakarta Sans", sans-serif', color: '#f3da7b', bottom: true, maxAngleDeg: 150 });
    fillDiamond(ctx, MX - 67, MY, 3, '#f3da7b');
    fillDiamond(ctx, MX + 67, MY, 3, '#f3da7b');
    ctx.save();
    ctx.beginPath();
    ctx.arc(MX, MY, 59, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    if (assets.logoImg) {
        ctx.beginPath();
        ctx.arc(MX, MY, 55, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverFit(ctx, assets.logoImg, MX - 55, MY - 55, 110, 110, 0.5);
    }
    ctx.restore();

    // 6. Kop Lembaga & Judul Sertifikat
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = NAVY;
    ctx.font = '800 24px "Cinzel", "Playfair Display", Georgia, serif';
    ctx.fillText(String(cfg.publisherName || DEFAULT_PUBLISHER_NAME).toUpperCase(), 620, 306);
    ctx.font = '700 19px "Cinzel", "Playfair Display", Georgia, serif';
    ctx.fillStyle = '#7c5f28';
    const subLabel = 'DEWAN REDAKSI & PENERBITAN CENDEKIA AKSARA';
    ctx.fillText(subLabel, 620, 333);
    const subW = ctx.measureText(subLabel).width;
    fillDiamond(ctx, 620 - subW / 2 - 16, 326, 3.5, GOLD);
    fillDiamond(ctx, 620 + subW / 2 + 16, 326, 3.5, GOLD);

    // Judul Besar
    ctx.fillStyle = '#111827';
    ctx.font = '900 44px "Cinzel", "Playfair Display", Georgia, serif';
    ctx.fillText(
        isBuku ? 'SERTIFIKAT PENERBITAN KARYA' : 'SERTIFIKAT PENULIS RESMI',
        620,
        390
    );

    // Garis ganda formal penuh dari ujung ke ujung (x: 96..1144) + ornamen tengah
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(96, 408);
    ctx.lineTo(1144, 408);
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, 415);
    ctx.lineTo(1144, 415);
    ctx.stroke();
    ctx.save();
    ctx.fillStyle = '#f9f3e3';
    ctx.fillRect(554, 398, 132, 26);
    ctx.restore();
    drawOrnateDivider(ctx, 620, 411.5, 66, { color: GOLD, accent: NAVY, wedges: false });

    // Paragraf pengantar
    ctx.fillStyle = '#1f2937';
    ctx.font = '500 19.5px "Lora", Georgia, serif';
    const intro = isBuku
        ? 'Sebagai bukti pengesahan dan pencatatan karya sastra maupun literasi yang diterbitkan secara resmi melalui Penerbit Cendekia Aksara, dengan ini menerangkan bahwa:'
        : 'Sebagai bentuk pengakuan resmi atas dedikasi, kontribusi, dan penerbitan karya tulis bersama Penerbit Cendekia Aksara, dengan ini menerangkan bahwa:';
    const introLines = wrapTextLines(ctx, intro, 1020).slice(0, 2);
    introLines.forEach((ln, i) => ctx.fillText(ln, 620, 452 + i * 28));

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
    let curY = 514;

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
        const headGrad = ctx.createLinearGradient(tableLeft, barTop, tableRight, barTop);
        headGrad.addColorStop(0, 'rgba(15,36,64,0.11)');
        headGrad.addColorStop(1, 'rgba(15,36,64,0.02)');
        ctx.fillStyle = headGrad;
        ctx.fillRect(tableLeft, barTop, tableW, 30);
        ctx.fillStyle = NAVY;
        ctx.fillRect(tableLeft, barTop, 4, 30);
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(tableLeft, barTop + 30);
        ctx.lineTo(tableRight, barTop + 30);
        ctx.stroke();
        fillDiamond(ctx, tableRight - 16, barTop + 15, 4.5, GOLD);
        fillDiamond(ctx, tableRight - 30, barTop + 15, 2.6, GOLD);

        ctx.textAlign = 'left';
        ctx.font = '700 17.5px "Cinzel", "Lora", Georgia, serif';
        ctx.fillStyle = NAVY;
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
    ctx.save();
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 2;
    [[108, qrY - 6, 1, 1], [306, qrY - 6, -1, 1], [108, qrY + 192, 1, -1], [306, qrY + 192, -1, -1]].forEach(([x, y, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(x, y + sy * 22);
        ctx.lineTo(x, y);
        ctx.lineTo(x + sx * 22, y);
        ctx.stroke();
    });
    ctx.restore();
    drawGoldFoilSeal(ctx, 482, qrY + 92, 72, {
        logoImg: assets.logoImg,
        topText: 'SERTIFIKAT RESMI',
        bottomText: 'PENERBIT CENDEKIA AKSARA',
        ribbonColor: NAVY
    });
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

    // Cap bulat resmi penerbit (ink stamp)
    drawInkStamp(ctx, sigCenterX - 118, qrY + 128, 60, {
        topText: 'PT CENDEKIA AKSARA EDUKASI',
        bottomText: 'DIVISI REDAKSI',
        centerTop: 'TERVERIFIKASI',
        centerMain: 'CASE',
        centerBottom: 'PENERBIT RESMI'
    });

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

    // 11. Footer Legalitas CASE (garis penuh ujung ke ujung + mikroteks pengaman)
    drawMicrotextLine(ctx, 96, 1144, 1546, 'SERTIFIKAT INI DILINDUNGI MIKROTEKS PENGAMAN PT CENDEKIA AKSARA EDUKASI', { size: 4.6, color: 'rgba(15,36,64,0.55)' });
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
    const ctx = setupScaledCanvas(canvas, 1600, 1131, cfg.renderScale);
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

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(740, 0); ctx.lineTo(420, 1131); ctx.lineTo(0, 1131); ctx.closePath();
    ctx.clip();
    drawKawungPattern(ctx, 0, 0, 760, 1131, 72, { fill: colorWithAlpha(p.ribbonBg, 0.09), seed: colorWithAlpha(p.bg, 0.45) });
    ctx.restore();
    [[1600, 0, [[1600, 0], [1260, 0], [1600, 310]]], [1600, 1131, [[1600, 1131], [1160, 1131], [1600, 820]]]].forEach(([rx, ry, tri]) => {
        ctx.save();
        ctx.beginPath(); ctx.moveTo(tri[0][0], tri[0][1]); ctx.lineTo(tri[1][0], tri[1][1]); ctx.lineTo(tri[2][0], tri[2][1]); ctx.closePath();
        ctx.clip();
        drawGuillocheRosette(ctx, rx, ry, { radius: 330, innerRadius: 110, petals: 22, strands: 6, layers: 3, color: colorWithAlpha(p.ink || '#0f172a', 0.13), lineWidth: 0.7 });
        ctx.restore();
    });
    drawSecurityWaveField(ctx, 0, 0, 1600, 1131, { gap: 16, amp: 5, color1: colorWithAlpha(p.ink || '#0f172a', 0.035), color2: 'rgba(197,157,47,0.05)' });

    // Bingkai ganda ornamen emas/aksen + tali guilloché + sudut ukiran batik
    ctx.save();
    ctx.strokeStyle = '#c59d2f';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(24, 24, 1552, 1083);
    ctx.lineWidth = 1;
    ctx.strokeRect(30, 30, 1540, 1071);
    ctx.strokeRect(50, 50, 1500, 1031);
    ctx.strokeStyle = colorWithAlpha(p.ribbonBg, 0.6);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(56, 56, 1488, 1019);
    ctx.restore();
    const nfRope = { amp: 5, wavelength: 20, strands: 2, colors: ['rgba(197,157,47,0.95)', colorWithAlpha(p.ribbonBg, 0.7)], lineWidth: 0.9 };
    drawGuillocheBand(ctx, 54, 40, 1546, 40, nfRope);
    drawGuillocheBand(ctx, 54, 1091, 1546, 1091, nfRope);
    drawGuillocheBand(ctx, 40, 54, 40, 1077, nfRope);
    drawGuillocheBand(ctx, 1560, 54, 1560, 1077, nfRope);
    [[40, 40], [1560, 40], [40, 1091], [1560, 1091]].forEach(([x, y]) => {
        ctx.save();
        ctx.fillStyle = p.ribbonBg;
        ctx.fillRect(x - 12, y - 12, 24, 24);
        ctx.strokeStyle = '#c59d2f';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x - 12, y - 12, 24, 24);
        ctx.restore();
        drawKawungMotif(ctx, x, y, 9, { fill: '#e8cb78', seed: p.ribbonBg, dot: '#e8cb78' });
    });
    drawCornerFlourish(ctx, 62, 62, 1, 1, 86);
    drawCornerFlourish(ctx, 1538, 62, -1, 1, 86);
    drawCornerFlourish(ctx, 62, 1069, 1, -1, 86);
    drawCornerFlourish(ctx, 1538, 1069, -1, -1, 86);

    // Segel Emas Legalisir Medali (kanan atas)
    drawGoldFoilSeal(ctx, 1410, 182, 60, {
        logoImg: null,
        topText: 'TERLEGALISIR',
        bottomText: 'PENERBIT CENDEKIA AKSARA',
        centerLines: ['CASE', 'RESMI'],
        ribbonColor: p.ribbonBg
    });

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

    ctx.save();
    ctx.strokeStyle = '#c59d2f';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 9, cy - 9, cw + 18, ch + 18);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(cx - 14, cy - 14, cw + 28, ch + 28);
    [[cx - 14, cy - 14], [cx + cw + 14, cy - 14], [cx - 14, cy + ch + 14], [cx + cw + 14, cy + ch + 14]].forEach(([x, y]) => fillDiamond(ctx, x, y, 5, '#c59d2f'));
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

    // Roset guilloché + daun salam di belakang logo atas
    drawGuillocheRosette(ctx, rightCenterX, 132, { radius: 72, innerRadius: 48, petals: 24, strands: 6, layers: 1, color: 'rgba(197,157,47,0.6)', lineWidth: 0.6 });
    drawLaurelArc(ctx, rightCenterX, 132, 62, 125, 215, { color: '#c59d2f', leafLen: 11, leafW: 4.2, count: 8, stemWidth: 1.1 });
    drawLaurelArc(ctx, rightCenterX, 132, 62, 55, -35, { color: '#c59d2f', leafLen: 11, leafW: 4.2, count: 8, stemWidth: 1.1 });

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
    ctx.fillText(`APRESIASI KARYA • ${DEFAULT_PUBLISHER_BRAND.toUpperCase()}`, rightCenterX, 216);

    ctx.fillStyle = p.ink;
    ctx.font = '900 66px "Playfair Display", Georgia, serif';
    ctx.fillText(isBuku ? 'Sertifikat Buku' : 'Sertifikat Penulis', rightCenterX, 290);

    drawOrnateDivider(ctx, rightCenterX, 322, 200, { color: p.ribbonBg, accent: '#c59d2f' });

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

    // Garis bawah nama (ornate divider)
    drawOrnateDivider(ctx, rightCenterX, 506, 320, { color: colorWithAlpha(p.ribbonBg, 0.75), accent: p.ribbonBg });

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

    drawInkStamp(ctx, rightCenterX - 108, sy + 64, 52, {
        color: 'rgba(22,58,120,0.42)',
        topText: 'PT CENDEKIA AKSARA EDUKASI',
        bottomText: 'CASE • REDAKSI',
        centerTop: 'TERVERIFIKASI',
        centerMain: 'CA',
        centerBottom: 'PENERBIT RESMI'
    });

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

export async function loadGeneralPosterArchives() {
    const snap = await getDocs(collection(db, COLLECTIONS.generalPosters));
    return snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => toMillis(b.updatedAt || b.createdAtMs) - toMillis(a.updatedAt || a.createdAtMs));
}

export async function saveGeneralPosterArchive(record, existingId = null) {
    const data = {
        ...record,
        updatedAt: serverTimestamp(),
        updatedAtMs: Date.now()
    };
    if (existingId) {
        await setDoc(doc(db, COLLECTIONS.generalPosters, existingId), data, { merge: true });
        return existingId;
    }
    data.createdAt = serverTimestamp();
    data.createdAtMs = Date.now();
    const ref = await addDoc(collection(db, COLLECTIONS.generalPosters), data);
    return ref.id;
}

export async function deleteGeneralPosterArchive(id) {
    if (!id) return;
    await deleteDoc(doc(db, COLLECTIONS.generalPosters, id));
}

export async function loadPosterSchedules() {
    const snap = await getDocs(collection(db, COLLECTIONS.posterSchedules));
    return snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => toMillis(b.updatedAt || b.createdAtMs) - toMillis(a.updatedAt || a.createdAtMs));
}

export async function savePosterSchedule(record, existingId = null) {
    const data = {
        ...record,
        updatedAt: serverTimestamp(),
        updatedAtMs: Date.now()
    };
    if (existingId) {
        await setDoc(doc(db, COLLECTIONS.posterSchedules, existingId), data, { merge: true });
        return existingId;
    }
    data.createdAt = serverTimestamp();
    data.createdAtMs = Date.now();
    const ref = await addDoc(collection(db, COLLECTIONS.posterSchedules), data);
    return ref.id;
}

export async function deletePosterSchedule(id) {
    if (!id) return;
    await deleteDoc(doc(db, COLLECTIONS.posterSchedules, id));
}

export function triggerDataUrlDownload(dataUrl, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
}
