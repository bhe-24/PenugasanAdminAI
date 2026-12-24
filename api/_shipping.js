/* api/_shipping.js — Helper bersama wilayah Indonesia & ongkir J&T Express / JNE / POS Indonesia.
   Awalan "_" memastikan file ini tidak dihitung sebagai Serverless Function terpisah di Vercel. */
import admin from 'firebase-admin';

export const ORIGIN_CONFIG = {
    komerceId: '45246',
    provinceCode: '33',
    provinceName: 'Jawa Tengah',
    regencyCode: '33.23',
    regencyName: 'Kabupaten Temanggung',
    districtName: 'Kedu',
    postalCode: '56252',
    label: 'Kab. Temanggung, Jawa Tengah'
};

export const DEFAULT_COURIERS = ['jnt', 'jne', 'pos'];

const WILAYAH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const wilayahCache = new Map();

const KOMERCE_BASE_URL = 'https://rajaongkir.komerce.id/api/v1';
const KOMERCE_DEST_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 hari (kode kecamatan sangat jarang berubah)
const KOMERCE_RATE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 hari (hemat kuota 100 hit/hari)
const komerceDestCache = new Map();
const komerceRateCache = new Map();

function getSharedFirestore() {
    try {
        if (admin.apps.length > 0) return admin.firestore();
        if (process.env.FIREBASE_SERVICE_ACCOUNT) {
            const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
            if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
            admin.initializeApp({ credential: admin.credential.cert(sa) });
            return admin.firestore();
        }
    } catch (_) {}
    return null;
}

function makeSafeDocId(raw = '') {
    return String(raw || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 110) || 'default';
}

function normalizeCouriersList(couriers) {
    if (!Array.isArray(couriers) || !couriers.length) return [...DEFAULT_COURIERS];
    const cleaned = Array.from(new Set(
        couriers.map(c => String(c || '').toLowerCase().trim()).filter(c => c === 'jnt' || c === 'jne' || c === 'pos')
    ));
    if (!cleaned.length) return [...DEFAULT_COURIERS];
    // Form lama yang hanya menyimpan ['jnt', 'jne'] otomatis ikut menyertakan POS Indonesia
    if (cleaned.length === 2 && cleaned.includes('jnt') && cleaned.includes('jne')) {
        return ['jnt', 'jne', 'pos'];
    }
    return cleaned;
}

function getRajaOngkirApiKey() {
    return String(
        process.env.RAJAONGKIR_API_KEY ||
        process.env.KOMERCE_API_KEY ||
        process.env.KOMERCE_RAJAONGKIR_API_KEY ||
        ''
    ).trim();
}

function cleanRegionToken(raw = '') {
    return String(raw || '')
        .toLowerCase()
        .replace(/\b(provinsi|kota\s+administrasi|kabupaten|kab\.?|kota|kecamatan|kec\.?)\b/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

async function fetchKomerceJson(url, options = {}, timeoutMs = 7000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...options, signal: ctrl.signal });
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        if (!res.ok) {
            const msg = json?.meta?.message || json?.message || text.slice(0, 120) || `HTTP ${res.status}`;
            throw new Error(`Komerce ${res.status}: ${msg}`);
        }
        if (json?.meta?.status === 'error' || (Number(json?.meta?.code) >= 400)) {
            throw new Error(`Komerce ${json.meta.code}: ${json.meta.message || 'API error'}`);
        }
        return json;
    } finally {
        clearTimeout(timer);
    }
}

function scoreKomerceDestination(item, { cleanDist, cleanCity, cleanProv, cleanZip }) {
    const iDist = cleanRegionToken(item?.district_name || '');
    const iCity = cleanRegionToken(item?.city_name || '');
    const iProv = cleanRegionToken(item?.province_name || '');
    const iLabel = cleanRegionToken(item?.label || '');
    const iZip = String(item?.zip_code || '').trim();
    let score = 0;
    if (cleanZip && iZip === cleanZip) score += 6;
    if (cleanDist) {
        if (iDist === cleanDist) score += 5;
        else if (iDist.includes(cleanDist) || cleanDist.includes(iDist) || iLabel.includes(cleanDist)) score += 3;
    }
    if (cleanCity) {
        if (iCity === cleanCity) score += 4;
        else if (iCity.includes(cleanCity) || cleanCity.includes(iCity) || iLabel.includes(cleanCity)) score += 2;
    }
    if (cleanProv && (iProv === cleanProv || iProv.includes(cleanProv))) score += 2;
    return score;
}

async function resolveKomerceDestinationId(apiKey, { districtName = '', regencyName = '', provinceName = '', postalCode = '' } = {}) {
    const cleanDist = cleanRegionToken(districtName);
    const cleanCity = cleanRegionToken(regencyName);
    const cleanProv = cleanRegionToken(provinceName);
    const cleanZip = String(postalCode || '').replace(/[^0-9]/g, '').slice(0, 5);

    const cacheKey = `${cleanDist}|${cleanCity}|${cleanProv}|${cleanZip}`;
    const memCached = komerceDestCache.get(cacheKey);
    if (memCached && memCached.expiresAt > Date.now()) {
        return memCached.value;
    }

    // Cek cache persisten Firestore lintas serverless instance (0 hit Komerce)
    const fsDb = getSharedFirestore();
    const docId = makeSafeDocId(`d_${cleanProv}_${cleanCity}_${cleanDist}_${cleanZip}`);
    if (fsDb) {
        try {
            const snap = await fsDb.doc(`shipping_cache_dest/${docId}`).get();
            if (snap.exists) {
                const d = snap.data() || {};
                if (d.id && Number(d.expiresAtMs || 0) > Date.now()) {
                    const value = { id: String(d.id), label: String(d.label || ''), zipCode: String(d.zipCode || '') };
                    komerceDestCache.set(cacheKey, { value, expiresAt: Number(d.expiresAtMs) });
                    return value;
                }
            }
        } catch (_) {}
    }

    // Hemat kuota: prioritaskan 1 query paling spesifik terlebih dahulu
    const queries = [];
    if (cleanDist && cleanCity) queries.push(`${cleanDist} ${cleanCity}`);
    else if (cleanZip.length === 5) queries.push(cleanZip);
    else if (cleanDist) queries.push(cleanDist);
    if (cleanCity) queries.push(cleanCity);

    const uniqQueries = Array.from(new Set(queries.filter(Boolean)));
    if (!uniqQueries.length) {
        throw new Error('Nama kota/kecamatan tujuan kosong.');
    }

    let lastErr = null;
    for (const q of uniqQueries) {
        try {
            const url = `${KOMERCE_BASE_URL}/destination/domestic-destination?search=${encodeURIComponent(q)}&limit=15&offset=0`;
            const json = await fetchKomerceJson(url, {
                method: 'GET',
                headers: { key: apiKey, Accept: 'application/json' }
            }, 6500);
            const list = Array.isArray(json?.data) ? json.data : [];
            if (!list.length) continue;

            let best = list[0];
            let bestScore = scoreKomerceDestination(best, { cleanDist, cleanCity, cleanProv, cleanZip });
            for (let i = 1; i < list.length; i++) {
                const sc = scoreKomerceDestination(list[i], { cleanDist, cleanCity, cleanProv, cleanZip });
                if (sc > bestScore) {
                    bestScore = sc;
                    best = list[i];
                }
            }
            if (best && best.id && (bestScore > 0 || uniqQueries.length === 1 || q === cleanCity)) {
                const value = {
                    id: String(best.id),
                    label: String(best.label || '').trim(),
                    zipCode: String(best.zip_code || '').trim()
                };
                const expiresAt = Date.now() + KOMERCE_DEST_TTL_MS;
                komerceDestCache.set(cacheKey, { value, expiresAt });
                if (fsDb) {
                    await fsDb.doc(`shipping_cache_dest/${docId}`).set({
                        ...value,
                        queryKey: cacheKey,
                        expiresAtMs: expiresAt,
                        updatedAtMs: Date.now()
                    }).catch(() => {});
                }
                return value;
            }
        } catch (err) {
            lastErr = err;
        }
    }

    throw lastErr || new Error(`Tujuan tidak ditemukan di RajaOngkir (${cleanDist || cleanCity}).`);
}

async function resolveKomerceOriginId(apiKey) {
    // Hardcoded ID Kedu, Kab. Temanggung 56252 (terverifikasi live) -> 0 API hit selamanya!
    if (ORIGIN_CONFIG.komerceId) {
        return {
            id: ORIGIN_CONFIG.komerceId,
            label: ORIGIN_CONFIG.label,
            zipCode: ORIGIN_CONFIG.postalCode
        };
    }
    return await resolveKomerceDestinationId(apiKey, {
        districtName: ORIGIN_CONFIG.districtName,
        regencyName: ORIGIN_CONFIG.regencyName,
        provinceName: ORIGIN_CONFIG.provinceName,
        postalCode: ORIGIN_CONFIG.postalCode
    });
}

function normalizeEtd(rawEtd = '', fallbackEtd = '2–4 hari') {
    const s = String(rawEtd || '').trim();
    if (!s) return fallbackEtd;
    const nums = s.match(/\d+/g);
    if (!nums || !nums.length) return fallbackEtd;
    const d1 = parseInt(nums[0], 10);
    const d2 = nums[1] ? parseInt(nums[1], 10) : d1;
    if (!Number.isFinite(d1) || d1 <= 0) return fallbackEtd;
    if (d2 > d1) return `${d1}–${d2} hari`;
    return `${d1} hari`;
}

function pickBestServiceForCourier(rows = [], courierCode = 'jnt') {
    const valid = rows
        .filter(r => String(r?.code || '').toLowerCase() === courierCode && Number(r?.cost) > 0)
        .map(r => ({
            service: String(r.service || '').trim().toUpperCase(),
            cost: Math.round(Number(r.cost) || 0),
            etd: String(r.etd || '').trim(),
            description: String(r.description || '').trim()
        }));
    if (!valid.length) return null;

    if (courierCode === 'jnt') {
        return valid.find(r => /^(EZ|REG)$/i.test(r.service))
            || valid.find(r => !/CARGO|JTR|TRUCK/i.test(r.service))
            || [...valid].sort((a, b) => a.cost - b.cost)[0];
    }
    if (courierCode === 'jne') {
        return valid.find(r => /^(REG|REG\d*|CTC|CTC\d*)$/i.test(r.service))
            || valid.find(r => /^OKE/i.test(r.service))
            || valid.find(r => !/JTR|SPS|YES|TRUCK/i.test(r.service))
            || [...valid].sort((a, b) => a.cost - b.cost)[0];
    }
    if (courierCode === 'pos') {
        return valid.find(r => /^(POS\s*REGULER|REG|PAKET\s*KILAT\s*KHUSUS|PKK)$/i.test(r.service))
            || valid.find(r => !/KARGO|JUMBO|CARGO|NEXT\s*DAY/i.test(r.service))
            || [...valid].sort((a, b) => a.cost - b.cost)[0];
    }
    return [...valid].sort((a, b) => a.cost - b.cost)[0];
}

async function fetchKomerceDomesticRates(apiKey, { originId, destinationId, weightGram, couriers = DEFAULT_COURIERS }) {
    const safeWeightGram = Math.max(100, Math.round(Number(weightGram) || 300));
    const weightKg = Math.max(1, Math.ceil(safeWeightGram / 1000));
    // Kuantisasi ke kelipatan 1 kg agar 300g / 600g / 900g berbagi 1 entri cache (sangat hemat hit!)
    const billedWeightGram = weightKg * 1000;
    const reqCouriers = [...DEFAULT_COURIERS];
    const cacheKey = `${originId}|${destinationId}|${weightKg}kg|${reqCouriers.join(':')}`;

    const memCached = komerceRateCache.get(cacheKey);
    if (memCached && memCached.expiresAt > Date.now()) {
        return { ratesMap: memCached.value, cacheHit: 'memory' };
    }

    // Cek cache persisten Firestore lintas serverless instance (0 hit Komerce)
    const fsDb = getSharedFirestore();
    const docId = makeSafeDocId(`r_${originId}_${destinationId}_${weightKg}kg_${reqCouriers.join('_')}`);
    if (fsDb) {
        try {
            const snap = await fsDb.doc(`shipping_cache_rates/${docId}`).get();
            if (snap.exists) {
                const d = snap.data() || {};
                if (d.ratesMap && typeof d.ratesMap === 'object' && Object.keys(d.ratesMap).length > 0 && Number(d.expiresAtMs || 0) > Date.now()) {
                    komerceRateCache.set(cacheKey, { value: d.ratesMap, expiresAt: Number(d.expiresAtMs) });
                    return { ratesMap: d.ratesMap, cacheHit: 'firestore' };
                }
            }
        } catch (_) {}
    }

    const callCost = async (courierList) => {
        const body = new URLSearchParams({
            origin: String(originId),
            destination: String(destinationId),
            weight: String(billedWeightGram),
            courier: courierList.join(':'),
            price: 'lowest'
        }).toString();
        return await fetchKomerceJson(`${KOMERCE_BASE_URL}/calculate/domestic-cost`, {
            method: 'POST',
            headers: {
                key: apiKey,
                'Content-Type': 'application/x-www-form-urlencoded',
                Accept: 'application/json'
            },
            body
        }, 7000);
    };

    let json;
    try {
        json = await callCost(reqCouriers);
    } catch (err) {
        // Jika paket Komerce menolak salah satu kode kurir (mis. pos), fallback tanpa memutus J&T & JNE
        if (reqCouriers.includes('pos')) {
            json = await callCost(['jnt', 'jne']);
        } else {
            throw err;
        }
    }

    const rows = Array.isArray(json?.data) ? json.data : [];
    const resultMap = {};

    for (const code of reqCouriers) {
        const picked = pickBestServiceForCourier(rows, code);
        if (!picked) continue;
        const meta = COURIER_META[code];
        resultMap[code] = {
            courier: meta.courier,
            name: meta.name,
            service: picked.service || meta.service,
            ratePerKg: Math.round(picked.cost / weightKg),
            weightKg,
            cost: picked.cost,
            etd: normalizeEtd(picked.etd, code === 'jnt' ? '2–4 hari' : (code === 'pos' ? '3–5 hari' : '2–5 hari')),
            live: true
        };
    }

    const expiresAt = Date.now() + KOMERCE_RATE_TTL_MS;
    if (Object.keys(resultMap).length > 0) {
        komerceRateCache.set(cacheKey, { value: resultMap, expiresAt });
        if (fsDb) {
            await fsDb.doc(`shipping_cache_rates/${docId}`).set({
                originId: String(originId),
                destinationId: String(destinationId),
                weightKg,
                billedWeightGram,
                couriers: reqCouriers,
                ratesMap: resultMap,
                expiresAtMs: expiresAt,
                updatedAtMs: Date.now()
            }).catch(() => {});
        }
    }
    return { ratesMap: resultMap, cacheHit: 'live_api' };
}

const UPPERCASE_ABBR = new Set(['DKI', 'DI', 'DIY', 'NTB', 'NTT', 'NAD']);

const PROVINCE_NAME_TO_CODE = {
    'aceh': '11',
    'nanggroe aceh darussalam': '11',
    'sumatera utara': '12',
    'sumut': '12',
    'sumatera barat': '13',
    'sumbar': '13',
    'riau': '14',
    'jambi': '15',
    'sumatera selatan': '16',
    'sumsel': '16',
    'bengkulu': '17',
    'lampung': '18',
    'kepulauan bangka belitung': '19',
    'bangka belitung': '19',
    'kepulauan riau': '21',
    'kepri': '21',
    'dki jakarta': '31',
    'jakarta': '31',
    'jawa barat': '32',
    'jabar': '32',
    'jawa tengah': '33',
    'jateng': '33',
    'di yogyakarta': '34',
    'daerah istimewa yogyakarta': '34',
    'diy': '34',
    'yogyakarta': '34',
    'jawa timur': '35',
    'jatim': '35',
    'banten': '36',
    'bali': '51',
    'nusa tenggara barat': '52',
    'ntb': '52',
    'nusa tenggara timur': '53',
    'ntt': '53',
    'kalimantan barat': '61',
    'kalbar': '61',
    'kalimantan tengah': '62',
    'kalteng': '62',
    'kalimantan selatan': '63',
    'kalsel': '63',
    'kalimantan timur': '64',
    'kaltim': '64',
    'kalimantan utara': '65',
    'kaltara': '65',
    'sulawesi utara': '71',
    'sulut': '71',
    'sulawesi tengah': '72',
    'sulteng': '72',
    'sulawesi selatan': '73',
    'sulsel': '73',
    'sulawesi tenggara': '74',
    'sultra': '74',
    'gorontalo': '75',
    'sulawesi barat': '76',
    'sulbar': '76',
    'maluku': '81',
    'maluku utara': '82',
    'papua': '91',
    'papua barat': '92',
    'papua selatan': '93',
    'papua tengah': '94',
    'papua pegunungan': '95',
    'papua barat daya': '96'
};

const NEARBY_JATENG_REGENCIES = new Set([
    '33.05', // Kebumen
    '33.06', // Purworejo
    '33.07', // Wonosobo
    '33.08', // Magelang
    '33.09', // Boyolali
    '33.10', // Klaten
    '33.22', // Semarang
    '33.24', // Kendal
    '33.71', // Kota Magelang
    '33.72', // Surakarta
    '33.73', // Salatiga
    '33.74'  // Kota Semarang
]);

const MAJOR_JAVA_URBAN_KEYWORDS = [
    'kota jakarta',
    'jakarta pusat',
    'jakarta selatan',
    'jakarta barat',
    'jakarta timur',
    'jakarta utara',
    'kota bandung',
    'kota bekasi',
    'kota depok',
    'kota bogor',
    'kota tangerang',
    'kota surabaya',
    'kota malang',
    'sidoarjo',
    'gresik',
    'kota cirebon',
    'kota serang'
];

const COURIER_META = {
    jnt: { courier: 'jnt', name: 'J&T Express', service: 'EZ' },
    jne: { courier: 'jne', name: 'JNE', service: 'REG' },
    pos: { courier: 'pos', name: 'POS Indonesia', service: 'Pos Reguler' }
};

function toTitleCaseIndo(raw = '') {
    return String(raw || '')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .map(word => {
            const upper = word.toUpperCase();
            if (UPPERCASE_ABBR.has(upper)) return upper;
            return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' ');
}

function normalizeDottedCode(raw = '', level = 'regencies') {
    const clean = String(raw || '').trim();
    if (!clean) return '';
    if (/^[0-9]{2}(\.[0-9]{2})?$/.test(clean)) return clean;
    const digits = clean.replace(/[^0-9]/g, '');
    if (level === 'regencies' && digits.length === 2) return digits;
    if (level === 'districts' && digits.length === 4) return `${digits.slice(0, 2)}.${digits.slice(2, 4)}`;
    if (digits.length === 2) return digits;
    if (digits.length === 4) return `${digits.slice(0, 2)}.${digits.slice(2, 4)}`;
    return '';
}

function formatEmsifaCode(rawId = '') {
    const d = String(rawId || '').replace(/[^0-9]/g, '');
    if (d.length === 2) return d;
    if (d.length === 4) return `${d.slice(0, 2)}.${d.slice(2, 4)}`;
    if (d.length === 6) return `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4, 6)}`;
    if (d.length === 7) return `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4, 6)}.${d.slice(6)}`;
    return String(rawId || '').trim();
}

async function fetchJsonWithTimeout(url, timeoutMs = 7000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            method: 'GET',
            headers: { Accept: 'application/json', 'User-Agent': 'CendekiaAksaraFormulir/1.0' },
            signal: ctrl.signal
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

export async function fetchWilayah(level = 'provinces', parentCode = '') {
    const safeLevel = String(level || '').trim().toLowerCase();
    if (!['provinces', 'regencies', 'districts'].includes(safeLevel)) {
        const err = new Error('Parameter level wilayah tidak valid (provinces, regencies, districts).');
        err.statusCode = 400;
        throw err;
    }

    let dottedCode = '';
    if (safeLevel !== 'provinces') {
        dottedCode = normalizeDottedCode(parentCode, safeLevel);
        if (!dottedCode || (safeLevel === 'regencies' && !/^[0-9]{2}$/.test(dottedCode)) || (safeLevel === 'districts' && !/^[0-9]{2}\.[0-9]{2}$/.test(dottedCode))) {
            const err = new Error(`Kode wilayah induk tidak valid untuk ${safeLevel}.`);
            err.statusCode = 400;
            throw err;
        }
    }

    const cacheKey = `${safeLevel}:${dottedCode}`;
    const cached = wilayahCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
        return { source: cached.source, items: cached.items, cached: true };
    }

    const noDotCode = dottedCode.replace(/\./g, '');

    // 1) Primary: wilayah.id
    const primaryUrl = safeLevel === 'provinces'
        ? 'https://wilayah.id/api/provinces.json'
        : safeLevel === 'regencies'
            ? `https://wilayah.id/api/regencies/${dottedCode}.json`
            : `https://wilayah.id/api/districts/${dottedCode}.json`;

    try {
        const json = await fetchJsonWithTimeout(primaryUrl, 7000);
        const list = Array.isArray(json?.data) ? json.data : [];
        const items = list
            .filter(x => x && x.code && x.name)
            .map(x => ({ code: String(x.code), name: String(x.name).trim() }));
        if (items.length > 0) {
            wilayahCache.set(cacheKey, { source: 'wilayah.id', items, expiresAt: Date.now() + WILAYAH_CACHE_TTL_MS });
            return { source: 'wilayah.id', items, cached: false };
        }
    } catch (_) {
        // lanjut fallback emsifa
    }

    // 2) Fallback: emsifa.com
    const fallbackUrl = safeLevel === 'provinces'
        ? 'https://www.emsifa.com/api-wilayah-indonesia/api/provinces.json'
        : safeLevel === 'regencies'
            ? `https://www.emsifa.com/api-wilayah-indonesia/api/regencies/${noDotCode}.json`
            : `https://www.emsifa.com/api-wilayah-indonesia/api/districts/${noDotCode}.json`;

    try {
        const json = await fetchJsonWithTimeout(fallbackUrl, 7000);
        const list = Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : []);
        const items = list
            .filter(x => x && (x.id || x.code) && x.name)
            .map(x => ({
                code: formatEmsifaCode(x.id || x.code),
                name: toTitleCaseIndo(x.name)
            }));
        if (items.length > 0) {
            wilayahCache.set(cacheKey, { source: 'emsifa', items, expiresAt: Date.now() + WILAYAH_CACHE_TTL_MS });
            return { source: 'emsifa', items, cached: false };
        }
    } catch (err) {
        const e = new Error(`Gagal memuat data wilayah Indonesia (${err.message}).`);
        e.statusCode = 502;
        throw e;
    }

    const e = new Error('Data wilayah tidak tersedia.');
    e.statusCode = 502;
    throw e;
}

function resolveProvinceCode(provinceCode = '', provinceName = '') {
    const cleanCode = String(provinceCode || '').replace(/[^0-9]/g, '').slice(0, 2);
    if (cleanCode.length === 2) return cleanCode;
    const normName = String(provinceName || '')
        .toLowerCase()
        .replace(/^provinsi\s+/, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (PROVINCE_NAME_TO_CODE[normName]) return PROVINCE_NAME_TO_CODE[normName];
    for (const [k, v] of Object.entries(PROVINCE_NAME_TO_CODE)) {
        if (normName.includes(k)) return v;
    }
    return '';
}

function resolveZoneTariff(provCode = '', regCode = '', regNameLower = '') {
    // 1. Sesama Kabupaten Temanggung
    if (regCode === '33.23' || regNameLower.includes('temanggung')) {
        return { zone: 'temanggung', jnt: { ratePerKg: 8000, etd: '1–2 hari' }, jne: { ratePerKg: 9000, etd: '1–2 hari' }, pos: { ratePerKg: 8500, etd: '2–3 hari' } };
    }
    // 2. Jateng sekitar & DIY
    if (provCode === '34' || NEARBY_JATENG_REGENCIES.has(regCode)) {
        return { zone: 'jateng_diy_near', jnt: { ratePerKg: 10000, etd: '1–2 hari' }, jne: { ratePerKg: 11000, etd: '1–2 hari' }, pos: { ratePerKg: 10000, etd: '2–3 hari' } };
    }
    // 3. Jawa Tengah lainnya
    if (provCode === '33') {
        return { zone: 'jateng_other', jnt: { ratePerKg: 12000, etd: '1–3 hari' }, jne: { ratePerKg: 13000, etd: '2–3 hari' }, pos: { ratePerKg: 11500, etd: '2–4 hari' } };
    }
    // 4. DKI Jakarta, Jawa Barat, Jawa Timur, Banten
    if (['31', '32', '35', '36'].includes(provCode)) {
        const isMajorUrban = MAJOR_JAVA_URBAN_KEYWORDS.some(kw => regNameLower.includes(kw));
        if (isMajorUrban) {
            return { zone: 'java_urban', jnt: { ratePerKg: 16000, etd: '2–3 hari' }, jne: { ratePerKg: 18000, etd: '2–3 hari' }, pos: { ratePerKg: 15000, etd: '2–4 hari' } };
        }
        return { zone: 'java_reg', jnt: { ratePerKg: 18000, etd: '2–4 hari' }, jne: { ratePerKg: 20000, etd: '2–4 hari' }, pos: { ratePerKg: 17000, etd: '3–5 hari' } };
    }
    // 5. Bali
    if (provCode === '51') {
        return { zone: 'bali', jnt: { ratePerKg: 22000, etd: '2–4 hari' }, jne: { ratePerKg: 24000, etd: '3–4 hari' }, pos: { ratePerKg: 21000, etd: '3–5 hari' } };
    }
    // 6. Lampung
    if (provCode === '18') {
        return { zone: 'lampung', jnt: { ratePerKg: 24000, etd: '3–4 hari' }, jne: { ratePerKg: 26000, etd: '3–4 hari' }, pos: { ratePerKg: 23000, etd: '3–5 hari' } };
    }
    // 7. Sumsel, Bengkulu, Bangka Belitung, Jambi
    if (['15', '16', '17', '19'].includes(provCode)) {
        return { zone: 'sumatra_south', jnt: { ratePerKg: 29000, etd: '3–5 hari' }, jne: { ratePerKg: 31000, etd: '3–5 hari' }, pos: { ratePerKg: 27000, etd: '4–6 hari' } };
    }
    // 8. NTB
    if (provCode === '52') {
        return { zone: 'ntb', jnt: { ratePerKg: 29000, etd: '3–5 hari' }, jne: { ratePerKg: 32000, etd: '3–5 hari' }, pos: { ratePerKg: 28000, etd: '4–6 hari' } };
    }
    // 9. Sumut, Sumbar, Riau, Kepri
    if (['12', '13', '14', '21'].includes(provCode)) {
        return { zone: 'sumatra_north', jnt: { ratePerKg: 34000, etd: '3–6 hari' }, jne: { ratePerKg: 36000, etd: '4–6 hari' }, pos: { ratePerKg: 32000, etd: '4–7 hari' } };
    }
    // 10. Kalimantan (Barat, Tengah, Selatan, Timur)
    if (['61', '62', '63', '64'].includes(provCode)) {
        return { zone: 'kalimantan', jnt: { ratePerKg: 36000, etd: '4–6 hari' }, jne: { ratePerKg: 39000, etd: '4–6 hari' }, pos: { ratePerKg: 35000, etd: '4–7 hari' } };
    }
    // 11. Kalimantan Utara
    if (provCode === '65') {
        return { zone: 'kaltara', jnt: { ratePerKg: 45000, etd: '5–7 hari' }, jne: { ratePerKg: 48000, etd: '5–8 hari' }, pos: { ratePerKg: 43000, etd: '5–8 hari' } };
    }
    // 12. Sulawesi Selatan
    if (provCode === '73') {
        return { zone: 'sulsel', jnt: { ratePerKg: 38000, etd: '4–6 hari' }, jne: { ratePerKg: 41000, etd: '4–6 hari' }, pos: { ratePerKg: 36000, etd: '4–7 hari' } };
    }
    // 13. Aceh
    if (provCode === '11') {
        return { zone: 'aceh', jnt: { ratePerKg: 39000, etd: '4–7 hari' }, jne: { ratePerKg: 42000, etd: '4–7 hari' }, pos: { ratePerKg: 37000, etd: '5–8 hari' } };
    }
    // 14. NTT
    if (provCode === '53') {
        return { zone: 'ntt', jnt: { ratePerKg: 42000, etd: '4–7 hari' }, jne: { ratePerKg: 45000, etd: '5–7 hari' }, pos: { ratePerKg: 40000, etd: '5–8 hari' } };
    }
    // 15. Sulawesi lainnya
    if (['71', '72', '74', '75', '76'].includes(provCode)) {
        return { zone: 'sulawesi_other', jnt: { ratePerKg: 44000, etd: '4–7 hari' }, jne: { ratePerKg: 47000, etd: '5–7 hari' }, pos: { ratePerKg: 42000, etd: '5–8 hari' } };
    }
    // 16. Maluku & Maluku Utara
    if (['81', '82'].includes(provCode)) {
        return { zone: 'maluku', jnt: { ratePerKg: 58000, etd: '5–9 hari' }, jne: { ratePerKg: 62000, etd: '6–9 hari' }, pos: { ratePerKg: 54000, etd: '6–10 hari' } };
    }
    // 17. Papua, Papua Barat, Papua Barat Daya
    if (['91', '92', '96'].includes(provCode)) {
        return { zone: 'papua_coastal', jnt: { ratePerKg: 72000, etd: '6–10 hari' }, jne: { ratePerKg: 76000, etd: '6–10 hari' }, pos: { ratePerKg: 68000, etd: '7–12 hari' } };
    }
    // 18. Papua Selatan, Papua Tengah, Papua Pegunungan
    if (['93', '94', '95'].includes(provCode)) {
        return { zone: 'papua_interior', jnt: { ratePerKg: 85000, etd: '7–12 hari' }, jne: { ratePerKg: 90000, etd: '7–12 hari' }, pos: { ratePerKg: 80000, etd: '8–14 hari' } };
    }
    // Default fallback
    return { zone: 'default_id', jnt: { ratePerKg: 25000, etd: '3–5 hari' }, jne: { ratePerKg: 28000, etd: '3–5 hari' }, pos: { ratePerKg: 24000, etd: '3–6 hari' } };
}

function calculateZoneFallbackRates({
    provinceCode = '',
    provinceName = '',
    regencyCode = '',
    regencyName = '',
    districtName = '',
    weightGram = 300,
    couriers = DEFAULT_COURIERS
} = {}) {
    const safeWeightGram = Math.max(100, Math.round(Number(weightGram) || 300));
    const weightKg = Math.max(1, Math.ceil(safeWeightGram / 1000));
    const provCode = resolveProvinceCode(provinceCode, provinceName);
    const regCode = normalizeDottedCode(regencyCode, 'districts');
    const regNameLower = String(regencyName || '').toLowerCase();

    const tariff = resolveZoneTariff(provCode, regCode, regNameLower);
    const uniqCouriers = normalizeCouriersList(couriers);

    const rates = uniqCouriers.map(code => {
        const meta = COURIER_META[code];
        const info = tariff[code] || tariff.jnt;
        return {
            courier: meta.courier,
            name: meta.name,
            service: meta.service,
            ratePerKg: info.ratePerKg,
            weightKg,
            cost: info.ratePerKg * weightKg,
            etd: info.etd,
            live: false
        };
    });

    return {
        origin: ORIGIN_CONFIG.label,
        originCode: ORIGIN_CONFIG.regencyCode,
        destination: [districtName ? `Kec. ${districtName}` : '', regencyName, provinceName].filter(Boolean).join(', '),
        zone: tariff.zone,
        weightGram: safeWeightGram,
        weightKg,
        rates,
        uniqCouriers
    };
}

export async function calculateShippingRates({
    provinceCode = '',
    provinceName = '',
    regencyCode = '',
    regencyName = '',
    districtName = '',
    postalCode = '',
    weightGram = 300,
    couriers = DEFAULT_COURIERS
} = {}) {
    const fallback = calculateZoneFallbackRates({
        provinceCode,
        provinceName,
        regencyCode,
        regencyName,
        districtName,
        weightGram,
        couriers
    });
    const { uniqCouriers, ...basePayload } = fallback;

    const apiKey = getRajaOngkirApiKey();
    if (!apiKey || (!regencyName && !districtName && !postalCode)) {
        return {
            ...basePayload,
            source: 'zone_fallback',
            cacheHit: 'none',
            fallbackReason: !apiKey ? 'RAJAONGKIR_API_KEY belum tersedia' : 'Wilayah tujuan belum lengkap'
        };
    }

    try {
        const origin = await resolveKomerceOriginId(apiKey);
        const dest = await resolveKomerceDestinationId(apiKey, {
            districtName,
            regencyName,
            provinceName,
            postalCode
        });
        const { ratesMap: liveMap, cacheHit } = await fetchKomerceDomesticRates(apiKey, {
            originId: origin.id,
            destinationId: dest.id,
            weightGram: basePayload.weightGram,
            couriers: uniqCouriers
        });

        const mergedRates = uniqCouriers.map(code => {
            if (liveMap[code]) return liveMap[code];
            return basePayload.rates.find(r => r.courier === code);
        }).filter(Boolean);

        const hasLive = mergedRates.some(r => r.live);
        if (hasLive) {
            return {
                ...basePayload,
                rates: mergedRates,
                source: 'rajaongkir_komerce',
                cacheHit,
                komerceOriginId: origin.id,
                komerceDestinationId: dest.id
            };
        }
        return {
            ...basePayload,
            source: 'zone_fallback',
            cacheHit,
            fallbackReason: 'Komerce tidak mengembalikan tarif untuk kurir yang diminta'
        };
    } catch (err) {
        console.warn('Komerce RajaOngkir fallback:', err.message);
        return {
            ...basePayload,
            source: 'zone_fallback',
            cacheHit: 'none',
            fallbackReason: err.message
        };
    }
}

export function formatShippingAddressText(ans = {}, rate = null) {
    if (!ans || typeof ans !== 'object') return '';
    const detail = String(ans.detailAddress || '').trim();
    const dist = String(ans.districtName || '').trim();
    const reg = String(ans.regencyName || '').trim();
    const prov = String(ans.provinceName || '').trim();
    const postal = String(ans.postalCode || '').trim();

    const addrParts = [
        detail,
        dist ? (dist.toLowerCase().startsWith('kec') ? dist : `Kec. ${dist}`) : '',
        reg,
        [prov, postal].filter(Boolean).join(' ')
    ].filter(Boolean);

    const addrStr = addrParts.join(', ');
    const courierName = rate?.name || ans.courierName || '';
    const service = rate?.service || ans.service || '';
    const cost = Math.round(Number(rate?.cost ?? ans.shippingCost ?? 0));
    const weightKg = Number(rate?.weightKg ?? ans.weightKg ?? 0);

    if (courierName && cost > 0) {
        const rp = `Rp ${cost.toLocaleString('id-ID')}`;
        const wStr = weightKg > 0 ? ` (${weightKg} kg)` : '';
        return `${addrStr} | Kurir: ${courierName}${service ? ' ' + service : ''}${wStr} — Ongkir ${rp}`;
    }
    return addrStr;
}

export async function computeFormShippingServer(formSchema, answers = {}, quantities = {}) {
    const sections = Array.isArray(formSchema?.sections) ? formSchema.sections : [];
    let shipItem = null;
    let totalItemQty = 0;

    for (const sec of sections) {
        for (const item of (sec.items || [])) {
            if (!shipItem && item?.type === 'shipping_address') {
                shipItem = item;
            }
            if (item?.enablePricing && ['multiple_choice', 'checkboxes', 'dropdown'].includes(item.type)) {
                const opts = Array.isArray(item.options) ? item.options : [];
                const val = answers?.[item.id];
                const selected = item.type === 'checkboxes'
                    ? (Array.isArray(val) ? val : [])
                    : (typeof val === 'string' && val ? [val] : []);
                for (const selText of selected) {
                    const opt = opts.find(o => o.text === selText);
                    const unitPrice = Math.max(0, Math.round(Number(opt?.price) || 0));
                    if (unitPrice <= 0) continue;
                    const qty = item.enableQty
                        ? Math.max(1, Math.min(99, parseInt(quantities?.[item.id]?.[opt.text], 10) || 1))
                        : 1;
                    totalItemQty += qty;
                }
            }
        }
    }

    if (!shipItem) {
        return {
            hasShippingQuestion: false,
            required: false,
            questionId: '',
            questionTitle: '',
            isComplete: true,
            shippingCost: 0,
            courier: '',
            courierName: '',
            service: '',
            etd: '',
            weightGram: 0,
            weightKg: 0,
            originLabel: ORIGIN_CONFIG.label,
            destinationLabel: '',
            fullAddress: '',
            rates: [],
            raw: null
        };
    }

    const safeTotalQty = Math.max(1, totalItemQty);
    const weightPerItemGram = Math.max(50, Math.min(5000, Math.round(Number(shipItem.weightPerItemGram) || 300)));
    const weightGram = safeTotalQty * weightPerItemGram;
    const allowedCouriers = normalizeCouriersList(shipItem.couriers);

    const rawAns = answers?.[shipItem.id] && typeof answers[shipItem.id] === 'object'
        ? answers[shipItem.id]
        : {};

    const hasProv = Boolean(String(rawAns.provinceCode || '').trim() || String(rawAns.provinceName || '').trim());
    const hasReg = Boolean(String(rawAns.regencyCode || '').trim() || String(rawAns.regencyName || '').trim());
    const hasDist = Boolean(String(rawAns.districtCode || '').trim() || String(rawAns.districtName || '').trim());
    const hasDetail = Boolean(String(rawAns.detailAddress || '').trim());

    const calc = hasProv
        ? await calculateShippingRates({
            provinceCode: rawAns.provinceCode || '',
            provinceName: rawAns.provinceName || '',
            regencyCode: rawAns.regencyCode || '',
            regencyName: rawAns.regencyName || '',
            districtName: rawAns.districtName || '',
            postalCode: rawAns.postalCode || '',
            weightGram,
            couriers: allowedCouriers
        })
        : {
            origin: shipItem.originLabel || ORIGIN_CONFIG.label,
            destination: '',
            weightGram,
            weightKg: Math.max(1, Math.ceil(weightGram / 1000)),
            rates: [],
            source: 'zone_fallback'
        };

    const reqCourier = String(rawAns.courier || '').toLowerCase().trim();
    const selectedRate = calc.rates.find(r => r.courier === reqCourier) || null;
    const shippingCost = selectedRate ? selectedRate.cost : 0;
    const isComplete = Boolean(hasProv && hasReg && hasDist && hasDetail && selectedRate);
    const fullAddress = formatShippingAddressText({
        ...rawAns,
        courierName: selectedRate?.name || '',
        service: selectedRate?.service || '',
        shippingCost,
        weightKg: calc.weightKg
    }, selectedRate);

    return {
        hasShippingQuestion: true,
        required: Boolean(shipItem.required),
        questionId: shipItem.id,
        questionTitle: String(shipItem.title || 'Alamat Pengiriman & Kurir'),
        isComplete,
        shippingCost,
        courier: selectedRate?.courier || '',
        courierName: selectedRate?.name || '',
        service: selectedRate?.service || '',
        etd: selectedRate?.etd || '',
        weightGram,
        weightKg: calc.weightKg,
        originLabel: shipItem.originLabel || ORIGIN_CONFIG.label,
        destinationLabel: [rawAns.districtName ? `Kec. ${rawAns.districtName}` : '', rawAns.regencyName, rawAns.provinceName].filter(Boolean).join(', '),
        fullAddress,
        source: calc.source || 'zone_fallback',
        rates: calc.rates,
        raw: rawAns
    };
}
