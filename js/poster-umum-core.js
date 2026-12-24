/* ==========================================================================
   CENDEKIA AKSARA — ENGINE 7 POSTER UMUM PENERBITAN (FEED 4:5 & STORY 9:16)
   Mendukung 7 template umum terpadu, Slide 1 & Slide 2 carousel, 10 add-on
   dinamis, mockup Softcover/Hardcover 3D, serta ekspor Super HD.
   ========================================================================== */

import {
    DEFAULT_PUBLISHER_NAME,
    DEFAULT_ORDER_WA,
    PUBLISHING_PALETTES,
    setupScaledCanvas,
    isDarkPalette,
    colorWithAlpha,
    roundedRectPath,
    wrapTextLines,
    truncateLineToWidth,
    drawGlassPanel,
    drawGlassPill,
    drawMinimalPosterHeader,
    drawMinimalPosterFooter,
    drawShopeeIcon,
    drawWhatsAppIcon,
    drawWebIcon,
    drawKawungPattern,
    drawGuillocheRosette,
    drawPhysicalBookMockup,
    formatRp
} from '/js/penerbitan-core.js';

export const GENERAL_POSTER_ADDONS = [
    { id: 'cover', label: 'Cover Buku 3D', desc: 'Tampilkan cover (mendukung Softcover & Hardcover tegas)', icon: 'fa-book' },
    { id: 'hkiBadge', label: 'Badge HKI DJKI', desc: 'Program tambahan terbatas Sertifikasi Hak Cipta DJKI', icon: 'fa-shield-halved' },
    { id: 'stages4', label: 'Strip 4 Tahap Promosi', desc: 'Praproduksi • Produksi PO • Layout • Video Cetak', icon: 'fa-timeline' },
    { id: 'benefitsChips', label: 'Chip Benefit Resmi', desc: 'QRCBN • Sertifikat Resmi • Editing • Layouting', icon: 'fa-circle-check' },
    { id: 'pricePromo', label: 'Badge Harga / Promo', desc: 'Harga normal tercoret & nominal promo/Rp 0', icon: 'fa-tags' },
    { id: 'quote', label: 'Blok Kutipan Sastra', desc: 'Highlight quote atau kalimat penekanan editorial', icon: 'fa-quote-left' },
    { id: 'deadline', label: 'Pill Batas / Kuota', desc: 'Pengingat batas waktu mingguan atau sisa slot', icon: 'fa-clock' },
    { id: 'qrOrder', label: 'Kode QR Tautan / WA', desc: 'Kotak QR scan untuk pendaftaran / pemesanan', icon: 'fa-qrcode' },
    { id: 'waShopee', label: 'Strip WA & Shopee', desc: 'Kontak resmi Redaksi 08895615630 & kanal Shopee', icon: 'fa-headset' },
    { id: 'swipeBadge', label: 'Petunjuk Geser (Swipe)', desc: 'Penanda carousel di sudut kanan bawah Slide 1', icon: 'fa-hand-pointer' }
];

export const GENERAL_POSTER_TYPES = [
    {
        id: 'paket_terbit',
        name: '1. Paket Penerbitan (Gratis / Reguler / Ekspres)',
        shortLabel: 'Paket Penerbitan',
        icon: 'fa-layer-group',
        badge: 'PROGRAM UTAMA',
        defaultPaletteId: 'cendekia-navy',
        defaultAddons: { benefitsChips: true, hkiBadge: true, waShopee: true, swipeBadge: true, deadline: true },
        defaults: {
            badgeText: 'PAKET PENERBITAN MINGGU INI',
            headline: 'Terbit Gratis di Cendekia Aksara',
            subheadline: 'Rp 0 biaya di awal! Fokus pelunasan lewat penjualan minimal 3 eksemplar dalam 1–2 bulan.',
            slide1Points: [
                'TERBIT GRATIS (Fokus Utama) | Skema piutang Rp 0 di muka • Dukungan maks. Rp 250.000 • Pelunasan jual min. 3 eks (1–2 bln)',
                'TERBIT REGULER (Rp 250.000) | Pembayaran di awal • Penulis langsung memperoleh eksemplar buku cetak',
                'TERBIT EKSPRES (Prioritas) | Jadwal terbit & cetak dipercepat dengan alur pendampingan intensif'
            ],
            slide2Title: 'Benefit Lengkap Setiap Penulis',
            slide2Points: [
                'QRCBN Resmi terdaftar (katalog PT Cendekia Aksara Edukasi)',
                'Sertifikat Buku Resmi & Sertifikat Penulis Resmi ber-QR',
                'Editing, Proofreading, Layouting, & Publikasi Profesional',
                'Promosi 4 Tahap + Program Terbatas Pendampingan HKI DJKI'
            ],
            quoteText: '"Setiap naskah layak diterbitkan dengan standar profesional tanpa terkendala biaya awal."',
            deadlineText: 'Kuota Terbit Gratis Batch Minggu Ini: Terbatas',
            promoLabel: 'BIAYA AWAL',
            priceNormal: 250000,
            pricePromo: 0
        }
    },
    {
        id: 'alur_4_tahap',
        name: '2. Alur & 4 Tahap Promosi Penerbitan',
        shortLabel: 'Alur 4 Tahap',
        icon: 'fa-route',
        badge: 'ALUR PROMOSI',
        defaultPaletteId: 'sage-botanical',
        defaultAddons: { stages4: true, benefitsChips: true, waShopee: true, swipeBadge: true },
        defaults: {
            badgeText: 'SISTEM PROMOSI 4 TAHAP',
            headline: 'Dari Naskah Mentah Jadi Buku Siap Promosi',
            subheadline: 'Setiap penulis program Terbit Gratis & Reguler mendapatkan 4 tahap materi promosi terstruktur.',
            slide1Points: [
                '1. Praproduksi | Naskah & cover diterima → Poster Segera Terbit langsung dirilis',
                '2. Produksi | Tahap penerbitan & cetak → Poster Open Pre-Order aktif',
                '3. Pascaproduksi | Usai masa PO → Poster Intip Layout dalam buku diterbitkan',
                '4. Hasil Akhir | Buku cetak selesai → Video sinematik sebagai media promosi'
            ],
            slide2Title: 'Siap Mulai Tahap Pertamamu?',
            slide2Points: [
                'Kirim naskah rapi (doc/docx) ke Redaksi via WhatsApp',
                'Konsultasi pilihan paket: Terbit Gratis, Reguler, atau Ekspres',
                'Dapatkan jadwal produksi & publikasi mingguan yang jelas',
                'Tersedia program tambahan terbatas Sertifikasi Hak Cipta (HKI DJKI)'
            ],
            quoteText: '"Buku tidak hanya dicetak, tetapi dikawal promosinya hingga sampai ke tangan pembaca."',
            deadlineText: 'Konsultasi Naskah Gratis Setiap Hari',
            promoLabel: 'SKEMA GRATIS',
            priceNormal: 250000,
            pricePromo: 0
        }
    },
    {
        id: 'informasi_penting',
        name: '3. Informasi & Pengumuman Penting',
        shortLabel: 'Informasi Teks',
        icon: 'fa-bullhorn',
        badge: 'INFO REDAKSI',
        defaultPaletteId: 'cream-espresso',
        defaultAddons: { deadline: true, hkiBadge: true, waShopee: true, swipeBadge: true },
        defaults: {
            badgeText: 'UPDATE MINGGUAN REDAKSI',
            headline: 'Pembaruan Kuota & Informasi Penerbitan',
            subheadline: 'Rangkuman ketentuan terbaru program penerbitan minggu ini yang wajib diketahui calon penulis.',
            slide1Points: [
                'Terbit Gratis memakai skema piutang transparan (maks. Rp 250.000)',
                'Nomor registrasi resmi yang diberikan adalah QRCBN (bukan ISBN)',
                'Tersedia pendampingan terbatas Sertifikasi Hak Cipta di DJKI'
            ],
            slide2Title: 'Rincian Poin Penting Minggu Ini',
            slide2Points: [
                'Durasi pelunasan Terbit Gratis: 1–2 bulan via min. 3 eksemplar',
                'Paket Reguler Rp 250.000 di awal sudah termasuk eksemplar cetak',
                'Sertifikat Buku & Penulis resmi terintegrasi kode QR verifikasi',
                'Hubungi WA Redaksi 08895615630 untuk penguncian slot minggu ini'
            ],
            quoteText: '"Transparansi biaya dan alur adalah fondasi kerja sama penerbitan yang sehat."',
            deadlineText: 'Update Berlaku Minggu Ini',
            promoLabel: 'DANA DUKUNGAN',
            priceNormal: 250000,
            pricePromo: 250000
        }
    },
    {
        id: 'kutipan_karya',
        name: '4. Kutipan & Highlight Karya (Quotes)',
        shortLabel: 'Kutipan / Quotes',
        icon: 'fa-quote-left',
        badge: 'HIGHLIGHT KARYA',
        defaultPaletteId: 'warm-peach',
        defaultAddons: { quote: true, cover: true, waShopee: true, swipeBadge: true },
        defaults: {
            badgeText: 'KUTIPAN PILIHAN PEKAN INI',
            headline: 'Sepenggal Kalimat yang Menghidupkan Cerita',
            subheadline: 'Setiap karya memiliki jiwa. Biarkan kata-katamu menyapa pembaca lebih luas.',
            slide1Points: [
                'Diterbitkan resmi oleh PT Cendekia Aksara Edukasi',
                'Dilengkapi QRCBN & Sertifikat Penulis Resmi'
            ],
            slide2Title: 'Tertarik Menerbitkan Karyamu?',
            slide2Points: [
                'Kirimkan kutipan terbaik & sinopsis naskahmu ke redaksi',
                'Dapatkan dukungan promosi poster & media sosial 4 tahap',
                'Cocok untuk Novel, Antologi Puisi, Kumpulan Cerpen, & Non-Fiksi'
            ],
            quoteText: '"Menulis adalah cara paling tenang untuk meninggalkan jejak abadi di ingatan pembaca."',
            deadlineText: 'Karya Terpilih Ditayangkan Setiap Minggu',
            promoLabel: 'MULAI DARI',
            priceNormal: 250000,
            pricePromo: 0
        }
    },
    {
        id: 'tips_literasi',
        name: '5. Tips Menulis & Edukasi Penulis',
        shortLabel: 'Tips Literasi',
        icon: 'fa-lightbulb',
        badge: 'EDUKASI PENULIS',
        defaultPaletteId: 'blush-rose',
        defaultAddons: { benefitsChips: true, waShopee: true, swipeBadge: true },
        defaults: {
            badgeText: 'TIPS LITERASI MINGGUAN',
            headline: '4 Langkah Menyiapkan Naskah Sebelum Terbit',
            subheadline: 'Panduan singkat agar naskahmu lolos kurasi cepat dan tampil rapi saat dicetak.',
            slide1Points: [
                'Simpan & bagikan panduan ini untuk teman sesama penulis',
                'Geser ke Slide 2 untuk melihat daftar lengkapnya'
            ],
            slide2Title: 'Checklist Pra-Penerbitan',
            slide2Points: [
                'Tentukan genre, target pembaca, & benang merah judul yang kuat',
                'Lakukan pembacaan ulang mandiri untuk meminimalkan typo dasar',
                'Siapkan blurb 1 paragraf padat (3–6 kalimat menggugah)',
                'Serahkan layouting & proofreading akhir ke tim redaksi'
            ],
            quoteText: '"Naskah yang baik bukan yang sempurna di draf pertama, melainkan yang selesai ditulis."',
            deadlineText: 'Edisi Edukasi Penulis Pekan Ini',
            promoLabel: 'CEK NASKAH',
            priceNormal: 0,
            pricePromo: 0
        }
    },
    {
        id: 'promo_katalog',
        name: '6. Promo & Re-Promo Katalog Buku',
        shortLabel: 'Promo Katalog',
        icon: 'fa-tags',
        badge: 'RE-PROMO BUKU',
        defaultPaletteId: 'terracotta-sand',
        defaultAddons: { cover: true, pricePromo: true, qrOrder: true, waShopee: true, swipeBadge: true },
        defaults: {
            badgeText: 'REKOMENDASI & PROMO KATALOG',
            headline: 'Sudah Punya Koleksi Buku Terbitan Cendekia?',
            subheadline: 'Dukung penulis lokal dengan memesan karya cetak resmi lengkap dengan bonus pilihan.',
            slide1Points: [
                'Cetakan rapi • Tersedia pilihan Softcover & Hardcover',
                'Pengiriman ke seluruh Indonesia (J&T / JNE / POS)'
            ],
            slide2Title: 'Cara Pemesanan Cepat',
            slide2Points: [
                'Pindai Kode QR pada poster untuk membuka formulir resmi',
                'Pilih paket buku & atur jumlah eksemplar yang diinginkan',
                'Ongkir dihitung otomatis & pembayaran praktis via QRIS',
                'Tersedia juga di kanal Shopee resmi & WhatsApp Redaksi'
            ],
            quoteText: '"Setiap buku yang kamu beli membantu penulis terus berkarya dan melunasi semangatnya."',
            deadlineText: 'Promo Berlaku Selama Persediaan Ada',
            promoLabel: 'HARGA SPESIAL',
            priceNormal: 75000,
            pricePromo: 55000
        }
    },
    {
        id: 'open_submission',
        name: '7. Open Submission & Program HKI DJKI',
        shortLabel: 'Open Submission',
        icon: 'fa-feather-pointed',
        badge: 'CALL FOR MANUSCRIPT',
        defaultPaletteId: 'lavender-mist',
        defaultAddons: { hkiBadge: true, deadline: true, benefitsChips: true, qrOrder: true, waShopee: true, swipeBadge: true },
        defaults: {
            badgeText: 'OPEN SUBMISSION • SLOT TERBATAS',
            headline: 'Kirim Naskahmu & Ajukan HKI DJKI Sekarang',
            subheadline: 'Dibuka untuk buku solo & antologi bersama program terbatas Sertifikasi Hak Cipta DJKI.',
            slide1Points: [
                'Terbuka untuk Novel, Cerpen, Puisi, Esai, & Buku Edukasi',
                'Bisa memilih skema Terbit Gratis (Rp 0 awal), Reguler, atau Ekspres',
                'Bonus terbatas: pendampingan pengajuan Hak Cipta (HKI) di DJKI'
            ],
            slide2Title: 'Syarat Singkat Pengiriman',
            slide2Points: [
                'Naskah orisinal berbahasa Indonesia, rapi dalam format .doc/.docx',
                'Lampirkan nama lengkap penulis, biodata singkat, & sinopsis/blurb',
                'Konfirmasi jalur penerbitan & kebutuhan pendampingan HKI DJKI',
                'Kirim langsung melalui tautan QR atau WA 08895615630'
            ],
            quoteText: '"Lindungi hak cipta karyamu sekaligus hadirkan buku cetak berstandar resmi."',
            deadlineText: 'Slot HKI DJKI Terbatas Minggu Ini',
            promoLabel: 'BIAYA AWAL',
            priceNormal: 250000,
            pricePromo: 0
        }
    }
];

export function getGeneralPosterType(id) {
    return GENERAL_POSTER_TYPES.find(t => t.id === id) || GENERAL_POSTER_TYPES[0];
}

function getPosterAccentSet(palette) {
    const dark = isDarkPalette(palette);
    return {
        dark,
        ink: palette.ink || (dark ? '#f8fafc' : '#0f172a'),
        muted: palette.muted || (dark ? '#cbd5e1' : '#475569'),
        ribbon: palette.ribbonBg || '#0b1f3b',
        ribbonText: palette.ribbonText || '#ffffff',
        gold: '#d4af37',
        goldSoft: '#fde68a',
        border: dark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.12)'
    };
}

function drawGeneralBackdrop(ctx, w, h, p, typeId) {
    ctx.fillStyle = p.bg || '#f8f5ee';
    ctx.fillRect(0, 0, w, h);

    // Aksen geometris halus — satu gaya keluarga namun beda komposisi antar tipe
    ctx.save();
    ctx.fillStyle = p.accent1 || '#e2e8f0';
    ctx.globalAlpha = 0.85;
    if (typeId === 'paket_terbit' || typeId === 'open_submission') {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w * 0.78, 0);
        ctx.quadraticCurveTo(w * 0.42, h * 0.16, 0, h * 0.38);
        ctx.closePath();
        ctx.fill();
    } else if (typeId === 'alur_4_tahap' || typeId === 'tips_literasi') {
        ctx.beginPath();
        ctx.moveTo(w, 0);
        ctx.lineTo(w * 0.32, 0);
        ctx.quadraticCurveTo(w * 0.65, h * 0.2, w, h * 0.38);
        ctx.closePath();
        ctx.fill();
    } else {
        ctx.beginPath();
        ctx.arc(w * 0.88, h * 0.08, w * 0.42, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = p.accent2 || '#cbd5e1';
    ctx.globalAlpha = 0.58;
    ctx.beginPath();
    ctx.moveTo(w, h);
    ctx.lineTo(w * 0.36, h);
    ctx.quadraticCurveTo(w * 0.72, h * 0.86, w, h * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Pola batik kawung sangat samar sebagai identitas PT Cendekia Aksara Edukasi
    const dark = isDarkPalette(p);
    drawKawungPattern(ctx, 0, 0, w, h, 88, {
        fill: dark ? 'rgba(212,175,55,0.055)' : 'rgba(15,36,64,0.032)',
        seed: dark ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.35)'
    });

    // Roset guilloché dekoratif di sudut diagonal (halus & elegan)
    drawGuillocheRosette(ctx, typeId === 'kutipan_karya' ? w / 2 : w - 110, typeId === 'kutipan_karya' ? h * 0.46 : h - 120, {
        radius: typeId === 'kutipan_karya' ? 300 : 190,
        innerRadius: typeId === 'kutipan_karya' ? 120 : 75,
        petals: 20,
        strands: 5,
        layers: 2,
        color: dark ? 'rgba(212,175,55,0.09)' : colorWithAlpha(p.ribbonBg || '#0b1f3b', 0.055),
        lineWidth: 0.75
    });
}

function drawParsedPointCards(ctx, x, y, w, maxH, points, p, ac, opts = {}) {
    const clean = (Array.isArray(points) ? points : []).map(s => String(s || '').trim()).filter(Boolean).slice(0, 4);
    if (!clean.length || maxH < 72) return 0;

    const numbered = Boolean(opts.numbered);
    const gap = opts.gap ?? 14;
    const isStory = Boolean(opts.isStory);
    const n = clean.length;
    const cardH = Math.min(opts.maxCardH ?? (isStory ? 186 : 146), Math.floor((maxH - gap * (n - 1)) / n));
    if (cardH < 58) return 0;

    let cy = y;
    clean.forEach((raw, idx) => {
        const pipeIdx = raw.indexOf('|');
        const hasTitle = pipeIdx > 0;
        const headTxt = hasTitle ? raw.slice(0, pipeIdx).trim() : '';
        const bodyTxt = hasTitle ? raw.slice(pipeIdx + 1).trim() : raw;
        const isFeatured = idx === 0 && opts.highlightFirst;

        drawGlassPanel(ctx, x, cy, w, cardH, 18, ac.dark, {
            tint: isFeatured ? ac.gold : (hasTitle ? ac.ribbon : ''),
            tintAlpha: isFeatured ? 0.16 : 0.07,
            borderColor: isFeatured ? 'rgba(212,175,55,0.85)' : undefined,
            borderWidth: isFeatured ? 2.4 : 1.6,
            shadowBlur: isFeatured ? 24 : 16,
            shadowY: 6
        });

        const badgeSz = Math.min(44, Math.max(32, cardH - 36));
        const bx = x + 20;
        const by = cy + (cardH - badgeSz) / 2;

        if (numbered || isFeatured) {
            roundedRectPath(ctx, bx, by, badgeSz, badgeSz, 12);
            ctx.fillStyle = isFeatured ? '#0b1f3b' : ac.ribbon;
            ctx.fill();
            ctx.fillStyle = isFeatured ? ac.goldSoft : ac.ribbonText;
            ctx.font = `800 ${Math.round(badgeSz * 0.46)}px "Plus Jakarta Sans", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(isFeatured && !numbered ? '★' : String(idx + 1), bx + badgeSz / 2, by + badgeSz / 2 + 1);
        } else {
            ctx.fillStyle = ac.ribbon;
            ctx.beginPath();
            ctx.arc(bx + 10, cy + cardH / 2, 6, 0, Math.PI * 2);
            ctx.fill();
        }

        const tx = (numbered || isFeatured) ? (bx + badgeSz + 18) : (bx + 28);
        const tw = x + w - tx - 22;

        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        if (hasTitle) {
            const hFont = isStory ? 23 : 20;
            const bFont = isStory ? 21 : 18.5;
            ctx.font = `600 ${bFont}px "Plus Jakarta Sans", sans-serif`;
            const maxLines = cardH >= 112 ? 2 : 1;
            const lines = wrapTextLines(ctx, bodyTxt, tw).slice(0, maxLines);
            const innerH = hFont + 9 + lines.length * (bFont + 6);
            const topY = cy + (cardH - innerH) / 2;

            ctx.fillStyle = isFeatured ? (ac.dark ? ac.goldSoft : '#0b1f3b') : ac.ribbon;
            ctx.font = `800 ${hFont}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillText(truncateLineToWidth(ctx, headTxt, tw), tx, topY + hFont * 0.85);

            ctx.fillStyle = ac.ink;
            ctx.font = `600 ${bFont}px "Plus Jakarta Sans", sans-serif`;
            lines.forEach((ln, li) => {
                ctx.fillText(truncateLineToWidth(ctx, ln, tw), tx, topY + hFont + 10 + bFont * 0.85 + li * (bFont + 6));
            });
        } else {
            const bFont = cardH >= 96 ? (isStory ? 23 : 21) : 19;
            ctx.fillStyle = ac.ink;
            ctx.font = `600 ${bFont}px "Plus Jakarta Sans", sans-serif`;
            const lines = wrapTextLines(ctx, bodyTxt, tw).slice(0, 2);
            const blockH = lines.length * (bFont + 7);
            const startY = cy + (cardH - blockH) / 2 + bFont * 0.85;
            lines.forEach((ln, li) => {
                ctx.fillText(truncateLineToWidth(ctx, ln, tw), tx, startY + li * (bFont + 7));
            });
        }

        cy += cardH + gap;
    });
    return cy - y - gap;
}

function drawFourStagesStrip(ctx, x, y, w, h, p, ac) {
    const stages = [
        { no: '1', t: 'Praproduksi', sub: 'Poster Segera Terbit' },
        { no: '2', t: 'Produksi', sub: 'Open Pre-Order' },
        { no: '3', t: 'Pascaproduksi', sub: 'Intip Layout' },
        { no: '4', t: 'Hasil Akhir', sub: 'Video Cetak' }
    ];
    const gap = 12;
    const itemW = (w - gap * 3) / 4;
    stages.forEach((st, i) => {
        const ix = x + i * (itemW + gap);
        drawGlassPanel(ctx, ix, y, itemW, h, 16, ac.dark, {
            tint: i === 0 ? ac.gold : ac.ribbon,
            tintAlpha: i === 0 ? 0.14 : 0.08,
            shadowBlur: 12,
            shadowY: 4
        });
        ctx.save();
        ctx.fillStyle = i === 0 ? '#0b1f3b' : ac.ribbon;
        ctx.beginPath();
        ctx.arc(ix + itemW / 2, y + 26, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = i === 0 ? ac.goldSoft : ac.ribbonText;
        ctx.font = '800 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(st.no, ix + itemW / 2, y + 27);

        ctx.fillStyle = ac.ink;
        ctx.font = '800 15.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLineToWidth(ctx, st.t, itemW - 14), ix + itemW / 2, y + 56);

        ctx.fillStyle = ac.muted;
        ctx.font = '600 12.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateLineToWidth(ctx, st.sub, itemW - 14), ix + itemW / 2, y + 76);
        ctx.restore();
    });
}

function drawHkiRibbon(ctx, x, y, w, h, ac) {
    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#0b1f3b');
    grad.addColorStop(0.55, '#173763');
    grad.addColorStop(1, '#0b1f3b');
    roundedRectPath(ctx, x, y, w, h, 16);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Ikon perisai emas mini
    ctx.fillStyle = '#d4af37';
    roundedRectPath(ctx, x + 16, y + (h - 32) / 2, 32, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#0b1f3b';
    ctx.font = '900 15px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HKI', x + 32, y + h / 2 + 1);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fde68a';
    ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('PROGRAM TAMBAHAN TERBATAS', x + 60, y + h * 0.37);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(truncateLineToWidth(ctx, 'Pendampingan Sertifikasi Hak Cipta (HKI) Resmi DJKI', w - 76), x + 60, y + h * 0.72);
    ctx.restore();
}

function drawBenefitsChipRow(ctx, x, y, w, p, ac) {
    const chips = ['QRCBN Resmi', 'Sertifikat Buku', 'Sertifikat Penulis', 'Layouting & Editing', 'Proofreading'];
    const h = 34;
    const gap = 10;
    let cx = x;
    let cy = y;
    ctx.save();
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    for (const label of chips) {
        const cw = Math.ceil(ctx.measureText(label).width + 30);
        if (cx + cw > x + w && cx > x) {
            cx = x;
            cy += h + 8;
        }
        drawGlassPanel(ctx, cx, cy, cw, h, 17, ac.dark, { shadowBlur: 8, shadowY: 2 });
        ctx.fillStyle = ac.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx + cw / 2, cy + h / 2 + 0.5);
        cx += cw + gap;
    }
    ctx.restore();
    return (cy + h) - y;
}

function drawWaShopeeStrip(ctx, x, y, w, h, cfg, p, ac) {
    drawGlassPanel(ctx, x, y, w, h, 18, ac.dark, { shadowBlur: 14, shadowY: 5 });
    const waText = String(cfg.waPemesanan || DEFAULT_ORDER_WA).trim();
    const cy = y + h / 2;

    drawWhatsAppIcon(ctx, x + 18, cy - 18, 36);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ac.muted;
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('WA REDAKSI', x + 64, cy - 9);
    ctx.fillStyle = ac.ink;
    ctx.font = '800 19px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(waText, x + 64, cy + 10);

    // Shopee mid
    const sx = x + w * 0.43;
    drawShopeeIcon(ctx, sx, cy - 18, 36);
    ctx.fillStyle = ac.muted;
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('KATALOG', sx + 46, cy - 9);
    ctx.fillStyle = ac.ink;
    ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Cendekia Aksara', sx + 46, cy + 10);

    // Web right
    const wx = x + w - 210;
    drawWebIcon(ctx, wx, cy - 16, 32, ac.ribbon);
    ctx.fillStyle = ac.ink;
    ctx.font = '700 14.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('edu-cendekia.my.id', wx + 40, cy + 1);
    ctx.restore();
}

function drawPricePromoBadge(ctx, x, y, cfg, ac) {
    const normal = Math.max(0, Number(cfg.priceNormal) || 0);
    const promo = Math.max(0, Number(cfg.pricePromo) || 0);
    const label = String(cfg.promoLabel || 'PROMO').trim().toUpperCase();
    const bw = 280;
    const bh = 88;
    drawGlassPanel(ctx, x, y, bw, bh, 18, ac.dark, {
        tint: ac.gold,
        tintAlpha: 0.16,
        borderColor: 'rgba(212,175,55,0.85)',
        borderWidth: 2,
        shadowBlur: 18,
        shadowY: 6
    });
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ac.ribbon;
    ctx.font = '800 12.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, x + 20, y + 26);

    if (normal > 0 && promo !== normal) {
        ctx.fillStyle = ac.muted;
        ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
        const nt = formatRp(normal);
        ctx.fillText(nt, x + 20, y + 48);
        const nw = ctx.measureText(nt).width;
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 18, y + 42);
        ctx.lineTo(x + 22 + nw, y + 42);
        ctx.stroke();
    }

    ctx.fillStyle = promo === 0 ? '#059669' : ac.ink;
    ctx.font = '900 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(promo === 0 ? 'Rp 0 (GRATIS)*' : formatRp(promo), x + 20, y + (normal > 0 && promo !== normal ? 76 : 66));
    ctx.restore();
    return { w: bw, h: bh };
}

export function drawGeneralPoster(canvas, cfg = {}, assets = {}) {
    if (!canvas) return;
    const format = cfg.format === 'story' ? 'story' : 'feed';
    const isStory = format === 'story';
    const slide = Number(cfg.slide) === 2 ? 2 : 1;
    const W = 1080;
    const H = isStory ? 1920 : 1350;
    const ctx = setupScaledCanvas(canvas, W, H, cfg.renderScale);

    const p = cfg.palette || PUBLISHING_PALETTES[0];
    const ac = getPosterAccentSet(p);
    const typeMeta = getGeneralPosterType(cfg.posterType);
    const addons = cfg.addons || {};

    // Zona aman IG Story (top 120, bottom 150) & Feed
    const padX = 72;
    const contentW = W - padX * 2;
    const headerY = isStory ? 124 : 72;
    const footerY = isStory ? H - 118 : H - 44;
    const maxBottom = isStory ? H - 160 : H - 84;

    drawGeneralBackdrop(ctx, W, H, p, typeMeta.id);
    drawMinimalPosterHeader(ctx, p, assets.logoImg, `${slide} / 2`, headerY);

    let curY = headerY + (isStory ? 74 : 58);

    // 1. Pill Badge Atas + Deadline Pill Opsional
    const badgeStr = String(cfg.badgeText || typeMeta.badge).trim().toUpperCase();
    const bPill = drawGlassPill(ctx, padX, curY, badgeStr, p, {
        font: '800 14.5px "Plus Jakarta Sans", sans-serif',
        height: 36,
        dotColor: ac.ribbon,
        textColor: ac.ribbon,
        maxW: 520
    });
    if (addons.deadline && cfg.deadlineText) {
        drawGlassPill(ctx, padX + 490, curY, String(cfg.deadlineText).trim(), p, {
            font: '700 13.5px "Plus Jakarta Sans", sans-serif',
            height: 36,
            maxW: contentW - 490,
            alignRight: true,
            tint: ac.gold,
            tintAlpha: 0.16,
            textColor: ac.ink
        });
    }
    curY += bPill.height + (isStory ? 28 : 20);

    // Reserve footer strip space from bottom upwards
    let bottomReserve = 0;
    const showWaShopee = Boolean(addons.waShopee);
    const showHki = Boolean(addons.hkiBadge);
    const showStages = Boolean(addons.stages4);
    const showBenefits = Boolean(addons.benefitsChips);
    const showQr = Boolean(addons.qrOrder);
    const showSwipe = slide === 1 && Boolean(addons.swipeBadge);

    if (showWaShopee) bottomReserve += 78 + 14;
    if (showHki) bottomReserve += 64 + 14;
    if (showSwipe) bottomReserve += 34;

    const mainMaxBottom = maxBottom - bottomReserve;

    // 2. Judul Besar (Slide 1 Headline / Slide 2 Title)
    const mainTitle = slide === 1
        ? String(cfg.headline || typeMeta.defaults.headline).trim()
        : String(cfg.slide2Title || typeMeta.defaults.slide2Title).trim();
    const titleStartFont = isStory ? (slide === 1 ? 62 : 52) : (slide === 1 ? 52 : 44);
    const hasCoverSide = slide === 1 && Boolean(addons.cover);
    const titleMaxW = hasCoverSide ? (contentW - 310) : contentW;

    let titleFont = titleStartFont;
    let titleLines = [];
    while (titleFont >= 30) {
        ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
        titleLines = wrapTextLines(ctx, mainTitle, titleMaxW);
        if (titleLines.length <= (hasCoverSide ? 3 : 2)) break;
        titleFont -= 3;
    }
    titleLines = titleLines.slice(0, hasCoverSide ? 3 : 2);
    const titleLH = Math.round(titleFont * 1.13);

    // Cover 3D Add-On (kanan atas pada Slide 1 bila aktif)
    let coverBottomY = curY;
    if (hasCoverSide) {
        const cw = isStory ? 276 : 258;
        const ch = isStory ? 404 : 378;
        const cx = W - padX - cw;
        const cy = curY + 4;
        drawPhysicalBookMockup(ctx, cx, cy, cw, ch, assets.coverImg, {
            judul: cfg.coverTitle || cfg.headline || 'Buku Cendekia',
            jenisCover: cfg.jenisCover || 'softcover'
        }, cfg.coverAuthor || 'Cendekia Aksara', {
            alignY: 0.5,
            shadowOffsetX: -8,
            shadowOffsetY: 16,
            shadowBlur: 34
        });
        coverBottomY = cy + ch + 18;
    }

    ctx.fillStyle = ac.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
    titleLines.forEach((ln, i) => {
        ctx.fillText(truncateLineToWidth(ctx, ln, titleMaxW), padX, curY + titleFont * 0.85 + i * titleLH);
    });
    curY += titleLines.length * titleLH + 16;

    // Subheadline (Slide 1)
    if (slide === 1 && cfg.subheadline) {
        const subFont = isStory ? 24 : 21;
        ctx.fillStyle = ac.muted;
        ctx.font = `500 ${subFont}px "Plus Jakarta Sans", sans-serif`;
        const subLines = wrapTextLines(ctx, String(cfg.subheadline), titleMaxW).slice(0, 3);
        subLines.forEach((ln, i) => {
            ctx.fillText(truncateLineToWidth(ctx, ln, titleMaxW), padX, curY + subFont * 0.85 + i * (subFont + 9));
        });
        curY += subLines.length * (subFont + 9) + 18;
    }

    // Price Promo Badge (Slide 1 bila aktif)
    if (slide === 1 && addons.pricePromo) {
        const pb = drawPricePromoBadge(ctx, padX, curY, cfg, ac);
        curY += pb.h + 18;
    }

    if (hasCoverSide && curY < coverBottomY) {
        curY = coverBottomY;
    }

    // 3. Blok Quote Opsional (Slide 1)
    if (slide === 1 && addons.quote && cfg.quoteText && (mainMaxBottom - curY) > 180) {
        const qText = String(cfg.quoteText).trim();
        const qW = contentW;
        const qFont = typeMeta.id === 'kutipan_karya' ? (isStory ? 34 : 30) : (isStory ? 23 : 20);
        ctx.font = `italic 600 ${qFont}px "Lora", Georgia, serif`;
        const qLines = wrapTextLines(ctx, qText, qW - 76).slice(0, typeMeta.id === 'kutipan_karya' ? 5 : 3);
        const qH = Math.max(88, qLines.length * (qFont + 10) + 46);
        drawGlassPanel(ctx, padX, curY, qW, qH, 22, ac.dark, {
            tint: ac.ribbon,
            tintAlpha: 0.06,
            shadowBlur: 18,
            shadowY: 6
        });
        ctx.fillStyle = ac.gold;
        ctx.fillRect(padX + 24, curY + 22, 5, qH - 44);
        ctx.fillStyle = ac.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        qLines.forEach((ln, i) => {
            ctx.fillText(ln, padX + 46, curY + 34 + qFont * 0.72 + i * (qFont + 10));
        });
        curY += qH + 18;
    }

    // 4. Strip 4 Tahap Promosi (opsional)
    if (showStages && (mainMaxBottom - curY) > 160) {
        const stH = isStory ? 106 : 96;
        drawFourStagesStrip(ctx, padX, curY, contentW, stH, p, ac);
        curY += stH + 18;
    }

    // 5. Kartu Poin Utama (Slide 1 / Slide 2) + Ruang QR Opsional di Kanan
    const qrSideActive = showQr && (mainMaxBottom - curY) >= 224 && (slide === 2 || typeMeta.id !== 'paket_terbit');
    const pointsW = qrSideActive ? (contentW - 216) : contentW;
    const benefitsH = showBenefits ? (isStory ? 84 : 76) : 0;
    const pointsBudget = Math.max(100, mainMaxBottom - curY - benefitsH - (isStory ? 28 : 16));
    const activePoints = slide === 1 ? cfg.slide1Points : cfg.slide2Points;

    const usedPointsH = drawParsedPointCards(ctx, padX, curY, pointsW, pointsBudget, activePoints, p, ac, {
        numbered: slide === 2 || typeMeta.id === 'alur_4_tahap' || typeMeta.id === 'tips_literasi',
        highlightFirst: slide === 1 && typeMeta.id === 'paket_terbit',
        isStory,
        gap: isStory ? 22 : 16,
        maxCardH: isStory ? 190 : 148
    });

    if (qrSideActive) {
        const qrBoxW = 192;
        const qrBoxH = Math.max(224, Math.min(usedPointsH, 280));
        const qx = W - padX - qrBoxW;
        const qy = curY + Math.max(0, Math.round((Math.max(usedPointsH, qrBoxH) - qrBoxH) / 2));
        drawGlassPanel(ctx, qx, qy, qrBoxW, qrBoxH, 20, ac.dark, { shadowBlur: 18, shadowY: 6 });
        const qrInnerTop = qy + Math.round((qrBoxH - 196) / 2);
        ctx.fillStyle = '#ffffff';
        roundedRectPath(ctx, qx + 16, qrInnerTop, 160, 160, 12);
        ctx.fill();
        if (assets.orderQrImg) {
            ctx.drawImage(assets.orderQrImg, qx + 22, qrInnerTop + 6, 148, 148);
        } else {
            ctx.fillStyle = '#64748b';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
            ctx.fillText('SCAN QR', qx + qrBoxW / 2, qrInnerTop + 80);
        }
        ctx.fillStyle = ac.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.font = '800 12.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('DAFTAR / PESAN', qx + qrBoxW / 2, qrInnerTop + 186);
    }

    curY += Math.max(usedPointsH, qrSideActive ? 224 : 0) + (isStory ? 26 : 18);

    // 6. Chip Benefit Resmi (opsional)
    if (showBenefits && curY + 46 <= mainMaxBottom) {
        drawBenefitsChipRow(ctx, padX, curY, contentW, p, ac);
    }

    // 7. Footer Add-On Stack (terkunci rapi dari bawah ke atas, nol tabrakan)
    let botY = maxBottom;
    if (showSwipe) {
        ctx.save();
        ctx.textAlign = 'right';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = ac.ribbon;
        ctx.font = '800 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Geser untuk detail lengkap →', W - padX, botY - 6);
        ctx.restore();
        botY -= 32;
    }
    if (showWaShopee) {
        drawWaShopeeStrip(ctx, padX, botY - 74, contentW, 74, cfg, p, ac);
        botY -= 88;
    }
    if (showHki) {
        drawHkiRibbon(ctx, padX, botY - 60, contentW, 60, ac);
    }

    drawMinimalPosterFooter(ctx, p, 'right', footerY);
}

export function buildGeneralPosterCaption(cfg = {}) {
    const typeMeta = getGeneralPosterType(cfg.posterType);
    const headline = String(cfg.headline || typeMeta.defaults.headline).trim();
    const sub = String(cfg.subheadline || typeMeta.defaults.subheadline).trim();
    const pts = (Array.isArray(cfg.slide1Points) ? cfg.slide1Points : []).map(x => `• ${String(x).replace(/\s*\|\s*/g, ' — ')}`).join('\n');
    const wa = String(cfg.waPemesanan || DEFAULT_ORDER_WA).trim();
    const rawTags = String(cfg.hashtags || '#PenerbitCendekiaAksara #TerbitGratis #QRCBN #LiterasiIndonesia').trim();
    const parts = [
        `[${String(cfg.badgeText || typeMeta.badge).toUpperCase()}]`,
        `${headline}`,
        '',
        sub,
        pts ? `\n${pts}` : '',
        cfg.addons?.hkiBadge ? '\n🛡️ Tersedia program tambahan terbatas: pendampingan Sertifikasi Hak Cipta (HKI) resmi DJKI.' : '',
        cfg.deadlineText ? `\n⏰ ${cfg.deadlineText}` : '',
        `\n📲 Info & Konsultasi Naskah:\nWA Redaksi: ${wa}\nPortal: https://www.edu-cendekia.my.id`,
        `\n${rawTags}`
    ];
    return parts.filter(p => p !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
