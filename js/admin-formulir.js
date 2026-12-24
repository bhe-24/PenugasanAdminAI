import { auth, db } from '/js/firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
    collection, doc, getDoc, getDocs, setDoc, deleteDoc, orderBy, query, where
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

/* ==========================================================================
   CENDEKIA FORMULIR STUDIO — CONTROLLER LENGKAP (GOOGLE FORM PARITY)
   ========================================================================== */

const QUESTION_TYPES = [
    { value: 'short_text', label: 'Jawaban Singkat', icon: 'fa-minus' },
    { value: 'paragraph', label: 'Paragraf', icon: 'fa-align-left' },
    { value: 'multiple_choice', label: 'Pilihan Ganda', icon: 'fa-circle-dot' },
    { value: 'checkboxes', label: 'Kotak Centang', icon: 'fa-square-check' },
    { value: 'dropdown', label: 'Drop-down', icon: 'fa-square-caret-down' },
    { value: 'linear_scale', label: 'Skala Linier', icon: 'fa-ellipsis' },
    { value: 'multiple_choice_grid', label: 'Kisi Pilihan Ganda', icon: 'fa-table-cells' },
    { value: 'checkbox_grid', label: 'Kisi Kotak Centang', icon: 'fa-table-list' },
    { value: 'date', label: 'Tanggal', icon: 'fa-calendar-day' },
    { value: 'time', label: 'Waktu', icon: 'fa-clock' },
    { value: 'file_image', label: 'Upload Gambar (Base64)', icon: 'fa-image' },
    { value: 'shipping_address', label: 'Alamat & Ongkir (J&T / JNE / POS)', icon: 'fa-truck-fast' },
    { value: 'title_desc', label: 'Judul & Deskripsi', icon: 'fa-heading' },
    { value: 'image_block', label: 'Blok Gambar (Base64)', icon: 'fa-photo-film' },
    { value: 'video_block', label: 'Video YouTube', icon: 'fa-brands fa-youtube' }
];

const SHORT_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const CHART_COLORS = ['#003366', '#d97706', '#059669', '#7c3aed', '#db2777', '#0284c7', '#dc2626', '#4f46e5', '#0d9488', '#ea580c'];

let currentAdmin = null;
let allForms = [];
let activeFolder = 'active'; // active | inactive | deleted
let activeForm = null;
let focusedItemId = null;
let currentResponses = [];
let activeRespView = 'summary';
let activeRespSubView = 'summary';
let activeIndividualIdx = 0;
let activeCharts = [];
let shareModalTargetForm = null;

// -------------------- MULTI-PAGE STATE & LOCAL DRAFT SYNC --------------------
const PAGE_MODE = document.body?.dataset?.fmPage || 'dashboard';
const PAGE_SCOPE_ATTR = (document.body?.dataset?.fmScope || '').trim().toLowerCase();
const URL_PARAMS = new URLSearchParams(window.location.search);
const URL_SCOPE_PARAM = (URL_PARAMS.get('scope') || '').trim().toLowerCase();
let studioUrlId = (URL_PARAMS.get('id') || '').trim().toLowerCase().replace(/[^a-z0-9\-_]/g, '');
let isNewDraftUrl = URL_PARAMS.get('new') === '1';
const DRAFT_PREFIX = 'cendekia_form_draft_v1:';
const AI_SUMMARY_PREFIX = 'cendekia_form_aisum_v1:';
let currentAiHeaderImageB64 = '';

function resolveFormCategory(formObj) {
    if (!formObj || typeof formObj !== 'object') return 'umum';
    const raw = String(formObj.category || '').trim().toLowerCase();
    if (raw === 'penerbitan' || raw === 'umum') return raw;
    const slug = String(formObj.slug || formObj.displaySlug || '').trim().toLowerCase();
    if (slug.startsWith('buku-')) return 'penerbitan';
    const sections = Array.isArray(formObj.sections) ? formObj.sections : [];
    for (const sec of sections) {
        const items = Array.isArray(sec?.items) ? sec.items : [];
        if (items.some(it => it?.type === 'shipping_address')) return 'penerbitan';
    }
    const title = String(formObj.title || '');
    if (/\b(pre-?order|pemesanan\s+buku|pembelian\s+buku|beli\s+buku|paket\s+buku|terbitan|penerbitan|naskah|antologi\s+buku|isbn|qrcbn|casbn|royalti|pengajuan\s+hki|hak\s+cipta)\b/i.test(title)) {
        return 'penerbitan';
    }
    return 'umum';
}

function getActiveScope(formObj = activeForm) {
    if (PAGE_MODE === 'dashboard') {
        return PAGE_SCOPE_ATTR === 'penerbitan' ? 'penerbitan' : 'umum';
    }
    if (formObj && typeof formObj === 'object') {
        return resolveFormCategory(formObj);
    }
    return URL_SCOPE_PARAM === 'penerbitan' ? 'penerbitan' : 'umum';
}

function getDashboardListUrl(scope = getActiveScope()) {
    return scope === 'penerbitan' ? '/admin/formulir-penerbitan.html' : '/admin/formulir.html';
}

function getScopeLabel(scope = getActiveScope()) {
    return scope === 'penerbitan' ? 'Formulir Penerbitan' : 'Formulir Umum';
}

function syncSubPageBackLinks(scope = getActiveScope()) {
    if (PAGE_MODE === 'dashboard') return;
    const backUrl = getDashboardListUrl(scope);
    const label = getScopeLabel(scope);
    const brandLink = document.getElementById('topbarBrandLink');
    if (brandLink) brandLink.setAttribute('href', backUrl);
    const backBtn = document.getElementById('topbarBackListLink');
    if (backBtn) {
        backBtn.setAttribute('href', backUrl);
        backBtn.innerHTML = `<i class="fa-solid fa-arrow-left"></i> ${label}`;
    }
    document.querySelectorAll('a[href="/admin/formulir.html"]').forEach(a => {
        if (scope === 'penerbitan') a.setAttribute('href', backUrl);
    });
}

function getStudioKeyId() {
    return studioUrlId || sanitizeSlug(activeForm?.previousSlug || activeForm?.slug || activeForm?.displaySlug || '') || 'draft';
}

function getStudioPageUrl(tabKey, idKey, newFlag = false, scopeOverride = null) {
    const fileMap = {
        editor: '/admin/formulir-editor.html',
        responses: '/admin/formulir-jawaban.html',
        settings: '/admin/formulir-setelan.html'
    };
    const path = fileMap[tabKey] || fileMap.editor;
    const sc = scopeOverride || getActiveScope();
    return `${path}?id=${encodeURIComponent(idKey)}${newFlag ? '&new=1' : ''}${sc === 'penerbitan' ? '&scope=penerbitan' : ''}`;
}

function saveFormDraftLocal(formObj, keyOverride, showNotice = true) {
    if (!formObj) return;
    const key = keyOverride || getStudioKeyId();
    if (!key) return;
    try {
        localStorage.setItem(`${DRAFT_PREFIX}${key}`, JSON.stringify(formObj));
        if (showNotice && !isNewDraftUrl) {
            document.getElementById('unsavedDraftNotice')?.classList.remove('fm-hidden');
        }
    } catch (_) {}
}

function loadFormDraftLocal(key) {
    if (!key) return null;
    try {
        const raw = localStorage.getItem(`${DRAFT_PREFIX}${key}`);
        return raw ? JSON.parse(raw) : null;
    } catch (_) {
        return null;
    }
}

function clearFormDraftLocal(key, clearAiSummary = false) {
    if (!key) return;
    try {
        localStorage.removeItem(`${DRAFT_PREFIX}${key}`);
        if (clearAiSummary) localStorage.removeItem(`${AI_SUMMARY_PREFIX}${key}`);
    } catch (_) {}
    document.getElementById('unsavedDraftNotice')?.classList.add('fm-hidden');
}

function saveAiSummaryLocal(key, summaryLines) {
    if (!key || !Array.isArray(summaryLines) || !summaryLines.length) return;
    try {
        localStorage.setItem(`${AI_SUMMARY_PREFIX}${key}`, JSON.stringify(summaryLines));
    } catch (_) {}
}

function loadAiSummaryLocal(key) {
    if (!key) return null;
    try {
        const raw = localStorage.getItem(`${AI_SUMMARY_PREFIX}${key}`);
        const parsed = raw ? JSON.parse(raw) : null;
        return Array.isArray(parsed) && parsed.length ? parsed : null;
    } catch (_) {
        return null;
    }
}

function renderAiSummaryBanner(lines) {
    const el = document.getElementById('aiSummaryBanner');
    if (!el) return;
    if (!Array.isArray(lines) || !lines.length) {
        el.classList.add('fm-hidden');
        el.innerHTML = '';
        return;
    }
    el.classList.remove('fm-hidden');
    el.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
            <div>
                <div style="font-weight:800; color:#4c1d95; font-size:0.86rem; margin-bottom:4px;">
                    <i class="fa-solid fa-wand-magic-sparkles"></i> Ringkasan Konfigurasi Otomatis AI
                </div>
                <ul style="margin:0; padding-left:18px; font-size:0.78rem; color:#3b0764; line-height:1.5;">
                    ${lines.map(x => `<li>${escHtml(x)}</li>`).join('')}
                </ul>
            </div>
            <button type="button" id="btnDismissAiBanner" class="fm-btn fm-btn-ghost fm-btn-sm" title="Tutup ringkasan"><i class="fa-solid fa-xmark"></i></button>
        </div>
    `;
    document.getElementById('btnDismissAiBanner')?.addEventListener('click', () => {
        el.classList.add('fm-hidden');
        try { localStorage.removeItem(`${AI_SUMMARY_PREFIX}${getStudioKeyId()}`); } catch (_) {}
    });
}

function markDraftDirty() {
    if (!activeForm || PAGE_MODE === 'dashboard') return;
    saveFormDraftLocal(activeForm, getStudioKeyId(), !isNewDraftUrl);
}

function navigateToNewFormPage(formObj, aiSummary = null) {
    const code = sanitizeSlug(formObj.slug || formObj.displaySlug || gen7Code()) || gen7Code().toLowerCase();
    formObj.displaySlug = formObj.displaySlug || code;
    formObj.slug = formObj.slug || code;
    formObj.previousSlug = '';
    const rawCat = String(formObj.category || '').trim().toLowerCase();
    formObj.category = (rawCat === 'penerbitan' || rawCat === 'umum')
        ? rawCat
        : (PAGE_MODE === 'dashboard' ? getActiveScope(null) : resolveFormCategory(formObj));
    saveFormDraftLocal(formObj, code, false);
    if (Array.isArray(aiSummary) && aiSummary.length) {
        saveAiSummaryLocal(code, aiSummary);
    }
    window.location.href = getStudioPageUrl('editor', code, true, formObj.category);
}

function renderStudioContextShell(activeTabKey, formObj) {
    const shell = document.getElementById('studioContextShell');
    if (!shell || !formObj) return;
    const idKey = getStudioKeyId();
    const newFlag = isNewDraftUrl && !formObj.previousSlug;
    const sc = getActiveScope(formObj);
    const backUrl = getDashboardListUrl(sc);
    const backLabel = getScopeLabel(sc);
    const scopeBadgeHtml = sc === 'penerbitan'
        ? `<span class="fm-badge" style="background:#0b1f3b; color:#fde68a; border:1px solid rgba(212,175,55,0.45);"><i class="fa-solid fa-book-bookmark"></i> Redaksi &amp; Penerbitan</span>`
        : `<span class="fm-badge" style="background:#ede9fe; color:#5b21b6; border:1px solid #c4b5fd;"><i class="fa-solid fa-layer-group"></i> Formulir Umum</span>`;
    syncSubPageBackLinks(sc);
    const st = getEffectiveStatus(formObj);
    const showSlug = formObj.slug || formObj.displaySlug || idKey;
    const statusCls = st === 'active' ? 'fm-badge-public' : 'fm-badge-inactive';
    const statusLabel = newFlag && !formObj.createdAtMs
        ? 'Draf Baru (Belum Publik)'
        : (st === 'active' ? (formObj.visibility === 'public' ? 'Publik Aktif' : 'Aktif (Via Link)') : 'Nonaktif');

    shell.innerHTML = `
        <div class="fm-paper-card" style="margin-bottom:14px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                <a href="${backUrl}" class="fm-btn fm-btn-outline fm-btn-sm">
                    <i class="fa-solid fa-arrow-left"></i> ${backLabel}
                </a>
                <div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <h2 id="editorTopTitle" style="margin:0; font-size:1.05rem;">${escHtml(formObj.title || 'Formulir Baru')}</h2>
                        <span class="fm-badge ${statusCls}" id="editorStatusBadge">${escHtml(statusLabel)}</span>
                        ${scopeBadgeHtml}
                    </div>
                    <div style="font-size:0.74rem; color:#64748b; margin-top:2px;">
                        Kode Tautan: <code id="editorSlugBadge" style="background:#f1f5f9; padding:2px 6px; border-radius:4px; color:#003366;">/f/${escHtml(showSlug)}</code>
                        <span id="editorSizeEstimate" style="margin-left:8px;"></span>
                    </div>
                </div>
            </div>

            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <button type="button" id="btnPreviewForm" class="fm-btn fm-btn-outline fm-btn-sm">
                    <i class="fa-regular fa-eye"></i> Pratinjau
                </button>
                <button type="button" id="btnOpenShareModal" class="fm-btn fm-btn-outline fm-btn-sm">
                    <i class="fa-solid fa-qrcode"></i> Bagikan &amp; QR
                </button>
                <button type="button" id="btnSaveDraftOrPublish" class="fm-btn fm-btn-primary">
                    <i class="fa-solid fa-paper-plane"></i> Simpan &amp; Publikasikan
                </button>
            </div>
        </div>

        <nav class="fm-editor-subtabs" aria-label="Halaman Studio Formulir">
            <a href="${getStudioPageUrl('editor', idKey, newFlag, sc)}" class="fm-subtab-btn ${activeTabKey === 'editor' ? 'active' : ''}" data-studio-nav="editor">
                <i class="fa-solid fa-pen-ruler"></i> Pertanyaan &amp; Desain
            </a>
            <a href="${getStudioPageUrl('responses', idKey, newFlag, sc)}" class="fm-subtab-btn ${activeTabKey === 'responses' ? 'active' : ''}" data-studio-nav="responses">
                <i class="fa-solid fa-chart-pie"></i> Grafik &amp; Jawaban <span class="fm-count-pill" id="editorResponseCountBadge">${Number(formObj.responseCount) || 0}</span>
            </a>
            <a href="${getStudioPageUrl('settings', idKey, newFlag, sc)}" class="fm-subtab-btn ${activeTabKey === 'settings' ? 'active' : ''}" data-studio-nav="settings">
                <i class="fa-solid fa-sliders"></i> Setelan, QR &amp; Jadwal
            </a>
        </nav>
    `;

    shell.querySelectorAll('a[data-studio-nav]').forEach(link => {
        link.addEventListener('click', () => {
            collectSettingsIntoActiveForm();
            saveFormDraftLocal(activeForm, idKey, !newFlag);
        });
    });

    document.getElementById('btnSaveDraftOrPublish')?.addEventListener('click', saveActiveForm);
    document.getElementById('btnOpenShareModal')?.addEventListener('click', () => {
        collectSettingsIntoActiveForm();
        if (!activeForm.createdAtMs && !activeForm.previousSlug) {
            Swal.fire('Simpan Dulu', 'Klik "Simpan & Publikasikan" terlebih dahulu agar tautan & kode QR aktif di server.', 'info');
            return;
        }
        openShareModal(activeForm);
    });
    document.getElementById('btnPreviewForm')?.addEventListener('click', () => {
        collectSettingsIntoActiveForm();
        if (!activeForm.createdAtMs && !activeForm.previousSlug) {
            Swal.fire('Simpan Dulu', 'Simpan formulir sekali terlebih dahulu sebelum membuka tautan pratinjau publik.', 'info');
            return;
        }
        window.open(`/f/${activeForm.displaySlug || activeForm.slug}`, '_blank');
    });
    updateSizeEstimate();
}
const subdomainHealthCache = new Map();
const subdomainPendingMap = new Map();
let lastCheckedSubdomainHost = '';
let subdomainTypingTimer = null;

function normalizeSubdomainHostInput(raw) {
    return String(raw || 'form.edu-cendekia.my.id')
        .trim()
        .replace(/^https?:\/\//i, '')
        .split('/')[0]
        .replace(/\/+$/, '')
        .toLowerCase();
}

// -------------------- UTILITIES --------------------

function escHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function gen7Code() {
    let out = '';
    for (let i = 0; i < 7; i++) {
        out += SHORT_ALPHABET[Math.floor(Math.random() * SHORT_ALPHABET.length)];
    }
    return out;
}

function sanitizeSlug(raw) {
    return String(raw || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-_]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-_]+|[-_]+$/g, '')
        .slice(0, 60);
}

function formatRp(num) {
    return 'Rp ' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

function calcAdminFee(base, mode, val) {
    const b = Math.max(0, Math.round(Number(base) || 0));
    if (b <= 0 || mode === 'none') return 0;
    if (mode === 'fixed') return Math.max(0, Math.round(Number(val) || 0));
    if (mode === 'percent') return Math.max(0, Math.round(b * ((Number(val) || 0) / 100)));
    return Math.max(500, Math.round(b * 0.015));
}

function getAllQuestions(formObj) {
    const out = [];
    (formObj?.sections || []).forEach((sec, sIdx) => {
        (sec.items || []).forEach((item) => {
            if (!['title_desc', 'image_block', 'video_block'].includes(item.type)) {
                out.push({ ...item, sectionTitle: sec.title, sectionIndex: sIdx });
            }
        });
    });
    return out;
}

function compressImageToBase64(file, maxSide = 920, maxBytes = 240000) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
            img.onload = () => {
                const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
                const w = Math.max(1, Math.round(img.width * ratio));
                const h = Math.max(1, Math.round(img.height * ratio));
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);

                let q = 0.86;
                let dataUrl = canvas.toDataURL('image/jpeg', q);
                while (dataUrl.length > maxBytes && q > 0.35) {
                    q -= 0.08;
                    dataUrl = canvas.toDataURL('image/jpeg', q);
                }
                if (dataUrl.length > maxBytes) {
                    // Coba perkecil dimensi lebih lanjut
                    const scale2 = 0.65;
                    canvas.width = Math.max(1, Math.round(w * scale2));
                    canvas.height = Math.max(1, Math.round(h * scale2));
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    dataUrl = canvas.toDataURL('image/jpeg', 0.72);
                }
                resolve(dataUrl);
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

async function callCentralApi(action, body = {}) {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    const res = await fetch('/api/central', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ action, ...body })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
    }
    return data;
}

function renderSubdomainHealthBox(info, hostLabel) {
    const box = document.getElementById('subdomainHealthBox');
    if (!box) return;
    const host = normalizeSubdomainHostInput(hostLabel || info?.host || 'form.edu-cendekia.my.id');
    if (!info) {
        box.style.background = '#f8fafc';
        box.style.borderColor = '#cbd5e1';
        box.style.color = '#475569';
        box.innerHTML = `<i class="fa-solid fa-spinner fa-spin" style="margin-right:6px;"></i> Memeriksa DNS &amp; koneksi HTTPS Vercel untuk <strong>${escHtml(host)}</strong>...`;
        return;
    }
    if (info.httpOk) {
        box.style.background = '#ecfdf5';
        box.style.borderColor = '#86efac';
        box.style.color = '#166534';
        box.innerHTML = `
            <div><strong><i class="fa-solid fa-circle-check"></i> Subdomain Aktif &amp; Siap Pakai</strong> (HTTP ${escHtml(info.httpStatus)})</div>
            <div style="margin-top:4px;">${escHtml(info.message || `https://${host}/<kode> dapat langsung dibuka publik.`)}</div>
            ${Array.isArray(info.ips) && info.ips.length ? `<div class="fm-helper" style="color:#15803d; margin-top:4px;">DNS Vercel: ${escHtml(info.ips.join(', '))}</div>` : ''}
        `;
    } else {
        box.style.background = '#fff7ed';
        box.style.borderColor = '#fdba74';
        box.style.color = '#9a3412';
        const dnsBadge = info.dnsOk
            ? `<span style="color:#15803d; font-weight:700;">DNS Valid (${escHtml((info.ips || []).join(', '))})</span>`
            : `<span style="color:#b91c1c; font-weight:700;">DNS Belum Mengarah ke Vercel</span>`;
        box.innerHTML = `
            <div><strong><i class="fa-solid fa-triangle-exclamation"></i> Subdomain Belum Siap Pakai</strong> (${dnsBadge})</div>
            <div style="margin-top:4px;">${escHtml(info.message || `Domain ${host} belum terpasang di Vercel Project Domains.`)}</div>
            <div style="margin-top:6px; font-size:0.78rem; background:#ffffff; padding:6px 8px; border-radius:8px; border:1px solid #fed7aa; color:#7c2d12;">
                <i class="fa-solid fa-circle-check" style="color:#059669;"></i> <strong>Aman:</strong> Tombol <em>Bagikan</em> otomatis memilih <strong>Tautan Aktif Langsung (<code>/f/...</code>)</strong> selama subdomain belum aktif di Vercel agar link selalu bisa dibuka responden.
            </div>
        `;
    }
}

function updateShareModeLabelsAndNotice(hostRaw, healthInfo) {
    const host = normalizeSubdomainHostInput(hostRaw);
    const selectEl = document.getElementById('shareUrlModeSelect');
    const noticeEl = document.getElementById('shareSubdomainStatusNotice');
    if (!selectEl) return;

    const directOpt = selectEl.querySelector('option[value="direct"]');
    const subOpt = selectEl.querySelector('option[value="subdomain"]');
    if (directOpt) {
        directOpt.textContent = 'Domain Utama — Siap Dibuka Langsung (/f/kode)';
    }
    if (subOpt) {
        if (healthInfo?.httpOk) {
            subOpt.textContent = `Subdomain Pendek — Aktif (${host}/kode)`;
        } else if (healthInfo) {
            subOpt.textContent = `Subdomain (${host}) — Belum Aktif di Vercel`;
        } else {
            subOpt.textContent = `Subdomain Pendek (${host}/kode)`;
        }
    }

    if (!noticeEl) return;
    if (selectEl.value === 'subdomain') {
        noticeEl.style.display = 'block';
        if (healthInfo?.httpOk) {
            noticeEl.style.background = '#ecfdf5';
            noticeEl.style.borderColor = '#86efac';
            noticeEl.style.color = '#166534';
            noticeEl.innerHTML = `<i class="fa-solid fa-circle-check"></i> Subdomain <strong>${escHtml(host)}</strong> tervalidasi aktif (HTTP ${escHtml(healthInfo.httpStatus)}) dan siap diakses siapa saja.`;
        } else if (healthInfo) {
            noticeEl.style.background = '#fff7ed';
            noticeEl.style.borderColor = '#fdba74';
            noticeEl.style.color = '#9a3412';
            noticeEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <strong>Peringatan:</strong> ${escHtml(healthInfo.message || `Subdomain ${host} belum terpasang di Vercel Project Domains.`)} Pilih <strong>Domain Utama (/f/kode)</strong> agar responden tidak mendapat error 404.`;
        } else {
            noticeEl.style.background = '#f8fafc';
            noticeEl.style.borderColor = '#cbd5e1';
            noticeEl.style.color = '#475569';
            noticeEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Sedang memvalidasi status HTTPS <strong>${escHtml(host)}</strong>...`;
        }
    } else {
        noticeEl.style.display = 'block';
        noticeEl.style.background = '#f0fdf4';
        noticeEl.style.borderColor = '#bbf7d0';
        noticeEl.style.color = '#166534';
        noticeEl.innerHTML = `<i class="fa-solid fa-circle-check"></i> Menggunakan tautan langsung yang terjamin aktif di <strong>${escHtml(window.location.origin)}/f/...</strong>.`;
    }
}

async function validateSubdomainHost(hostRaw, forceRefresh = false) {
    const host = normalizeSubdomainHostInput(hostRaw);
    if (!host) return null;
    lastCheckedSubdomainHost = host;

    if (!forceRefresh && subdomainHealthCache.has(host)) {
        const cached = subdomainHealthCache.get(host);
        renderSubdomainHealthBox(cached, host);
        updateShareModeLabelsAndNotice(host, cached);
        return cached;
    }

    renderSubdomainHealthBox(null, host);
    if (!forceRefresh && subdomainPendingMap.has(host)) {
        return subdomainPendingMap.get(host);
    }

    const btn = document.getElementById('btnValidateSubdomain');
    if (btn) btn.disabled = true;

    const job = (async () => {
        try {
            const res = await callCentralApi('form-check-subdomain', { host });
            subdomainHealthCache.set(host, res);
            return res;
        } catch (err) {
            return {
                ok: false,
                host,
                dnsOk: false,
                httpOk: false,
                httpStatus: 0,
                vercelError: '',
                state: 'check_error',
                recommendedMode: 'direct',
                message: `Pemeriksaan langsung gagal (${err.message || 'offline'}). Gunakan tautan langsung /f/<kode> agar tetap aman.`
            };
        } finally {
            if (btn) btn.disabled = false;
            subdomainPendingMap.delete(host);
        }
    })();

    subdomainPendingMap.set(host, job);
    const result = await job;

    const inputEl = document.getElementById('cfgSubdomainHost');
    if (!inputEl || normalizeSubdomainHostInput(inputEl.value) === host) {
        renderSubdomainHealthBox(result, host);
        const waDomainEl = document.getElementById('waSimDomain');
        if (waDomainEl) waDomainEl.textContent = result.httpOk ? host : window.location.host;
    }
    updateShareModeLabelsAndNotice(host, result);
    return result;
}

function getEffectiveStatus(formObj) {
    if (!formObj) return 'inactive';
    if (formObj.status === 'deleted') return 'deleted';
    if (formObj.status === 'inactive') return 'inactive';
    const now = Date.now();
    const exp = Number(formObj.expiresAtMs) || (formObj.expiresAt ? new Date(formObj.expiresAt).getTime() : 0);
    const maxR = Number(formObj.maxResponses) || 0;
    const curR = Number(formObj.responseCount) || 0;
    if ((exp > 0 && now > exp) || (maxR > 0 && curR >= maxR)) return 'inactive';
    return 'active';
}

function createBlankForm(tpl = 'blank') {
    const sec1Id = uid('sec');
    const sec2Id = uid('sec');
    const code = gen7Code();
    const isPubTpl = ['blank_pub', 'book_order', 'preorder_book', 'manuscript_submit'].includes(tpl);
    const defaultScope = isPubTpl ? 'penerbitan' : getActiveScope(null);
    const base = {
        slug: '',
        displaySlug: code,
        previousSlug: '',
        category: defaultScope,
        title: defaultScope === 'penerbitan' ? 'Formulir Penerbitan Baru' : 'Formulir Tanpa Judul',
        description: '',
        headerImage: '',
        themeColor: defaultScope === 'penerbitan' ? '#0b1f3b' : '#003366',
        visibility: 'link_only',
        status: 'active',
        startsAt: '',
        expiresAt: '',
        maxResponses: 0,
        closedMessage: 'Maaf, formulir ini sudah ditutup atau mencapai batas responden.',
        confirmMessage: 'Terima kasih! Jawaban Anda telah berhasil direkam.',
        collectEmail: false,
        limitOneResponse: false,
        showProgressBar: true,
        shuffleQuestions: false,
        isQuiz: false,
        releaseScoreImmediately: true,
        ogTitle: '',
        ogDescription: '',
        ogImage: '',
        subdomainHost: 'form.edu-cendekia.my.id',
        payment: {
            mode: 'none',
            title: 'Pembayaran Formulir',
            description: '',
            fixedAmount: 0,
            baseAmount: 15000,
            adminFeeMode: 'auto',
            adminFeeValue: 0,
            allowFallbackManual: true,
            useGlobalQris: true,
            qrImage: ''
        },
        responseCount: 0,
        sections: [
            {
                id: sec1Id,
                title: 'Bagian 1: Informasi Utama',
                description: '',
                afterSectionAction: 'next',
                items: [
                    {
                        id: uid('q'),
                        type: 'short_text',
                        title: 'Nama Lengkap',
                        description: '',
                        required: true,
                        options: [],
                        validation: 'none',
                        points: 0,
                        correctAnswers: []
                    }
                ]
            }
        ]
    };

    if (tpl === 'blank_pub') {
        base.category = 'penerbitan';
        base.themeColor = '#0b1f3b';
        base.visibility = 'link_only';
        base.title = 'Formulir Penerbitan Baru';
        base.description = 'Formulir resmi Redaksi & Penerbitan PT Cendekia Aksara Edukasi.';
    } else if (tpl === 'book_order' || tpl === 'preorder_book') {
        const isPo = tpl === 'preorder_book';
        base.category = 'penerbitan';
        base.title = isPo ? 'Pre-Order Novel: Judul Buku' : 'Pemesanan Buku: Judul Buku';
        base.description = 'Formulir perekapan pembelian dan alamat pengiriman.';
        base.themeColor = '#0b1f3b';
        base.collectEmail = true;
        base.visibility = 'link_only';
        base.confirmMessage = 'Terima kasih! Pesanan buku Anda telah kami catat. Tim PT Cendekia Aksara Edukasi akan menghubungi Anda melalui WhatsApp.';
        base.payment.mode = 'mandatory';
        base.payment.title = isPo ? 'Pembayaran Pre-Order Buku' : 'Pembayaran Pembelian Buku';
        base.payment.description = 'Pembayaran otomatis menggunakan QRIS sesuai paket buku + ongkir kurir.';
        base.payment.baseAmount = 0;
        base.payment.adminFeeMode = 'auto';
        base.payment.useGlobalQris = true;
        base.sections = [
            {
                id: sec1Id,
                title: 'Data Pemesan, Alamat & Paket Buku',
                description: '',
                afterSectionAction: 'submit',
                items: [
                    { id: uid('q'), type: 'short_text', title: 'Nama Lengkap Pemesan', required: true, validation: 'none', options: [] },
                    { id: uid('q'), type: 'short_text', title: 'Nomor WhatsApp Aktif', required: true, validation: 'none', options: [] },
                    {
                        id: uid('q'),
                        type: 'shipping_address',
                        title: 'Alamat Lengkap & Kurir Pengiriman',
                        description: '',
                        required: true,
                        originLabel: 'Kab. Temanggung, Jawa Tengah',
                        weightPerItemGram: 300,
                        couriers: ['jnt', 'jne', 'pos']
                    },
                    {
                        id: uid('q'),
                        type: 'multiple_choice',
                        title: 'Pilih Paket Buku',
                        required: true,
                        enablePricing: true,
                        enableQty: true,
                        options: [
                            {
                                id: uid('ob1'),
                                text: 'Paket Standar',
                                price: 65000,
                                badge: isPo ? 'Pre-Order' : 'Reguler',
                                benefits: ['1x Buku Cetak (Softcover)', 'Free Pembatas Buku Standar'],
                                goTo: 'next'
                            },
                            {
                                id: uid('ob2'),
                                text: 'Paket Plus Merchandise',
                                price: 80000,
                                badge: 'Populer',
                                benefits: ['1x Buku Cetak (Softcover)', 'Free Bookmark Eksklusif + Ganci Akrilik', 'Packing Bubble Wrap Tebal'],
                                goTo: 'next'
                            },
                            {
                                id: uid('ob3'),
                                text: 'Paket Kolektor Lengkap',
                                price: 95000,
                                badge: 'Lengkap',
                                benefits: ['1x Buku Cetak (Edisi Bertanda Tangan)', 'Free Bookmark + Ganci + Postcard & Stiker', 'Kartu Ucapan + Packing Box Aman'],
                                goTo: 'next'
                            }
                        ]
                    },
                    { id: uid('q'), type: 'short_text', title: 'Catatan Tambahan (opsional)', required: false, validation: 'none', options: [] }
                ]
            }
        ];
    } else if (tpl === 'manuscript_submit') {
        base.category = 'penerbitan';
        base.title = 'Pendaftaran Naskah & Antologi Cendekia';
        base.description = 'Silakan lengkapi biodata penulis dan detail naskah Anda untuk proses seleksi redaksi PT Cendekia Aksara Edukasi.';
        base.themeColor = '#0b1f3b';
        base.visibility = 'public';
        base.collectEmail = true;
        base.payment.mode = 'none';
        base.confirmMessage = 'Terima kasih! Naskah Anda telah masuk ke antrean Redaksi PT Cendekia Aksara Edukasi.';
        base.sections = [
            {
                id: sec1Id,
                title: 'Biodata Penulis & Informasi Naskah',
                description: '',
                afterSectionAction: 'submit',
                items: [
                    { id: uid('q'), type: 'short_text', title: 'Nama Lengkap Penulis', required: true, options: [] },
                    { id: uid('q'), type: 'short_text', title: 'Nama Pena (Jika Ada)', required: false, options: [] },
                    { id: uid('q'), type: 'short_text', title: 'Nomor WhatsApp Aktif', required: true, validation: 'none', options: [] },
                    { id: uid('q'), type: 'short_text', title: 'Judul Naskah / Buku', required: true, options: [] },
                    {
                        id: uid('q'),
                        type: 'dropdown',
                        title: 'Jenis / Genre Naskah',
                        required: true,
                        options: [
                            { id: uid('g1'), text: 'Novel' },
                            { id: uid('g2'), text: 'Kumpulan Cerpen' },
                            { id: uid('g3'), text: 'Antologi Puisi' },
                            { id: uid('g4'), text: 'Non-Fiksi / Edukasi' },
                            { id: uid('g5'), text: 'Lainnya' }
                        ]
                    },
                    { id: uid('q'), type: 'paragraph', title: 'Blurb / Sinopsis Singkat Naskah', required: true, options: [] },
                    { id: uid('q'), type: 'file_image', title: 'Upload Konsep Cover / Bukti Naskah (Opsional)', required: false, options: [] }
                ]
            }
        ];
    } else if (tpl === 'event_paid') {
        base.title = 'Pendaftaran Webinar & Workshop Literasi';
        base.description = 'Silakan lengkapi data diri dan selesaikan biaya registrasi via QRIS.';
        base.collectEmail = true;
        base.visibility = 'public';
        base.payment.mode = 'mandatory';
        base.payment.title = 'Tiket Pendaftaran Workshop';
        base.payment.baseAmount = 25000;
        base.sections = [
            {
                id: sec1Id,
                title: 'Bagian 1: Data Peserta',
                description: 'Lengkapi identitas untuk e-sertifikat.',
                afterSectionAction: 'next',
                items: [
                    { id: uid('q'), type: 'short_text', title: 'Nama Lengkap (sesuai sertifikat)', required: true, options: [] },
                    { id: uid('q'), type: 'short_text', title: 'Nomor WhatsApp Aktif', validation: 'number', required: true, options: [] }
                ]
            },
            {
                id: sec2Id,
                title: 'Bagian 2: Pilihan Sesi',
                description: '',
                afterSectionAction: 'submit',
                items: [
                    {
                        id: uid('q'),
                        type: 'multiple_choice',
                        title: 'Pilih Sesi Kelas',
                        required: true,
                        options: [
                            { id: uid('opt'), text: 'Sesi Pagi (09.00 WIB)' },
                            { id: uid('opt'), text: 'Sesi Malam (19.30 WIB)' }
                        ]
                    }
                ]
            }
        ];
    } else if (tpl === 'quiz') {
        base.title = 'Kuis Evaluasi Literasi Cendekia';
        base.description = 'Kerjakan seluruh soal dengan teliti. Skor muncul otomatis setelah dikirim.';
        base.isQuiz = true;
        base.collectEmail = true;
        base.sections[0].items = [
            { id: uid('q'), type: 'short_text', title: 'Nama Peserta', required: true, points: 0, correctAnswers: [] },
            {
                id: uid('q'),
                type: 'multiple_choice',
                title: 'Unsur terpenting dalam membangun ketegangan awal cerita fiksi adalah...',
                required: true,
                points: 50,
                options: [
                    { id: uid('o1'), text: 'Konflik & motivasi tokoh utama' },
                    { id: uid('o2'), text: 'Jumlah halaman yang sangat tebal' },
                    { id: uid('o3'), text: 'Daftar pustaka di halaman akhir' }
                ],
                correctAnswers: ['Konflik & motivasi tokoh utama']
            },
            {
                id: uid('q'),
                type: 'checkboxes',
                title: 'Pilih 2 ciri kalimat efektif:',
                required: true,
                points: 50,
                options: [
                    { id: uid('o4'), text: 'Hemat kata dan tidak bertele-tele' },
                    { id: uid('o5'), text: 'Jelas struktur subjek-predikatnya' },
                    { id: uid('o6'), text: 'Mengulang subjek berkali-kali' }
                ],
                correctAnswers: ['Hemat kata dan tidak bertele-tele', 'Jelas struktur subjek-predikatnya']
            }
        ];
    } else if (tpl === 'survey_qr') {
        base.title = 'Survei Kepuasan & Kontribusi Komunitas';
        base.description = 'Penilaian Anda membantu kami meningkatkan kualitas program Cendekia Aksara.';
        base.payment.mode = 'qr_umum';
        base.payment.title = 'Pembayaran Umum Langsung (Rp 35.000)';
        base.payment.fixedAmount = 35000;
        base.sections[0].items = [
            { id: uid('q'), type: 'linear_scale', title: 'Seberapa puas Anda dengan program bulan ini?', required: true, scaleMin: 1, scaleMax: 5, scaleMinLabel: 'Kurang Puas', scaleMaxLabel: 'Sangat Puas' },
            {
                id: uid('q'),
                type: 'multiple_choice_grid',
                title: 'Nilai aspek berikut:',
                required: true,
                gridRows: ['Materi Pelatihan', 'Keaktifan Mentor'],
                gridCols: ['Kurang', 'Cukup', 'Baik', 'Sangat Baik'],
                requireOnePerRow: true
            },
            { id: uid('q'), type: 'paragraph', title: 'Saran atau masukan bebas', required: false }
        ];
    }
    return base;
}

// -------------------- DATA LOAD & LIFECYCLE --------------------

async function loadFormsList() {
    try {
        const res = await callCentralApi('form-admin-list', {});
        allForms = res.forms || [];
    } catch (err) {
        console.warn('Server API list fallback ke Firestore client:', err.message);
        const snap = await getDocs(collection(db, 'forms'));
        allForms = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0));
    }
    renderFormsDashboard();
}

function renderFormsDashboard() {
    const term = document.getElementById('formSearchInput').value.toLowerCase().trim();
    const visFilter = document.getElementById('formVisibilityFilter').value;

    const scopeNow = getActiveScope(null);
    const scopedForms = allForms.filter(f => resolveFormCategory(f) === scopeNow);

    const counts = { active: 0, inactive: 0, deleted: 0 };
    const classified = scopedForms.map(f => {
        const eff = getEffectiveStatus(f);
        counts[eff] = (counts[eff] || 0) + 1;
        return { ...f, _eff: eff, _cat: scopeNow };
    });

    document.getElementById('countActive').textContent = counts.active;
    document.getElementById('countInactive').textContent = counts.inactive;
    document.getElementById('countDeleted').textContent = counts.deleted;

    const filtered = classified.filter(f => {
        if (f._eff !== activeFolder) return false;
        if (visFilter !== 'all' && f.visibility !== visFilter) return false;
        if (term) {
            const hay = `${f.title || ''} ${f.description || ''} ${f.slug || ''} ${f.displaySlug || ''}`.toLowerCase();
            if (!hay.includes(term)) return false;
        }
        return true;
    });

    const grid = document.getElementById('formsGridContainer');
    const empty = document.getElementById('formsEmptyState');

    if (filtered.length === 0) {
        grid.innerHTML = '';
        empty.classList.remove('fm-hidden');
        return;
    }
    empty.classList.add('fm-hidden');

    grid.innerHTML = filtered.map(f => {
        const slugShown = f.displaySlug || f.slug;
        const visBadge = f.visibility === 'public'
            ? `<span class="fm-badge fm-badge-public"><i class="fa-solid fa-earth-asia"></i> Publik • Notif Aktif</span>`
            : `<span class="fm-badge fm-badge-private"><i class="fa-solid fa-link"></i> Hanya Link</span>`;
        const payBadge = f.payment?.mode === 'mandatory'
            ? `<span class="fm-badge fm-badge-paid"><i class="fa-solid fa-qrcode"></i> Wajib ${formatRp(f.payment.baseAmount)}</span>`
            : (f.payment?.mode === 'qr_umum' ? `<span class="fm-badge fm-badge-inactive"><i class="fa-solid fa-qrcode"></i> QR Umum</span>` : '');
        const quizBadge = f.isQuiz ? `<span class="fm-badge fm-badge-quiz"><i class="fa-solid fa-award"></i> Kuis</span>` : '';

        let statusReason = '';
        if (f._eff === 'inactive') {
            const maxR = Number(f.maxResponses) || 0;
            const curR = Number(f.responseCount) || 0;
            const expMs = Number(f.expiresAtMs) || 0;
            if (maxR > 0 && curR >= maxR) statusReason = `<span class="fm-badge fm-badge-inactive">Kuota Penuh (${curR}/${maxR})</span>`;
            else if (expMs > 0 && Date.now() > expMs) statusReason = `<span class="fm-badge fm-badge-inactive">Kedaluwarsa</span>`;
            else statusReason = `<span class="fm-badge fm-badge-inactive">Dimatikan</span>`;
        }

        const coverHtml = f.headerImage
            ? `<img class="fm-card-cover" src="${f.headerImage}" alt="Cover">`
            : '';

        const expText = f.expiresAt ? `Tutup: ${new Date(f.expiresAt).toLocaleString('id-ID')}` : 'Tanpa tanggal tutup';
        const quotaText = Number(f.maxResponses) > 0 ? `${f.responseCount || 0}/${f.maxResponses} Responden` : `${f.responseCount || 0} Responden`;

        let actionBtns = '';
        if (f._eff === 'deleted') {
            actionBtns = `
                <button type="button" class="fm-btn fm-btn-success fm-btn-sm" data-act="restore" data-slug="${escHtml(f.slug)}"><i class="fa-solid fa-rotate-left"></i> Pulihkan</button>
                <button type="button" class="fm-btn fm-btn-danger fm-btn-sm" data-act="purge" data-slug="${escHtml(f.slug)}"><i class="fa-solid fa-fire"></i> Hapus Permanen</button>
            `;
        } else {
            actionBtns = `
                <a href="${getStudioPageUrl('editor', f.slug, false, f._cat)}" class="fm-btn fm-btn-primary fm-btn-sm"><i class="fa-solid fa-pen"></i> Edit</a>
                <a href="${getStudioPageUrl('responses', f.slug, false, f._cat)}" class="fm-btn fm-btn-outline fm-btn-sm"><i class="fa-solid fa-chart-column"></i> Grafik &amp; Jawaban</a>
                <a href="${getStudioPageUrl('settings', f.slug, false, f._cat)}" class="fm-btn fm-btn-outline fm-btn-sm"><i class="fa-solid fa-sliders"></i> Setelan &amp; QR</a>
                <button type="button" class="fm-btn fm-btn-outline fm-btn-sm" data-act="share" data-slug="${escHtml(f.slug)}"><i class="fa-solid fa-qrcode"></i> Bagikan</button>
                ${f._eff === 'active'
                    ? `<button type="button" class="fm-btn fm-btn-outline fm-btn-sm" data-act="disable" data-slug="${escHtml(f.slug)}" title="Matikan formulir"><i class="fa-solid fa-pause"></i></button>`
                    : `<button type="button" class="fm-btn fm-btn-success fm-btn-sm" data-act="enable" data-slug="${escHtml(f.slug)}" title="Aktifkan kembali"><i class="fa-solid fa-play"></i></button>`}
                <button type="button" class="fm-btn fm-btn-danger fm-btn-sm" data-act="trash" data-slug="${escHtml(f.slug)}" title="Pindah ke Dihapus"><i class="fa-solid fa-trash"></i></button>
            `;
        }

        return `
            <article class="fm-card-item">
                <div class="fm-card-stripe" style="background:${escHtml(f.themeColor || '#003366')};"></div>
                ${coverHtml}
                <div class="fm-card-body">
                    <div style="display:flex; flex-wrap:wrap; gap:5px;">
                        ${visBadge} ${statusReason} ${payBadge} ${quizBadge}
                    </div>
                    <h3 class="fm-card-title">${escHtml(f.title || 'Tanpa Judul')}</h3>
                    <p class="fm-card-desc">${escHtml(f.description || 'Tidak ada deskripsi.')}</p>
                    <div class="fm-card-meta">
                        <span><i class="fa-solid fa-users"></i> <b>${quotaText}</b></span>
                        <span>&bull;</span>
                        <span><i class="fa-regular fa-clock"></i> ${escHtml(expText)}</span>
                        <div style="width:100%; font-family:monospace; font-size:0.7rem; color:#003366;">
                            /f/${escHtml(slugShown)}
                        </div>
                    </div>
                </div>
                <div class="fm-card-actions">${actionBtns}</div>
            </article>
        `;
    }).join('');
}

async function handleCardStatusAction(slug, action) {
    const target = allForms.find(x => x.slug === slug);
    if (!target) return;

    const catTarget = resolveFormCategory(target);
    if (action === 'edit') {
        window.location.href = getStudioPageUrl('editor', target.slug, false, catTarget);
        return;
    }
    if (action === 'responses') {
        window.location.href = getStudioPageUrl('responses', target.slug, false, catTarget);
        return;
    }
    if (action === 'settings') {
        window.location.href = getStudioPageUrl('settings', target.slug, false, catTarget);
        return;
    }
    if (action === 'share') return openShareModal(target);

    if (action === 'purge') {
        const conf = await Swal.fire({
            icon: 'warning',
            title: 'Hapus Permanen Formulir?',
            text: `Formulir "${target.title}" beserta seluruh data tanggapannya akan dihapus permanen dan tidak bisa dikembalikan.`,
            showCancelButton: true,
            confirmButtonText: 'Ya, Hapus Permanen',
            confirmButtonColor: '#dc2626',
            cancelButtonText: 'Batal'
        });
        if (!conf.isConfirmed) return;
    }

    if (action === 'enable') {
        const expMs = Number(target.expiresAtMs) || 0;
        if (expMs > 0 && Date.now() > expMs) {
            const ext = await Swal.fire({
                icon: 'info',
                title: 'Jadwal Kedaluwarsa Telah Lewat',
                text: 'Hapus batas tanggal tutup agar formulir dapat diaktifkan sekarang?',
                showCancelButton: true,
                confirmButtonText: 'Aktifkan Tanpa Batas Tanggal',
                cancelButtonText: 'Batal'
            });
            if (!ext.isConfirmed) return;
            await updateFormStatusRemote(slug, 'active', { newExpiresAt: '' });
            return;
        }
    }

    const mapStatus = {
        disable: 'inactive',
        enable: 'active',
        trash: 'deleted',
        restore: 'inactive',
        purge: 'purge'
    };
    await updateFormStatusRemote(slug, mapStatus[action]);
}

async function updateFormStatusRemote(slug, nextStatus, extra = {}) {
    try {
        await callCentralApi('form-admin-status', { slug, nextStatus, ...extra });
    } catch (e) {
        // Fallback ke client Firestore
        const ref = doc(db, 'forms', slug);
        if (nextStatus === 'purge') {
            await deleteDoc(ref);
            await deleteDoc(doc(db, 'public_notifications', `form_${slug}`)).catch(() => {});
        } else {
            await setDoc(ref, { status: nextStatus, updatedAtMs: Date.now(), ...(extra.newExpiresAt !== undefined ? { expiresAt: extra.newExpiresAt, expiresAtMs: 0 } : {}) }, { merge: true });
            if (nextStatus !== 'active') {
                await deleteDoc(doc(db, 'public_notifications', `form_${slug}`)).catch(() => {});
            }
        }
    }
    Swal.fire({ icon: 'success', title: 'Status Diperbarui', timer: 1300, showConfirmButton: false });
    await loadFormsList();
}

// -------------------- EDITOR STATE & RENDER --------------------

function applyThemeCss(colorHex) {
    const col = colorHex || '#003366';
    document.documentElement.style.setProperty('--fm-theme', col);
}

async function fetchSingleFormForAdmin(slugKey) {
    const clean = sanitizeSlug(slugKey);
    if (!clean) return null;
    try {
        const res = await callCentralApi('form-admin-list', {});
        const hit = (res.forms || []).find(f =>
            String(f.slug || '').toLowerCase() === clean ||
            String(f.displaySlug || '').toLowerCase() === clean
        );
        if (hit) return hit;
    } catch (_) {}
    try {
        const snap = await getDoc(doc(db, 'forms', clean));
        if (snap.exists()) return { id: snap.id, ...snap.data() };
    } catch (_) {}
    return null;
}

function showSubpageErrorBox(title, message) {
    const loadBox = document.getElementById('pageLoadingBox');
    const sc = URL_SCOPE_PARAM === 'penerbitan' ? 'penerbitan' : 'umum';
    const backUrl = getDashboardListUrl(sc);
    const backLabel = getScopeLabel(sc);
    syncSubPageBackLinks(sc);
    if (loadBox) {
        loadBox.classList.remove('fm-hidden');
        loadBox.innerHTML = `
            <div style="padding:16px 8px;">
                <i class="fa-solid fa-triangle-exclamation" style="font-size:2rem; color:#d97706;"></i>
                <h3 style="margin:10px 0 6px; color:#0f172a;">${escHtml(title)}</h3>
                <p style="margin:0 0 16px; color:#475569; font-size:0.86rem;">${escHtml(message)}</p>
                <a href="${backUrl}" class="fm-btn fm-btn-primary"><i class="fa-solid fa-arrow-left"></i> Kembali ke ${backLabel}</a>
            </div>
        `;
    }
}

async function bootSubPage(mode) {
    if (!studioUrlId) {
        showSubpageErrorBox('Kode Formulir Tidak Ditemukan', 'Pilih salah satu formulir dari daftar atau buat formulir baru terlebih dahulu.');
        return;
    }

    const localDraft = loadFormDraftLocal(studioUrlId);
    const serverForm = isNewDraftUrl ? null : await fetchSingleFormForAdmin(studioUrlId);

    if (localDraft) {
        activeForm = JSON.parse(JSON.stringify(localDraft));
        if (!activeForm.previousSlug && serverForm?.slug) {
            activeForm.previousSlug = serverForm.slug;
            activeForm.createdAtMs = serverForm.createdAtMs || activeForm.createdAtMs;
            activeForm.responseCount = serverForm.responseCount || 0;
        }
        if (!isNewDraftUrl && serverForm) {
            document.getElementById('unsavedDraftNotice')?.classList.remove('fm-hidden');
        }
    } else if (serverForm) {
        activeForm = JSON.parse(JSON.stringify(serverForm));
        activeForm.previousSlug = serverForm.slug || '';
    } else if (isNewDraftUrl) {
        activeForm = createBlankForm(URL_SCOPE_PARAM === 'penerbitan' ? 'blank_pub' : 'blank');
        activeForm.category = URL_SCOPE_PARAM === 'penerbitan' ? 'penerbitan' : 'umum';
        activeForm.displaySlug = studioUrlId;
        activeForm.slug = studioUrlId;
        activeForm.previousSlug = '';
        saveFormDraftLocal(activeForm, studioUrlId, false);
    } else {
        showSubpageErrorBox('Formulir Tidak Ditemukan', `Formulir dengan kode "${studioUrlId}" tidak ada atau sudah dihapus permanen.`);
        return;
    }

    if (!Array.isArray(activeForm.sections) || activeForm.sections.length === 0) {
        activeForm.sections = createBlankForm().sections;
    }
    const firstItem = activeForm.sections[0]?.items?.[0];
    focusedItemId = firstItem ? firstItem.id : null;

    applyThemeCss(activeForm.themeColor);
    document.getElementById('pageLoadingBox')?.classList.add('fm-hidden');

    renderStudioContextShell(mode, activeForm);
    renderAiSummaryBanner(loadAiSummaryLocal(studioUrlId));

    if (mode === 'editor') {
        document.getElementById('subtabQuestions')?.classList.remove('fm-hidden');
        syncHeaderAndSettingsInputs();
        renderSectionsBuilder();
    } else if (mode === 'responses') {
        document.getElementById('subtabResponses')?.classList.remove('fm-hidden');
        syncHeaderAndSettingsInputs();
        await loadAndRenderResponses();
    } else if (mode === 'settings') {
        document.getElementById('subtabSettings')?.classList.remove('fm-hidden');
        syncHeaderAndSettingsInputs();
        validateSubdomainHost(activeForm.subdomainHost || 'form.edu-cendekia.my.id', false);
    }
}

function openEditor(formData, initialSubtab = 'questions') {
    const tabMap = { questions: 'editor', editor: 'editor', responses: 'responses', settings: 'settings' };
    const targetTab = tabMap[initialSubtab] || 'editor';
    const slug = sanitizeSlug(formData?.slug || formData?.displaySlug || '');
    if (!slug) {
        navigateToNewFormPage(formData || createBlankForm('blank'));
        return;
    }
    window.location.href = getStudioPageUrl(targetTab, slug, false, resolveFormCategory(formData));
}

let cachedGlobalQrisImg = null;
async function refreshAdminGlobalQrisPreview() {
    const qrPrevWrap = document.getElementById('cfgPayQrPreviewWrap');
    const qrPrevImg = document.getElementById('cfgPayQrPreviewImg');
    const qrPrevSrc = document.getElementById('cfgPayQrPreviewSource');
    if (!qrPrevWrap || !qrPrevImg) return;

    if (activeForm?.payment?.qrImage) {
        qrPrevImg.src = activeForm.payment.qrImage;
        if (qrPrevSrc) qrPrevSrc.textContent = 'Aktif: Gambar QR Khusus Formulir Ini';
        qrPrevWrap.classList.remove('fm-hidden');
        return;
    }

    const useGlobal = document.getElementById('cfgUseGlobalQris')?.checked !== false;
    if (!useGlobal) {
        qrPrevImg.src = '';
        if (qrPrevSrc) qrPrevSrc.textContent = '';
        qrPrevWrap.classList.add('fm-hidden');
        return;
    }

    if (cachedGlobalQrisImg === null) {
        cachedGlobalQrisImg = '';
        try {
            const res = await callCentralApi('form-global-qris', {});
            if (res?.qrImage) cachedGlobalQrisImg = res.qrImage;
        } catch (_) {}
        if (!cachedGlobalQrisImg) {
            try {
                const qSnap = await getDoc(doc(db, 'settings', 'qris'));
                if (qSnap.exists() && qSnap.data()?.image) cachedGlobalQrisImg = qSnap.data().image;
            } catch (_) {}
        }
    }

    if (cachedGlobalQrisImg) {
        qrPrevImg.src = cachedGlobalQrisImg;
        if (qrPrevSrc) qrPrevSrc.textContent = 'Aktif: QRIS Resmi Halaman Pembayaran (settings/qris)';
        qrPrevWrap.classList.remove('fm-hidden');
    } else {
        qrPrevImg.src = '';
        if (qrPrevSrc) {
            qrPrevSrc.textContent = 'Info: QRIS global belum diunggah — responden akan memakai QRIS Otomatis KasKuy.';
            qrPrevSrc.style.color = '#9a3412';
        }
        qrPrevWrap.classList.remove('fm-hidden');
    }
}

function syncHeaderAndSettingsInputs() {
    const f = activeForm;
    if (!f) return;

    const topTitleEl = document.getElementById('editorTopTitle');
    if (topTitleEl) topTitleEl.textContent = f.title || 'Formulir Baru';
    const showSlug = f.slug || f.displaySlug || '...';
    const slugBadgeEl = document.getElementById('editorSlugBadge');
    if (slugBadgeEl) slugBadgeEl.textContent = `/f/${showSlug}`;
    const respCountBadgeEl = document.getElementById('editorResponseCountBadge');
    if (respCountBadgeEl) respCountBadgeEl.textContent = f.responseCount || 0;

    const st = getEffectiveStatus(f);
    const badge = document.getElementById('editorStatusBadge');
    if (badge) {
        badge.className = `fm-badge ${st === 'active' ? 'fm-badge-public' : 'fm-badge-inactive'}`;
        badge.textContent = (isNewDraftUrl && !f.createdAtMs && !f.previousSlug)
            ? 'Draf Baru (Belum Publik)'
            : (st === 'active' ? (f.visibility === 'public' ? 'Publik Aktif' : 'Aktif (Via Link)') : 'Nonaktif');
    }

    const titleEl = document.getElementById('inputFormTitle');
    const descEl = document.getElementById('inputFormDesc');
    const colorEl = document.getElementById('inputCustomThemeColor');
    if (titleEl) titleEl.value = f.title || '';
    if (descEl) descEl.value = f.description || '';
    if (colorEl) colorEl.value = f.themeColor || '#003366';

    const bannerWrap = document.getElementById('headerBannerPreviewWrap');
    const bannerImg = document.getElementById('headerBannerImg');
    if (bannerWrap && bannerImg) {
        if (f.headerImage) {
            bannerImg.src = f.headerImage;
            bannerWrap.classList.remove('fm-hidden');
        } else {
            bannerImg.src = '';
            bannerWrap.classList.add('fm-hidden');
        }
    }

    // Settings tab fields (hanya ada di admin/formulir-setelan.html)
    const payModeEl = document.getElementById('cfgPayMode');
    if (payModeEl) {
        const curCat = resolveFormCategory(f);
        document.querySelectorAll('input[name="cfgCategory"]').forEach(r => { r.checked = (r.value === curCat); });
        document.querySelectorAll('input[name="cfgVisibility"]').forEach(r => { r.checked = (r.value === (f.visibility || 'link_only')); });
        document.getElementById('notifyOnSaveRow')?.classList.toggle('fm-hidden', f.visibility !== 'public');
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };

        setVal('cfgSlug', f.slug || '');
        setVal('cfgSubdomainHost', f.subdomainHost || 'form.edu-cendekia.my.id');
        setVal('cfgOgTitle', f.ogTitle || '');
        setVal('cfgOgDesc', f.ogDescription || '');

        payModeEl.value = f.payment?.mode || 'none';
        setVal('cfgPayTitleUmum', f.payment?.title || 'Scan QRIS / QR Umum');
        setVal('cfgPayFixedAmountUmum', Number(f.payment?.fixedAmount) || 0);
        setChk('cfgUseGlobalQris', f.payment?.useGlobalQris !== false);
        setVal('cfgPayTitleMand', f.payment?.title || 'Pembayaran Formulir');
        setVal('cfgPayBaseAmount', f.payment?.baseAmount ?? 15000);
        setVal('cfgPayFeeMode', f.payment?.adminFeeMode || 'auto');
        setVal('cfgPayFeeValue', f.payment?.adminFeeValue || 0);
        setChk('cfgPayAllowFallback', f.payment?.allowFallbackManual !== false);

        const qrPrevWrap = document.getElementById('cfgPayQrPreviewWrap');
        const qrPrevImg = document.getElementById('cfgPayQrPreviewImg');
        if (qrPrevWrap && qrPrevImg) {
            if (f.payment?.qrImage) {
                qrPrevImg.src = f.payment.qrImage;
                qrPrevWrap.classList.remove('fm-hidden');
            } else {
                qrPrevImg.src = '';
                qrPrevWrap.classList.add('fm-hidden');
            }
        }

        setVal('cfgStartsAt', f.startsAt || '');
        setVal('cfgExpiresAt', f.expiresAt || '');
        setVal('cfgMaxResponses', f.maxResponses || 0);
        setVal('cfgStatus', f.status === 'inactive' ? 'inactive' : 'active');
        setVal('cfgClosedMessage', f.closedMessage || '');
        setVal('cfgConfirmMessage', f.confirmMessage || '');
        setChk('cfgCollectEmail', f.collectEmail);
        setChk('cfgLimitOne', f.limitOneResponse);
        setChk('cfgProgressBar', f.showProgressBar !== false);
        setChk('cfgShuffleQ', f.shuffleQuestions);
        setChk('cfgIsQuiz', f.isQuiz);
        setChk('cfgReleaseScore', f.releaseScoreImmediately !== false);

        refreshPaymentPanelsAndPreviews();
        refreshAdminGlobalQrisPreview();
    }
    updateSizeEstimate();
}

function updateSizeEstimate() {
    if (!activeForm) return;
    const kb = Math.round(new Blob([JSON.stringify(activeForm)]).size / 1024);
    const el = document.getElementById('editorSizeEstimate');
    if (el) {
        el.textContent = `• Beban Dokumen: ${kb} KB / 950 KB`;
        el.style.color = kb > 820 ? '#dc2626' : '#64748b';
    }
}

function refreshPaymentPanelsAndPreviews() {
    if (!activeForm) return;
    const payModeEl = document.getElementById('cfgPayMode');
    if (!payModeEl) return;
    const mode = payModeEl.value;
    document.getElementById('panelPayQrUmum')?.classList.toggle('fm-hidden', mode !== 'qr_umum');
    document.getElementById('panelPayMandatory')?.classList.toggle('fm-hidden', mode !== 'mandatory');

    const hasPricedItems = (activeForm.sections || []).some(sec =>
        (sec.items || []).some(it => it.enablePricing && (it.options || []).some(o => Number(o.price) > 0))
    );
    document.getElementById('payItemizedDetectBanner')?.classList.toggle('fm-hidden', !hasPricedItems);

    const base = Number(document.getElementById('cfgPayBaseAmount')?.value) || 0;
    const fMode = document.getElementById('cfgPayFeeMode')?.value || 'auto';
    const fVal = Number(document.getElementById('cfgPayFeeValue')?.value) || 0;
    const adminFee = calcAdminFee(base, fMode, fVal);
    const simBox = document.getElementById('payMandatorySimBox');
    if (simBox) {
        simBox.innerHTML = `
            <div style="display:flex; justify-content:space-between;"><span>Harga Asli:</span><strong>${formatRp(base)}</strong></div>
            <div style="display:flex; justify-content:space-between; color:#b45309;"><span>Biaya Admin Sistem:</span><strong>+ ${formatRp(adminFee)}</strong></div>
            <div style="display:flex; justify-content:space-between; color:#64748b; font-size:0.74rem;"><span>Kode Unik Gateway (otomatis 3 digit saat checkout):</span><span>+ Rp 100 s/d Rp 999</span></div>
            <div style="border-top:1px dashed #cbd5e1; margin-top:6px; padding-top:6px; display:flex; justify-content:space-between; font-size:0.9rem; color:#003366;">
                <span>Estimasi Total Bayar:</span><strong>${formatRp(base + adminFee)} + kode unik</strong>
            </div>
        `;
    }

    const rawSlug = sanitizeSlug(document.getElementById('cfgSlug')?.value || '');
    const previewSlug = rawSlug || activeForm.displaySlug || 'kode7x';
    const subHost = normalizeSubdomainHostInput(document.getElementById('cfgSubdomainHost')?.value || '');
    const origin = window.location.origin;
    const directUrl = `${origin}/f/${previewSlug}`;
    const subUrl = `https://${subHost}/${previewSlug}`;
    const health = subdomainHealthCache.get(subHost) || null;

    const dUrlEl = document.getElementById('previewDirectUrl');
    const sUrlEl = document.getElementById('previewSubdomainUrl');
    if (dUrlEl) dUrlEl.textContent = directUrl;
    if (sUrlEl) sUrlEl.textContent = subUrl;
    if (health) {
        renderSubdomainHealthBox(health, subHost);
    }

    // Live WhatsApp Simulator
    const ogT = document.getElementById('cfgOgTitle')?.value.trim() || activeForm.title || 'Formulir Cendekia';
    const ogD = document.getElementById('cfgOgDesc')?.value.trim() || activeForm.description || 'Isi formulir digital interaktif dari Cendekia Aksara.';
    const ogI = activeForm.ogImage || activeForm.headerImage || 'https://i.imgur.com/5Srjyo4.png';

    const waTitleEl = document.getElementById('waSimTitle');
    const waDescEl = document.getElementById('waSimDesc');
    const waImgEl = document.getElementById('waSimImg');
    const waDomEl = document.getElementById('waSimDomain');
    const waUrlEl = document.getElementById('waSimUrlText');
    if (waTitleEl) waTitleEl.textContent = ogT;
    if (waDescEl) waDescEl.textContent = ogD;
    if (waImgEl) waImgEl.src = ogI;
    if (waDomEl) waDomEl.textContent = health?.httpOk ? subHost : window.location.host;
    if (waUrlEl) waUrlEl.textContent = health?.httpOk ? subUrl : directUrl;
}

function renderSectionsBuilder() {
    const root = document.getElementById('sectionsBuilderRoot');
    if (!root || !activeForm) return;
    const sections = activeForm.sections || [];
    const multiSec = sections.length > 1;

    const sectionJumpOptionsHtml = (selectedVal) => {
        let html = `<option value="next" ${selectedVal === 'next' || !selectedVal ? 'selected' : ''}>Lanjut ke bagian berikutnya</option>`;
        sections.forEach((s, idx) => {
            html += `<option value="jump:${s.id}" ${selectedVal === `jump:${s.id}` ? 'selected' : ''}>Buka Bagian ${idx + 1}: ${escHtml((s.title || 'Tanpa Judul').slice(0, 28))}</option>`;
        });
        html += `<option value="submit" ${selectedVal === 'submit' ? 'selected' : ''}>Kirim formulir sekarang</option>`;
        return html;
    };

    root.innerHTML = sections.map((sec, sIdx) => {
        const secHeadHtml = `
            <div class="fm-paper-card is-section-head" data-sec-id="${sec.id}">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                    <span class="fm-section-pill"><i class="fa-solid fa-layer-group"></i> Bagian ${sIdx + 1} dari ${sections.length}</span>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="fm-btn fm-btn-outline fm-btn-sm" data-sec-addq="${sec.id}">
                            <i class="fa-solid fa-plus"></i> Soal di Bagian Ini
                        </button>
                        ${sIdx > 0 ? `<button type="button" class="fm-btn fm-btn-danger fm-btn-sm" data-sec-del="${sec.id}" title="Hapus bagian ini"><i class="fa-solid fa-trash"></i> Hapus Bagian</button>` : ''}
                    </div>
                </div>
                <input type="text" class="fm-input" data-sec-field="title" data-sec-id="${sec.id}" value="${escHtml(sec.title)}" placeholder="Judul Bagian ${sIdx + 1}" style="font-weight:700; font-size:0.98rem;">
                <textarea class="fm-textarea" data-sec-field="description" data-sec-id="${sec.id}" rows="1" placeholder="Deskripsi bagian (opsional)" style="margin-top:8px;">${escHtml(sec.description || '')}</textarea>
            </div>
        `;

        const itemsHtml = (sec.items || []).map((item, iIdx) => renderItemCard(item, sec, iIdx, multiSec, sectionJumpOptionsHtml)).join('');

        const afterSecHtml = (multiSec && sIdx < sections.length - 1) ? `
            <div class="fm-after-sec-row">
                <span style="font-size:0.76rem; color:#475569; font-weight:700;">Setelah Bagian ${sIdx + 1}:</span>
                <select class="fm-select fm-after-sec-select" data-sec-field="afterSectionAction" data-sec-id="${sec.id}">
                    ${sectionJumpOptionsHtml(sec.afterSectionAction || 'next')}
                </select>
            </div>
        ` : '';

        return `${secHeadHtml}${itemsHtml}${afterSecHtml}`;
    }).join('');

    updateSizeEstimate();
}

function renderItemCard(item, sec, iIdx, multiSec, sectionJumpOptionsHtml) {
    const isFocused = focusedItemId === item.id;
    const isContentOnly = ['title_desc', 'image_block', 'video_block'].includes(item.type);
    const typeSelectHtml = QUESTION_TYPES.map(t =>
        `<option value="${t.value}" ${item.type === t.value ? 'selected' : ''}>${t.label}</option>`
    ).join('');

    let bodyEditor = '';

    if (item.type === 'short_text' || item.type === 'paragraph') {
        bodyEditor = `
            <div style="border-bottom:1px dashed #cbd5e1; padding:8px 2px; color:#94a3b8; font-size:0.8rem;">
                ${item.type === 'short_text' ? 'Teks jawaban singkat responden...' : 'Teks jawaban paragraf panjang responden...'}
            </div>
            ${item.type === 'short_text' ? `
                <div style="margin-top:8px; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <span style="font-size:0.74rem; color:#64748b; font-weight:700;">Validasi Respon:</span>
                    <select class="fm-select" data-item-field="validation" data-sec-id="${sec.id}" data-item-id="${item.id}" style="width:auto;">
                        <option value="none" ${(!item.validation || item.validation === 'none') ? 'selected' : ''}>Bebas</option>
                        <option value="number" ${item.validation === 'number' ? 'selected' : ''}>Harus Angka</option>
                        <option value="email" ${item.validation === 'email' ? 'selected' : ''}>Harus Format Email</option>
                        <option value="url" ${item.validation === 'url' ? 'selected' : ''}>Harus Link URL</option>
                    </select>
                </div>
            ` : ''}
        `;
    } else if (['multiple_choice', 'checkboxes', 'dropdown'].includes(item.type)) {
        const opts = Array.isArray(item.options) && item.options.length ? item.options : [{ id: uid('opt'), text: 'Opsi 1' }];
        const markerIcon = item.type === 'multiple_choice' ? '<i class="fa-regular fa-circle"></i>'
            : (item.type === 'checkboxes' ? '<i class="fa-regular fa-square"></i>' : '<i class="fa-solid fa-caret-down"></i>');

        const canBranch = multiSec && (item.type === 'multiple_choice' || item.type === 'dropdown');
        bodyEditor = `
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:8px; padding:6px 10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; font-size:0.74rem;">
                <label class="fm-switch-wrap">
                    <input type="checkbox" data-item-check="enablePricing" data-sec-id="${sec.id}" data-item-id="${item.id}" ${item.enablePricing ? 'checked' : ''}>
                    <span><i class="fa-solid fa-tag" style="color:#d97706;"></i> Harga Item / Buku (Otomatis QRIS Gateway)</span>
                </label>
                ${item.enablePricing ? `
                    <label class="fm-switch-wrap">
                        <input type="checkbox" data-item-check="enableQty" data-sec-id="${sec.id}" data-item-id="${item.id}" ${item.enableQty ? 'checked' : ''}>
                        <span>Izinkan Qty (&gt;1)</span>
                    </label>
                ` : ''}
            </div>
            <div class="fm-option-list">
                ${opts.map((opt, oIdx) => `
                    <div class="fm-option-row" style="flex-wrap:wrap;">
                        <span class="fm-opt-marker">${markerIcon}</span>
                        <input type="text" class="fm-input" data-opt-text="${opt.id}" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(opt.text)}" placeholder="Opsi ${oIdx + 1}" style="flex:1 1 150px; min-width:0;">
                        ${item.enablePricing ? `
                            <div style="display:flex; align-items:center; gap:4px; flex:0 0 128px;">
                                <span style="font-size:0.72rem; font-weight:700; color:#92400e;">Rp</span>
                                <input type="number" min="0" step="500" class="fm-input" data-opt-price="${opt.id}" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${Number(opt.price) || 0}" placeholder="Harga" style="padding:6px 8px; font-size:0.8rem;">
                            </div>
                        ` : ''}
                        ${canBranch ? `
                            <select class="fm-select fm-opt-goto-select" data-opt-goto="${opt.id}" data-sec-id="${sec.id}" data-item-id="${item.id}" title="Cabang bagian bila opsi ini dipilih">
                                ${sectionJumpOptionsHtml(opt.goTo || 'next')}
                            </select>
                        ` : ''}
                        ${opts.length > 1 ? `
                            <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" data-opt-del="${opt.id}" data-sec-id="${sec.id}" data-item-id="${item.id}" title="Hapus opsi">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        ` : ''}
                        ${item.enablePricing && item.type !== 'dropdown' ? `
                            <div style="flex:1 0 100%; display:flex; gap:6px; flex-wrap:wrap; align-items:center; padding-left:26px;">
                                <input type="text" class="fm-input" data-opt-benefits="${opt.id}" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(Array.isArray(opt.benefits) ? opt.benefits.join(', ') : (opt.benefits || ''))}" placeholder="Isi paket / bonus (pisah koma, mis: 1x Buku, Free Bookmark)" style="flex:2 1 180px; padding:5px 8px; font-size:0.74rem;">
                                <input type="text" class="fm-input" data-opt-badge="${opt.id}" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(opt.badge || '')}" placeholder="Badge (Populer)" style="flex:0 1 110px; padding:5px 8px; font-size:0.74rem;">
                                <label class="fm-btn fm-btn-outline fm-btn-sm" style="cursor:pointer; font-size:0.72rem; padding:5px 8px;">
                                    <i class="fa-regular fa-image"></i> ${opt.imageBase64 ? 'Ganti Foto' : 'Foto'}
                                    <input type="file" accept="image/*" hidden data-opt-imgfile="${opt.id}" data-sec-id="${sec.id}" data-item-id="${item.id}">
                                </label>
                            </div>
                        ` : ''}
                    </div>
                `).join('')}
                ${item.allowOther ? `
                    <div class="fm-option-row" style="opacity:0.78;">
                        <span class="fm-opt-marker">${markerIcon}</span>
                        <input type="text" class="fm-input" value="Lainnya... (isi teks bebas)" disabled>
                        <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" data-item-toggle-other="${item.id}" data-sec-id="${sec.id}"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                ` : ''}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <button type="button" class="fm-btn fm-btn-outline fm-btn-sm" data-opt-add="${item.id}" data-sec-id="${sec.id}">
                    <i class="fa-solid fa-plus"></i> Tambah Opsi
                </button>
                ${item.type !== 'dropdown' && !item.allowOther ? `
                    <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" data-item-toggle-other="${item.id}" data-sec-id="${sec.id}">
                        + Tambahkan "Lainnya"
                    </button>
                ` : ''}
                <label class="fm-switch-wrap" style="margin-left:auto; font-size:0.73rem;">
                    <input type="checkbox" data-item-check="shuffleOptions" data-sec-id="${sec.id}" data-item-id="${item.id}" ${item.shuffleOptions ? 'checked' : ''}>
                    <span>Acak urutan opsi</span>
                </label>
            </div>
        `;
    } else if (item.type === 'linear_scale') {
        bodyEditor = `
            <div class="fm-row-2" style="margin-top:6px;">
                <div style="display:flex; align-items:center; gap:8px;">
                    <span class="fm-field-label" style="margin:0;">Dari</span>
                    <select class="fm-select" data-item-field="scaleMin" data-sec-id="${sec.id}" data-item-id="${item.id}" style="width:80px;">
                        <option value="0" ${Number(item.scaleMin) === 0 ? 'selected' : ''}>0</option>
                        <option value="1" ${Number(item.scaleMin || 1) === 1 ? 'selected' : ''}>1</option>
                    </select>
                    <span class="fm-field-label" style="margin:0;">sampai</span>
                    <select class="fm-select" data-item-field="scaleMax" data-sec-id="${sec.id}" data-item-id="${item.id}" style="width:80px;">
                        ${[2,3,4,5,6,7,8,9,10].map(n => `<option value="${n}" ${Number(item.scaleMax || 5) === n ? 'selected' : ''}>${n}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="fm-row-2" style="margin-top:8px;">
                <input type="text" class="fm-input" data-item-field="scaleMinLabel" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(item.scaleMinLabel || '')}" placeholder="Label nilai minimum (opsional)">
                <input type="text" class="fm-input" data-item-field="scaleMaxLabel" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(item.scaleMaxLabel || '')}" placeholder="Label nilai maksimum (opsional)">
            </div>
        `;
    } else if (item.type === 'multiple_choice_grid' || item.type === 'checkbox_grid') {
        const rows = Array.isArray(item.gridRows) && item.gridRows.length ? item.gridRows : ['Baris 1', 'Baris 2'];
        const cols = Array.isArray(item.gridCols) && item.gridCols.length ? item.gridCols : ['Kolom 1', 'Kolom 2', 'Kolom 3'];
        bodyEditor = `
            <div class="fm-row-2" style="margin-top:8px;">
                <div>
                    <label class="fm-field-label">Daftar Baris (1 baris per baris teks)</label>
                    <textarea class="fm-textarea" rows="4" data-grid-list="gridRows" data-sec-id="${sec.id}" data-item-id="${item.id}">${escHtml(rows.join('\n'))}</textarea>
                </div>
                <div>
                    <label class="fm-field-label">Daftar Kolom (1 kolom per baris teks)</label>
                    <textarea class="fm-textarea" rows="4" data-grid-list="gridCols" data-sec-id="${sec.id}" data-item-id="${item.id}">${escHtml(cols.join('\n'))}</textarea>
                </div>
            </div>
            <div style="margin-top:8px;">
                <label class="fm-switch-wrap">
                    <input type="checkbox" data-item-check="requireOnePerRow" data-sec-id="${sec.id}" data-item-id="${item.id}" ${item.requireOnePerRow ? 'checked' : ''}>
                    <span>Perlu satu jawaban di setiap baris</span>
                </label>
            </div>
        `;
    } else if (item.type === 'date' || item.type === 'time') {
        bodyEditor = `
            <div style="display:inline-flex; align-items:center; gap:8px; padding:8px 12px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; color:#64748b; font-size:0.8rem;">
                <i class="fa-regular ${item.type === 'date' ? 'fa-calendar' : 'fa-clock'}"></i>
                <span>${item.type === 'date' ? 'Pemilih Tanggal (Hari / Bulan / Tahun)' : 'Pemilih Waktu (Jam : Menit)'}</span>
            </div>
        `;
    } else if (item.type === 'shipping_address') {
        const wGram = Math.max(50, Math.min(5000, parseInt(item.weightPerItemGram, 10) || 300));
        bodyEditor = `
            <div style="padding:11px 12px; background:#eff6ff; border:1.5px dashed #93c5fd; border-radius:10px; font-size:0.78rem; color:#1e3a8a;">
                <div style="font-weight:700; margin-bottom:4px;"><i class="fa-solid fa-truck-fast"></i> Alamat Wilayah Otomatis (Shopee-style) &amp; Ongkir J&amp;T / JNE / POS</div>
                <div style="color:#334155; margin-bottom:8px;">Dropdown berjenjang Provinsi &rarr; Kab/Kota &rarr; Kecamatan + tombol <b>Cek Ongkir</b> hemat kuota untuk kurir <b>J&amp;T Express</b>, <b>JNE</b>, &amp; <b>POS Indonesia</b> dari <b>${escHtml(item.originLabel || 'Kab. Temanggung, Jawa Tengah')}</b>.</div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <label class="fm-field-label" style="margin:0;">Berat per item/buku (gram):</label>
                    <input type="number" class="fm-input" min="50" max="5000" step="50" data-item-field="weightPerItemGram" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${wGram}" style="width:110px; padding:5px 8px; background:#fff;">
                    <span style="font-size:0.72rem; color:#475569;">(pembulatan per kg, min. 1 kg)</span>
                </div>
            </div>
        `;
    } else if (item.type === 'file_image') {
        bodyEditor = `
            <div style="padding:10px 12px; background:#f8fafc; border:1.5px dashed #cbd5e1; border-radius:10px; font-size:0.78rem; color:#475569;">
                <i class="fa-solid fa-cloud-arrow-up"></i> Responden dapat mengunggah file gambar/foto (otomatis dikompres ke Base64 langsung tanpa storage eksternal).
            </div>
        `;
    } else if (item.type === 'video_block') {
        bodyEditor = `
            <div style="margin-top:8px;">
                <label class="fm-field-label">URL Video YouTube</label>
                <input type="url" class="fm-input" data-item-field="videoUrl" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(item.videoUrl || '')}" placeholder="https://www.youtube.com/watch?v=...">
            </div>
        `;
    } else if (item.type === 'title_desc' || item.type === 'image_block') {
        bodyEditor = `<div style="font-size:0.76rem; color:#64748b;">Blok konten informatif (tidak meminta jawaban input).</div>`;
    }

    // Quiz Answer Key Block (ketika Mode Kuis aktif dan item bukan content-only)
    let quizKeyHtml = '';
    if (activeForm.isQuiz && !isContentOnly) {
        const opts = Array.isArray(item.options) ? item.options : [];
        const curCorrect = Array.isArray(item.correctAnswers) ? item.correctAnswers : [];
        quizKeyHtml = `
            <div style="margin-top:10px; padding:10px 12px; background:#f5f3ff; border:1px solid #ddd6fe; border-radius:10px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                    <span style="font-size:0.76rem; font-weight:800; color:#5b21b6;"><i class="fa-solid fa-key"></i> Kunci Jawaban &amp; Poin Kuis</span>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <span style="font-size:0.72rem; color:#5b21b6; font-weight:700;">Poin:</span>
                        <input type="number" class="fm-input" min="0" value="${Number(item.points) || 0}" data-item-field="points" data-sec-id="${sec.id}" data-item-id="${item.id}" style="width:76px; padding:5px 8px;">
                    </div>
                </div>
                ${['multiple_choice', 'checkboxes', 'dropdown'].includes(item.type) ? `
                    <div style="display:flex; flex-wrap:wrap; gap:6px;">
                        ${opts.map(o => `
                            <label class="fm-badge" style="background:#fff; border:1px solid #c4b5fd; cursor:pointer; color:#4c1d95;">
                                <input type="checkbox" data-quiz-ans="${escHtml(o.text)}" data-sec-id="${sec.id}" data-item-id="${item.id}" ${curCorrect.includes(o.text) ? 'checked' : ''}>
                                <span>${escHtml(o.text)}</span>
                            </label>
                        `).join('')}
                    </div>
                ` : `
                    <input type="text" class="fm-input" data-quiz-text-key="${item.id}" data-sec-id="${sec.id}" value="${escHtml(curCorrect[0] || '')}" placeholder="Kunci jawaban teks persis (opsional)">
                `}
            </div>
        `;
    }

    const imgAttachHtml = item.imageBase64 ? `
        <div style="margin-top:8px; position:relative; display:inline-block;">
            <img src="${item.imageBase64}" alt="Gambar Soal" style="max-width:100%; max-height:220px; border-radius:10px; border:1px solid #cbd5e1;">
            <button type="button" class="fm-btn fm-btn-danger fm-btn-sm" data-item-clearimg="${item.id}" data-sec-id="${sec.id}" style="position:absolute; top:6px; right:6px;">
                <i class="fa-solid fa-xmark"></i>
            </button>
        </div>
    ` : '';

    return `
        <div class="fm-paper-card ${isFocused ? 'is-focused' : ''}" data-item-card="${item.id}" data-sec-id="${sec.id}">
            <div class="fm-q-top">
                <input type="text" class="fm-input" data-item-field="title" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(item.title || '')}" placeholder="${isContentOnly ? 'Judul Blok' : 'Pertanyaan'}" style="font-weight:700;">
                <select class="fm-select" data-item-type="${item.id}" data-sec-id="${sec.id}">
                    ${typeSelectHtml}
                </select>
            </div>
            <input type="text" class="fm-input" data-item-field="description" data-sec-id="${sec.id}" data-item-id="${item.id}" value="${escHtml(item.description || '')}" placeholder="Deskripsi / petunjuk tambahan (opsional)" style="font-size:0.78rem; margin-bottom:8px;">
            ${imgAttachHtml}
            ${bodyEditor}
            ${quizKeyHtml}
            <div class="fm-q-footer">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <label class="fm-btn fm-btn-ghost fm-btn-sm" style="cursor:pointer;" title="Lampirkan gambar Base64 ke item ini">
                        <i class="fa-regular fa-image"></i> Gambar
                        <input type="file" accept="image/*" hidden data-item-imgfile="${item.id}" data-sec-id="${sec.id}">
                    </label>
                    <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" data-item-up="${item.id}" data-sec-id="${sec.id}" title="Geser naik"><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" data-item-down="${item.id}" data-sec-id="${sec.id}" title="Geser turun"><i class="fa-solid fa-arrow-down"></i></button>
                    <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" data-item-dup="${item.id}" data-sec-id="${sec.id}" title="Duplikat"><i class="fa-regular fa-copy"></i></button>
                    <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" style="color:#dc2626;" data-item-del="${item.id}" data-sec-id="${sec.id}" title="Hapus"><i class="fa-regular fa-trash-can"></i></button>
                </div>
                ${!isContentOnly ? `
                    <label class="fm-switch-wrap">
                        <input type="checkbox" data-item-check="required" data-sec-id="${sec.id}" data-item-id="${item.id}" ${item.required ? 'checked' : ''}>
                        <span>Wajib diisi</span>
                    </label>
                ` : ''}
            </div>
        </div>
    `;
}

// -------------------- SUBTAB SWITCHING --------------------

function switchEditorSubtab(tabName) {
    if (PAGE_MODE !== 'dashboard' && activeForm) {
        const map = { questions: 'editor', editor: 'editor', responses: 'responses', settings: 'settings' };
        const dest = map[tabName];
        if (dest && dest !== PAGE_MODE) {
            collectSettingsIntoActiveForm();
            saveFormDraftLocal(activeForm, getStudioKeyId(), !isNewDraftUrl);
            window.location.href = getStudioPageUrl(dest, getStudioKeyId(), isNewDraftUrl && !activeForm.previousSlug);
            return;
        }
    }
    document.querySelectorAll('.fm-editor-subtabs .fm-subtab-btn[data-subtab]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.subtab === tabName);
    });
    document.getElementById('subtabQuestions')?.classList.toggle('fm-hidden', tabName !== 'questions');
    document.getElementById('subtabResponses')?.classList.toggle('fm-hidden', tabName !== 'responses');
    document.getElementById('subtabSettings')?.classList.toggle('fm-hidden', tabName !== 'settings');

    if (tabName === 'responses') {
        loadAndRenderResponses();
    } else if (tabName === 'settings') {
        refreshPaymentPanelsAndPreviews();
        validateSubdomainHost(document.getElementById('cfgSubdomainHost')?.value || 'form.edu-cendekia.my.id', false);
    }
}

function addItemToFocusedSection(kind) {
    if (!activeForm) return;
    const sections = activeForm.sections;
    if (kind === 'section') {
        const newSec = {
            id: uid('sec'),
            title: `Bagian ${sections.length + 1}`,
            description: '',
            afterSectionAction: 'next',
            items: []
        };
        sections.push(newSec);
        focusedItemId = null;
        renderSectionsBuilder();
        return;
    }

    let targetSec = sections[sections.length - 1];
    let insertIdx = targetSec.items.length;
    for (const s of sections) {
        const foundIdx = (s.items || []).findIndex(i => i.id === focusedItemId);
        if (foundIdx !== -1) {
            targetSec = s;
            insertIdx = foundIdx + 1;
            break;
        }
    }

    const newItem = {
        id: uid('q'),
        type: kind === 'question' ? 'multiple_choice' : kind,
        title: kind === 'title_desc' ? 'Judul Bagian Keterangan'
            : (kind === 'image_block' ? 'Gambar Ilustrasi'
            : (kind === 'video_block' ? 'Video Penjelasan' : 'Pertanyaan Baru')),
        description: '',
        required: false,
        options: kind === 'question' ? [{ id: uid('opt'), text: 'Opsi 1' }] : [],
        points: 0,
        correctAnswers: []
    };
    targetSec.items.splice(insertIdx, 0, newItem);
    focusedItemId = newItem.id;
    renderSectionsBuilder();
    markDraftDirty();
}

// -------------------- SAVE & PUBLISH FORM --------------------

function collectSettingsIntoActiveForm() {
    if (!activeForm) return;
    const valOrNull = (id) => {
        const el = document.getElementById(id);
        return el ? el.value : null;
    };
    const chkOrNull = (id) => {
        const el = document.getElementById(id);
        return el ? Boolean(el.checked) : null;
    };

    const tVal = valOrNull('inputFormTitle');
    if (tVal !== null) activeForm.title = tVal.trim() || 'Formulir Tanpa Judul';
    const dVal = valOrNull('inputFormDesc');
    if (dVal !== null) activeForm.description = dVal.trim();

    const catEl = document.querySelector('input[name="cfgCategory"]:checked');
    if (catEl) activeForm.category = catEl.value === 'penerbitan' ? 'penerbitan' : 'umum';

    const visEl = document.querySelector('input[name="cfgVisibility"]:checked');
    if (visEl) activeForm.visibility = visEl.value;

    const slugVal = valOrNull('cfgSlug');
    if (slugVal !== null) activeForm.slug = sanitizeSlug(slugVal);
    const subVal = valOrNull('cfgSubdomainHost');
    if (subVal !== null) activeForm.subdomainHost = subVal.trim() || 'form.edu-cendekia.my.id';
    const ogT = valOrNull('cfgOgTitle');
    if (ogT !== null) activeForm.ogTitle = ogT.trim();
    const ogD = valOrNull('cfgOgDesc');
    if (ogD !== null) activeForm.ogDescription = ogD.trim();

    if (document.getElementById('cfgPayMode')) {
        activeForm.payment = activeForm.payment || {};
        activeForm.payment.mode = valOrNull('cfgPayMode') || 'none';
        activeForm.payment.title = activeForm.payment.mode === 'mandatory'
            ? ((valOrNull('cfgPayTitleMand') || '').trim() || 'Pembayaran Formulir')
            : ((valOrNull('cfgPayTitleUmum') || '').trim() || 'Scan QRIS / QR Umum');
        activeForm.payment.fixedAmount = Math.max(0, Math.round(Number(valOrNull('cfgPayFixedAmountUmum')) || 0));
        activeForm.payment.useGlobalQris = chkOrNull('cfgUseGlobalQris') !== false;
        activeForm.payment.baseAmount = Math.max(0, Number(valOrNull('cfgPayBaseAmount')) || 0);
        activeForm.payment.adminFeeMode = valOrNull('cfgPayFeeMode') || 'auto';
        activeForm.payment.adminFeeValue = Math.max(0, Number(valOrNull('cfgPayFeeValue')) || 0);
        activeForm.payment.allowFallbackManual = chkOrNull('cfgPayAllowFallback') !== false;
    }

    const stVal = valOrNull('cfgStartsAt');
    if (stVal !== null) {
        activeForm.startsAt = stVal;
        activeForm.startsAtMs = stVal ? new Date(stVal).getTime() : 0;
    }
    const exVal = valOrNull('cfgExpiresAt');
    if (exVal !== null) {
        activeForm.expiresAt = exVal;
        activeForm.expiresAtMs = exVal ? new Date(exVal).getTime() : 0;
    }
    const maxR = valOrNull('cfgMaxResponses');
    if (maxR !== null) activeForm.maxResponses = Math.max(0, parseInt(maxR, 10) || 0);
    const statVal = valOrNull('cfgStatus');
    if (statVal !== null) activeForm.status = statVal;
    const clMsg = valOrNull('cfgClosedMessage');
    if (clMsg !== null) activeForm.closedMessage = clMsg.trim() || 'Maaf, formulir ini sudah ditutup.';
    const cfMsg = valOrNull('cfgConfirmMessage');
    if (cfMsg !== null) activeForm.confirmMessage = cfMsg.trim() || 'Terima kasih! Jawaban Anda telah kami terima.';

    const cEmail = chkOrNull('cfgCollectEmail');
    if (cEmail !== null) activeForm.collectEmail = cEmail;
    const cLim = chkOrNull('cfgLimitOne');
    if (cLim !== null) activeForm.limitOneResponse = cLim;
    const cProg = chkOrNull('cfgProgressBar');
    if (cProg !== null) activeForm.showProgressBar = cProg;
    const cShuf = chkOrNull('cfgShuffleQ');
    if (cShuf !== null) activeForm.shuffleQuestions = cShuf;
    const cQuiz = chkOrNull('cfgIsQuiz');
    if (cQuiz !== null) activeForm.isQuiz = cQuiz;
    const cRel = chkOrNull('cfgReleaseScore');
    if (cRel !== null) activeForm.releaseScoreImmediately = cRel;
}

async function saveActiveForm() {
    if (!activeForm) return;
    collectSettingsIntoActiveForm();

    const oldKey = getStudioKeyId();
    const notifyCheckbox = document.getElementById('cfgNotifyPublicNow');
    const notifyPublicNow = activeForm.visibility === 'public' && Boolean(notifyCheckbox ? notifyCheckbox.checked : false);
    const btn = document.getElementById('btnSaveDraftOrPublish');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
    }

    try {
        let savedForm = null;
        try {
            const res = await callCentralApi('form-admin-save', {
                form: activeForm,
                notifyPublicNow
            });
            savedForm = res.form;
        } catch (apiErr) {
            if (apiErr.status === 409 || apiErr.status === 413) throw apiErr;
            // Fallback ke Firestore client jika Admin SDK server belum terkonfigurasi
            if (!activeForm.slug) activeForm.slug = (activeForm.displaySlug || gen7Code()).toLowerCase();
            if (!activeForm.displaySlug) activeForm.displaySlug = activeForm.slug;
            activeForm.updatedAtMs = Date.now();
            activeForm.createdAtMs = activeForm.createdAtMs || Date.now();
            await setDoc(doc(db, 'forms', activeForm.slug), activeForm);
            const notifRef = doc(db, 'public_notifications', `form_${activeForm.slug}`);
            if (activeForm.visibility === 'public' && activeForm.status === 'active') {
                await setDoc(notifRef, {
                    id: `form_${activeForm.slug}`,
                    slug: activeForm.slug,
                    displaySlug: activeForm.displaySlug,
                    title: activeForm.ogTitle || activeForm.title,
                    message: activeForm.ogDescription || activeForm.description || 'Formulir publik tersedia.',
                    url: `/f/${activeForm.displaySlug || activeForm.slug}`,
                    type: 'formulir',
                    active: true,
                    expiresAtMs: activeForm.expiresAtMs || 0,
                    createdAtMs: activeForm.createdAtMs
                });
                if (notifyPublicNow) {
                    fetch('/api/notif', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            judul: `📋 ${activeForm.title}`,
                            pesan: (activeForm.ogDescription || activeForm.description || 'Formulir publik baru telah tersedia!').slice(0, 140),
                            urlTujuan: `/f/${activeForm.displaySlug || activeForm.slug}`,
                            jenis: 'formulir',
                            broadcast: true
                        })
                    }).catch(() => {});
                }
            } else {
                await deleteDoc(notifRef).catch(() => {});
            }
            savedForm = activeForm;
        }

        const prevSlug = activeForm.previousSlug || '';
        activeForm = JSON.parse(JSON.stringify(savedForm));
        activeForm.previousSlug = savedForm.slug;

        clearFormDraftLocal(oldKey, false);
        if (prevSlug && prevSlug !== savedForm.slug) clearFormDraftLocal(prevSlug, false);
        clearFormDraftLocal(savedForm.slug, false);

        studioUrlId = savedForm.slug;
        isNewDraftUrl = false;
        const savedCat = resolveFormCategory(savedForm);
        activeForm.category = savedCat;
        if (PAGE_MODE !== 'dashboard' && window.history?.replaceState) {
            window.history.replaceState(null, '', `${window.location.pathname}?id=${encodeURIComponent(savedForm.slug)}${savedCat === 'penerbitan' ? '&scope=penerbitan' : ''}`);
        }

        renderStudioContextShell(PAGE_MODE, activeForm);
        syncHeaderAndSettingsInputs();
        if (PAGE_MODE === 'dashboard') {
            await loadFormsList();
        }

        Swal.fire({
            icon: 'success',
            title: 'Formulir Berhasil Disimpan!',
            html: `
                <div style="font-size:0.84rem; color:#334155;">
                    Kode tautan: <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;">/f/${escHtml(savedForm.displaySlug || savedForm.slug)}</code><br>
                    Status akses: <b>${savedForm.visibility === 'public' ? 'Publik (Notifikasi Dikirim)' : 'Hanya Pemilik Tautan (Tanpa Notif Publik)'}</b>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Bagikan & Unduh QR HD',
            cancelButtonText: 'Tetap di Halaman Ini',
            confirmButtonColor: '#003366'
        }).then(r => {
            if (r.isConfirmed) openShareModal(activeForm);
        });
    } catch (err) {
        Swal.fire('Gagal Menyimpan Formulir', err.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Simpan &amp; Publikasikan';
        }
    }
}

// -------------------- ANALYTICS, CHARTS & EXPORTS (XLSX, TXT, PDF) --------------------

async function loadAndRenderResponses() {
    if (!activeForm || !activeForm.slug) {
        currentResponses = [];
        renderResponsesSection();
        return;
    }
    try {
        const res = await callCentralApi('form-admin-responses', { slug: activeForm.slug });
        currentResponses = res.responses || [];
    } catch (_) {
        const qSnap = await getDocs(collection(db, `forms/${activeForm.slug}/responses`));
        currentResponses = qSnap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (Number(b.submittedAtMs) || 0) - (Number(a.submittedAtMs) || 0));
    }
    activeIndividualIdx = 0;
    renderResponsesSection();
}

function destroyActiveCharts() {
    activeCharts.forEach(c => { try { c.destroy(); } catch (_) {} });
    activeCharts = [];
}

function renderResponsesSection() {
    destroyActiveCharts();
    const total = currentResponses.length;
    document.getElementById('respHeaderSummary').textContent = `${total} Tanggapan Masuk`;
    document.getElementById('editorResponseCountBadge').textContent = total;

    const paidList = currentResponses.filter(r => r.payment && ['paid', 'paid_fallback'].includes(String(r.payment.status).toLowerCase()));
    const totalRevenue = paidList.reduce((acc, r) => acc + (Number(r.payment?.totalAmount) || 0), 0);
    const quizScores = currentResponses.filter(r => r.quizResult && typeof r.quizResult.earned === 'number');
    const avgScore = quizScores.length
        ? Math.round(quizScores.reduce((a, r) => a + r.quizResult.earned, 0) / quizScores.length)
        : null;

    const maxRes = Number(activeForm.maxResponses) || 0;
    document.getElementById('responsesStatsRow').innerHTML = `
        <div class="fm-stat-box">
            <div class="fm-stat-val">${total}</div>
            <div class="fm-stat-lbl">Total Responden${maxRes > 0 ? ` (Maks ${maxRes})` : ''}</div>
        </div>
        ${(activeForm.payment?.mode === 'mandatory' || paidList.length > 0) ? `
            <div class="fm-stat-box">
                <div class="fm-stat-val" style="color:#059669;">${paidList.length} Lunas</div>
                <div class="fm-stat-lbl">Total Masuk: ${formatRp(totalRevenue)}</div>
            </div>
        ` : ''}
        ${activeForm.isQuiz ? `
            <div class="fm-stat-box">
                <div class="fm-stat-val" style="color:#7c3aed;">${avgScore !== null ? avgScore : '-'}</div>
                <div class="fm-stat-lbl">Rata-rata Nilai Kuis</div>
            </div>
        ` : ''}
        <div class="fm-stat-box">
            <div class="fm-stat-val" style="font-size:1.1rem; color:#0284c7;">${activeForm.visibility === 'public' ? 'Publik' : 'Via Tautan'}</div>
            <div class="fm-stat-lbl">${activeForm.expiresAt ? `Tutup: ${new Date(activeForm.expiresAt).toLocaleDateString('id-ID')}` : 'Tanpa Kadaluarsa'}</div>
        </div>
    `;

    renderSummaryCharts();
    renderByQuestionView();
    renderIndividualView();
}

function summarizeQuestionFrequencies(q) {
    const counts = new Map();
    const rawList = [];
    for (const r of currentResponses) {
        const val = r.answers ? r.answers[q.id] : undefined;
        if (val === undefined || val === null || val === '') continue;

        if (q.type === 'checkboxes' && Array.isArray(val)) {
            val.forEach(v => {
                const k = String(v);
                counts.set(k, (counts.get(k) || 0) + 1);
            });
            rawList.push(val.join(', '));
        } else if ((q.type === 'multiple_choice_grid' || q.type === 'checkbox_grid') && typeof val === 'object') {
            rawList.push(JSON.stringify(val));
        } else if (q.type === 'shipping_address' && val && typeof val === 'object') {
            const label = formatAnswerCellText(val);
            const courierKey = val.courierName ? `${val.courierName}${val.service ? ' ' + val.service : ''}` : (val.regencyName || label);
            if (courierKey) counts.set(courierKey, (counts.get(courierKey) || 0) + 1);
            if (label) rawList.push(label);
        } else {
            const k = String(val);
            counts.set(k, (counts.get(k) || 0) + 1);
            rawList.push(k);
        }
    }
    return { counts, rawList };
}

function renderSummaryCharts() {
    const root = document.getElementById('respViewSummary');
    const qs = getAllQuestions(activeForm);
    if (currentResponses.length === 0) {
        root.innerHTML = `<div class="fm-paper-card" style="text-align:center; color:#64748b;">Belum ada responden yang mengirim jawaban.</div>`;
        return;
    }

    root.innerHTML = qs.map((q, idx) => {
        if (['multiple_choice', 'dropdown', 'checkboxes', 'linear_scale'].includes(q.type)) {
            return `
                <div class="fm-chart-card">
                    <h4 style="margin:0 0 4px;">${idx + 1}. ${escHtml(q.title)}</h4>
                    <div class="fm-chart-canvas-wrap"><canvas id="chart_${q.id}"></canvas></div>
                </div>
            `;
        }
        if (q.type === 'multiple_choice_grid' || q.type === 'checkbox_grid') {
            return `
                <div class="fm-chart-card">
                    <h4 style="margin:0 0 4px;">${idx + 1}. ${escHtml(q.title)}</h4>
                    <div class="fm-chart-canvas-wrap" style="max-width:620px; max-height:310px;"><canvas id="chart_${q.id}"></canvas></div>
                </div>
            `;
        }
        const { rawList } = summarizeQuestionFrequencies(q);
        if (q.type === 'file_image') {
            return `
                <div class="fm-chart-card">
                    <h4 style="margin:0 0 10px;">${idx + 1}. ${escHtml(q.title)} (${rawList.length} Gambar)</h4>
                    <div style="display:flex; flex-wrap:wrap; gap:10px;">
                        ${rawList.map(src => `<img src="${escHtml(src)}" style="width:96px; height:96px; object-fit:cover; border-radius:10px; border:1px solid #cbd5e1;">`).join('')}
                    </div>
                </div>
            `;
        }
        return `
            <div class="fm-chart-card">
                <h4 style="margin:0 0 8px;">${idx + 1}. ${escHtml(q.title)} (${rawList.length} Jawaban)</h4>
                <div style="max-height:190px; overflow-y:auto; display:flex; flex-direction:column; gap:6px;">
                    ${rawList.slice(0, 30).map(txt => `<div style="background:#f8fafc; padding:8px 10px; border-radius:8px; font-size:0.8rem; border:1px solid #e2e8f0;">${escHtml(txt)}</div>`).join('')}
                </div>
            </div>
        `;
    }).join('');

    // Initialize Chart.js instances
    if (typeof Chart === 'undefined') return;
    qs.forEach(q => {
        const canvas = document.getElementById(`chart_${q.id}`);
        if (!canvas) return;
        const ctx = canvas.getContext('2d');

        if (q.type === 'multiple_choice' || q.type === 'dropdown') {
            const { counts } = summarizeQuestionFrequencies(q);
            const labels = Array.from(counts.keys());
            const vals = Array.from(counts.values());
            activeCharts.push(new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels,
                    datasets: [{ data: vals, backgroundColor: CHART_COLORS, borderWidth: 2, borderColor: '#ffffff' }]
                },
                options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
            }));
        } else if (q.type === 'checkboxes' || q.type === 'linear_scale') {
            const { counts } = summarizeQuestionFrequencies(q);
            let labels = Array.from(counts.keys());
            if (q.type === 'linear_scale') {
                const min = Number(q.scaleMin ?? 1);
                const max = Number(q.scaleMax ?? 5);
                labels = [];
                for (let n = min; n <= max; n++) labels.push(String(n));
            }
            const vals = labels.map(l => counts.get(l) || 0);
            activeCharts.push(new Chart(ctx, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [{ label: 'Jumlah Responden', data: vals, backgroundColor: '#003366', borderRadius: 6 }]
                },
                options: {
                    indexAxis: q.type === 'checkboxes' ? 'y' : 'x',
                    responsive: true,
                    plugins: { legend: { display: false } },
                    scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } }, x: { beginAtZero: true, ticks: { stepSize: 1 } } }
                }
            }));
        } else if (q.type === 'multiple_choice_grid' || q.type === 'checkbox_grid') {
            const rows = q.gridRows || [];
            const cols = q.gridCols || [];
            const datasets = cols.map((colName, cIdx) => ({
                label: colName,
                backgroundColor: CHART_COLORS[cIdx % CHART_COLORS.length],
                borderRadius: 4,
                data: rows.map(rowName => {
                    let hits = 0;
                    currentResponses.forEach(r => {
                        const ansObj = r.answers?.[q.id] || {};
                        const cell = ansObj[rowName];
                        if (Array.isArray(cell) ? cell.includes(colName) : cell === colName) hits++;
                    });
                    return hits;
                })
            }));
            activeCharts.push(new Chart(ctx, {
                type: 'bar',
                data: { labels: rows, datasets },
                options: { responsive: true, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
            }));
        }
    });
}

function renderByQuestionView() {
    const root = document.getElementById('respViewQuestion');
    const qs = getAllQuestions(activeForm);
    if (!qs.length || !currentResponses.length) {
        root.innerHTML = `<div class="fm-paper-card" style="text-align:center; color:#64748b;">Belum ada data per pertanyaan.</div>`;
        return;
    }
    const selHtml = qs.map((q, idx) => `<option value="${q.id}">${idx + 1}. ${escHtml(q.title)}</option>`).join('');
    root.innerHTML = `
        <div class="fm-paper-card" style="margin-bottom:12px;">
            <label class="fm-field-label">Pilih Pertanyaan untuk Ditinjau:</label>
            <select id="selectQuestionInspector" class="fm-select">${selHtml}</select>
        </div>
        <div id="questionInspectorBody"></div>
    `;
    const renderBody = (qId) => {
        const q = qs.find(x => x.id === qId) || qs[0];
        const body = document.getElementById('questionInspectorBody');
        body.innerHTML = currentResponses.map((r, rIdx) => {
            const val = r.answers?.[q.id];
            let shown = '-';
            if (Array.isArray(val)) shown = val.join(', ');
            else if (typeof val === 'object' && val) shown = Object.entries(val).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ');
            else if (typeof val === 'string' && val.startsWith('data:image/')) shown = `<img src="${val}" style="max-width:220px; border-radius:8px; border:1px solid #cbd5e1;">`;
            else if (val !== undefined && val !== '') shown = escHtml(String(val));
            return `
                <div class="fm-paper-card" style="margin-bottom:8px; padding:12px 16px;">
                    <div style="font-size:0.72rem; color:#64748b; margin-bottom:4px;">Responden #${rIdx + 1} &bull; ${escHtml(r.responderEmail || r.submittedAtWib || r.id)}</div>
                    <div style="font-size:0.88rem; font-weight:600;">${shown}</div>
                </div>
            `;
        }).join('');
    };
    const sel = document.getElementById('selectQuestionInspector');
    sel.addEventListener('change', () => renderBody(sel.value));
    renderBody(qs[0].id);
}

function renderIndividualView() {
    const root = document.getElementById('respViewIndividual');
    if (!currentResponses.length) {
        root.innerHTML = `<div class="fm-paper-card" style="text-align:center; color:#64748b;">Belum ada tanggapan individual.</div>`;
        return;
    }
    if (activeIndividualIdx >= currentResponses.length) activeIndividualIdx = currentResponses.length - 1;
    const r = currentResponses[activeIndividualIdx];
    const qs = getAllQuestions(activeForm);

    const payLineItemsHtml = (Array.isArray(r.payment?.lineItems) && r.payment.lineItems.length) || Number(r.payment?.shippingCost) > 0
        ? `<div style="margin-top:6px; padding:6px 8px; background:#ffffff; border-radius:8px; border:1px solid #e2e8f0;">
               <div style="font-weight:700; color:#003366; margin-bottom:2px;">Rincian Item &amp; Pengiriman:</div>
               ${(r.payment.lineItems || []).map(li => `<div>&bull; ${escHtml(li.itemName)} (${li.qty}x @ ${formatRp(li.unitPrice)}) = <b>${formatRp(li.lineTotal)}</b></div>`).join('')}
               ${Number(r.payment?.shippingCost) > 0 ? `<div>&bull; Ongkir ${escHtml(r.payment.shipping?.courierName || '')}${r.payment.shipping?.service ? ' ' + escHtml(r.payment.shipping.service) : ''}${r.payment.shipping?.weightKg ? ` (${r.payment.shipping.weightKg} kg)` : ''} = <b>${formatRp(r.payment.shippingCost)}</b></div>` : ''}
           </div>`
        : '';

    const payStatusHtml = r.payment && r.payment.mode === 'mandatory' ? `
        <div style="margin:10px 0; padding:10px 12px; border-radius:10px; background:${['paid','paid_fallback'].includes(String(r.payment.status).toLowerCase()) ? '#ecfdf5' : '#fffbeb'}; border:1px solid #cbd5e1; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <div style="font-size:0.78rem; width:100%;">
                <b>Pembayaran Gateway:</b> <code>${escHtml(r.payment.orderId || '-')}</code> &bull;
                Total: <b>${formatRp(r.payment.totalAmount)}</b> (Pokok/Item ${formatRp((Number(r.payment.baseAmount) || 0) + (Number(r.payment.itemsTotal) || 0))}${Number(r.payment.shippingCost) > 0 ? ` + Ongkir ${formatRp(r.payment.shippingCost)}` : ''} + Admin ${formatRp(r.payment.adminFee)}) &bull;
                Status: <strong style="text-transform:uppercase;">${escHtml(r.payment.status)}</strong>
                ${payLineItemsHtml}
                ${r.payment.proofImage ? `<div style="margin-top:6px;"><img src="${r.payment.proofImage}" style="max-height:110px; border-radius:6px; border:1px solid #cbd5e1;"></div>` : ''}
            </div>
            ${!['paid','paid_fallback'].includes(String(r.payment.status).toLowerCase()) ? `
                <button type="button" class="fm-btn fm-btn-success fm-btn-sm" id="btnAdminVerifyRespPay">
                    <i class="fa-solid fa-check"></i> Verifikasi Fallback Lunas
                </button>
            ` : ''}
        </div>
    ` : (r.payment?.mode === 'qr_umum' && r.payment.proofImage ? `
        <div style="margin:10px 0; padding:10px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0; font-size:0.78rem;">
            <b>Bukti QR Umum (Opsional):</b><br>
            <img src="${r.payment.proofImage}" style="max-height:120px; border-radius:8px; margin-top:6px;">
        </div>
    ` : '');

    root.innerHTML = `
        <div class="fm-paper-card" style="margin-bottom:12px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:8px;">
                <button type="button" class="fm-btn fm-btn-outline fm-btn-sm" id="btnPrevResp" ${activeIndividualIdx <= 0 ? 'disabled' : ''}><i class="fa-solid fa-chevron-left"></i></button>
                <span style="font-weight:800; font-size:0.86rem;">Responden ${activeIndividualIdx + 1} dari ${currentResponses.length}</span>
                <button type="button" class="fm-btn fm-btn-outline fm-btn-sm" id="btnNextResp" ${activeIndividualIdx >= currentResponses.length - 1 ? 'disabled' : ''}><i class="fa-solid fa-chevron-right"></i></button>
            </div>
            <button type="button" class="fm-btn fm-btn-danger fm-btn-sm" id="btnDeleteThisResp">
                <i class="fa-solid fa-trash"></i> Hapus Jawaban Ini
            </button>
        </div>
        <div class="fm-paper-card">
            <div style="font-size:0.76rem; color:#64748b; margin-bottom:6px;">
                ID: <code>${escHtml(r.id)}</code> &bull; Dikirim: <b>${escHtml(r.submittedAtWib || '-')}</b>
                ${r.responderEmail ? ` &bull; Email: <b>${escHtml(r.responderEmail)}</b>` : ''}
                ${r.quizResult ? ` &bull; Skor Kuis: <b style="color:#7c3aed;">${r.quizResult.earned}/${r.quizResult.total}</b>` : ''}
            </div>
            ${payStatusHtml}
            <hr style="border:none; border-top:1px solid #e2e8f0; margin:12px 0;">
            ${qs.map((q, idx) => {
                const v = r.answers?.[q.id];
                let disp = '<span style="color:#94a3b8; font-style:italic;">(Tidak dijawab)</span>';
                if (Array.isArray(v)) disp = escHtml(v.join(', '));
                else if (v && typeof v === 'object' && ('provinceName' in v || 'formattedText' in v)) disp = escHtml(formatAnswerCellText(v));
                else if (typeof v === 'object' && v) disp = escHtml(Object.entries(v).map(([rk, rv]) => `${rk}: ${Array.isArray(rv) ? rv.join(', ') : rv}`).join(' | '));
                else if (typeof v === 'string' && v.startsWith('data:image/')) disp = `<img src="${v}" style="max-width:260px; border-radius:10px; border:1px solid #cbd5e1; margin-top:4px;">`;
                else if (v !== undefined && v !== '') disp = escHtml(String(v));
                return `
                    <div style="margin-bottom:14px;">
                        <div style="font-size:0.78rem; font-weight:700; color:#475569;">${idx + 1}. ${escHtml(q.title)}</div>
                        <div style="margin-top:4px; font-size:0.88rem; color:#0f172a; background:#f8fafc; padding:8px 12px; border-radius:8px; border:1px solid #e2e8f0;">${disp}</div>
                    </div>
                `;
            }).join('')}
        </div>
    `;

    document.getElementById('btnPrevResp')?.addEventListener('click', () => { if (activeIndividualIdx > 0) { activeIndividualIdx--; renderIndividualView(); } });
    document.getElementById('btnNextResp')?.addEventListener('click', () => { if (activeIndividualIdx < currentResponses.length - 1) { activeIndividualIdx++; renderIndividualView(); } });
    document.getElementById('btnDeleteThisResp')?.addEventListener('click', async () => {
        const c = await Swal.fire({ icon: 'warning', title: 'Hapus tanggapan ini?', showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'Hapus' });
        if (!c.isConfirmed) return;
        try {
            await callCentralApi('form-admin-delete-response', { slug: activeForm.slug, responseId: r.id });
        } catch (_) {
            await deleteDoc(doc(db, `forms/${activeForm.slug}/responses`, r.id));
        }
        await loadAndRenderResponses();
    });
    document.getElementById('btnAdminVerifyRespPay')?.addEventListener('click', async () => {
        try {
            await callCentralApi('form-admin-verify-payment', { slug: activeForm.slug, responseId: r.id, orderId: r.payment?.orderId || '' });
            await loadAndRenderResponses();
            Swal.fire({ icon: 'success', title: 'Terverifikasi Lunas (Fallback)', timer: 1200, showConfirmButton: false });
        } catch (err) {
            Swal.fire('Gagal', err.message, 'error');
        }
    });
}

function formatAnswerCellText(val) {
    if (val === undefined || val === null || val === '') return '';
    if (Array.isArray(val)) return val.join(', ');
    if (typeof val === 'object') {
        if (val.formattedText) return String(val.formattedText);
        if ('provinceName' in val || 'regencyName' in val || 'detailAddress' in val) {
            const addrParts = [
                String(val.detailAddress || '').trim(),
                val.districtName ? (String(val.districtName).toLowerCase().startsWith('kec') ? val.districtName : `Kec. ${val.districtName}`) : '',
                val.regencyName || '',
                [val.provinceName || '', val.postalCode || ''].filter(Boolean).join(' ')
            ].filter(Boolean);
            const addrStr = addrParts.join(', ');
            if (val.courierName && Number(val.shippingCost) > 0) {
                return `${addrStr} | Kurir: ${val.courierName}${val.service ? ' ' + val.service : ''}${val.weightKg ? ` (${val.weightKg} kg)` : ''} — Ongkir ${formatRp(val.shippingCost)}`;
            }
            return addrStr;
        }
        return Object.entries(val).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ');
    }
    if (typeof val === 'string' && val.startsWith('data:image/')) return `[Gambar Base64 (${Math.round(val.length / 1024)} KB)]`;
    return String(val);
}

function exportResponsesExcel() {
    if (typeof XLSX === 'undefined') return Swal.fire('Library Excel belum siap', '', 'error');
    const qs = getAllQuestions(activeForm);
    const rows = currentResponses.map((r, i) => {
        const row = {
            No: i + 1,
            'ID Tanggapan': r.id,
            'Waktu Kirim': r.submittedAtWib || '',
            'Email': r.responderEmail || ''
        };
        if (activeForm.isQuiz) row['Skor Kuis'] = r.quizResult ? `${r.quizResult.earned}/${r.quizResult.total}` : '';
        if (activeForm.payment?.mode === 'mandatory' || currentResponses.some(x => x.payment?.mode === 'mandatory')) {
            row['Kode Invoice'] = r.payment?.orderId || '';
            row['Harga Dasar'] = r.payment?.baseAmount || 0;
            row['Total Item / Buku'] = r.payment?.itemsTotal || 0;
            row['Item Dibeli'] = Array.isArray(r.payment?.lineItems) && r.payment.lineItems.length
                ? r.payment.lineItems.map(li => `${li.itemName} (${li.qty}x @${li.unitPrice})`).join('; ')
                : '';
            row['Ongkir'] = r.payment?.shippingCost || 0;
            row['Kurir'] = r.payment?.shipping?.courierName
                ? `${r.payment.shipping.courierName}${r.payment.shipping.service ? ' ' + r.payment.shipping.service : ''} (${r.payment.shipping.weightKg || 1} kg)`
                : '';
            row['Tujuan Kirim'] = r.payment?.shipping?.destinationLabel || '';
            row['Biaya Admin'] = r.payment?.adminFee || 0;
            row['Total Bayar'] = r.payment?.totalAmount || 0;
            row['Status Bayar'] = r.payment?.status || '';
        }
        qs.forEach((q, idx) => {
            row[`Q${idx + 1}: ${q.title}`] = formatAnswerCellText(r.answers?.[q.id]);
        });
        return row;
    });

    const statRows = [];
    qs.forEach((q, idx) => {
        const { counts } = summarizeQuestionFrequencies(q);
        if (counts.size > 0) {
            counts.forEach((cnt, opt) => {
                statRows.push({
                    'No Soal': idx + 1,
                    'Pertanyaan': q.title,
                    'Pilihan / Jawaban': opt,
                    'Jumlah': cnt,
                    'Persentase': currentResponses.length ? `${((cnt / currentResponses.length) * 100).toFixed(1)}%` : '0%'
                });
            });
        }
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'Belum ada jawaban' }]), 'Jawaban Responden');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(statRows.length ? statRows : [{ Info: 'Belum ada statistik pilihan' }]), 'Statistik Ringkas');
    XLSX.writeFile(wb, `formulir-${activeForm.slug || 'data'}.xlsx`);
}

function exportResponsesTxt() {
    const qs = getAllQuestions(activeForm);
    const lines = [
        '============================================================',
        `LAPORAN FORMULIR: ${activeForm.title}`,
        `Tautan: /f/${activeForm.displaySlug || activeForm.slug}`,
        `Total Tanggapan: ${currentResponses.length}`,
        `Diekspor pada: ${new Date().toLocaleString('id-ID')}`,
        '============================================================',
        ''
    ];
    qs.forEach((q, idx) => {
        lines.push(`[${idx + 1}] ${q.title}`);
        const { counts } = summarizeQuestionFrequencies(q);
        counts.forEach((cnt, label) => {
            const safeLabel = label.startsWith('data:image/') ? '[Lampiran Gambar]' : label;
            lines.push(`   - ${safeLabel}: ${cnt} suara`);
        });
        lines.push('');
    });
    lines.push('--- RINCIAN JAWABAN PER RESPONDEN ---');
    currentResponses.forEach((r, idx) => {
        lines.push(`\n# Responden ${idx + 1} (${r.id}) | ${r.submittedAtWib || '-'} | ${r.responderEmail || '-'}`);
        if (r.payment?.mode === 'mandatory') {
            const itemsTxt = Array.isArray(r.payment.lineItems) && r.payment.lineItems.length
                ? ` | Item: ${r.payment.lineItems.map(li => `${li.itemName} (${li.qty}x)`).join(', ')}`
                : '';
            const shipTxt = Number(r.payment.shippingCost) > 0
                ? ` | Ongkir: ${r.payment.shipping?.courierName || ''} ${formatRp(r.payment.shippingCost)}`
                : '';
            lines.push(`  Pembayaran: ${r.payment.orderId} | ${formatRp(r.payment.totalAmount)} | ${r.payment.status}${itemsTxt}${shipTxt}`);
        }
        qs.forEach((q, qi) => {
            lines.push(`  ${qi + 1}. ${q.title}: ${formatAnswerCellText(r.answers?.[q.id]) || '-'}`);
        });
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `formulir-${activeForm.slug || 'data'}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
}

function exportResponsesPdf() {
    if (!window.jspdf || !window.jspdf.jsPDF) return Swal.fire('Library PDF belum termuat', '', 'error');
    const { jsPDF } = window.jspdf;
    const docPdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const qs = getAllQuestions(activeForm);

    docPdf.setFillColor(0, 51, 102);
    docPdf.rect(0, 0, 210, 28, 'F');
    docPdf.setTextColor(255, 255, 255);
    docPdf.setFontSize(15);
    docPdf.text(activeForm.title || 'Laporan Formulir', 14, 13);
    docPdf.setFontSize(9.5);
    docPdf.setTextColor(220, 232, 245);
    docPdf.text(`Cendekia Aksara Formulir  |  Total Responden: ${currentResponses.length}  |  /f/${activeForm.displaySlug || activeForm.slug}`, 14, 21);

    let y = 36;
    docPdf.setTextColor(15, 23, 42);
    docPdf.setFontSize(11);
    docPdf.text('Ringkasan Statistik & Grafik Jawaban', 14, y);
    y += 6;

    // Sisipkan gambar grafik Chart.js bila ada di Ringkasan Grafik
    for (const q of qs) {
        const chartCanvas = document.getElementById(`chart_${q.id}`);
        if (chartCanvas && chartCanvas.width > 0 && chartCanvas.height > 0 && y < 220) {
            try {
                const imgData = chartCanvas.toDataURL('image/png', 1.0);
                if (y + 58 > 275) { docPdf.addPage(); y = 16; }
                docPdf.setFontSize(9.5);
                docPdf.setTextColor(0, 51, 102);
                docPdf.text(String(q.title || '').slice(0, 85), 14, y);
                y += 3;
                docPdf.addImage(imgData, 'PNG', 14, y, 88, 48);
                y += 54;
                continue;
            } catch (_) {}
        }
        // Fallback grafik batang vektor rapi bila canvas grafik belum dirender
        const { counts } = summarizeQuestionFrequencies(q);
        if (counts.size > 0 && currentResponses.length > 0) {
            if (y + 28 > 275) { docPdf.addPage(); y = 16; }
            docPdf.setFontSize(9.2);
            docPdf.setTextColor(0, 51, 102);
            docPdf.text(String(q.title || '').slice(0, 85), 14, y);
            y += 4;
            for (const [optLabel, cnt] of Array.from(counts.entries()).slice(0, 6)) {
                if (y > 272) { docPdf.addPage(); y = 16; }
                const ratio = cnt / currentResponses.length;
                docPdf.setFontSize(8);
                docPdf.setTextColor(51, 65, 85);
                docPdf.text(`${String(optLabel).slice(0, 40)} (${cnt})`, 16, y + 3);
                docPdf.setFillColor(226, 232, 240);
                docPdf.rect(95, y, 80, 3.6, 'F');
                docPdf.setFillColor(0, 51, 102);
                docPdf.rect(95, y, Math.max(2, ratio * 80), 3.6, 'F');
                y += 5.5;
            }
            y += 2;
        }
    }

    if (y > 235) { docPdf.addPage(); y = 16; }
    docPdf.setFontSize(11);
    docPdf.setTextColor(15, 23, 42);
    docPdf.text('Daftar Jawaban Responden', 14, y);
    y += 4;

    const headCols = ['No', 'Waktu / Email', ...qs.slice(0, 5).map((q, i) => `Q${i + 1}: ${String(q.title).slice(0, 18)}`)];
    const bodyRows = currentResponses.map((r, i) => [
        i + 1,
        `${r.submittedAtWib || ''}\n${r.responderEmail || '-'}${r.payment?.mode === 'mandatory' ? `\n[${r.payment.status}]` : ''}`,
        ...qs.slice(0, 5).map(q => formatAnswerCellText(r.answers?.[q.id]).slice(0, 90) || '-')
    ]);

    if (typeof docPdf.autoTable === 'function') {
        docPdf.autoTable({
            startY: y,
            head: [headCols],
            body: bodyRows.length ? bodyRows : [['-', 'Belum ada tanggapan']],
            styles: { fontSize: 7.5, cellPadding: 2.5, overflow: 'linebreak' },
            headStyles: { fillColor: [0, 51, 102], textColor: 255 },
            margin: { left: 12, right: 12 }
        });
    }

    docPdf.save(`laporan-formulir-${activeForm.slug || 'cendekia'}.pdf`);
}

// -------------------- SHARE & HD PNG QR GENERATOR --------------------

function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(test).width > maxWidth && cur) {
            lines.push(cur);
            cur = w;
        } else {
            cur = test;
        }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 3);
}

function openShareModal(formObj) {
    shareModalTargetForm = formObj;
    const slug = formObj.slug || formObj.displaySlug || gen7Code();
    document.getElementById('shareModalTitle').textContent = formObj.title || 'Formulir Cendekia';
    document.getElementById('shareModal').classList.add('open');

    const subHost = normalizeSubdomainHostInput(formObj.subdomainHost);
    const selectEl = document.getElementById('shareUrlModeSelect');
    const cachedHealth = subdomainHealthCache.get(subHost) || null;
    selectEl.value = cachedHealth?.httpOk ? 'subdomain' : 'direct';
    let userChangedMode = false;

    const updateQr = () => {
        const mode = selectEl.value;
        updateShareModeLabelsAndNotice(subHost, subdomainHealthCache.get(subHost) || null);
        const url = mode === 'subdomain'
            ? `https://${subHost}/${formObj.displaySlug || slug}`
            : `${window.location.origin}/f/${formObj.displaySlug || slug}`;
        document.getElementById('shareUrlDisplay').value = url;

        const temp = document.getElementById('shareQrTempDiv');
        temp.innerHTML = '';
        if (typeof QRCode === 'undefined') return;
        new QRCode(temp, { text: url, width: 760, height: 760, colorDark: '#001f3f', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.H });

        setTimeout(() => {
            const qrCanvas = temp.querySelector('canvas');
            const out = document.getElementById('shareHdCanvasPreview');
            out.width = 1200;
            out.height = 1520;
            const ctx = out.getContext('2d');

            // Poster Canvas Background HD
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 1200, 1520);

            // Top Brand Banner
            ctx.fillStyle = formObj.themeColor || '#003366';
            ctx.fillRect(0, 0, 1200, 230);
            ctx.fillStyle = '#d4af37';
            ctx.fillRect(0, 230, 1200, 14);

            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 28px "Plus Jakarta Sans", Arial, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('CENDEKIA AKSARA  •  FORMULIR DIGITAL', 600, 76);

            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 42px "Plus Jakarta Sans", Arial, sans-serif';
            const titleLines = wrapCanvasText(ctx, formObj.title || 'Formulir Resmi', 1040);
            titleLines.forEach((ln, idx) => ctx.fillText(ln, 600, 134 + idx * 46));

            // QR Card Box
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.roundRect(140, 310, 920, 920, 44);
            ctx.fill();
            ctx.stroke();

            if (qrCanvas) {
                ctx.drawImage(qrCanvas, 220, 390, 760, 760);
            }

            // Bottom Footer Caption
            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 34px "Plus Jakarta Sans", Arial, sans-serif';
            ctx.fillText('Pindai Kode QR untuk Membuka Formulir', 600, 1320);

            ctx.fillStyle = '#475569';
            ctx.font = '600 28px monospace';
            ctx.fillText(url.slice(0, 62), 600, 1385);

            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 24px "Plus Jakarta Sans", Arial, sans-serif';
            ctx.fillText(formObj.visibility === 'public' ? 'Akses Publik Cendekia Aksara' : 'Akses Khusus Pemilik Tautan', 600, 1455);
        }, 60);
    };

    selectEl.onchange = () => {
        userChangedMode = true;
        updateQr();
    };
    updateQr();
    validateSubdomainHost(subHost, false).then((fresh) => {
        if (!document.getElementById('shareModal').classList.contains('open')) return;
        updateShareModeLabelsAndNotice(subHost, fresh);
        if (!userChangedMode) {
            const desiredMode = fresh?.httpOk ? 'subdomain' : 'direct';
            if (selectEl.value !== desiredMode) {
                selectEl.value = desiredMode;
                updateQr();
                return;
            }
        }
        updateShareModeLabelsAndNotice(subHost, fresh);
    });
}

// -------------------- EVENT DELEGATION & BOOTSTRAP --------------------

function bindEvents() {
    const on = (id, evt, handler) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(evt, handler);
    };

    // Dashboard controls
    document.querySelectorAll('.fm-nav-tab[data-folder]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.fm-nav-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeFolder = btn.dataset.folder;
            renderFormsDashboard();
        });
    });

    on('formSearchInput', 'input', renderFormsDashboard);
    on('formVisibilityFilter', 'change', renderFormsDashboard);
    on('btnRefreshForms', 'click', loadFormsList);

    on('formsGridContainer', 'click', (e) => {
        const btn = e.target.closest('button[data-act]');
        if (!btn) return;
        handleCardStatusAction(btn.dataset.slug, btn.dataset.act);
    });

    const startBlank = () => navigateToNewFormPage(createBlankForm('blank'));
    on('btnTopNewForm', 'click', startBlank);
    on('btnEmptyCreate', 'click', startBlank);
    on('btnHeroTemplates', 'click', () => document.getElementById('templateModal')?.classList.add('open'));
    on('btnCloseTemplateModal', 'click', () => document.getElementById('templateModal')?.classList.remove('open'));
    document.querySelectorAll('#templateModal button[data-tpl]').forEach(b => {
        b.addEventListener('click', () => {
            document.getElementById('templateModal')?.classList.remove('open');
            navigateToNewFormPage(createBlankForm(b.dataset.tpl));
        });
    });

    // AI Modal Studio (Dashboard buat baru ATAU Editor sempurnakan)
    const openAiModal = () => {
        document.getElementById('aiGeneratorModal')?.classList.add('open');
        setTimeout(() => document.getElementById('aiPromptInput')?.focus(), 80);
    };
    on('btnOpenAiBuilder', 'click', openAiModal);
    on('btnOpenAiBuilderTop', 'click', openAiModal);
    on('btnEmptyAi', 'click', openAiModal);
    on('btnOpenAiRefine', 'click', openAiModal);
    on('btnCloseAiModal', 'click', () => document.getElementById('aiGeneratorModal')?.classList.remove('open'));

    document.querySelectorAll('[data-ai-preset]').forEach(chip => {
        chip.addEventListener('click', () => {
            const box = document.getElementById('aiPromptInput');
            if (box) {
                box.value = chip.dataset.aiPreset || '';
                box.focus();
            }
        });
    });

    on('aiHeaderImgInput', 'change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        currentAiHeaderImageB64 = await compressImageToBase64(file, 960, 220000);
        const lbl = document.getElementById('aiBannerLabel');
        if (lbl) lbl.textContent = 'Banner Siap Dipakai ✓';
    });

    on('btnRunAiGenerate', 'click', async () => {
        const promptInput = document.getElementById('aiPromptInput');
        const prompt = (promptInput?.value || '').trim();
        if (prompt.length < 5) {
            Swal.fire('Instruksi Terlalu Singkat', 'Jelaskan rincian formulir yang Anda inginkan minimal 5 karakter.', 'warning');
            return;
        }
        const btn = document.getElementById('btnRunAiGenerate');
        const oldHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> AI Sedang Merancang Formulir...';
        }
        try {
            const styleTone = document.getElementById('aiStyleTone')?.value || 'profesional elegan khas pendidikan';
            const desiredSlug = document.getElementById('aiDesiredSlug')?.value || '';
            const payload = {
                prompt,
                styleTone,
                desiredSlug,
                category: getActiveScope(),
                headerImage: currentAiHeaderImageB64 || undefined
            };
            if (PAGE_MODE === 'editor' && activeForm) {
                collectSettingsIntoActiveForm();
                payload.currentForm = activeForm;
            }
            const res = await callCentralApi('form-admin-ai-generate', payload);
            if (!res?.form) throw new Error('Respon AI tidak mengandung struktur formulir.');
            if (!res.form.category) res.form.category = getActiveScope();

            if (PAGE_MODE === 'dashboard') {
                document.getElementById('aiGeneratorModal')?.classList.remove('open');
                navigateToNewFormPage(res.form, res.aiSummary || []);
                return;
            }

            // Refine in-place on Editor page
            const keptPrev = activeForm?.previousSlug || '';
            const keptCreated = activeForm?.createdAtMs || 0;
            const keptRespCount = activeForm?.responseCount || 0;
            activeForm = {
                ...res.form,
                previousSlug: keptPrev,
                createdAtMs: keptCreated,
                responseCount: keptRespCount
            };
            const firstItem = activeForm.sections?.[0]?.items?.[0];
            focusedItemId = firstItem ? firstItem.id : null;
            applyThemeCss(activeForm.themeColor);
            renderStudioContextShell(PAGE_MODE, activeForm);
            syncHeaderAndSettingsInputs();
            renderSectionsBuilder();
            saveFormDraftLocal(activeForm, getStudioKeyId(), !isNewDraftUrl);
            if (Array.isArray(res.aiSummary) && res.aiSummary.length) {
                saveAiSummaryLocal(getStudioKeyId(), res.aiSummary);
                renderAiSummaryBanner(res.aiSummary);
            }
            document.getElementById('aiGeneratorModal')?.classList.remove('open');
            Swal.fire({
                icon: 'success',
                title: 'Formulir Diperbarui AI!',
                text: 'Silakan tinjau hasilnya lalu klik Simpan & Publikasikan bila sudah cocok.',
                timer: 2200,
                showConfirmButton: false
            });
        } catch (err) {
            Swal.fire('AI Gagal Merancang', err.message || 'Terjadi kesalahan sistem AI.', 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = oldHtml;
            }
        }
    });

    on('btnDiscardLocalDraft', 'click', async () => {
        const key = getStudioKeyId();
        const backUrl = getDashboardListUrl();
        clearFormDraftLocal(key, true);
        if (isNewDraftUrl) {
            window.location.href = backUrl;
            return;
        }
        window.location.reload();
    });

    on('btnBackToList', 'click', () => {
        window.location.href = getDashboardListUrl();
    });

    document.querySelectorAll('.fm-editor-subtabs .fm-subtab-btn[data-subtab]').forEach(b => {
        b.addEventListener('click', () => switchEditorSubtab(b.dataset.subtab));
    });

    document.querySelectorAll('[data-respview]').forEach(b => {
        b.addEventListener('click', () => {
            activeRespSubView = b.dataset.respview;
            document.querySelectorAll('[data-respview]').forEach(x => x.classList.toggle('active', x === b));
            document.getElementById('respViewSummary')?.classList.toggle('fm-hidden', activeRespSubView !== 'summary');
            document.getElementById('respViewQuestion')?.classList.toggle('fm-hidden', activeRespSubView !== 'by_question');
            document.getElementById('respViewIndividual')?.classList.toggle('fm-hidden', activeRespSubView !== 'individual');
        });
    });

    // Floating dock (Editor)
    document.querySelectorAll('.fm-dock-btn[data-add]').forEach(b => {
        b.addEventListener('click', () => addItemToFocusedSection(b.dataset.add));
    });

    // Header Title / Desc / Theme / Banner (Editor)
    on('inputFormTitle', 'input', (e) => {
        if (!activeForm) return;
        activeForm.title = e.target.value;
        const topEl = document.getElementById('editorTopTitle');
        if (topEl) topEl.textContent = e.target.value || 'Formulir Baru';
        markDraftDirty();
    });
    on('inputFormDesc', 'input', (e) => {
        if (!activeForm) return;
        activeForm.description = e.target.value;
        markDraftDirty();
    });

    document.querySelectorAll('.fm-theme-swatch').forEach(sw => {
        sw.addEventListener('click', () => {
            if (!activeForm) return;
            activeForm.themeColor = sw.dataset.color;
            const cEl = document.getElementById('inputCustomThemeColor');
            if (cEl) cEl.value = sw.dataset.color;
            applyThemeCss(sw.dataset.color);
            markDraftDirty();
        });
    });
    on('inputCustomThemeColor', 'input', (e) => {
        if (!activeForm) return;
        activeForm.themeColor = e.target.value;
        applyThemeCss(e.target.value);
        markDraftDirty();
    });
    on('inputHeaderBannerFile', 'change', async (e) => {
        const file = e.target.files?.[0];
        if (!file || !activeForm) return;
        activeForm.headerImage = await compressImageToBase64(file, 960, 240000);
        syncHeaderAndSettingsInputs();
        markDraftDirty();
        e.target.value = '';
    });
    on('btnRemoveHeaderBanner', 'click', () => {
        if (!activeForm) return;
        activeForm.headerImage = '';
        syncHeaderAndSettingsInputs();
        markDraftDirty();
    });

    // Section & Item Builder Delegation (Editor)
    const builderRoot = document.getElementById('sectionsBuilderRoot');
    if (builderRoot) {
        builderRoot.addEventListener('click', (e) => {
            if (!activeForm) return;
            const card = e.target.closest('[data-item-card]');
            if (card && focusedItemId !== card.dataset.itemCard) {
                focusedItemId = card.dataset.itemCard;
                builderRoot.querySelectorAll('[data-item-card]').forEach(el => el.classList.toggle('is-focused', el.dataset.itemCard === focusedItemId));
            }

            const addQBtn = e.target.closest('[data-sec-addq]');
            if (addQBtn) {
                const sec = activeForm.sections.find(s => s.id === addQBtn.dataset.secAddq);
                if (sec) {
                    const nq = { id: uid('q'), type: 'multiple_choice', title: 'Pertanyaan Baru', description: '', required: false, options: [{ id: uid('opt'), text: 'Opsi 1' }], points: 0, correctAnswers: [] };
                    sec.items.push(nq);
                    focusedItemId = nq.id;
                    renderSectionsBuilder();
                    markDraftDirty();
                }
                return;
            }
            const delSecBtn = e.target.closest('[data-sec-del]');
            if (delSecBtn) {
                activeForm.sections = activeForm.sections.filter(s => s.id !== delSecBtn.dataset.secDel);
                renderSectionsBuilder();
                markDraftDirty();
                return;
            }
            const optAdd = e.target.closest('[data-opt-add]');
            if (optAdd) {
                const sec = activeForm.sections.find(s => s.id === optAdd.dataset.secId);
                const item = sec?.items.find(i => i.id === optAdd.dataset.optAdd);
                if (item) {
                    item.options = item.options || [];
                    item.options.push({ id: uid('opt'), text: `Opsi ${item.options.length + 1}` });
                    renderSectionsBuilder();
                    markDraftDirty();
                }
                return;
            }
            const optDel = e.target.closest('[data-opt-del]');
            if (optDel) {
                const sec = activeForm.sections.find(s => s.id === optDel.dataset.secId);
                const item = sec?.items.find(i => i.id === optDel.dataset.itemId);
                if (item && Array.isArray(item.options)) {
                    item.options = item.options.filter(o => o.id !== optDel.dataset.optDel);
                    renderSectionsBuilder();
                    markDraftDirty();
                }
                return;
            }
            const toggleOther = e.target.closest('[data-item-toggle-other]');
            if (toggleOther) {
                const sec = activeForm.sections.find(s => s.id === toggleOther.dataset.secId);
                const item = sec?.items.find(i => i.id === toggleOther.dataset.itemToggleOther);
                if (item) {
                    item.allowOther = !item.allowOther;
                    renderSectionsBuilder();
                    markDraftDirty();
                }
                return;
            }
            const clearImg = e.target.closest('[data-item-clearimg]');
            if (clearImg) {
                const sec = activeForm.sections.find(s => s.id === clearImg.dataset.secId);
                const item = sec?.items.find(i => i.id === clearImg.dataset.itemClearimg);
                if (item) { item.imageBase64 = ''; renderSectionsBuilder(); markDraftDirty(); }
                return;
            }
            const upBtn = e.target.closest('[data-item-up]');
            if (upBtn) {
                const sec = activeForm.sections.find(s => s.id === upBtn.dataset.secId);
                const idx = sec?.items.findIndex(i => i.id === upBtn.dataset.itemUp);
                if (sec && idx > 0) {
                    [sec.items[idx - 1], sec.items[idx]] = [sec.items[idx], sec.items[idx - 1]];
                    renderSectionsBuilder();
                    markDraftDirty();
                }
                return;
            }
            const downBtn = e.target.closest('[data-item-down]');
            if (downBtn) {
                const sec = activeForm.sections.find(s => s.id === downBtn.dataset.secId);
                const idx = sec?.items.findIndex(i => i.id === downBtn.dataset.itemDown);
                if (sec && idx >= 0 && idx < sec.items.length - 1) {
                    [sec.items[idx + 1], sec.items[idx]] = [sec.items[idx], sec.items[idx + 1]];
                    renderSectionsBuilder();
                    markDraftDirty();
                }
                return;
            }
            const dupBtn = e.target.closest('[data-item-dup]');
            if (dupBtn) {
                const sec = activeForm.sections.find(s => s.id === dupBtn.dataset.secId);
                const idx = sec?.items.findIndex(i => i.id === dupBtn.dataset.itemDup);
                if (sec && idx >= 0) {
                    const clone = JSON.parse(JSON.stringify(sec.items[idx]));
                    clone.id = uid('q');
                    sec.items.splice(idx + 1, 0, clone);
                    focusedItemId = clone.id;
                    renderSectionsBuilder();
                    markDraftDirty();
                }
                return;
            }
            const delBtn = e.target.closest('[data-item-del]');
            if (delBtn) {
                const sec = activeForm.sections.find(s => s.id === delBtn.dataset.secId);
                if (sec) {
                    sec.items = sec.items.filter(i => i.id !== delBtn.dataset.itemDel);
                    renderSectionsBuilder();
                    markDraftDirty();
                }
            }
        });

        builderRoot.addEventListener('input', (e) => {
            if (!activeForm) return;
            const t = e.target;
            if (t.dataset.secField && t.dataset.secId && !t.dataset.itemId) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                if (sec) sec[t.dataset.secField] = t.value;
            } else if (t.dataset.itemField && t.dataset.secId && t.dataset.itemId) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                if (item) {
                    if (t.dataset.itemField === 'points') item[t.dataset.itemField] = Number(t.value) || 0;
                    else if (t.dataset.itemField === 'weightPerItemGram') item[t.dataset.itemField] = Math.max(50, Math.min(5000, parseInt(t.value, 10) || 300));
                    else item[t.dataset.itemField] = t.value;
                }
            } else if (t.dataset.optText) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                const opt = item?.options?.find(o => o.id === t.dataset.optText);
                if (opt) opt.text = t.value;
            } else if (t.dataset.optPrice) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                const opt = item?.options?.find(o => o.id === t.dataset.optPrice);
                if (opt) {
                    opt.price = Math.max(0, Math.round(Number(t.value) || 0));
                    refreshPaymentPanelsAndPreviews();
                }
            } else if (t.dataset.optBenefits) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                const opt = item?.options?.find(o => o.id === t.dataset.optBenefits);
                if (opt) opt.benefits = t.value.split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
            } else if (t.dataset.optBadge) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                const opt = item?.options?.find(o => o.id === t.dataset.optBadge);
                if (opt) opt.badge = t.value.trim();
            } else if (t.dataset.gridList) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                if (item) item[t.dataset.gridList] = t.value.split('\n').map(x => x.trim()).filter(Boolean);
            } else if (t.dataset.quizTextKey) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.quizTextKey);
                if (item) item.correctAnswers = t.value.trim() ? [t.value.trim()] : [];
            }
            markDraftDirty();
        });

        builderRoot.addEventListener('change', async (e) => {
            if (!activeForm) return;
            const t = e.target;
            if (t.dataset.itemType) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemType);
                if (item) {
                    item.type = t.value;
                    if (['multiple_choice', 'checkboxes', 'dropdown'].includes(t.value) && (!item.options || !item.options.length)) {
                        item.options = [{ id: uid('opt'), text: 'Opsi 1' }, { id: uid('opt'), text: 'Opsi 2' }];
                    }
                    if (['multiple_choice_grid', 'checkbox_grid'].includes(t.value)) {
                        item.gridRows = item.gridRows || ['Baris 1', 'Baris 2'];
                        item.gridCols = item.gridCols || ['Kolom 1', 'Kolom 2', 'Kolom 3'];
                    }
                    if (t.value === 'shipping_address') {
                        item.originLabel = item.originLabel || 'Kab. Temanggung, Jawa Tengah';
                        item.weightPerItemGram = Math.max(50, Math.min(5000, parseInt(item.weightPerItemGram, 10) || 300));
                        item.couriers = ['jnt', 'jne', 'pos'];
                    }
                    renderSectionsBuilder();
                }
            } else if (t.dataset.itemCheck) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                if (item) {
                    item[t.dataset.itemCheck] = t.checked;
                    if (t.dataset.itemCheck === 'enablePricing' || t.dataset.itemCheck === 'enableQty') {
                        renderSectionsBuilder();
                        refreshPaymentPanelsAndPreviews();
                    }
                }
            } else if (t.dataset.optGoto) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                const opt = item?.options?.find(o => o.id === t.dataset.optGoto);
                if (opt) opt.goTo = t.value;
            } else if (t.dataset.quizAns !== undefined) {
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                if (item) {
                    const ansSet = new Set(Array.isArray(item.correctAnswers) ? item.correctAnswers : []);
                    if (t.checked) ansSet.add(t.dataset.quizAns);
                    else ansSet.delete(t.dataset.quizAns);
                    item.correctAnswers = Array.from(ansSet);
                }
            } else if (t.dataset.itemImgfile) {
                const file = t.files?.[0];
                if (!file) return;
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemImgfile);
                if (item) {
                    item.imageBase64 = await compressImageToBase64(file, 840, 180000);
                    renderSectionsBuilder();
                }
            } else if (t.dataset.optImgfile) {
                const file = t.files?.[0];
                if (!file) return;
                const sec = activeForm.sections.find(s => s.id === t.dataset.secId);
                const item = sec?.items.find(i => i.id === t.dataset.itemId);
                const opt = item?.options?.find(o => o.id === t.dataset.optImgfile);
                if (opt) {
                    opt.imageBase64 = await compressImageToBase64(file, 260, 48000);
                    renderSectionsBuilder();
                }
            }
            markDraftDirty();
        });
    }

    // Settings dynamic controls
    document.querySelectorAll('input[name="cfgCategory"]').forEach(r => {
        r.addEventListener('change', () => {
            if (!activeForm) return;
            activeForm.category = r.value === 'penerbitan' ? 'penerbitan' : 'umum';
            renderStudioContextShell('settings', activeForm);
            syncSubPageBackLinks(activeForm.category);
            collectSettingsIntoActiveForm();
            markDraftDirty();
        });
    });

    document.querySelectorAll('input[name="cfgVisibility"]').forEach(r => {
        r.addEventListener('change', () => {
            if (!activeForm) return;
            activeForm.visibility = r.value;
            document.getElementById('notifyOnSaveRow')?.classList.toggle('fm-hidden', r.value !== 'public');
            collectSettingsIntoActiveForm();
            markDraftDirty();
        });
    });

    const settingsRoot = document.getElementById('subtabSettings');
    if (settingsRoot) {
        const persistSettings = () => {
            collectSettingsIntoActiveForm();
            markDraftDirty();
        };
        settingsRoot.addEventListener('input', persistSettings);
        settingsRoot.addEventListener('change', persistSettings);
    }

    ['cfgSlug', 'cfgSubdomainHost', 'cfgOgTitle', 'cfgOgDesc', 'cfgPayMode', 'cfgPayBaseAmount', 'cfgPayFeeMode', 'cfgPayFeeValue'].forEach(id => {
        on(id, 'input', refreshPaymentPanelsAndPreviews);
        on(id, 'change', refreshPaymentPanelsAndPreviews);
    });
    on('cfgSubdomainHost', 'input', () => {
        clearTimeout(subdomainTypingTimer);
        subdomainTypingTimer = setTimeout(() => {
            validateSubdomainHost(document.getElementById('cfgSubdomainHost')?.value, false);
        }, 600);
    });
    on('cfgSubdomainHost', 'change', () => {
        validateSubdomainHost(document.getElementById('cfgSubdomainHost')?.value, false);
    });
    on('btnValidateSubdomain', 'click', () => {
        validateSubdomainHost(document.getElementById('cfgSubdomainHost')?.value, true);
    });
    on('cfgIsQuiz', 'change', (e) => {
        if (!activeForm) return;
        activeForm.isQuiz = e.target.checked;
        renderSectionsBuilder();
        markDraftDirty();
    });

    on('btnGen7Code', 'click', () => {
        if (!activeForm) return;
        const c = gen7Code();
        const slugEl = document.getElementById('cfgSlug');
        if (slugEl) slugEl.value = c;
        activeForm.displaySlug = c;
        refreshPaymentPanelsAndPreviews();
        collectSettingsIntoActiveForm();
        markDraftDirty();
    });

    on('cfgOgImageFile', 'change', async (e) => {
        const file = e.target.files?.[0];
        if (!file || !activeForm) return;
        activeForm.ogImage = await compressImageToBase64(file, 800, 150000);
        refreshPaymentPanelsAndPreviews();
        updateSizeEstimate();
        markDraftDirty();
    });
    on('btnClearOgImage', 'click', () => {
        if (!activeForm) return;
        activeForm.ogImage = '';
        refreshPaymentPanelsAndPreviews();
        updateSizeEstimate();
        markDraftDirty();
    });
    on('cfgPayQrImageFile', 'change', async (e) => {
        const file = e.target.files?.[0];
        if (!file || !activeForm) return;
        activeForm.payment = activeForm.payment || {};
        activeForm.payment.qrImage = await compressImageToBase64(file, 720, 160000);
        syncHeaderAndSettingsInputs();
        markDraftDirty();
    });
    on('cfgUseGlobalQris', 'change', refreshAdminGlobalQrisPreview);
    on('cfgPayMode', 'change', refreshAdminGlobalQrisPreview);
    on('btnClearPayQrImage', 'click', () => {
        if (!activeForm) return;
        if (activeForm.payment) activeForm.payment.qrImage = '';
        syncHeaderAndSettingsInputs();
        markDraftDirty();
    });

    on('btnSaveDraftOrPublish', 'click', saveActiveForm);
    on('btnOpenShareModal', 'click', () => {
        collectSettingsIntoActiveForm();
        if (!activeForm?.createdAtMs && !activeForm?.previousSlug) {
            Swal.fire('Simpan Dulu', 'Klik "Simpan & Publikasikan" terlebih dahulu agar link & kode QR aktif.', 'info');
            return;
        }
        openShareModal(activeForm);
    });
    on('btnPreviewForm', 'click', () => {
        collectSettingsIntoActiveForm();
        if (!activeForm?.createdAtMs && !activeForm?.previousSlug) {
            Swal.fire('Simpan Dulu', 'Simpan formulir sekali terlebih dahulu sebelum membuka tautan pratinjau.', 'info');
            return;
        }
        window.open(`/f/${activeForm.displaySlug || activeForm.slug}`, '_blank');
    });

    const copyTxt = async (text) => {
        try { await navigator.clipboard.writeText(text); } catch (_) {}
        Swal.fire({ icon: 'success', title: 'Tautan Disalin!', text, timer: 1400, showConfirmButton: false });
    };
    on('btnCopyDirectUrl', 'click', () => copyTxt(document.getElementById('previewDirectUrl')?.textContent || ''));
    on('btnCopySubdomainUrl', 'click', async () => {
        const subUrl = document.getElementById('previewSubdomainUrl')?.textContent || '';
        const subHost = normalizeSubdomainHostInput(document.getElementById('cfgSubdomainHost')?.value);
        const health = subdomainHealthCache.get(subHost) || await validateSubdomainHost(subHost, false);
        try { await navigator.clipboard.writeText(subUrl); } catch (_) {}
        if (health?.httpOk) {
            Swal.fire({ icon: 'success', title: 'Tautan Subdomain Disalin!', text: subUrl, timer: 1600, showConfirmButton: false });
        } else {
            const directUrl = document.getElementById('previewDirectUrl')?.textContent || '';
            Swal.fire({
                icon: 'warning',
                title: 'Disalin, Tapi Subdomain Belum Aktif',
                html: `<div style="font-size:0.9rem;text-align:left;line-height:1.5;">
                    Tautan <code>${escHtml(subUrl)}</code> disalin, tetapi <strong>${escHtml(subHost)}</strong> belum terpasang di Vercel Project Domains (masih 404 saat dibuka).<br><br>
                    Untuk dibagikan sekarang, gunakan tautan aktif:<br>
                    <code>${escHtml(directUrl)}</code>
                </div>`,
                confirmButtonText: 'Salin Tautan Aktif (/f/...)',
                showCancelButton: true,
                cancelButtonText: 'Tutup'
            }).then(async (r) => {
                if (r.isConfirmed) {
                    try { await navigator.clipboard.writeText(directUrl); } catch (_) {}
                    Swal.fire({ icon: 'success', title: 'Tautan Aktif Disalin!', text: directUrl, timer: 1400, showConfirmButton: false });
                }
            });
        }
    });
    on('btnCopyShareUrl', 'click', () => copyTxt(document.getElementById('shareUrlDisplay')?.value || ''));

    on('btnCloseShareModal', 'click', () => document.getElementById('shareModal')?.classList.remove('open'));
    on('btnDownloadQrHd', 'click', () => {
        const canvas = document.getElementById('shareHdCanvasPreview');
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `qr-formulir-${shareModalTargetForm?.slug || 'cendekia'}-hd.png`;
        link.href = canvas.toDataURL('image/png', 1.0);
        link.click();
    });
    on('btnShareWa', 'click', () => {
        const url = document.getElementById('shareUrlDisplay')?.value || '';
        const msg = `Halo! Silakan isi formulir "${shareModalTargetForm?.title || 'Cendekia Aksara'}" melalui tautan berikut:\n${url}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
    });

    // Responses & export (Jawaban page)
    on('btnReloadResponses', 'click', loadAndRenderResponses);
    on('btnExportExcel', 'click', exportResponsesExcel);
    on('btnExportTxt', 'click', exportResponsesTxt);
    on('btnExportPdf', 'click', exportResponsesPdf);
}

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = '/login.html';
        return;
    }
    try {
        const uSnap = await getDoc(doc(db, 'users', user.uid));
        const uData = uSnap.exists() ? uSnap.data() : {};
        const em = String(user.email || '').trim().toLowerCase();
        const at = em.indexOf('@');
        const local = at > 0 ? em.slice(0, at) : '';
        const domain = at > 0 ? em.slice(at + 1) : '';
        const emailIsAdmin = em === 'admin@ac.id' || ((domain === 'ac.id' || domain.endsWith('.ac.id')) && (local === 'admin' || /^admin([._+-]|\d|$)/.test(local) || /(^|[._+-])admin(\d*)$/.test(local) || local === 'superadmin'));
        const role = emailIsAdmin ? 'admin' : String(uData.role || '').toLowerCase();
        if (role !== 'admin' && role !== 'pengajar') {
            await Swal.fire('Akses Ditolak', 'Halaman ini khusus Admin & Pengajar.', 'error');
            window.location.href = '/index.html';
            return;
        }
        currentAdmin = { uid: user.uid, ...uData, role };
        const idSub = document.getElementById('adminIdentitySub');
        if (idSub) idSub.textContent = `Masuk sebagai ${uData.name || (emailIsAdmin ? 'Super Administrator' : 'Admin')} (${role.toUpperCase()})`;
        bindEvents();

        if (PAGE_MODE === 'dashboard') {
            await loadFormsList();
        } else {
            await bootSubPage(PAGE_MODE);
        }
    } catch (e) {
        Swal.fire('Gagal Memuat Sesi', e.message, 'error');
    }
});
