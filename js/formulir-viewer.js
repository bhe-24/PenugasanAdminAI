import { db } from '/js/firebase-config.js';
import { collection, doc, getDoc, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

/* ==========================================================================
   CENDEKIA FORMULIR VIEWER — HALAMAN PUBLIK & RESPONDEN
   Mendukung multi-bagian, cabang kondisi, gambar Base64, QR Umum,
   Pembayaran Wajib (Harga Asli + Biaya Admin + Callback & Fallback), & Kuis.
   ========================================================================== */

let formDoc = null;
let lifecycleState = null;
let answersState = {};
let emailState = '';
let currentSectionIdx = 0;
let sectionHistory = [];
let paymentOrderState = null;
let paymentPollingTimer = null;
let paymentCountdownTimer = null;
let optionalProofBase64 = '';
let mandatoryProofBase64 = '';

function escHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatRp(num) {
    return 'Rp ' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

function extractSuggestedNominal(text) {
    const m = String(text || '').match(/(?:rp\.?\s*)([0-9][0-9.,]*)/i);
    if (!m) return 0;
    const raw = m[1].replace(/,\d{1,2}$/, '').replace(/[.,]/g, '');
    const val = parseInt(raw, 10) || 0;
    return val >= 1000 ? val : 0;
}

function downloadQrCanvasOrImg(containerOrImg, filename, amountLabel, titleLabel) {
    const img = containerOrImg?.tagName === 'IMG' ? containerOrImg : containerOrImg?.querySelector('img');
    const srcCanvas = containerOrImg?.querySelector('canvas');
    const sourceEl = img || srcCanvas;
    if (!sourceEl) return;

    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 760;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#003366';
    ctx.fillRect(0, 0, canvas.width, 130);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CENDEKIA AKSARA', canvas.width / 2, 62);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(String(titleLabel || 'Pembayaran QRIS Resmi').slice(0, 42), canvas.width / 2, 98);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(45, 160, 510, 540);
    ctx.fillStyle = '#003366';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(String(amountLabel || 'SCAN QRIS RESMI'), canvas.width / 2, 225);

    const drawSource = (el) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(110, 255, 380, 380);
        ctx.drawImage(el, 125, 270, 350, 350);
        ctx.fillStyle = '#475569';
        ctx.font = '16px sans-serif';
        ctx.fillText('Pindai via e-wallet atau mobile banking berstandar QRIS', canvas.width / 2, 670);
        const link = document.createElement('a');
        link.download = filename || `QRIS-Cendekia-${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    };

    if (sourceEl.tagName === 'CANVAS') {
        drawSource(sourceEl);
    } else {
        const tmp = new Image();
        tmp.crossOrigin = 'anonymous';
        tmp.onload = () => drawSource(tmp);
        tmp.onerror = () => {
            const link = document.createElement('a');
            link.href = sourceEl.src;
            link.download = filename || `QRIS-Cendekia-${Date.now()}.png`;
            link.target = '_blank';
            link.click();
        };
        tmp.src = sourceEl.src;
    }
}

function getDeviceKey() {
    let key = localStorage.getItem('cendekia_form_device_key');
    if (!key) {
        key = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem('cendekia_form_device_key', key);
    }
    return key;
}

function resolveSlugFromUrl() {
    const pre = window.__PRELOADED_FORM__;
    if (pre && pre.slug) return pre.slug;

    const params = new URLSearchParams(window.location.search);
    const idParam = params.get('id') || params.get('slug') || '';
    if (idParam) return idParam.trim().toLowerCase();

    const p = window.location.pathname.replace(/^\/+|\/+$/g, '');
    if (!p || p === 'formulir.html' || p === 'formulir') return '__index__';
    if (p.startsWith('f/')) return p.slice(2).split('/')[0].toLowerCase();
    if (p.startsWith('formulir/')) return p.slice(9).split('/')[0].toLowerCase();
    return p.split('/')[0].toLowerCase();
}

function compressFileToBase64(file, maxSide = 900, maxBytes = 220000) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('File bukan gambar valid.'));
            img.onload = () => {
                const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
                const w = Math.max(1, Math.round(img.width * ratio));
                const h = Math.max(1, Math.round(img.height * ratio));
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);

                let q = 0.85;
                let out = c.toDataURL('image/jpeg', q);
                while (out.length > maxBytes && q > 0.35) {
                    q -= 0.08;
                    out = c.toDataURL('image/jpeg', q);
                }
                resolve(out);
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

function extractYouTubeEmbedUrl(rawUrl) {
    if (!rawUrl) return null;
    try {
        const u = new URL(rawUrl);
        let vid = '';
        if (u.hostname.includes('youtu.be')) vid = u.pathname.replace('/', '');
        else if (u.searchParams.get('v')) vid = u.searchParams.get('v');
        else if (u.pathname.includes('/embed/')) vid = u.pathname.split('/embed/')[1].split('/')[0];
        return vid ? `https://www.youtube.com/embed/${encodeURIComponent(vid)}` : null;
    } catch (_) {
        return null;
    }
}

function renderPublicDirectory(publicForms) {
    const root = document.getElementById('viewerRoot');
    document.getElementById('viewerLoading').classList.add('fm-hidden');
    root.classList.remove('fm-hidden');

    if (!publicForms || publicForms.length === 0) {
        root.innerHTML = `
            <div class="fm-paper-card is-header" style="padding:32px 22px; text-align:center;">
                <i class="fa-regular fa-rectangle-list" style="font-size:2.5rem; color:#003366; margin-bottom:10px;"></i>
                <h2 style="margin:0 0 6px;">Portal Formulir Publik Cendekia Aksara</h2>
                <p style="margin:0; color:#64748b; font-size:0.86rem;">Saat ini belum ada formulir publik yang aktif. Jika Anda memiliki tautan khusus formulir, buka langsung menggunakan tautan tersebut.</p>
            </div>
        `;
        return;
    }

    root.innerHTML = `
        <div class="fm-hero-bar" style="margin-bottom:16px;">
            <div>
                <h1>Daftar Formulir Publik Aktif</h1>
                <p>Pilih formulir atau program Cendekia Aksara yang ingin Anda isi sekarang.</p>
            </div>
        </div>
        <div style="display:grid; gap:12px;">
            ${publicForms.map(pf => `
                <div class="fm-paper-card" style="border-top:6px solid ${escHtml(pf.themeColor || '#003366')};">
                    ${pf.headerImage ? `<img src="${pf.headerImage}" style="width:100%; max-height:140px; object-fit:cover; border-radius:10px; margin-bottom:10px;">` : ''}
                    <h3 style="margin:0 0 4px;">${escHtml(pf.title)}</h3>
                    <p style="margin:0 0 12px; color:#64748b; font-size:0.82rem;">${escHtml(pf.description || '')}</p>
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <span style="font-size:0.74rem; color:#475569;">
                            <i class="fa-solid fa-users"></i> ${pf.responseCount || 0} pengisi
                            ${pf.paymentMode === 'mandatory' ? ` &bull; <b style="color:#b45309;">Tiket ${formatRp(pf.baseAmount)}</b>` : ''}
                        </span>
                        <a href="/f/${escHtml(pf.displaySlug || pf.slug)}" class="fm-btn fm-btn-primary fm-btn-sm">
                            Isi Formulir <i class="fa-solid fa-arrow-right"></i>
                        </a>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

function renderClosedScreen(title, msg, badgeLabel = 'Formulir Ditutup') {
    const root = document.getElementById('viewerRoot');
    document.getElementById('viewerLoading').classList.add('fm-hidden');
    root.classList.remove('fm-hidden');
    root.innerHTML = `
        <div class="fm-paper-card is-header" style="padding:30px 22px; text-align:center;">
            <span class="fm-badge fm-badge-inactive" style="margin-bottom:10px;">${escHtml(badgeLabel)}</span>
            <h2 style="margin:0 0 8px;">${escHtml(title || 'Formulir Tidak Tersedia')}</h2>
            <p style="margin:0 0 18px; color:#475569; font-size:0.88rem; line-height:1.6;">${escHtml(msg)}</p>
            <a href="/home/" class="fm-btn fm-btn-primary">Kembali ke Beranda</a>
        </div>
    `;
}

function shuffleArrayDeterministic(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function renderCurrentFormSection() {
    const root = document.getElementById('viewerRoot');
    document.getElementById('viewerLoading').classList.add('fm-hidden');
    root.classList.remove('fm-hidden');

    document.documentElement.style.setProperty('--fm-theme', formDoc.themeColor || '#003366');

    const sections = formDoc.sections || [];
    const totalSecs = sections.length;
    const sec = sections[currentSectionIdx] || sections[0];
    const items = formDoc.shuffleQuestions ? shuffleArrayDeterministic(sec.items || []) : (sec.items || []);

    const pct = totalSecs > 0 ? Math.round(((currentSectionIdx + 1) / totalSecs) * 100) : 100;
    const progressHtml = formDoc.showProgressBar !== false && totalSecs > 1 ? `
        <div style="margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; font-size:0.74rem; font-weight:700; color:#475569; margin-bottom:4px;">
                <span>Bagian ${currentSectionIdx + 1} dari ${totalSecs}</span>
                <span>${pct}%</span>
            </div>
            <div class="fm-progress-track"><div class="fm-progress-fill" style="width:${pct}%;"></div></div>
        </div>
    ` : '';

    const bannerHtml = formDoc.headerImage ? `
        <div class="fm-header-banner-box" style="margin-bottom:14px;">
            <img src="${formDoc.headerImage}" alt="Banner">
        </div>
    ` : '';

    const emailBoxHtml = (currentSectionIdx === 0 && formDoc.collectEmail) ? `
        <div class="fm-paper-card">
            <label class="fm-field-label" style="font-size:0.86rem; color:#0f172a;">
                Alamat Email <span style="color:#dc2626;">*</span>
            </label>
            <input type="email" id="viewerEmailInput" class="fm-input" value="${escHtml(emailState)}" placeholder="nama@email.com" required>
        </div>
    ` : '';

    const sectionTitleHtml = (totalSecs > 1 || currentSectionIdx > 0) ? `
        <div class="fm-paper-card is-section-head">
            <span class="fm-section-pill">Bagian ${currentSectionIdx + 1} dari ${totalSecs}</span>
            <h3 style="margin:4px 0 4px;">${escHtml(sec.title || `Bagian ${currentSectionIdx + 1}`)}</h3>
            ${sec.description ? `<p style="margin:0; font-size:0.82rem; color:#475569;">${escHtml(sec.description)}</p>` : ''}
        </div>
    ` : '';

    const itemsHtml = items.map(item => renderQuestionForRespondent(item)).join('');

    // Cek apakah ini kemungkinan akhir alur formulir (atau tombol berikutnya)
    const isLastSec = currentSectionIdx >= totalSecs - 1 || sec.afterSectionAction === 'submit';

    // Kotak QR Umum langsung muncul di akhir bila mode === 'qr_umum'
    let qrUmumHtml = '';
    if (isLastSec && formDoc.payment?.mode === 'qr_umum') {
        const suggestedNominal = extractSuggestedNominal(formDoc.payment.title) || extractSuggestedNominal(formDoc.payment.description) || 10000;
        qrUmumHtml = `
            <div class="fm-paper-card" style="border-top:5px solid #d97706;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:6px;">
                    <h3 style="margin:0; font-size:1rem;"><i class="fa-solid fa-qrcode" style="color:#d97706;"></i> ${escHtml(formDoc.payment.title || 'Scan QRIS Pembayaran')}</h3>
                    <span class="fm-badge fm-badge-paid"><i class="fa-solid fa-shield-halved"></i> QRIS Resmi</span>
                </div>
                <p style="margin:0 0 12px; font-size:0.8rem; color:#64748b;">
                    Pindai langsung dengan mobile banking atau e-wallet (BCA, Mandiri, BRI, BNI, GoPay, OVO, DANA, ShopeePay).
                </p>
                <div id="viewerQrUmumBox" style="text-align:center; padding:14px; background:#f8fafc; border-radius:14px; border:1px solid #e2e8f0;">
                    ${formDoc.payment.qrImage
                        ? `<div style="display:inline-block; padding:14px; background:#ffffff; border-radius:14px; border:1.5px solid #cbd5e1;">
                               <img id="viewerQrUmumImg" src="${formDoc.payment.qrImage}" alt="QRIS Resmi Cendekia" style="max-width:220px; width:100%; display:block; border-radius:6px;">
                           </div>
                           <div style="margin-top:10px;">
                               <button type="button" id="btnDownloadQrUmum" class="fm-btn fm-btn-outline fm-btn-sm"><i class="fa-solid fa-download"></i> Unduh Gambar QRIS</button>
                           </div>`
                        : `<div id="viewerQrUmumLoading" style="padding:18px; color:#64748b; font-size:0.82rem;">
                               <i class="fa-solid fa-circle-notch fa-spin" style="color:#003366;"></i> Memuat QRIS resmi Cendekia Aksara...
                           </div>`}
                </div>

                <div style="margin-top:12px; padding:10px 12px; background:#f8fafc; border-radius:12px; border:1px solid #e2e8f0;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <span style="font-size:0.78rem; font-weight:700; color:#003366;"><i class="fa-solid fa-bolt" style="color:#d97706;"></i> Butuh QRIS Nominal Otomatis (KasKuy)?</span>
                        <button type="button" id="btnToggleOpenKaskuy" class="fm-btn fm-btn-outline fm-btn-sm">Buat QRIS Gateway</button>
                    </div>
                    <div id="openKaskuyPanel" class="fm-hidden" style="margin-top:10px; border-top:1px dashed #cbd5e1; padding-top:10px;">
                        <label class="fm-field-label" style="font-size:0.76rem;">Nominal Pembayaran (Rp, min. Rp 1.000)</label>
                        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                            <input type="number" id="inputOpenKaskuyNominal" class="fm-input" min="1000" step="500" value="${suggestedNominal}" style="flex:1 1 130px; min-width:0;">
                            <button type="button" id="btnGenerateOpenKaskuy" class="fm-btn fm-btn-primary fm-btn-sm" style="white-space:nowrap;">Tampilkan QRIS</button>
                        </div>
                        <div id="openKaskuyResultBox" style="margin-top:10px;"></div>
                    </div>
                </div>

                <div style="margin-top:12px;">
                    <label class="fm-field-label">Unggah Bukti Scan / Transfer (Opsional — Base64)</label>
                    <label class="fm-btn fm-btn-outline fm-btn-sm fm-file-pick-label" style="cursor:pointer;">
                        <i class="fa-solid fa-image"></i>
                        <span>${optionalProofBase64 ? 'Ganti Gambar Bukti Transfer' : 'Pilih Gambar Bukti Transfer'}</span>
                        <input type="file" accept="image/*" id="viewerOptionalProofFile" hidden>
                    </label>
                    ${optionalProofBase64 ? `<img src="${optionalProofBase64}" style="max-width:100%; max-height:130px; border-radius:8px; margin-top:8px; display:block;">` : ''}
                </div>
            </div>
        `;
    }

    // Kotak Info Harga Asli + Biaya Admin untuk Pembayaran Wajib
    let mandatoryInfoBannerHtml = '';
    if (isLastSec && formDoc.payment?.mode === 'mandatory') {
        const base = Number(formDoc.payment.baseAmount) || 0;
        const fMode = formDoc.payment.adminFeeMode || 'auto';
        const fVal = Number(formDoc.payment.adminFeeValue) || 0;
        const fee = fMode === 'none' ? 0
            : (fMode === 'fixed' ? fVal
            : (fMode === 'percent' ? Math.round(base * (fVal / 100)) : Math.max(500, Math.round(base * 0.015))));
        mandatoryInfoBannerHtml = `
            <div class="fm-qris-invoice-box">
                <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:6px;">
                    <strong style="color:#003366; font-size:0.95rem;"><i class="fa-solid fa-shield-halved" style="color:#d97706;"></i> ${escHtml(formDoc.payment.title || 'Pembayaran Wajib Formulir')}</strong>
                    <span class="fm-badge fm-badge-paid">Wajib QRIS</span>
                </div>
                <div style="font-size:0.8rem; color:#334155;">
                    <div style="display:flex; justify-content:space-between;"><span>Harga Asli:</span><b>${formatRp(base)}</b></div>
                    <div style="display:flex; justify-content:space-between; color:#b45309;"><span>Biaya Admin:</span><b>+ ${formatRp(fee)}</b></div>
                    <div style="display:flex; justify-content:space-between; border-top:1px dashed #cbd5e1; margin-top:6px; padding-top:6px;">
                        <span>Subtotal (+ kode unik 3 digit saat QR muncul):</span><strong>${formatRp(base + fee)}</strong>
                    </div>
                </div>
            </div>
        `;
    }

    const navBtnsHtml = `
        <div class="fm-viewer-nav-bar">
            <div class="fm-viewer-nav-left">
                ${sectionHistory.length > 0 ? `
                    <button type="button" id="btnViewerPrevSec" class="fm-btn fm-btn-outline">
                        <i class="fa-solid fa-chevron-left"></i> Kembali
                    </button>
                ` : ''}
            </div>
            <div class="fm-viewer-nav-right">
                <button type="button" id="btnViewerReset" class="fm-btn fm-btn-ghost fm-btn-sm">Kosongkan Formulir</button>
                ${isLastSec ? `
                    <button type="button" id="btnViewerFinalSubmit" class="fm-btn fm-btn-primary">
                        ${formDoc.payment?.mode === 'mandatory'
                            ? `<i class="fa-solid fa-qrcode"></i> Bayar QRIS &amp; Kirim Formulir`
                            : `<i class="fa-solid fa-paper-plane"></i> Kirim Formulir`}
                    </button>
                ` : `
                    <button type="button" id="btnViewerNextSec" class="fm-btn fm-btn-primary">
                        Berikutnya <i class="fa-solid fa-chevron-right"></i>
                    </button>
                `}
            </div>
        </div>
    `;

    root.innerHTML = `
        <div class="fm-paper-stack">
            ${progressHtml}
            <div class="fm-paper-card is-header">
                ${bannerHtml}
                <div style="padding-top:${formDoc.headerImage ? '0' : '16px'};">
                    <h1 style="margin:0 0 6px; font-size:1.42rem;">${escHtml(formDoc.title)}</h1>
                    ${formDoc.description ? `<p style="margin:0; font-size:0.86rem; color:#475569; white-space:pre-line;">${escHtml(formDoc.description)}</p>` : ''}
                </div>
            </div>
            ${emailBoxHtml}
            ${sectionTitleHtml}
            ${itemsHtml}
            ${qrUmumHtml}
            ${mandatoryInfoBannerHtml}
            <div id="viewerPaymentGateRoot"></div>
            ${navBtnsHtml}
        </div>
    `;

    if (isLastSec && formDoc.payment?.mode === 'qr_umum') {
        initQrUmumSection();
    }

    bindViewerSectionEvents(sec, items);
}

async function initQrUmumSection() {
    const box = document.getElementById('viewerQrUmumBox');
    const slugSlug = `qris-${formDoc.slug || 'cendekia'}.png`;

    const bindDownload = () => {
        document.getElementById('btnDownloadQrUmum')?.addEventListener('click', () => {
            const target = document.getElementById('viewerQrUmumImg') || box;
            downloadQrCanvasOrImg(target, slugSlug, formDoc.payment?.title || 'QRIS Cendekia', formDoc.title);
        });
    };

    if (formDoc.payment?.qrImage) {
        bindDownload();
    } else if (box) {
        let fetchedImg = '';
        if (formDoc.payment?.useGlobalQris !== false) {
            try {
                const r = await fetch('/api/central', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'form-global-qris' })
                });
                const j = await r.json().catch(() => null);
                if (j?.qrImage) fetchedImg = j.qrImage;
            } catch (_) {}
            if (!fetchedImg) {
                try {
                    const qSnap = await getDoc(doc(db, 'settings', 'qris'));
                    if (qSnap.exists() && qSnap.data()?.image) fetchedImg = qSnap.data().image;
                } catch (_) {}
            }
        }
        if (fetchedImg) {
            formDoc.payment.qrImage = fetchedImg;
            box.innerHTML = `
                <div style="display:inline-block; padding:14px; background:#ffffff; border-radius:14px; border:1.5px solid #cbd5e1;">
                    <img id="viewerQrUmumImg" src="${fetchedImg}" alt="QRIS Resmi Cendekia" style="max-width:220px; width:100%; display:block; border-radius:6px;">
                </div>
                <div style="margin-top:10px;">
                    <button type="button" id="btnDownloadQrUmum" class="fm-btn fm-btn-outline fm-btn-sm"><i class="fa-solid fa-download"></i> Unduh Gambar QRIS</button>
                </div>`;
            bindDownload();
        } else {
            box.innerHTML = `
                <div style="padding:12px; color:#9a3412; background:#fff7ed; border:1px solid #fdba74; border-radius:10px; font-size:0.8rem;">
                    <strong><i class="fa-solid fa-circle-info"></i> Gunakan QRIS Otomatis KasKuy di bawah</strong><br>
                    Gambar QRIS statis belum diunggah admin. Klik <b>Tampilkan QRIS</b> pada panel di bawah untuk membuat QRIS resmi berstandar nasional sesuai nominal Anda.
                </div>`;
            document.getElementById('openKaskuyPanel')?.classList.remove('fm-hidden');
        }
    }

    document.getElementById('btnToggleOpenKaskuy')?.addEventListener('click', () => {
        document.getElementById('openKaskuyPanel')?.classList.toggle('fm-hidden');
    });

    document.getElementById('btnGenerateOpenKaskuy')?.addEventListener('click', async () => {
        const nom = Math.max(1000, Math.round(Number(document.getElementById('inputOpenKaskuyNominal')?.value) || 0));
        const resBox = document.getElementById('openKaskuyResultBox');
        const btnGen = document.getElementById('btnGenerateOpenKaskuy');
        if (!resBox || !btnGen) return;
        btnGen.disabled = true;
        btnGen.textContent = 'Membuat QRIS...';
        try {
            const firstTextAns = Object.values(answersState).find(v => typeof v === 'string' && v.trim() && !v.startsWith('data:'));
            const r = await fetch('/api/qris?action=create-form-open', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    slug: formDoc.slug,
                    formTitle: formDoc.payment?.title || formDoc.title,
                    baseAmount: nom,
                    responderName: firstTextAns || emailState || 'Responden',
                    responderEmail: emailState || ''
                })
            });
            const inv = await r.json();
            if (!r.ok || !inv.ok) throw new Error(inv.error || 'Gagal terhubung ke gateway KasKuy.');
            paymentOrderState = { ...inv, paid: false };
            renderKasKuyVisualInto(resBox, inv, formDoc.title);
        } catch (err) {
            resBox.innerHTML = `<div style="color:#b91c1c; font-size:0.8rem;">${escHtml(err.message)}</div>`;
        } finally {
            btnGen.disabled = false;
            btnGen.textContent = 'Tampilkan QRIS';
        }
    });
}

function renderKasKuyVisualInto(targetEl, inv, subtitle) {
    if (!targetEl) return;
    if (!inv.qrImage && !inv.qrString) {
        if (inv.fallbackStaticQrImage) {
            targetEl.innerHTML = `
                <div style="text-align:center; background:#ffffff; padding:14px; border-radius:12px; border:1.5px solid #cbd5e1;">
                    <img src="${inv.fallbackStaticQrImage}" alt="QRIS Merchant Cendekia" style="max-width:210px; width:100%; display:block; margin:0 auto;">
                    <div style="font-size:0.74rem; color:#475569; margin-top:8px;">Pindai QRIS Merchant Cendekia di atas dan transfer tepat <b>${formatRp(inv.totalAmount)}</b>.</div>
                </div>`;
        } else {
            targetEl.innerHTML = `<div style="padding:12px; background:#fee2e2; color:#991b1b; border-radius:10px; font-size:0.8rem;">Gateway QRIS tidak tersedia saat ini.</div>`;
        }
        return;
    }

    targetEl.innerHTML = `
        <div style="text-align:center; background:#ffffff; padding:14px; border-radius:14px; border:2px solid #003366;">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px solid #e2e8f0; padding-bottom:8px; margin-bottom:10px; font-size:0.72rem;">
                <strong style="color:#e11d48; font-size:0.95rem;"><i class="fa-solid fa-qrcode"></i> QRIS</strong>
                <span style="color:#475569; font-weight:600;"><i class="fa-solid fa-shield-halved" style="color:#003366;"></i> KasKuy Standar Nasional</span>
            </div>
            <div style="font-size:1.2rem; font-weight:800; color:#003366; margin-bottom:8px;">${formatRp(inv.totalAmount)}</div>
            <div id="kaskuyQrCanvasBox-${escHtml(inv.orderId)}" style="display:inline-block; padding:12px; background:#ffffff; border-radius:12px; border:1px solid #e2e8f0;">
                ${(typeof QRCode !== 'undefined' && inv.qrString)
                    ? ''
                    : (inv.qrImage ? `<img src="${inv.qrImage}" alt="QRIS KasKuy" style="width:210px; height:210px; display:block; margin:0 auto;">` : '')}
            </div>
            <div style="margin-top:10px; display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
                <button type="button" id="btnDlKaskuy-${escHtml(inv.orderId)}" class="fm-btn fm-btn-outline fm-btn-sm">
                    <i class="fa-solid fa-download"></i> Unduh Poster QRIS
                </button>
            </div>
        </div>
    `;

    const qrBox = document.getElementById(`kaskuyQrCanvasBox-${inv.orderId}`);
    const drawQrFromString = () => {
        if (inv.qrString && qrBox && typeof QRCode !== 'undefined') {
            qrBox.innerHTML = '';
            new QRCode(qrBox, { text: inv.qrString, width: 210, height: 210, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
        }
    };
    if (inv.qrString && typeof QRCode !== 'undefined') {
        drawQrFromString();
    } else {
        const imgEl = qrBox?.querySelector('img');
        if (imgEl) imgEl.onerror = drawQrFromString;
    }

    document.getElementById(`btnDlKaskuy-${inv.orderId}`)?.addEventListener('click', () => {
        downloadQrCanvasOrImg(qrBox, `QRIS-${inv.orderId}.png`, formatRp(inv.totalAmount), subtitle || formDoc.title);
    });
}

function renderQuestionForRespondent(item) {
    if (item.type === 'title_desc') {
        return `
            <div class="fm-paper-card" style="border-left:5px solid var(--fm-theme);">
                <h3 style="margin:0 0 4px;">${escHtml(item.title)}</h3>
                ${item.description ? `<p style="margin:0; font-size:0.82rem; color:#475569;">${escHtml(item.description)}</p>` : ''}
            </div>
        `;
    }
    if (item.type === 'image_block') {
        return `
            <div class="fm-paper-card">
                <h4 style="margin:0 0 8px;">${escHtml(item.title)}</h4>
                ${item.description ? `<p style="margin:0 0 8px; font-size:0.8rem; color:#64748b;">${escHtml(item.description)}</p>` : ''}
                ${item.imageBase64 ? `<img src="${item.imageBase64}" style="width:100%; max-height:360px; object-fit:contain; border-radius:10px; border:1px solid #e2e8f0;">` : ''}
            </div>
        `;
    }
    if (item.type === 'video_block') {
        const embed = extractYouTubeEmbedUrl(item.videoUrl);
        return `
            <div class="fm-paper-card">
                <h4 style="margin:0 0 8px;">${escHtml(item.title)}</h4>
                ${embed ? `<iframe src="${embed}" style="width:100%; aspect-ratio:16/9; border:0; border-radius:10px;" allowfullscreen></iframe>` : `<a href="${escHtml(item.videoUrl || '#')}" target="_blank" class="fm-btn fm-btn-outline fm-btn-sm">Buka Video</a>`}
            </div>
        `;
    }

    const val = answersState[item.id];
    const reqStar = item.required ? `<span style="color:#dc2626;">*</span>` : '';
    const imgHtml = item.imageBase64 ? `<img src="${item.imageBase64}" style="max-width:100%; max-height:260px; border-radius:10px; border:1px solid #e2e8f0; margin-bottom:10px; display:block;">` : '';
    let inputHtml = '';

    if (item.type === 'short_text') {
        const iType = item.validation === 'email' ? 'email' : (item.validation === 'number' ? 'number' : (item.validation === 'url' ? 'url' : 'text'));
        inputHtml = `<input type="${iType}" class="fm-input" data-q-id="${item.id}" value="${escHtml(val || '')}" placeholder="Jawaban Anda">`;
    } else if (item.type === 'paragraph') {
        inputHtml = `<textarea class="fm-textarea" rows="4" data-q-id="${item.id}" placeholder="Tuliskan jawaban lengkap Anda">${escHtml(val || '')}</textarea>`;
    } else if (item.type === 'multiple_choice' || item.type === 'checkboxes') {
        const isMulti = item.type === 'checkboxes';
        const opts = item.shuffleOptions ? shuffleArrayDeterministic(item.options || []) : (item.options || []);
        const selectedArr = Array.isArray(val) ? val : [];
        const optTexts = opts.map(o => o.text);
        const curOtherVal = !isMulti
            ? (val && !optTexts.includes(val) ? val : '')
            : (selectedArr.find(x => !optTexts.includes(x)) || '');

        inputHtml = `<div style="display:flex; flex-direction:column; gap:8px;">
            ${opts.map(opt => {
                const checked = isMulti ? selectedArr.includes(opt.text) : (val === opt.text);
                return `
                    <label class="fm-choice-label">
                        <input type="${isMulti ? 'checkbox' : 'radio'}" name="q_${item.id}" data-q-choice="${item.id}" value="${escHtml(opt.text)}" ${checked ? 'checked' : ''}>
                        <span>${escHtml(opt.text)}</span>
                    </label>
                `;
            }).join('')}
            ${item.allowOther ? `
                <label class="fm-choice-label" style="flex-wrap:wrap;">
                    <input type="${isMulti ? 'checkbox' : 'radio'}" name="q_${item.id}" data-q-other-check="${item.id}" value="__other__" ${curOtherVal ? 'checked' : ''}>
                    <span>Lainnya:</span>
                    <input type="text" class="fm-input" data-q-other-text="${item.id}" value="${escHtml(curOtherVal)}" placeholder="Tuliskan..." style="flex:1; min-width:150px; padding:6px 10px;">
                </label>
            ` : ''}
        </div>`;
    } else if (item.type === 'dropdown') {
        const opts = item.shuffleOptions ? shuffleArrayDeterministic(item.options || []) : (item.options || []);
        inputHtml = `
            <select class="fm-select" data-q-id="${item.id}">
                <option value="">-- Pilih Jawaban --</option>
                ${opts.map(o => `<option value="${escHtml(o.text)}" ${val === o.text ? 'selected' : ''}>${escHtml(o.text)}</option>`).join('')}
            </select>
        `;
    } else if (item.type === 'linear_scale') {
        const min = Number(item.scaleMin ?? 1);
        const max = Number(item.scaleMax ?? 5);
        const nums = [];
        for (let n = min; n <= max; n++) nums.push(n);
        inputHtml = `
            <div style="font-size:0.74rem; color:#64748b; display:flex; justify-content:space-between;">
                <span>${escHtml(item.scaleMinLabel || '')}</span>
                <span>${escHtml(item.scaleMaxLabel || '')}</span>
            </div>
            <div class="fm-scale-row">
                ${nums.map(n => `
                    <label class="fm-scale-item">
                        <span>${n}</span>
                        <input type="radio" name="q_${item.id}" data-q-choice="${item.id}" value="${n}" ${String(val) === String(n) ? 'checked' : ''}>
                    </label>
                `).join('')}
            </div>
        `;
    } else if (item.type === 'multiple_choice_grid' || item.type === 'checkbox_grid') {
        const isCheck = item.type === 'checkbox_grid';
        const rows = item.gridRows || [];
        const cols = item.gridCols || [];
        const curMap = (typeof val === 'object' && val) ? val : {};
        inputHtml = `
            <div class="fm-grid-table-wrap">
                <table class="fm-grid-table">
                    <thead>
                        <tr><th></th>${cols.map(c => `<th>${escHtml(c)}</th>`).join('')}</tr>
                    </thead>
                    <tbody>
                        ${rows.map((rName, rIdx) => `
                            <tr>
                                <td>${escHtml(rName)}</td>
                                ${cols.map(cName => {
                                    const rv = curMap[rName];
                                    const chk = isCheck ? (Array.isArray(rv) && rv.includes(cName)) : (rv === cName);
                                    return `<td><input type="${isCheck ? 'checkbox' : 'radio'}" name="grid_${item.id}_${rIdx}" data-grid-q="${item.id}" data-grid-row="${escHtml(rName)}" data-grid-col="${escHtml(cName)}" ${chk ? 'checked' : ''}></td>`;
                                }).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    } else if (item.type === 'date') {
        inputHtml = `<input type="date" class="fm-input" data-q-id="${item.id}" value="${escHtml(val || '')}" style="max-width:240px;">`;
    } else if (item.type === 'time') {
        inputHtml = `<input type="time" class="fm-input" data-q-id="${item.id}" value="${escHtml(val || '')}" style="max-width:200px;">`;
    } else if (item.type === 'file_image') {
        inputHtml = `
            <label class="fm-image-dropzone" style="display:block;">
                <i class="fa-solid fa-cloud-arrow-up" style="font-size:1.5rem; color:var(--fm-theme);"></i>
                <div style="font-size:0.82rem; font-weight:700; margin-top:6px;">Klik untuk Pilih Foto / Gambar</div>
                <div style="font-size:0.72rem; color:#64748b;">Otomatis dikompres ringan (Base64 langsung)</div>
                <input type="file" accept="image/*" hidden data-q-imgfile="${item.id}">
            </label>
            ${typeof val === 'string' && val.startsWith('data:image/') ? `
                <div style="margin-top:8px;">
                    <img src="${val}" style="max-width:220px; border-radius:10px; border:1px solid #cbd5e1;">
                </div>
            ` : ''}
        `;
    }

    return `
        <div class="fm-paper-card" data-viewer-q="${item.id}">
            <div style="font-weight:700; font-size:0.94rem; margin-bottom:4px;">${escHtml(item.title)} ${reqStar}</div>
            ${item.description ? `<div style="font-size:0.78rem; color:#64748b; margin-bottom:8px;">${escHtml(item.description)}</div>` : ''}
            ${imgHtml}
            ${inputHtml}
        </div>
    `;
}

function validateSection(sec, items) {
    if (currentSectionIdx === 0 && formDoc.collectEmail) {
        const emailVal = (document.getElementById('viewerEmailInput')?.value || emailState || '').trim();
        if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
            return 'Harap masukkan alamat email yang valid.';
        }
        emailState = emailVal;
    }

    for (const item of items) {
        if (['title_desc', 'image_block', 'video_block'].includes(item.type)) continue;
        const val = answersState[item.id];

        if (item.required) {
            if (item.type === 'checkboxes') {
                if (!Array.isArray(val) || val.length === 0) return `Pertanyaan wajib: "${item.title}" belum dipilih.`;
            } else if (item.type === 'multiple_choice_grid' || item.type === 'checkbox_grid') {
                const map = (typeof val === 'object' && val) ? val : {};
                const rows = item.gridRows || [];
                const needAll = item.requireOnePerRow !== false;
                if (needAll && rows.some(r => !map[r] || (Array.isArray(map[r]) && map[r].length === 0))) {
                    return `Kisi "${item.title}" wajib diisi di setiap baris.`;
                }
                if (Object.keys(map).length === 0) return `Pertanyaan wajib: "${item.title}" belum diisi.`;
            } else if (val === undefined || val === null || String(val).trim() === '') {
                return `Pertanyaan wajib: "${item.title}" belum diisi.`;
            }
        }

        if (item.type === 'short_text' && val && String(val).trim() !== '') {
            const str = String(val).trim();
            if (item.validation === 'number' && Number.isNaN(Number(str))) return `"${item.title}" harus berupa angka.`;
            if (item.validation === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) return `"${item.title}" harus berformat email.`;
            if (item.validation === 'url' && !/^https?:\/\/.+/i.test(str)) return `"${item.title}" harus berupa URL diawali http:// atau https://.`;
        }
    }
    return null;
}

function resolveNextSectionTarget(sec, items) {
    // Cek apakah ada pilihan ganda / dropdown yang memiliki aturan goTo
    for (const item of items) {
        if (item.type === 'multiple_choice' || item.type === 'dropdown') {
            const chosen = answersState[item.id];
            const opt = (item.options || []).find(o => o.text === chosen);
            if (opt && opt.goTo && opt.goTo !== 'next') {
                return opt.goTo;
            }
        }
    }
    return sec.afterSectionAction || 'next';
}

function bindViewerSectionEvents(sec, items) {
    const root = document.getElementById('viewerRoot');

    root.querySelector('#viewerEmailInput')?.addEventListener('input', (e) => { emailState = e.target.value; });
    root.querySelector('#viewerOptionalProofFile')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        optionalProofBase64 = await compressFileToBase64(f, 800, 180000);
        renderCurrentFormSection();
    });

    root.querySelectorAll('[data-q-id]').forEach(el => {
        el.addEventListener('input', () => { answersState[el.dataset.qId] = el.value; });
        el.addEventListener('change', () => { answersState[el.dataset.qId] = el.value; });
    });

    root.querySelectorAll('[data-q-choice]').forEach(el => {
        el.addEventListener('change', () => {
            const qId = el.dataset.qChoice;
            if (el.type === 'radio') {
                answersState[qId] = el.value;
            } else {
                const list = Array.isArray(answersState[qId]) ? [...answersState[qId]] : [];
                if (el.checked && !list.includes(el.value)) list.push(el.value);
                if (!el.checked) answersState[qId] = list.filter(x => x !== el.value);
                else answersState[qId] = list;
            }
        });
    });

    root.querySelectorAll('[data-q-other-text]').forEach(el => {
        el.addEventListener('input', () => {
            const qId = el.dataset.qOtherText;
            const chk = root.querySelector(`[data-q-other-check="${qId}"]`);
            if (chk) chk.checked = true;
            if (chk && chk.type === 'radio') {
                answersState[qId] = el.value;
            } else {
                const item = items.find(x => x.id === qId);
                const known = (item?.options || []).map(o => o.text);
                const cur = Array.isArray(answersState[qId]) ? answersState[qId].filter(v => known.includes(v)) : [];
                if (el.value.trim()) cur.push(el.value.trim());
                answersState[qId] = cur;
            }
        });
    });

    root.querySelectorAll('[data-grid-q]').forEach(el => {
        el.addEventListener('change', () => {
            const qId = el.dataset.gridQ;
            const rName = el.dataset.gridRow;
            const cName = el.dataset.gridCol;
            const map = (typeof answersState[qId] === 'object' && answersState[qId]) ? { ...answersState[qId] } : {};
            if (el.type === 'radio') {
                map[rName] = cName;
            } else {
                const arr = Array.isArray(map[rName]) ? [...map[rName]] : [];
                if (el.checked && !arr.includes(cName)) arr.push(cName);
                map[rName] = el.checked ? arr : arr.filter(x => x !== cName);
            }
            answersState[qId] = map;
        });
    });

    root.querySelectorAll('[data-q-imgfile]').forEach(el => {
        el.addEventListener('change', async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            answersState[el.dataset.qImgfile] = await compressFileToBase64(f, 840, 180000);
            renderCurrentFormSection();
        });
    });

    root.querySelector('#btnViewerPrevSec')?.addEventListener('click', () => {
        if (sectionHistory.length > 0) {
            currentSectionIdx = sectionHistory.pop();
            renderCurrentFormSection();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    });

    root.querySelector('#btnViewerReset')?.addEventListener('click', async () => {
        const c = await Swal.fire({ title: 'Kosongkan seluruh jawaban?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, Kosongkan', cancelButtonText: 'Batal' });
        if (!c.isConfirmed) return;
        answersState = {};
        emailState = '';
        currentSectionIdx = 0;
        sectionHistory = [];
        renderCurrentFormSection();
    });

    root.querySelector('#btnViewerNextSec')?.addEventListener('click', () => {
        const err = validateSection(sec, items);
        if (err) return Swal.fire('Periksa Kembali', err, 'warning');
        const nextAction = resolveNextSectionTarget(sec, items);
        if (nextAction === 'submit') {
            handleSubmitFlow();
            return;
        }
        sectionHistory.push(currentSectionIdx);
        if (nextAction.startsWith('jump:')) {
            const targetId = nextAction.slice(5);
            const idx = formDoc.sections.findIndex(s => s.id === targetId);
            currentSectionIdx = idx !== -1 ? idx : currentSectionIdx + 1;
        } else {
            currentSectionIdx = Math.min(formDoc.sections.length - 1, currentSectionIdx + 1);
        }
        renderCurrentFormSection();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    root.querySelector('#btnViewerFinalSubmit')?.addEventListener('click', () => {
        const err = validateSection(sec, items);
        if (err) return Swal.fire('Periksa Kembali', err, 'warning');
        handleSubmitFlow();
    });
}

async function handleSubmitFlow() {
    if (formDoc.payment?.mode === 'mandatory' && (!paymentOrderState || !paymentOrderState.paid)) {
        await openMandatoryPaymentPanel();
        return;
    }
    await submitFinalFormToServer(paymentOrderState?.orderId || '');
}

async function openMandatoryPaymentPanel() {
    const gateRoot = document.getElementById('viewerPaymentGateRoot');
    const submitBtn = document.getElementById('btnViewerFinalSubmit');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyiapkan Tagihan QRIS...';
    }

    try {
        const firstTextAns = Object.values(answersState).find(v => typeof v === 'string' && v.trim() && !v.startsWith('data:'));
        const res = await fetch('/api/qris?action=create-form', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                slug: formDoc.slug,
                formTitle: formDoc.title,
                baseAmount: formDoc.payment.baseAmount,
                adminFeeMode: formDoc.payment.adminFeeMode || 'auto',
                adminFeeValue: formDoc.payment.adminFeeValue || 0,
                responderName: firstTextAns || emailState || 'Responden',
                responderEmail: emailState || ''
            })
        });
        const inv = await res.json();
        if (!inv.ok || !res.ok) throw new Error(inv.error || 'Gagal membuat invoice QRIS.');
        paymentOrderState = { ...inv, paid: false };
        if (submitBtn) submitBtn.classList.add('fm-hidden');

        gateRoot.innerHTML = `
            <div class="fm-paper-card fm-qris-invoice-box" style="margin-top:4px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
                    <div>
                        <strong style="font-size:1rem; color:#003366;">Selesaikan Pembayaran QRIS Wajib</strong>
                        <div style="font-size:0.72rem; color:#64748b; font-family:monospace;">Invoice: ${escHtml(inv.orderId)}</div>
                    </div>
                    <span class="fm-badge fm-badge-inactive" id="payCountdownBadge"><i class="fa-regular fa-clock"></i> 20:00</span>
                </div>

                <div style="background:#ffffff; border-radius:12px; padding:12px; border:1px solid #e2e8f0; font-size:0.82rem; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between;"><span>Harga Asli Formulir:</span><strong>${formatRp(inv.baseAmount)}</strong></div>
                    <div style="display:flex; justify-content:space-between; color:#b45309;"><span>Biaya Admin Sistem:</span><strong>+ ${formatRp(inv.adminFee)}</strong></div>
                    <div style="display:flex; justify-content:space-between; color:#0284c7;"><span>Kode Unik Verifikasi:</span><strong>+ ${formatRp(inv.uniqueCode)}</strong></div>
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; border-top:1.5px dashed #cbd5e1; margin-top:8px; padding-top:8px;">
                        <span style="font-weight:700;">Total Harus Dibayar:</span>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <strong style="font-size:1.18rem; color:#003366;">${formatRp(inv.totalAmount)}</strong>
                            <button type="button" id="btnCopyFormNominal" class="fm-btn fm-btn-outline fm-btn-sm">Salin</button>
                        </div>
                    </div>
                </div>

                <div id="viewerMandatoryQrCardWrap" style="margin-bottom:12px;"></div>
                <div style="font-size:0.74rem; color:#0284c7; font-weight:700; margin-bottom:12px; text-align:center;">
                    <i class="fa-solid fa-rotate fa-spin"></i> Menunggu callback pembayaran KasKuy otomatis tiap 8 detik...
                </div>

                <div style="display:flex; flex-direction:column; gap:8px;">
                    <button type="button" id="btnCheckMandatoryStatus" class="fm-btn fm-btn-primary">
                        <i class="fa-solid fa-circle-check"></i> Saya Sudah Bayar (Cek Status Callback)
                    </button>
                    ${formDoc.payment.allowFallbackManual !== false ? `
                        <div style="padding:10px; background:#fff; border-radius:10px; border:1px dashed #cbd5e1;">
                            <div style="font-size:0.74rem; font-weight:700; color:#475569; margin-bottom:6px;">
                                <i class="fa-solid fa-shield"></i> Sistem Fallback Pembayaran (jika callback tertunda / verifikasi manual):
                            </div>
                            <label class="fm-btn fm-btn-outline fm-btn-sm fm-file-pick-label" style="cursor:pointer; margin-bottom:8px;">
                                <i class="fa-solid fa-image"></i>
                                <span id="viewerMandatoryProofLabel">Pilih Foto Bukti Bayar (Opsional)</span>
                                <input type="file" accept="image/*" id="viewerMandatoryProofFile" hidden>
                            </label>
                            <button type="button" id="btnFallbackConfirmPay" class="fm-btn fm-btn-gold" style="width:100%;">
                                Konfirmasi Pembayaran via Fallback &amp; Kirim Formulir
                            </button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;

        renderKasKuyVisualInto(document.getElementById('viewerMandatoryQrCardWrap'), inv, formDoc.title);

        document.getElementById('btnCopyFormNominal')?.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(String(inv.totalAmount)); } catch (_) {}
            Swal.fire({ icon: 'success', title: 'Nominal Disalin!', text: formatRp(inv.totalAmount), timer: 1300, showConfirmButton: false });
        });

        document.getElementById('viewerMandatoryProofFile')?.addEventListener('change', async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            mandatoryProofBase64 = await compressFileToBase64(f, 840, 180000);
            const lbl = document.getElementById('viewerMandatoryProofLabel');
            if (lbl) lbl.textContent = `Terlampir: ${f.name.slice(0, 26)}`;
        });

        const verifyNow = async (silent = false) => {
            try {
                const cRes = await fetch('/api/qris?action=check-form', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ orderId: inv.orderId, gatewayId: inv.gatewayId })
                });
                const cData = await cRes.json();
                if (cData.paid) {
                    clearInterval(paymentPollingTimer);
                    clearInterval(paymentCountdownTimer);
                    paymentOrderState.paid = true;
                    await submitFinalFormToServer(inv.orderId);
                } else if (!silent) {
                    Swal.fire('Menunggu Callback', `Status transaksi saat ini: ${cData.status || 'PENDING'}. Jika sudah transfer, Anda juga dapat memakai tombol Fallback.`, 'info');
                }
            } catch (_) {}
        };

        document.getElementById('btnCheckMandatoryStatus')?.addEventListener('click', () => verifyNow(false));
        document.getElementById('btnFallbackConfirmPay')?.addEventListener('click', async () => {
            const btnFb = document.getElementById('btnFallbackConfirmPay');
            btnFb.disabled = true;
            btnFb.textContent = 'Memproses Fallback Sistem...';
            try {
                const fRes = await fetch('/api/qris?action=fallback-form', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        orderId: inv.orderId,
                        gatewayId: inv.gatewayId,
                        slug: formDoc.slug,
                        amount: inv.totalAmount,
                        proofImage: mandatoryProofBase64
                    })
                });
                const fData = await fRes.json();
                if (!fData.paid) throw new Error(fData.error || 'Fallback ditolak karena menunggu callback resmi.');
                clearInterval(paymentPollingTimer);
                clearInterval(paymentCountdownTimer);
                paymentOrderState.paid = true;
                await submitFinalFormToServer(inv.orderId);
            } catch (err) {
                btnFb.disabled = false;
                btnFb.textContent = 'Konfirmasi Pembayaran via Fallback & Kirim Formulir';
                Swal.fire('Info Fallback', err.message, 'info');
            }
        });

        if (paymentPollingTimer) clearInterval(paymentPollingTimer);
        paymentPollingTimer = setInterval(() => verifyNow(true), 8000);

        if (paymentCountdownTimer) clearInterval(paymentCountdownTimer);
        paymentCountdownTimer = setInterval(() => {
            const left = Math.max(0, Math.floor((inv.expiresAtMs - Date.now()) / 1000));
            const b = document.getElementById('payCountdownBadge');
            if (b) {
                const m = Math.floor(left / 60);
                const s = left % 60;
                b.innerHTML = `<i class="fa-regular fa-clock"></i> ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
            }
            if (left <= 0) clearInterval(paymentCountdownTimer);
        }, 1000);

        gateRoot.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
        if (submitBtn) submitBtn.classList.remove('fm-hidden');
        Swal.fire('Gagal Menyiapkan QRIS', err.message, 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = `<i class="fa-solid fa-qrcode"></i> Bayar QRIS &amp; Kirim Formulir`;
        }
    }
}

async function submitFinalFormToServer(paymentOrderId) {
    const submitBtn = document.getElementById('btnViewerFinalSubmit');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengirim Jawaban...';
    }

    try {
        const res = await fetch('/api/central', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'form-submit',
                slug: formDoc.slug,
                answers: answersState,
                responderEmail: emailState,
                deviceKey: getDeviceKey(),
                paymentOrderId,
                proofImage: optionalProofBase64 || mandatoryProofBase64 || ''
            })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Gagal mengirim formulir.');

        renderSuccessScreen(data);
    } catch (err) {
        Swal.fire('Gagal Mengirim', err.message, 'error');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim Formulir';
        }
    }
}

function renderSuccessScreen(resData) {
    const root = document.getElementById('viewerRoot');
    const quiz = resData.quizResult;
    const pay = resData.payment;

    const quizHtml = quiz ? `
        <div style="margin-top:14px; padding:14px; background:#f5f3ff; border:1.5px solid #c4b5fd; border-radius:14px; text-align:left;">
            <div style="font-size:1.05rem; font-weight:800; color:#5b21b6; margin-bottom:8px;">
                <i class="fa-solid fa-award"></i> Nilai Kuis Anda: ${quiz.earned} / ${quiz.total}
            </div>
            ${(quiz.breakdown || []).map((b, idx) => `
                <div style="padding:8px 10px; background:#fff; border-radius:8px; margin-bottom:6px; border:1px solid ${b.correct ? '#86efac' : '#fecaca'}; font-size:0.8rem;">
                    <b>${idx + 1}. ${escHtml(b.label)}</b> — <span style="color:${b.correct ? '#15803d' : '#b91c1c'}; font-weight:700;">${b.correct ? `Benar (+${b.earned})` : `Salah (0/${b.maxPoints})`}</span>
                    ${!b.correct && Array.isArray(b.correctAnswers) && b.correctAnswers.length ? `<div style="font-size:0.74rem; color:#475569;">Kunci benar: <b>${escHtml(b.correctAnswers.join(', '))}</b></div>` : ''}
                </div>
            `).join('')}
        </div>
    ` : '';

    const payReceiptHtml = (pay && pay.mode === 'mandatory') ? `
        <div style="margin-top:12px; padding:12px; background:#ecfdf5; border:1px solid #86efac; border-radius:12px; font-size:0.8rem; color:#14532d; text-align:left;">
            <b><i class="fa-solid fa-receipt"></i> Tanda Terima Pembayaran Terverifikasi</b><br>
            Invoice: <code>${escHtml(pay.orderId)}</code> &bull; Total: <b>${formatRp(pay.totalAmount)}</b> (${escHtml(pay.status)})
        </div>
    ` : '';

    root.innerHTML = `
        <div class="fm-paper-card is-header" style="padding:28px 22px; text-align:center;">
            <div style="width:60px; height:60px; border-radius:50%; background:#dcfce7; color:#059669; display:flex; align-items:center; justify-content:center; font-size:1.8rem; margin:0 auto 12px;">
                <i class="fa-solid fa-check"></i>
            </div>
            <h2 style="margin:0 0 6px;">${escHtml(formDoc.title)}</h2>
            <p style="margin:0 0 12px; color:#334155; font-size:0.9rem;">${escHtml(resData.confirmMessage || 'Tanggapan Anda telah direkam.')}</p>
            <div style="font-size:0.74rem; font-family:monospace; color:#64748b;">Kode Referensi: ${escHtml(resData.responseId)}</div>
            ${payReceiptHtml}
            ${quizHtml}
            <div style="display:flex; gap:10px; justify-content:center; margin-top:18px; flex-wrap:wrap;">
                ${!formDoc.limitOneResponse ? `
                    <button type="button" id="btnSubmitAnother" class="fm-btn fm-btn-outline">Kirim Tanggapan Lain</button>
                ` : ''}
                <a href="/home/" class="fm-btn fm-btn-primary">Selesai &amp; ke Beranda</a>
            </div>
        </div>
    `;

    document.getElementById('btnSubmitAnother')?.addEventListener('click', () => {
        answersState = {};
        paymentOrderState = null;
        optionalProofBase64 = '';
        mandatoryProofBase64 = '';
        currentSectionIdx = 0;
        sectionHistory = [];
        renderCurrentFormSection();
    });
}

async function initViewer() {
    const pre = window.__PRELOADED_FORM__;
    const slug = resolveSlugFromUrl();

    if (slug === '__index__') {
        try {
            const res = await fetch('/api/central?action=form-get&slug=__index__');
            const d = await res.json();
            if (d.ok && Array.isArray(d.publicForms)) return renderPublicDirectory(d.publicForms);
        } catch (_) {}
        try {
            const q = query(collection(db, 'forms'), where('visibility', '==', 'public'), where('status', '==', 'active'));
            const snap = await getDocs(q);
            return renderPublicDirectory(snap.docs.map(x => ({ slug: x.id, ...x.data() })));
        } catch (_) {
            return renderPublicDirectory([]);
        }
    }

    if (pre && pre.form) {
        formDoc = pre.form;
        lifecycleState = pre.lifecycle;
    } else {
        try {
            const res = await fetch(`/api/central?action=form-get&slug=${encodeURIComponent(slug)}`);
            const data = await res.json();
            if (res.ok && data.ok && data.form) {
                formDoc = data.form;
                lifecycleState = data.lifecycle;
            }
        } catch (_) {}
        if (!formDoc) {
            try {
                const snap = await getDoc(doc(db, 'forms', slug));
                if (snap.exists()) {
                    formDoc = { id: snap.id, ...snap.data() };
                    lifecycleState = { effectiveStatus: formDoc.status || 'active' };
                }
            } catch (_) {}
        }
    }

    if (!formDoc) {
        return renderClosedScreen('Formulir Tidak Ditemukan', 'Pastikan tautan atau kode formulir sudah benar.', '404');
    }

    if (lifecycleState && lifecycleState.effectiveStatus !== 'active') {
        const badge = lifecycleState.effectiveStatus === 'scheduled' ? 'Belum Dibuka'
            : (lifecycleState.closedReason === 'quota_full' ? 'Kuota Responden Penuh' : 'Formulir Ditutup');
        const msg = lifecycleState.effectiveStatus === 'scheduled'
            ? `Formulir ini dijadwalkan dibuka pada ${new Date(formDoc.startsAt).toLocaleString('id-ID')}.`
            : (formDoc.closedMessage || 'Formulir ini sudah ditutup atau mencapai batas responden.');
        return renderClosedScreen(formDoc.title, msg, badge);
    }

    renderCurrentFormSection();
}

initViewer();
