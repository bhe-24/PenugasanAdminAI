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
let quantitiesState = {};
let emailState = '';
let currentSectionIdx = 0;
let sectionHistory = [];
let paymentOrderState = null;
let paymentPollingTimer = null;
let paymentCountdownTimer = null;
let optionalProofBase64 = '';
let mandatoryProofBase64 = '';

const wilayahCache = {
    provinces: null,
    regencies: new Map(),
    districts: new Map()
};
const shippingRatesCache = new Map();
const shippingRatesState = {};
let draftRestoredFlag = false;
let draftSaveTimer = null;

const FORM_QR_LOCK_PREFIX = 'cendekia_form_pending_v1:';
const FORM_RESP_DRAFT_PREFIX = 'cendekia_form_resp_draft_v1:';
const SHIP_RATE_LOCAL_PREFIX = 'cendekia_ship_rates_v1:';
const WILAYAH_LOCAL_PREFIX = 'cendekia_wilayah_v1:';
const RESP_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const SHIP_RATE_LOCAL_TTL_MS = 24 * 60 * 60 * 1000;
const WILAYAH_LOCAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getRespDraftStorageKey(slug) {
    return FORM_RESP_DRAFT_PREFIX + String(slug || formDoc?.slug || '').trim().toLowerCase();
}

function sanitizeAnswersForDraft(rawAnswers) {
    const out = {};
    for (const [k, v] of Object.entries(rawAnswers || {})) {
        if (typeof v === 'string' && v.startsWith('data:image/') && v.length > 120000) {
            continue;
        }
        out[k] = v;
    }
    return out;
}

function saveRespondentDraftLocal() {
    const slug = formDoc?.slug;
    if (!slug) return;
    try {
        const ratesSnap = {};
        for (const [k, st] of Object.entries(shippingRatesState)) {
            if (st && Array.isArray(st.rates) && st.rates.length && !st.stale) {
                ratesSnap[k] = {
                    rateKey: st.rateKey || '',
                    origin: st.origin || '',
                    source: st.source || '',
                    weightKg: st.weightKg || 1,
                    weightGram: st.weightGram || 300,
                    rates: st.rates
                };
            }
        }
        localStorage.setItem(getRespDraftStorageKey(slug), JSON.stringify({
            answersState: sanitizeAnswersForDraft(answersState),
            quantitiesState,
            emailState,
            currentSectionIdx,
            sectionHistory,
            shippingRatesSnapshot: ratesSnap,
            updatedAtMs: Date.now()
        }));
    } catch (_) {}
}

function scheduleSaveRespondentDraft() {
    if (draftSaveTimer) clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => {
        draftSaveTimer = null;
        saveRespondentDraftLocal();
    }, 250);
}

function loadRespondentDraftLocal(slug) {
    if (!slug) return null;
    try {
        const raw = localStorage.getItem(getRespDraftStorageKey(slug));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        if (Date.now() - Number(parsed.updatedAtMs || 0) > RESP_DRAFT_TTL_MS) {
            localStorage.removeItem(getRespDraftStorageKey(slug));
            return null;
        }
        const hasAns = parsed.answersState && Object.keys(parsed.answersState).length > 0;
        const hasEmail = typeof parsed.emailState === 'string' && parsed.emailState.trim() !== '';
        if (!hasAns && !hasEmail) return null;
        return parsed;
    } catch (_) {
        return null;
    }
}

function clearRespondentDraftLocal(slug) {
    if (!slug) return;
    if (draftSaveTimer) {
        clearTimeout(draftSaveTimer);
        draftSaveTimer = null;
    }
    try { localStorage.removeItem(getRespDraftStorageKey(slug)); } catch (_) {}
    draftRestoredFlag = false;
}

function loadLocalShipRate(key) {
    if (!key) return null;
    if (shippingRatesCache.has(key)) return shippingRatesCache.get(key);
    try {
        const raw = localStorage.getItem(SHIP_RATE_LOCAL_PREFIX + key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.data || Date.now() > Number(parsed.expiresAtMs || 0)) {
            localStorage.removeItem(SHIP_RATE_LOCAL_PREFIX + key);
            return null;
        }
        shippingRatesCache.set(key, parsed.data);
        return parsed.data;
    } catch (_) {
        return null;
    }
}

function saveLocalShipRate(key, data) {
    if (!key || !data) return;
    shippingRatesCache.set(key, data);
    try {
        localStorage.setItem(SHIP_RATE_LOCAL_PREFIX + key, JSON.stringify({
            data,
            expiresAtMs: Date.now() + SHIP_RATE_LOCAL_TTL_MS
        }));
    } catch (_) {}
}

function loadLocalWilayah(level, code = '') {
    try {
        const raw = localStorage.getItem(`${WILAYAH_LOCAL_PREFIX}${level}:${code}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length || Date.now() > Number(parsed.expiresAtMs || 0)) {
            localStorage.removeItem(`${WILAYAH_LOCAL_PREFIX}${level}:${code}`);
            return null;
        }
        return parsed.items;
    } catch (_) {
        return null;
    }
}

function saveLocalWilayah(level, code, items) {
    if (!Array.isArray(items) || !items.length) return;
    try {
        localStorage.setItem(`${WILAYAH_LOCAL_PREFIX}${level}:${code}`, JSON.stringify({
            items,
            expiresAtMs: Date.now() + WILAYAH_LOCAL_TTL_MS
        }));
    } catch (_) {}
}

function getFormBrowserSessionId() {
    const key = 'cendekia_browser_sid';
    let sid = localStorage.getItem(key);
    if (!sid) {
        sid = 'sid-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem(key, sid);
    }
    return sid;
}

function getFormPendingStorageKey(slug) {
    return FORM_QR_LOCK_PREFIX + String(slug || formDoc?.slug || '').trim().toLowerCase();
}

function saveFormPendingState(inv) {
    if (!inv || !inv.orderId || inv.freeOrder) return;
    const slug = formDoc?.slug;
    if (!slug) return;
    try {
        localStorage.setItem(getFormPendingStorageKey(slug), JSON.stringify({
            inv,
            answersState,
            quantitiesState,
            emailState,
            currentSectionIdx,
            sectionHistory,
            savedAtMs: Date.now()
        }));
    } catch (_) {}
}

function loadFormPendingState(slug) {
    if (!slug) return null;
    try {
        const raw = localStorage.getItem(getFormPendingStorageKey(slug));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.inv || !parsed.inv.orderId) return null;
        return parsed;
    } catch (_) {
        return null;
    }
}

function clearFormPendingState(slug) {
    if (!slug) return;
    try { localStorage.removeItem(getFormPendingStorageKey(slug)); } catch (_) {}
}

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

function getTotalOrderedItemQty() {
    let total = 0;
    const sections = Array.isArray(formDoc?.sections) ? formDoc.sections : [];
    for (const sec of sections) {
        for (const item of (sec.items || [])) {
            if (!item.enablePricing || !['multiple_choice', 'checkboxes', 'dropdown'].includes(item.type)) continue;
            const opts = Array.isArray(item.options) ? item.options : [];
            const val = answersState[item.id];
            const selected = item.type === 'checkboxes'
                ? (Array.isArray(val) ? val : [])
                : (typeof val === 'string' && val ? [val] : []);
            for (const selText of selected) {
                const opt = opts.find(o => o.text === selText);
                const unitPrice = Math.max(0, Math.round(Number(opt?.price) || 0));
                if (unitPrice <= 0) continue;
                const qty = item.enableQty
                    ? Math.max(1, Math.min(99, parseInt(quantitiesState[item.id]?.[opt.text], 10) || 1))
                    : 1;
                total += qty;
            }
        }
    }
    return Math.max(1, total);
}

async function fetchWilayahClient(level, code = '') {
    if (level === 'provinces' && Array.isArray(wilayahCache.provinces) && wilayahCache.provinces.length) {
        return wilayahCache.provinces;
    }
    if (level === 'regencies' && wilayahCache.regencies.has(code)) {
        return wilayahCache.regencies.get(code);
    }
    if (level === 'districts' && wilayahCache.districts.has(code)) {
        return wilayahCache.districts.get(code);
    }

    const lsHit = loadLocalWilayah(level, code);
    if (lsHit) {
        if (level === 'provinces') wilayahCache.provinces = lsHit;
        if (level === 'regencies') wilayahCache.regencies.set(code, lsHit);
        if (level === 'districts') wilayahCache.districts.set(code, lsHit);
        return lsHit;
    }

    const res = await fetch('/api/central', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'shipping-wilayah', level, code })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok || !Array.isArray(data.items)) {
        throw new Error(data.error || 'Gagal memuat daftar wilayah.');
    }
    if (level === 'provinces') wilayahCache.provinces = data.items;
    if (level === 'regencies') wilayahCache.regencies.set(code, data.items);
    if (level === 'districts') wilayahCache.districts.set(code, data.items);
    saveLocalWilayah(level, code, data.items);
    return data.items;
}

function getItemWeightInfo(item) {
    const perItem = Math.max(50, Math.min(5000, Math.round(Number(item?.weightPerItemGram) || 300)));
    const totalQty = getTotalOrderedItemQty();
    const weightGram = totalQty * perItem;
    const weightKg = Math.max(1, Math.ceil(weightGram / 1000));
    return { perItem, totalQty, weightGram, weightKg };
}

function getShippingRateKey(item, ans) {
    const a = ans || {};
    const wInfo = getItemWeightInfo(item);
    return `${a.provinceCode || ''}|${a.regencyCode || ''}|${a.districtCode || ''}|${wInfo.weightKg}kg`;
}

function renderShippingCourierCards(item) {
    const wrap = document.getElementById(`shipCourierWrap_${item.id}`);
    const weightBadge = document.getElementById(`shipWeightBadge_${item.id}`);
    const checkBtn = document.querySelector(`[data-ship-check-btn="${item.id}"]`);
    const wInfo = getItemWeightInfo(item);
    if (weightBadge) {
        weightBadge.innerHTML = `<i class="fa-solid fa-weight-hanging"></i> ${wInfo.weightGram.toLocaleString('id-ID')} g (${wInfo.weightKg} kg)`;
    }

    const ans = (answersState[item.id] && typeof answersState[item.id] === 'object') ? answersState[item.id] : {};
    const st = shippingRatesState[item.id] || {};

    if (checkBtn) {
        checkBtn.disabled = Boolean(st.loading);
        checkBtn.innerHTML = st.loading
            ? '<i class="fa-solid fa-spinner fa-spin"></i> Menghitung Ongkir...'
            : '<i class="fa-solid fa-magnifying-glass-dollar"></i> Cek Ongkir (J&amp;T / JNE / POS)';
    }

    if (!wrap) return;

    if (!ans.provinceCode || !ans.regencyCode || !ans.districtCode) {
        wrap.innerHTML = '';
        return;
    }

    if (st.loading) {
        wrap.innerHTML = `
            <div class="fm-courier-placeholder">
                <i class="fa-solid fa-spinner fa-spin" style="color:#003366;"></i>
                Mengecek tarif pengiriman...
            </div>
        `;
        return;
    }

    if (st.error) {
        wrap.innerHTML = `
            <div class="fm-courier-placeholder" style="border-color:#fca5a5; color:#b91c1c; background:#fef2f2;">
                <i class="fa-solid fa-triangle-exclamation"></i> ${escHtml(st.error)}
            </div>
        `;
        return;
    }

    const rates = Array.isArray(st.rates) ? st.rates : [];
    if (st.stale) {
        wrap.innerHTML = `
            <div class="fm-courier-placeholder" style="border-color:#fcd34d; color:#92400e; background:#fffbeb;">
                <i class="fa-solid fa-scale-balanced"></i>
                Berat paket berubah menjadi <b>${wInfo.weightKg} kg</b>. Tekan tombol <b>Cek Ongkir</b> untuk memperbarui tarif.
            </div>
        `;
        return;
    }

    if (!rates.length) {
        wrap.innerHTML = '';
        return;
    }

    wrap.innerHTML = rates.map(r => {
        const isSel = ans.courier === r.courier;
        const badgeCls = r.courier === 'jnt'
            ? 'fm-courier-badge-jnt'
            : (r.courier === 'pos' ? 'fm-courier-badge-pos' : 'fm-courier-badge-jne');
        const shortTag = r.courier === 'jnt' ? 'J&T' : (r.courier === 'pos' ? 'POS' : 'JNE');
        return `
            <label class="fm-courier-card ${isSel ? 'is-selected' : ''}" data-ship-card="${item.id}" data-courier-val="${escHtml(r.courier)}">
                <input type="radio" name="ship_courier_${item.id}" data-ship-courier="${item.id}" value="${escHtml(r.courier)}" ${isSel ? 'checked' : ''} style="margin-top:3px; accent-color:var(--fm-theme);">
                <div class="fm-courier-card-body">
                    <div class="fm-courier-card-top">
                        <span class="fm-courier-brand">
                            <span class="fm-courier-pill ${badgeCls}">${shortTag}</span>
                            <strong>${escHtml(r.name)}</strong>
                            <span class="fm-courier-svc">${escHtml(r.service)}</span>
                        </span>
                        <strong class="fm-courier-price">${formatRp(r.cost)}</strong>
                    </div>
                    <div class="fm-courier-meta">
                        <span><i class="fa-regular fa-clock"></i> Estimasi ${escHtml(r.etd)}</span>
                        <span>&bull; ${r.weightKg} kg (${formatRp(r.ratePerKg)}/kg)</span>
                    </div>
                </div>
            </label>
        `;
    }).join('');
}

function applyCourierSelectionToAnswer(item, rate) {
    const cur = (answersState[item.id] && typeof answersState[item.id] === 'object') ? { ...answersState[item.id] } : {};
    if (!rate) {
        cur.courier = '';
        cur.courierName = '';
        cur.service = '';
        cur.etd = '';
        cur.shippingCost = 0;
    } else {
        cur.courier = rate.courier;
        cur.courierName = rate.name;
        cur.service = rate.service;
        cur.etd = rate.etd;
        cur.shippingCost = Math.max(0, Math.round(Number(rate.cost) || 0));
        cur.weightKg = rate.weightKg;
    }
    answersState[item.id] = cur;
}

async function fetchShippingRatesClient(item, notifyUiChange = null) {
    const ans = (answersState[item.id] && typeof answersState[item.id] === 'object') ? answersState[item.id] : {};
    if (!ans.provinceCode || !ans.regencyCode || !ans.districtCode) {
        shippingRatesState[item.id] = { loading: false, error: '', rates: [], stale: false };
        applyCourierSelectionToAnswer(item, null);
        renderShippingCourierCards(item);
        if (notifyUiChange) notifyUiChange();
        return;
    }

    if (shippingRatesState[item.id]?.loading) return;

    const wInfo = getItemWeightInfo(item);
    const cacheKey = getShippingRateKey(item, ans);
    const applyRatesPayload = (data) => {
        shippingRatesState[item.id] = {
            loading: false,
            error: '',
            stale: false,
            rateKey: cacheKey,
            origin: data.origin,
            source: data.source || '',
            weightKg: data.weightKg,
            weightGram: data.weightGram,
            rates: data.rates || []
        };
        const rates = data.rates || [];
        const curCourier = String(answersState[item.id]?.courier || '').toLowerCase();
        const chosen = rates.find(r => r.courier === curCourier) || rates[0] || null;
        if (chosen) {
            answersState[item.id] = {
                ...(answersState[item.id] || {}),
                weightGram: data.weightGram,
                weightKg: data.weightKg,
                originLabel: data.origin
            };
            applyCourierSelectionToAnswer(item, chosen);
        }
        renderShippingCourierCards(item);
        saveRespondentDraftLocal();
        if (notifyUiChange) notifyUiChange();
    };

    const cached = loadLocalShipRate(cacheKey);
    if (cached) {
        applyRatesPayload(cached);
        return;
    }

    shippingRatesState[item.id] = { loading: true, error: '', rates: [], stale: false };
    renderShippingCourierCards(item);

    try {
        const res = await fetch('/api/central', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'shipping-rates',
                provinceCode: ans.provinceCode,
                provinceName: ans.provinceName || '',
                regencyCode: ans.regencyCode,
                regencyName: ans.regencyName || '',
                districtName: ans.districtName || '',
                postalCode: ans.postalCode || '',
                weightGram: wInfo.weightGram,
                couriers: ['jnt', 'jne', 'pos']
            })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || 'Gagal menghitung ongkir.');
        saveLocalShipRate(cacheKey, data);
        if (answersState[item.id]?.districtCode === ans.districtCode) {
            applyRatesPayload(data);
        }
    } catch (err) {
        shippingRatesState[item.id] = { loading: false, error: err.message, rates: [], stale: false };
        renderShippingCourierCards(item);
        if (notifyUiChange) notifyUiChange();
    }
}

function computeClientOrderSummary() {
    const lineItems = [];
    let itemsTotal = 0;
    let shippingCost = 0;
    let shippingInfo = null;
    const sections = Array.isArray(formDoc?.sections) ? formDoc.sections : [];

    for (const sec of sections) {
        for (const item of (sec.items || [])) {
            if (!shippingInfo && item.type === 'shipping_address') {
                const ans = (answersState[item.id] && typeof answersState[item.id] === 'object') ? answersState[item.id] : null;
                if (ans && Number(ans.shippingCost) > 0) {
                    shippingCost = Math.max(0, Math.round(Number(ans.shippingCost) || 0));
                    shippingInfo = {
                        courier: ans.courier || '',
                        courierName: ans.courierName || '',
                        service: ans.service || '',
                        etd: ans.etd || '',
                        regencyName: ans.regencyName || '',
                        weightKg: Number(ans.weightKg) || getItemWeightInfo(item).weightKg,
                        cost: shippingCost
                    };
                }
            }
            if (!item.enablePricing || !['multiple_choice', 'checkboxes', 'dropdown'].includes(item.type)) continue;
            const opts = Array.isArray(item.options) ? item.options : [];
            const val = answersState[item.id];
            const selected = item.type === 'checkboxes'
                ? (Array.isArray(val) ? val : [])
                : (typeof val === 'string' && val ? [val] : []);

            for (const selText of selected) {
                const opt = opts.find(o => o.text === selText);
                const unitPrice = Math.max(0, Math.round(Number(opt?.price) || 0));
                if (unitPrice <= 0) continue;
                const qty = item.enableQty
                    ? Math.max(1, Math.min(99, parseInt(quantitiesState[item.id]?.[opt.text], 10) || 1))
                    : 1;
                const lineTotal = unitPrice * qty;
                itemsTotal += lineTotal;
                lineItems.push({
                    questionId: item.id,
                    questionTitle: item.title || '',
                    itemName: opt.text,
                    unitPrice,
                    qty,
                    lineTotal
                });
            }
        }
    }

    const isMandatoryMode = formDoc?.payment?.mode === 'mandatory';
    const fixedBaseAmount = isMandatoryMode ? Math.max(0, Math.round(Number(formDoc?.payment?.baseAmount) || 0)) : 0;
    const rawSubtotal = fixedBaseAmount + itemsTotal + shippingCost;
    const fMode = formDoc?.payment?.adminFeeMode || 'auto';
    const fVal = Number(formDoc?.payment?.adminFeeValue) || 0;
    const adminFee = rawSubtotal <= 0
        ? 0
        : (fMode === 'none' ? 0
        : (fMode === 'fixed' ? Math.max(0, Math.round(fVal))
        : (fMode === 'percent' ? Math.max(0, Math.round(rawSubtotal * (fVal / 100))) : Math.max(500, Math.round(rawSubtotal * 0.015)))));

    return {
        lineItems,
        itemsTotal,
        fixedBaseAmount,
        shippingCost,
        shippingInfo,
        adminFee,
        subtotal: rawSubtotal + adminFee,
        needsGateway: isMandatoryMode || itemsTotal > 0 || shippingCost > 0
    };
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
            <p style="margin:0; color:#475569; font-size:0.88rem; line-height:1.6;">${escHtml(msg)}</p>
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

    const orderSummary = computeClientOrderSummary();

    // Kotak QR Umum langsung muncul di akhir bila mode === 'qr_umum' (tanpa pembuat nominal otomatis KasKuy)
    let qrUmumHtml = '';
    if (isLastSec && formDoc.payment?.mode === 'qr_umum') {
        const fixedAmt = Number(formDoc.payment?.fixedAmount) || 0;
        const hideForGateway = orderSummary.itemsTotal > 0;
        qrUmumHtml = `
            <div id="viewerQrUmumSectionWrap" class="fm-paper-card ${hideForGateway ? 'fm-hidden' : ''}" style="border-top:5px solid #d97706;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                    <h3 style="margin:0; font-size:1rem;"><i class="fa-solid fa-qrcode" style="color:#d97706;"></i> ${escHtml(formDoc.payment.title || 'Scan QRIS Pembayaran')}</h3>
                    <span class="fm-badge fm-badge-paid"><i class="fa-solid fa-shield-halved"></i> QRIS Resmi</span>
                </div>
                ${fixedAmt > 0 ? `
                    <div style="background:#fffbeb; border:1.5px solid #fcd34d; color:#92400e; padding:10px 12px; border-radius:10px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:0.86rem;">
                        <span><strong>Informasi Pembayaran:</strong></span>
                        <strong style="font-size:1.05rem; color:#003366;">Sebesar ${formatRp(fixedAmt)}</strong>
                    </div>
                ` : ''}
                <p style="margin:0 0 12px; font-size:0.8rem; color:#64748b;">
                    Pindai QRIS di bawah langsung dengan mobile banking atau e-wallet Anda (BCA, Mandiri, BRI, BNI, GoPay, OVO, DANA, ShopeePay).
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
                        ${orderSummary.needsGateway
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

    const draftBannerHtml = draftRestoredFlag ? `
        <div class="fm-draft-banner" id="fmDraftRestoredBanner">
            <span><i class="fa-solid fa-floppy-disk"></i> Isian sebelumnya dipulihkan otomatis — Anda bisa langsung melanjutkan tanpa mengulang.</span>
            <button type="button" class="fm-btn fm-btn-ghost fm-btn-sm" id="btnDismissDraftBanner" style="color:#065f46; padding:4px 8px;">Tutup</button>
        </div>
    ` : '';

    root.innerHTML = `
        <div class="fm-paper-stack">
            ${progressHtml}
            ${draftBannerHtml}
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
            <div id="viewerOrderSummaryBox" class="${isLastSec && orderSummary.needsGateway ? '' : 'fm-hidden'}"></div>
            <div id="viewerPaymentGateRoot"></div>
            ${navBtnsHtml}
        </div>
    `;

    syncDynamicOrderUi();

    if (isLastSec && formDoc.payment?.mode === 'qr_umum') {
        initQrUmumSection();
    }

    bindViewerSectionEvents(sec, items);
}

function syncDynamicOrderUi() {
    const summary = computeClientOrderSummary();
    const sections = formDoc?.sections || [];
    const sec = sections[currentSectionIdx] || sections[0];
    const isLastSec = currentSectionIdx >= sections.length - 1 || sec?.afterSectionAction === 'submit';

    const qrUmumWrap = document.getElementById('viewerQrUmumSectionWrap');
    if (qrUmumWrap) {
        qrUmumWrap.classList.toggle('fm-hidden', summary.itemsTotal > 0);
    }

    const summaryBox = document.getElementById('viewerOrderSummaryBox');
    if (summaryBox) {
        if (isLastSec && summary.needsGateway) {
            summaryBox.className = 'fm-qris-invoice-box';
            const headerLabel = summary.lineItems.length > 0 && formDoc.payment?.mode !== 'mandatory'
                ? 'Rincian Pembelian & Pembayaran QRIS Gateway'
                : (formDoc.payment?.title || 'Pembayaran QRIS Gateway');
            summaryBox.innerHTML = `
                <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                    <strong style="color:#003366; font-size:0.95rem;"><i class="fa-solid fa-shield-halved" style="color:#d97706;"></i> ${escHtml(headerLabel)}</strong>
                    <span class="fm-badge fm-badge-paid">Otomatis QRIS Gateway</span>
                </div>
                <div style="font-size:0.8rem; color:#334155; display:flex; flex-direction:column; gap:4px;">
                    ${summary.fixedBaseAmount > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Biaya Dasar / Paket:</span><b>${formatRp(summary.fixedBaseAmount)}</b></div>` : ''}
                    ${summary.lineItems.map(li => `
                        <div style="display:flex; justify-content:space-between; gap:8px;">
                            <span>${escHtml(li.itemName)} <span style="color:#64748b;">(${li.qty}x @ ${formatRp(li.unitPrice)})</span></span>
                            <b>${formatRp(li.lineTotal)}</b>
                        </div>
                    `).join('')}
                    ${summary.shippingCost > 0 ? `
                        <div style="display:flex; justify-content:space-between; gap:8px; color:#0369a1;">
                            <span><i class="fa-solid fa-truck-fast"></i> Ongkir ${escHtml(summary.shippingInfo?.courierName || '')}${summary.shippingInfo?.service ? ' ' + escHtml(summary.shippingInfo.service) : ''}${summary.shippingInfo?.regencyName ? ` (${escHtml(summary.shippingInfo.regencyName)}, ${summary.shippingInfo.weightKg || 1} kg)` : ''}</span>
                            <b>+ ${formatRp(summary.shippingCost)}</b>
                        </div>
                    ` : ''}
                    ${summary.adminFee > 0 ? `<div style="display:flex; justify-content:space-between; color:#b45309;"><span>Biaya Admin:</span><b>+ ${formatRp(summary.adminFee)}</b></div>` : ''}
                    <div style="display:flex; justify-content:space-between; border-top:1px dashed #cbd5e1; margin-top:4px; padding-top:6px;">
                        <span>Subtotal (+ kode unik 3 digit saat QR muncul):</span><strong>${formatRp(summary.subtotal)}</strong>
                    </div>
                </div>
            `;
        } else {
            summaryBox.className = 'fm-hidden';
            summaryBox.innerHTML = '';
        }
    }

    const submitBtn = document.getElementById('btnViewerFinalSubmit');
    if (submitBtn && !submitBtn.disabled) {
        submitBtn.innerHTML = summary.needsGateway
            ? `<i class="fa-solid fa-qrcode"></i> Bayar QRIS &amp; Kirim Formulir`
            : `<i class="fa-solid fa-paper-plane"></i> Kirim Formulir`;
    }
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
                    <strong><i class="fa-solid fa-triangle-exclamation"></i> Gambar QRIS Belum Diunggah Admin</strong><br>
                    Silakan unggah QRIS di menu Admin → Upload QRIS Pembayaran agar tampil di kotak ini.
                </div>`;
        }
    }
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
        const hasAnyPrice = Boolean(item.enablePricing) && opts.some(o => Number(o.price) > 0);
        const normalizeOptBenefits = (opt) => {
            if (Array.isArray(opt?.benefits)) return opt.benefits.map(x => String(x || '').trim()).filter(Boolean);
            const raw = String(opt?.benefits || opt?.description || '').trim();
            if (!raw) return [];
            return raw.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
        };
        const hasRichCard = hasAnyPrice || Boolean(item.optionImageBase64) || opts.some(o => o.imageBase64 || normalizeOptBenefits(o).length > 0);

        inputHtml = `<div style="display:flex; flex-direction:column; gap:${hasRichCard ? '10px' : '8px'};">
            ${opts.map(opt => {
                const checked = isMulti ? selectedArr.includes(opt.text) : (val === opt.text);
                const optPrice = hasAnyPrice ? Math.max(0, Math.round(Number(opt.price) || 0)) : 0;
                const curQty = Math.max(1, Math.min(99, parseInt(quantitiesState[item.id]?.[opt.text], 10) || 1));

                if (!hasRichCard) {
                    return `
                        <label class="fm-choice-label">
                            <input type="${isMulti ? 'checkbox' : 'radio'}" name="q_${item.id}" data-q-choice="${item.id}" value="${escHtml(opt.text)}" ${checked ? 'checked' : ''}>
                            <span>${escHtml(opt.text)}</span>
                        </label>
                    `;
                }

                const optImg = opt.imageBase64 || item.optionImageBase64 || '';
                const benefits = normalizeOptBenefits(opt);
                const badgeTxt = String(opt.badge || '').trim();

                return `
                    <div class="fm-pkg-card ${checked ? 'is-selected' : ''}" data-pkg-card="${item.id}">
                        <label class="fm-pkg-main">
                            <input type="${isMulti ? 'checkbox' : 'radio'}" name="q_${item.id}" data-q-choice="${item.id}" value="${escHtml(opt.text)}" ${checked ? 'checked' : ''} style="margin-top:4px; accent-color:var(--fm-theme); flex-shrink:0;">
                            ${optImg ? `<img class="fm-pkg-thumb" src="${optImg}" alt="${escHtml(opt.text)}">` : ''}
                            <div class="fm-pkg-info">
                                <div class="fm-pkg-title-row">
                                    <span class="fm-pkg-title">${escHtml(opt.text)}</span>
                                    ${badgeTxt ? `<span class="fm-pkg-badge">${escHtml(badgeTxt)}</span>` : ''}
                                </div>
                                ${benefits.length ? `
                                    <ul class="fm-pkg-benefits">
                                        ${benefits.map(b => `<li><i class="fa-solid fa-check"></i> <span>${escHtml(b)}</span></li>`).join('')}
                                    </ul>
                                ` : ''}
                                <div class="fm-pkg-price">${optPrice > 0 ? formatRp(optPrice) : 'Gratis'}</div>
                            </div>
                        </label>
                        ${item.enableQty && optPrice > 0 ? `
                            <div class="fm-qty-bar ${checked ? '' : 'fm-hidden'}" data-qty-bar="${item.id}::${escHtml(opt.text)}" style="margin-top:10px; padding-top:10px; border-top:1px dashed #cbd5e1;">
                                <span>Jumlah:</span>
                                <div class="fm-qty-stepper">
                                    <button type="button" class="fm-qty-btn" data-qty-step="-1" data-q-qty-id="${item.id}" data-q-qty-opt="${escHtml(opt.text)}" aria-label="Kurangi">-</button>
                                    <input type="number" class="fm-qty-input" min="1" max="99" value="${curQty}" data-qty-input="${item.id}" data-q-qty-opt="${escHtml(opt.text)}">
                                    <button type="button" class="fm-qty-btn" data-qty-step="1" data-q-qty-id="${item.id}" data-q-qty-opt="${escHtml(opt.text)}" aria-label="Tambah">+</button>
                                </div>
                            </div>
                        ` : ''}
                    </div>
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
        const selOpt = opts.find(o => o.text === val);
        const selPrice = item.enablePricing ? Math.max(0, Math.round(Number(selOpt?.price) || 0)) : 0;
        const curQty = selOpt ? Math.max(1, Math.min(99, parseInt(quantitiesState[item.id]?.[selOpt.text], 10) || 1)) : 1;
        inputHtml = `
            <select class="fm-select" data-q-id="${item.id}">
                <option value="">-- Pilih Jawaban --</option>
                ${opts.map(o => {
                    const p = item.enablePricing ? Math.max(0, Math.round(Number(o.price) || 0)) : 0;
                    return `<option value="${escHtml(o.text)}" ${val === o.text ? 'selected' : ''}>${escHtml(o.text)}${p > 0 ? ` (${formatRp(p)})` : ''}</option>`;
                }).join('')}
            </select>
            ${item.enablePricing && item.enableQty ? `
                <div id="dropQtyBar_${item.id}" class="fm-qty-bar ${selPrice > 0 ? '' : 'fm-hidden'}" style="margin-top:8px;">
                    <span>Jumlah:</span>
                    <div class="fm-qty-stepper">
                        <button type="button" class="fm-qty-btn" data-qty-step="-1" data-q-qty-id="${item.id}" data-q-qty-opt="__dropdown__" aria-label="Kurangi">-</button>
                        <input type="number" class="fm-qty-input" min="1" max="99" value="${curQty}" data-qty-input="${item.id}" data-q-qty-opt="__dropdown__">
                        <button type="button" class="fm-qty-btn" data-qty-step="1" data-q-qty-id="${item.id}" data-q-qty-opt="__dropdown__" aria-label="Tambah">+</button>
                    </div>
                </div>
            ` : ''}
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
    } else if (item.type === 'shipping_address') {
        const cur = (typeof val === 'object' && val) ? val : {};
        const wInfo = getItemWeightInfo(item);
        const originLabel = item.originLabel || 'Kab. Temanggung, Jawa Tengah';
        inputHtml = `
            <div class="fm-shipping-box" data-ship-box="${item.id}">
                <div class="fm-shipping-origin-bar">
                    <span><i class="fa-solid fa-store" style="color:#003366;"></i> Dikirim dari: <strong>${escHtml(originLabel)}</strong></span>
                    <span class="fm-ship-weight-pill" id="shipWeightBadge_${item.id}"><i class="fa-solid fa-weight-hanging"></i> ${wInfo.weightGram.toLocaleString('id-ID')} g (${wInfo.weightKg} kg)</span>
                </div>

                <div class="fm-row-2" style="margin-bottom:10px;">
                    <div>
                        <label class="fm-field-label">Provinsi ${reqStar}</label>
                        <select class="fm-select" data-ship-prov="${item.id}">
                            <option value="">${cur.provinceName ? escHtml(cur.provinceName) : '-- Memuat Provinsi --'}</option>
                        </select>
                    </div>
                    <div>
                        <label class="fm-field-label">Kabupaten / Kota ${reqStar}</label>
                        <select class="fm-select" data-ship-reg="${item.id}" ${cur.provinceCode ? '' : 'disabled'}>
                            <option value="">${cur.regencyName ? escHtml(cur.regencyName) : '-- Pilih Provinsi Dahulu --'}</option>
                        </select>
                    </div>
                </div>

                <div class="fm-row-2" style="margin-bottom:10px;">
                    <div>
                        <label class="fm-field-label">Kecamatan ${reqStar}</label>
                        <select class="fm-select" data-ship-dist="${item.id}" ${cur.regencyCode ? '' : 'disabled'}>
                            <option value="">${cur.districtName ? escHtml(cur.districtName) : '-- Pilih Kab/Kota Dahulu --'}</option>
                        </select>
                    </div>
                    <div>
                        <label class="fm-field-label">Kode Pos (Opsional)</label>
                        <input type="text" inputmode="numeric" maxlength="5" class="fm-input" data-ship-postal="${item.id}" value="${escHtml(cur.postalCode || '')}" placeholder="Contoh: 56252">
                    </div>
                </div>

                <div style="margin-bottom:12px;">
                    <label class="fm-field-label">Detail Alamat (Jalan, No. Rumah, RT/RW, Dusun/Kelurahan, Patokan) ${reqStar}</label>
                    <textarea class="fm-textarea" rows="2" data-ship-detail="${item.id}" placeholder="Contoh: Dusun Delok RT 002 RW 004, Kedu (depan masjid)">${escHtml(cur.detailAddress || '')}</textarea>
                </div>

                <div>
                    <div class="fm-ship-action-bar" style="padding:0; border:none; background:transparent;">
                        <button type="button" class="fm-btn fm-btn-primary" data-ship-check-btn="${item.id}" style="width:100%;">
                            <i class="fa-solid fa-magnifying-glass-dollar"></i> Cek Ongkir (J&amp;T / JNE / POS)
                        </button>
                    </div>
                    <div id="shipCourierWrap_${item.id}" class="fm-courier-grid"></div>
                </div>
            </div>
        `;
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
            } else if (item.type === 'shipping_address') {
                const s = (val && typeof val === 'object') ? val : {};
                if (!s.provinceCode) return `Pilih Provinsi pada "${item.title}".`;
                if (!s.regencyCode) return `Pilih Kabupaten/Kota pada "${item.title}".`;
                if (!s.districtCode) return `Pilih Kecamatan pada "${item.title}".`;
                if (!String(s.detailAddress || '').trim()) return `Lengkapi Detail Alamat (jalan/RT/RW/patokan) pada "${item.title}".`;
                if (!s.courier || !(Number(s.shippingCost) > 0)) return `Klik tombol "Cek Ongkir (J&T / JNE / POS)" lalu pilih kurir pengiriman pada "${item.title}".`;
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

    root.querySelector('#btnDismissDraftBanner')?.addEventListener('click', () => {
        draftRestoredFlag = false;
        document.getElementById('fmDraftRestoredBanner')?.remove();
    });
    root.querySelector('#viewerEmailInput')?.addEventListener('input', (e) => {
        emailState = e.target.value;
        scheduleSaveRespondentDraft();
    });
    root.querySelector('#viewerOptionalProofFile')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        optionalProofBase64 = await compressFileToBase64(f, 800, 180000);
        renderCurrentFormSection();
    });

    const invalidateUnpaidOrder = () => {
        if (paymentOrderState && !paymentOrderState.paid) {
            if (Number(paymentOrderState.expiresAtMs || 0) > Date.now()) {
                // Jangan hapus atau ubah invoice QRIS selama masa kunci 15 menit masih berlaku
                syncDynamicOrderUi();
                return;
            }
            paymentOrderState = null;
            clearFormPendingState(formDoc?.slug);
            if (paymentPollingTimer) clearInterval(paymentPollingTimer);
            if (paymentCountdownTimer) clearInterval(paymentCountdownTimer);
            const gRoot = document.getElementById('viewerPaymentGateRoot');
            if (gRoot) gRoot.innerHTML = '';
            const submitBtn = document.getElementById('btnViewerFinalSubmit');
            if (submitBtn) submitBtn.classList.remove('fm-hidden');
        }
        syncDynamicOrderUi();
    };

    const syncItemQtyBars = (qId) => {
        const item = items.find(x => x.id === qId);
        if (!item) return;
        const val = answersState[qId];
        if (item.type === 'dropdown') {
            const bar = root.querySelector(`#dropQtyBar_${qId}`);
            if (bar) {
                const selOpt = (item.options || []).find(o => o.text === val);
                const hasPrice = Boolean(item.enablePricing) && Number(selOpt?.price) > 0;
                bar.classList.toggle('fm-hidden', !hasPrice);
                const inp = bar.querySelector('input[data-qty-input]');
                if (inp && selOpt) {
                    inp.value = Math.max(1, Math.min(99, parseInt(quantitiesState[qId]?.[selOpt.text], 10) || 1));
                }
            }
            return;
        }
        root.querySelectorAll(`[data-qty-bar^="${qId}::"]`).forEach(bar => {
            const optText = bar.dataset.qtyBar.slice(qId.length + 2);
            const isSel = item.type === 'checkboxes'
                ? (Array.isArray(val) && val.includes(optText))
                : (val === optText);
            bar.classList.toggle('fm-hidden', !isSel);
        });
    };

    const syncShippingWeightChanges = () => {
        const shipItems = items.filter(x => x.type === 'shipping_address');
        if (!shipItems.length) return;
        for (const sItem of shipItems) {
            const ans = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? answersState[sItem.id] : {};
            const st = shippingRatesState[sItem.id] || {};
            const expectedKey = getShippingRateKey(sItem, ans);

            if (Array.isArray(st.rates) && st.rates.length && st.rateKey === expectedKey) {
                // Berat (kg) masih sama -> JANGAN tembak API lagi!
                renderShippingCourierCards(sItem);
                continue;
            }
            const cached = (ans.provinceCode && ans.regencyCode && ans.districtCode)
                ? loadLocalShipRate(expectedKey)
                : null;
            if (cached) {
                shippingRatesState[sItem.id] = {
                    loading: false,
                    error: '',
                    stale: false,
                    rateKey: expectedKey,
                    origin: cached.origin,
                    source: cached.source || '',
                    weightKg: cached.weightKg,
                    weightGram: cached.weightGram,
                    rates: cached.rates || []
                };
                const curCourier = String(ans.courier || '').toLowerCase();
                const chosen = (cached.rates || []).find(r => r.courier === curCourier) || cached.rates?.[0] || null;
                if (chosen) applyCourierSelectionToAnswer(sItem, chosen);
                renderShippingCourierCards(sItem);
                continue;
            }
            if (Array.isArray(st.rates) && st.rates.length && st.rateKey && st.rateKey !== expectedKey) {
                shippingRatesState[sItem.id] = { ...st, stale: true, rates: [] };
                applyCourierSelectionToAnswer(sItem, null);
            }
            renderShippingCourierCards(sItem);
        }
    };

    const fillSelectOptions = (selEl, list, selectedCode, placeholder) => {
        if (!selEl) return;
        selEl.innerHTML = `<option value="">${escHtml(placeholder)}</option>` +
            list.map(x => `<option value="${escHtml(x.code)}" data-name="${escHtml(x.name)}" ${String(x.code) === String(selectedCode) ? 'selected' : ''}>${escHtml(x.name)}</option>`).join('');
    };

    const hydrateShippingItem = async (sItem) => {
        const provSel = root.querySelector(`[data-ship-prov="${sItem.id}"]`);
        const regSel = root.querySelector(`[data-ship-reg="${sItem.id}"]`);
        const distSel = root.querySelector(`[data-ship-dist="${sItem.id}"]`);
        const cur = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? { ...answersState[sItem.id] } : {};

        // Cek cache lokal jika sudah pernah dicek sebelumnya (0 API hit!)
        if (cur.provinceCode && cur.regencyCode && cur.districtCode) {
            const expectedKey = getShippingRateKey(sItem, cur);
            const st = shippingRatesState[sItem.id];
            if (!st || !Array.isArray(st.rates) || !st.rates.length || st.rateKey !== expectedKey) {
                const cached = loadLocalShipRate(expectedKey);
                if (cached) {
                    shippingRatesState[sItem.id] = {
                        loading: false,
                        error: '',
                        stale: false,
                        rateKey: expectedKey,
                        origin: cached.origin,
                        source: cached.source || '',
                        weightKg: cached.weightKg,
                        weightGram: cached.weightGram,
                        rates: cached.rates || []
                    };
                    const chosen = (cached.rates || []).find(r => r.courier === String(cur.courier || '').toLowerCase()) || cached.rates?.[0] || null;
                    if (chosen) applyCourierSelectionToAnswer(sItem, chosen);
                }
            }
        }
        renderShippingCourierCards(sItem);
        syncDynamicOrderUi();

        if (provSel) {
            try {
                const provs = await fetchWilayahClient('provinces');
                fillSelectOptions(provSel, provs, cur.provinceCode || '', '-- Pilih Provinsi --');
                provSel.disabled = false;
            } catch (err) {
                provSel.innerHTML = `<option value="">Gagal memuat provinsi</option>`;
            }
        }

        if (cur.provinceCode && regSel) {
            regSel.disabled = true;
            regSel.innerHTML = `<option value="">Memuat Kab/Kota...</option>`;
            try {
                const regs = await fetchWilayahClient('regencies', cur.provinceCode);
                fillSelectOptions(regSel, regs, cur.regencyCode || '', '-- Pilih Kabupaten / Kota --');
                regSel.disabled = false;
            } catch (_) {
                regSel.innerHTML = `<option value="">Gagal memuat Kab/Kota</option>`;
                regSel.disabled = false;
            }
        }

        if (cur.regencyCode && distSel) {
            distSel.disabled = true;
            distSel.innerHTML = `<option value="">Memuat Kecamatan...</option>`;
            try {
                const dists = await fetchWilayahClient('districts', cur.regencyCode);
                fillSelectOptions(distSel, dists, cur.districtCode || '', '-- Pilih Kecamatan --');
                distSel.disabled = false;
            } catch (_) {
                distSel.innerHTML = `<option value="">Gagal memuat Kecamatan</option>`;
                distSel.disabled = false;
            }
        }
    };

    items.filter(x => x.type === 'shipping_address').forEach(sItem => {
        const provSel = root.querySelector(`[data-ship-prov="${sItem.id}"]`);
        const regSel = root.querySelector(`[data-ship-reg="${sItem.id}"]`);
        const distSel = root.querySelector(`[data-ship-dist="${sItem.id}"]`);
        const postalInp = root.querySelector(`[data-ship-postal="${sItem.id}"]`);
        const detailInp = root.querySelector(`[data-ship-detail="${sItem.id}"]`);
        const checkBtn = root.querySelector(`[data-ship-check-btn="${sItem.id}"]`);
        const courierWrap = document.getElementById(`shipCourierWrap_${sItem.id}`);

        provSel?.addEventListener('change', async () => {
            const pCode = provSel.value;
            const pName = provSel.options[provSel.selectedIndex]?.dataset?.name || '';
            const prev = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? answersState[sItem.id] : {};
            answersState[sItem.id] = {
                ...prev,
                provinceCode: pCode,
                provinceName: pName,
                regencyCode: '',
                regencyName: '',
                districtCode: '',
                districtName: '',
                courier: '',
                courierName: '',
                service: '',
                etd: '',
                shippingCost: 0
            };
            if (distSel) {
                distSel.innerHTML = `<option value="">-- Pilih Kab/Kota Dahulu --</option>`;
                distSel.disabled = true;
            }
            shippingRatesState[sItem.id] = { loading: false, error: '', rates: [], stale: false };
            renderShippingCourierCards(sItem);
            saveRespondentDraftLocal();
            invalidateUnpaidOrder();

            if (!pCode || !regSel) {
                if (regSel) {
                    regSel.innerHTML = `<option value="">-- Pilih Provinsi Dahulu --</option>`;
                    regSel.disabled = true;
                }
                return;
            }

            regSel.disabled = true;
            regSel.innerHTML = `<option value="">Memuat Kab/Kota...</option>`;
            try {
                const regs = await fetchWilayahClient('regencies', pCode);
                fillSelectOptions(regSel, regs, '', '-- Pilih Kabupaten / Kota --');
                regSel.disabled = false;
            } catch (err) {
                regSel.innerHTML = `<option value="">Gagal memuat Kab/Kota</option>`;
                regSel.disabled = false;
            }
        });

        regSel?.addEventListener('change', () => {
            const rCode = regSel.value;
            const rName = regSel.options[regSel.selectedIndex]?.dataset?.name || '';
            const prev = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? answersState[sItem.id] : {};
            answersState[sItem.id] = {
                ...prev,
                regencyCode: rCode,
                regencyName: rName,
                districtCode: '',
                districtName: '',
                courier: '',
                courierName: '',
                service: '',
                etd: '',
                shippingCost: 0
            };
            shippingRatesState[sItem.id] = { loading: false, error: '', rates: [], stale: false };
            renderShippingCourierCards(sItem);
            saveRespondentDraftLocal();
            invalidateUnpaidOrder();

            if (rCode) {
                if (distSel) {
                    distSel.disabled = true;
                    distSel.innerHTML = `<option value="">Memuat Kecamatan...</option>`;
                }
                fetchWilayahClient('districts', rCode)
                    .then(dists => {
                        if (answersState[sItem.id]?.regencyCode !== rCode) return;
                        fillSelectOptions(distSel, dists, '', '-- Pilih Kecamatan --');
                        if (distSel) distSel.disabled = false;
                    })
                    .catch(() => {
                        if (distSel) {
                            distSel.innerHTML = `<option value="">Gagal memuat Kecamatan</option>`;
                            distSel.disabled = false;
                        }
                    });
            } else if (distSel) {
                distSel.innerHTML = `<option value="">-- Pilih Kab/Kota Dahulu --</option>`;
                distSel.disabled = true;
            }
        });

        distSel?.addEventListener('change', () => {
            const dCode = distSel.value;
            const dName = distSel.options[distSel.selectedIndex]?.dataset?.name || '';
            const prev = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? answersState[sItem.id] : {};
            answersState[sItem.id] = {
                ...prev,
                districtCode: dCode,
                districtName: dName,
                courier: '',
                courierName: '',
                service: '',
                etd: '',
                shippingCost: 0
            };
            // Hanya cek cache lokal browser (0 API hit!) — user klik "Cek Ongkir" bila belum ada
            const expectedKey = getShippingRateKey(sItem, answersState[sItem.id]);
            const cached = (prev.provinceCode && prev.regencyCode && dCode) ? loadLocalShipRate(expectedKey) : null;
            if (cached) {
                shippingRatesState[sItem.id] = {
                    loading: false,
                    error: '',
                    stale: false,
                    rateKey: expectedKey,
                    origin: cached.origin,
                    source: cached.source || '',
                    weightKg: cached.weightKg,
                    weightGram: cached.weightGram,
                    rates: cached.rates || []
                };
                const chosen = cached.rates?.[0] || null;
                if (chosen) applyCourierSelectionToAnswer(sItem, chosen);
            } else {
                shippingRatesState[sItem.id] = { loading: false, error: '', rates: [], stale: false };
            }
            renderShippingCourierCards(sItem);
            saveRespondentDraftLocal();
            invalidateUnpaidOrder();
        });

        checkBtn?.addEventListener('click', async () => {
            const cur = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? answersState[sItem.id] : {};
            if (!cur.provinceCode || !cur.regencyCode || !cur.districtCode) {
                return Swal.fire('Alamat Belum Lengkap', 'Silakan pilih Provinsi, Kabupaten/Kota, dan Kecamatan terlebih dahulu sebelum cek ongkir.', 'info');
            }
            const pricedReq = items.find(x => x.enablePricing && x.required && ['multiple_choice', 'checkboxes', 'dropdown'].includes(x.type));
            if (pricedReq) {
                const pv = answersState[pricedReq.id];
                const hasPick = Array.isArray(pv) ? pv.length > 0 : Boolean(pv && String(pv).trim());
                if (!hasPick) {
                    return Swal.fire('Pilih Paket Buku', 'Silakan pilih paket buku & jumlah pesanan terlebih dahulu agar berat dan ongkir dihitung akurat.', 'info');
                }
            }
            await fetchShippingRatesClient(sItem, invalidateUnpaidOrder);
        });

        postalInp?.addEventListener('input', () => {
            const clean = postalInp.value.replace(/[^0-9]/g, '').slice(0, 5);
            if (postalInp.value !== clean) postalInp.value = clean;
            const prev = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? answersState[sItem.id] : {};
            answersState[sItem.id] = { ...prev, postalCode: clean };
            scheduleSaveRespondentDraft();
        });

        detailInp?.addEventListener('input', () => {
            const prev = (answersState[sItem.id] && typeof answersState[sItem.id] === 'object') ? answersState[sItem.id] : {};
            answersState[sItem.id] = { ...prev, detailAddress: detailInp.value };
            scheduleSaveRespondentDraft();
        });

        courierWrap?.addEventListener('change', (e) => {
            const radio = e.target;
            if (!radio || radio.dataset.shipCourier !== sItem.id) return;
            const chosenCourier = radio.value;
            const rates = shippingRatesState[sItem.id]?.rates || [];
            const rate = rates.find(r => r.courier === chosenCourier);
            if (!rate) return;
            applyCourierSelectionToAnswer(sItem, rate);
            courierWrap.querySelectorAll('.fm-courier-card').forEach(card => {
                card.classList.toggle('is-selected', card.dataset.courierVal === chosenCourier);
            });
            saveRespondentDraftLocal();
            invalidateUnpaidOrder();
        });

        hydrateShippingItem(sItem);
    });

    root.querySelectorAll('[data-q-id]').forEach(el => {
        el.addEventListener('input', () => {
            answersState[el.dataset.qId] = el.value;
            syncItemQtyBars(el.dataset.qId);
            scheduleSaveRespondentDraft();
            invalidateUnpaidOrder();
        });
        el.addEventListener('change', () => {
            answersState[el.dataset.qId] = el.value;
            syncItemQtyBars(el.dataset.qId);
            syncShippingWeightChanges();
            saveRespondentDraftLocal();
            invalidateUnpaidOrder();
        });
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
            root.querySelectorAll(`[data-pkg-card="${qId}"]`).forEach(card => {
                const inp = card.querySelector('[data-q-choice]');
                card.classList.toggle('is-selected', Boolean(inp?.checked));
            });
            syncItemQtyBars(qId);
            syncShippingWeightChanges();
            saveRespondentDraftLocal();
            invalidateUnpaidOrder();
        });
    });

    const updateQtyValue = (qId, rawOpt, nextQty) => {
        const cleanQty = Math.max(1, Math.min(99, parseInt(nextQty, 10) || 1));
        const optKey = rawOpt === '__dropdown__' ? String(answersState[qId] || '') : rawOpt;
        if (!optKey) return;
        quantitiesState[qId] = quantitiesState[qId] || {};
        quantitiesState[qId][optKey] = cleanQty;
        const inpSelector = rawOpt === '__dropdown__'
            ? `#dropQtyBar_${qId} input[data-qty-input]`
            : `[data-qty-bar="${qId}::${CSS.escape(optKey)}"] input[data-qty-input]`;
        const inpEl = root.querySelector(inpSelector);
        if (inpEl) inpEl.value = cleanQty;
        syncShippingWeightChanges();
        saveRespondentDraftLocal();
        invalidateUnpaidOrder();
    };

    root.querySelectorAll('[data-qty-step]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const qId = btn.dataset.qQtyId;
            const rawOpt = btn.dataset.qQtyOpt;
            const delta = parseInt(btn.dataset.qtyStep, 10) || 0;
            const optKey = rawOpt === '__dropdown__' ? String(answersState[qId] || '') : rawOpt;
            const cur = Math.max(1, parseInt(quantitiesState[qId]?.[optKey], 10) || 1);
            updateQtyValue(qId, rawOpt, cur + delta);
        });
    });

    root.querySelectorAll('[data-qty-input]').forEach(inp => {
        inp.addEventListener('input', () => updateQtyValue(inp.dataset.qtyInput, inp.dataset.qQtyOpt, inp.value));
        inp.addEventListener('change', () => updateQtyValue(inp.dataset.qtyInput, inp.dataset.qQtyOpt, inp.value));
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
            scheduleSaveRespondentDraft();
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
            saveRespondentDraftLocal();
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
            saveRespondentDraftLocal();
            renderCurrentFormSection();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    });

    root.querySelector('#btnViewerReset')?.addEventListener('click', async () => {
        if (paymentOrderState && !paymentOrderState.paid && Number(paymentOrderState.expiresAtMs || 0) > Date.now()) {
            const remMin = Math.max(1, Math.ceil((Number(paymentOrderState.expiresAtMs) - Date.now()) / 60000));
            return Swal.fire('Tagihan QRIS Aktif Dikunci', `Anda masih memiliki tagihan QRIS aktif (Rp ${Number(paymentOrderState.totalAmount || 0).toLocaleString('id-ID')}). Selesaikan pembayaran atau tunggu ~${remMin} menit hingga masa berlaku 15 menit berakhir.`, 'info');
        }
        const c = await Swal.fire({ title: 'Kosongkan seluruh jawaban?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, Kosongkan', cancelButtonText: 'Batal' });
        if (!c.isConfirmed) return;
        answersState = {};
        quantitiesState = {};
        paymentOrderState = null;
        Object.keys(shippingRatesState).forEach(k => delete shippingRatesState[k]);
        clearFormPendingState(formDoc?.slug);
        clearRespondentDraftLocal(formDoc?.slug);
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
        saveRespondentDraftLocal();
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
    const orderSummary = computeClientOrderSummary();
    if (orderSummary.needsGateway && (!paymentOrderState || !paymentOrderState.paid)) {
        await openMandatoryPaymentPanel(orderSummary);
        return;
    }
    await submitFinalFormToServer(paymentOrderState?.orderId || '');
}

async function openMandatoryPaymentPanel(orderSummary, restoredInv = null) {
    const gateRoot = document.getElementById('viewerPaymentGateRoot');
    const submitBtn = document.getElementById('btnViewerFinalSubmit');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyiapkan Tagihan QRIS...';
    }

    try {
        const summary = orderSummary || computeClientOrderSummary();
        const firstTextAns = Object.values(answersState).find(v => typeof v === 'string' && v.trim() && !v.startsWith('data:'));

        let inv = null;
        const savedPending = loadFormPendingState(formDoc?.slug);
        const candidateInv = restoredInv
            || (paymentOrderState && !paymentOrderState.paid ? paymentOrderState : null)
            || (savedPending?.inv || null);

        if (candidateInv && candidateInv.orderId) {
            // Selalu cek ke gateway lebih dulu apakah invoice tersebut sudah lunas / kadaluarsa
            try {
                const preChk = await fetch('/api/qris?action=check-form', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ orderId: candidateInv.orderId, gatewayId: candidateInv.gatewayId || '' })
                });
                const preData = await preChk.json().catch(() => ({}));
                const preSt = String(preData.status || '').toUpperCase();
                if (preData.paid || preSt === 'PAID') {
                    paymentOrderState = { ...candidateInv, paid: true };
                    await submitFinalFormToServer(candidateInv.orderId);
                    return;
                }
                if (preSt === 'EXPIRED' || preSt === 'CANCELLED' || preSt === 'FAILED') {
                    clearFormPendingState(formDoc?.slug);
                } else if (Number(candidateInv.expiresAtMs || 0) > Date.now() || restoredInv) {
                    inv = { ...candidateInv, resumed: true };
                }
            } catch (_) {
                if (Number(candidateInv.expiresAtMs || 0) > Date.now() || restoredInv) {
                    inv = { ...candidateInv, resumed: true };
                }
            }
        }

        if (!inv) {
            const res = await fetch('/api/qris?action=create-form', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    slug: formDoc.slug,
                    orderId: candidateInv?.orderId || '',
                    clientSessionId: getFormBrowserSessionId(),
                    formTitle: formDoc.title,
                    baseAmount: formDoc.payment?.mode === 'mandatory' ? (formDoc.payment.baseAmount || 0) : 0,
                    adminFeeMode: formDoc.payment?.adminFeeMode || 'auto',
                    adminFeeValue: formDoc.payment?.adminFeeValue || 0,
                    answers: answersState,
                    quantities: quantitiesState,
                    responderName: firstTextAns || emailState || 'Responden',
                    responderEmail: emailState || ''
                })
            });
            inv = await res.json();
            if (!inv.ok || !res.ok) throw new Error(inv.error || 'Gagal membuat invoice QRIS.');
            if (inv.freeOrder) {
                clearFormPendingState(formDoc?.slug);
                await submitFinalFormToServer('');
                return;
            }
            if (inv.paid === true) {
                paymentOrderState = { ...inv, paid: true };
                await submitFinalFormToServer(inv.orderId);
                return;
            }
        }

        paymentOrderState = { ...inv, paid: false };
        saveFormPendingState(paymentOrderState);
        if (submitBtn) submitBtn.classList.add('fm-hidden');

        const deadlineMs = Number(inv.expiresAtMs || (Date.now() + 15 * 60 * 1000));
        const initLeft = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
        const initTimeStr = initLeft > 0
            ? `${String(Math.floor(initLeft / 60)).padStart(2, '0')}:${String(initLeft % 60).padStart(2, '0')}`
            : 'Kadaluarsa';

        const lineItems = Array.isArray(inv.lineItems) ? inv.lineItems : summary.lineItems;
        gateRoot.innerHTML = `
            <div class="fm-paper-card fm-qris-invoice-box" style="margin-top:4px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
                    <div>
                        <strong style="font-size:1rem; color:#003366;">Selesaikan Pembayaran QRIS Gateway</strong>
                        <div style="font-size:0.72rem; color:#64748b; font-family:monospace;">Invoice: ${escHtml(inv.orderId)}</div>
                    </div>
                    <span class="fm-badge fm-badge-inactive" id="payCountdownBadge"><i class="fa-regular fa-clock"></i> ${initTimeStr}</span>
                </div>

                <div style="background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; border-radius:10px; padding:8px 10px; font-size:0.74rem; line-height:1.4; margin-bottom:12px;">
                    <i class="fa-solid fa-lock"></i> Nominal, kode unik, &amp; kode QR ini <b>dikunci 15 menit</b> (tidak akan berubah saat halaman di-refresh). Kode QR baru hanya bisa dibuat setelah pembayaran selesai atau waktu 15 menit habis.
                </div>

                <div style="background:#ffffff; border-radius:12px; padding:12px; border:1px solid #e2e8f0; font-size:0.82rem; margin-bottom:14px;">
                    ${Number(inv.baseAmount) > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Harga Dasar Formulir:</span><strong>${formatRp(inv.baseAmount)}</strong></div>` : ''}
                    ${lineItems.map(li => `<div style="display:flex; justify-content:space-between; gap:8px;"><span>${escHtml(li.itemName)} (${li.qty}x @ ${formatRp(li.unitPrice)}):</span><strong>${formatRp(li.lineTotal)}</strong></div>`).join('')}
                    ${Number(inv.shippingCost) > 0 ? `<div style="display:flex; justify-content:space-between; gap:8px; color:#0369a1;"><span><i class="fa-solid fa-truck-fast"></i> Ongkir ${escHtml(inv.shipping?.courierName || '')}${inv.shipping?.service ? ' ' + escHtml(inv.shipping.service) : ''}${inv.shipping?.weightKg ? ` (${inv.shipping.weightKg} kg)` : ''}:</span><strong>+ ${formatRp(inv.shippingCost)}</strong></div>` : ''}
                    ${Number(inv.adminFee) > 0 ? `<div style="display:flex; justify-content:space-between; color:#b45309;"><span>Biaya Admin Sistem:</span><strong>+ ${formatRp(inv.adminFee)}</strong></div>` : ''}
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
                    <button type="button" id="btnRetryExpiredFormQr" class="fm-btn ${initLeft <= 0 ? 'fm-btn-primary' : 'fm-btn-outline'}" ${initLeft > 0 ? 'disabled style="opacity:0.65; cursor:not-allowed;"' : ''}>
                        <i class="fa-solid fa-${initLeft <= 0 ? 'rotate' : 'lock'}"></i> ${initLeft <= 0 ? 'Waktu Habis • Buat Kode QR Baru' : 'Buat QR Baru Terkunci (15 Menit)'}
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

        document.getElementById('btnRetryExpiredFormQr')?.addEventListener('click', async () => {
            if (Date.now() < deadlineMs) {
                const remMin = Math.max(1, Math.ceil((deadlineMs - Date.now()) / 60000));
                return Swal.fire('QR Masih Terkunci', `Tagihan ini dikunci 15 menit (~${remMin} menit tersisa). Gunakan QR di atas untuk membayar.`, 'info');
            }
            clearFormPendingState(formDoc?.slug);
            paymentOrderState = null;
            if (paymentPollingTimer) clearInterval(paymentPollingTimer);
            if (paymentCountdownTimer) clearInterval(paymentCountdownTimer);
            await openMandatoryPaymentPanel(computeClientOrderSummary(), null);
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
                    Swal.fire('Menunggu Callback', `Status transaksi saat ini: ${cData.status || 'PENDING'}. Jika sudah transfer, pastikan nominal tepat ${formatRp(inv.totalAmount)}.`, 'info');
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
        if (initLeft > 0) {
            paymentPollingTimer = setInterval(() => verifyNow(true), 8000);
        }

        if (paymentCountdownTimer) clearInterval(paymentCountdownTimer);
        const updateFormCountdown = () => {
            const left = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
            const b = document.getElementById('payCountdownBadge');
            const retryBtn = document.getElementById('btnRetryExpiredFormQr');
            if (b) {
                if (left > 0) {
                    const m = Math.floor(left / 60);
                    const s = left % 60;
                    b.innerHTML = `<i class="fa-regular fa-clock"></i> ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
                } else {
                    b.innerHTML = `<i class="fa-regular fa-clock"></i> Kadaluarsa`;
                }
            }
            if (retryBtn) {
                if (left <= 0) {
                    retryBtn.disabled = false;
                    retryBtn.style.opacity = '1';
                    retryBtn.style.cursor = 'pointer';
                    retryBtn.className = 'fm-btn fm-btn-primary';
                    retryBtn.innerHTML = '<i class="fa-solid fa-rotate"></i> Waktu Habis • Buat Kode QR Baru';
                } else {
                    const remMin = Math.max(1, Math.ceil(left / 60));
                    retryBtn.disabled = true;
                    retryBtn.style.opacity = '0.65';
                    retryBtn.style.cursor = 'not-allowed';
                    retryBtn.innerHTML = `<i class="fa-solid fa-lock"></i> QR Baru Terkunci (${remMin} mnt)`;
                }
            }
            if (left <= 0) clearInterval(paymentCountdownTimer);
        };
        updateFormCountdown();
        paymentCountdownTimer = setInterval(updateFormCountdown, 1000);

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
                quantities: quantitiesState,
                responderEmail: emailState,
                deviceKey: getDeviceKey(),
                paymentOrderId,
                proofImage: optionalProofBase64 || mandatoryProofBase64 || ''
            })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Gagal mengirim formulir.');

        clearFormPendingState(formDoc?.slug);
        clearRespondentDraftLocal(formDoc?.slug);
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

    const receiptItemsHtml = (pay && ((Array.isArray(pay.lineItems) && pay.lineItems.length) || Number(pay.shippingCost) > 0))
        ? `<div style="margin-top:6px; padding-top:6px; border-top:1px dashed #86efac;">
               ${(pay.lineItems || []).map(li => `<div>&bull; ${escHtml(li.itemName)} (${li.qty}x @ ${formatRp(li.unitPrice)}) = <b>${formatRp(li.lineTotal)}</b></div>`).join('')}
               ${Number(pay.shippingCost) > 0 ? `<div>&bull; Ongkir ${escHtml(pay.shipping?.courierName || '')}${pay.shipping?.service ? ' ' + escHtml(pay.shipping.service) : ''} (${pay.shipping?.weightKg || 1} kg) = <b>${formatRp(pay.shippingCost)}</b></div>` : ''}
           </div>`
        : '';

    const payReceiptHtml = (pay && pay.mode === 'mandatory') ? `
        <div style="margin-top:12px; padding:12px; background:#ecfdf5; border:1px solid #86efac; border-radius:12px; font-size:0.8rem; color:#14532d; text-align:left;">
            <b><i class="fa-solid fa-receipt"></i> Tanda Terima Pembayaran Terverifikasi</b><br>
            Invoice: <code>${escHtml(pay.orderId)}</code> &bull; Total: <b>${formatRp(pay.totalAmount)}</b> (${escHtml(pay.status)})
            ${receiptItemsHtml}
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
            ${!formDoc.limitOneResponse ? `
                <div style="display:flex; gap:10px; justify-content:center; margin-top:18px; flex-wrap:wrap;">
                    <button type="button" id="btnSubmitAnother" class="fm-btn fm-btn-outline">Kirim Tanggapan Lain</button>
                </div>
            ` : ''}
        </div>
    `;

    document.getElementById('btnSubmitAnother')?.addEventListener('click', () => {
        answersState = {};
        quantitiesState = {};
        paymentOrderState = null;
        optionalProofBase64 = '';
        mandatoryProofBase64 = '';
        Object.keys(shippingRatesState).forEach(k => delete shippingRatesState[k]);
        clearRespondentDraftLocal(formDoc?.slug);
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

    const savedPending = loadFormPendingState(formDoc.slug);
    if (savedPending && savedPending.inv && savedPending.inv.orderId) {
        if (savedPending.answersState && typeof savedPending.answersState === 'object') answersState = savedPending.answersState;
        if (savedPending.quantitiesState && typeof savedPending.quantitiesState === 'object') quantitiesState = savedPending.quantitiesState;
        if (typeof savedPending.emailState === 'string') emailState = savedPending.emailState;
        if (Number.isInteger(savedPending.currentSectionIdx)) currentSectionIdx = savedPending.currentSectionIdx;
        if (Array.isArray(savedPending.sectionHistory)) sectionHistory = savedPending.sectionHistory;
        renderCurrentFormSection();
        await openMandatoryPaymentPanel(null, savedPending.inv);
        return;
    }

    const savedDraft = loadRespondentDraftLocal(formDoc.slug);
    if (savedDraft) {
        if (savedDraft.answersState && typeof savedDraft.answersState === 'object') answersState = savedDraft.answersState;
        if (savedDraft.quantitiesState && typeof savedDraft.quantitiesState === 'object') quantitiesState = savedDraft.quantitiesState;
        if (typeof savedDraft.emailState === 'string') emailState = savedDraft.emailState;
        if (Number.isInteger(savedDraft.currentSectionIdx) && savedDraft.currentSectionIdx >= 0 && savedDraft.currentSectionIdx < (formDoc.sections?.length || 1)) {
            currentSectionIdx = savedDraft.currentSectionIdx;
        }
        if (Array.isArray(savedDraft.sectionHistory)) sectionHistory = savedDraft.sectionHistory;
        if (savedDraft.shippingRatesSnapshot && typeof savedDraft.shippingRatesSnapshot === 'object') {
            for (const [k, snap] of Object.entries(savedDraft.shippingRatesSnapshot)) {
                shippingRatesState[k] = { ...snap, loading: false, error: '', stale: false };
            }
        }
        draftRestoredFlag = true;
    }

    renderCurrentFormSection();
}

initViewer();
