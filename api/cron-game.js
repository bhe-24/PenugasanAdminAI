// File: api/cron-game.js
// Dipanggil terjadwal otomatis oleh Vercel Cron setiap hari pukul 07:00 WIB (00:00 UTC)
// 1. Mengecek ketersediaan & pra-generasi paket soal harian + replenishment Bank Soal dari materi Admin
// 2. Memancarkan push notification ke seluruh siswa/member via OneSignal
import admin from 'firebase-admin';
import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';

let db = null;
try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
        if (!admin.apps.length) {
            admin.initializeApp({
                credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
            });
        }
        db = admin.firestore();
    }
} catch (e) {
    console.warn('[CronGame] Firebase admin init warning:', e.message);
}

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const groq = GROQ_API_KEY ? new OpenAI({ apiKey: GROQ_API_KEY, baseURL: 'https://api.groq.com/openai/v1' }) : null;
const genAI = GEMINI_API_KEY ? new GoogleGenerativeAI(GEMINI_API_KEY) : null;

function getWibTodayKey() {
    const wibNow = new Date(Date.now() + 7 * 3600000);
    return wibNow.toISOString().slice(0, 10);
}

function getNextMidnightWibMs() {
    const now = new Date();
    const wib = new Date(now.getTime() + 7 * 3600000);
    const nextMidnightWib = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() + 1, 0, 0, 0));
    return nextMidnightWib.getTime() - 7 * 3600000;
}

function safeParseAIJson(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
    try { return JSON.parse(cleaned); } catch (_) {}
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
        try { return JSON.parse(m[0]); } catch (_) {}
    }
    return null;
}

async function callAIJson(systemPrompt, userPrompt) {
    if (groq) {
        for (const modelName of ['qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
            try {
                const comp = await groq.chat.completions.create({
                    model: modelName,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt }
                    ],
                    temperature: 0.25,
                    max_tokens: 4096
                });
                const parsed = safeParseAIJson(comp.choices[0]?.message?.content || '');
                if (parsed) return { parsed, modelUsed: modelName };
            } catch (err) {
                console.warn(`[CronGame] Groq ${modelName} skip:`, err.message);
            }
        }
    }
    if (genAI) {
        try {
            const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
            const res = await model.generateContent({
                contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
                generationConfig: { temperature: 0.25, responseMimeType: 'application/json', maxOutputTokens: 5000 }
            });
            const parsed = safeParseAIJson(res.response.text());
            if (parsed) return { parsed, modelUsed: 'gemini-2.5-flash' };
        } catch (err) {
            console.warn('[CronGame] Gemini fallback skip:', err.message);
        }
    }
    return null;
}

async function preGenerateDailyAndBank() {
    if (!db || (!groq && !genAI)) {
        return { skipped: true, reason: !db ? 'no_firebase_admin' : 'no_ai_key' };
    }

    const todayKey = getWibTodayKey();
    const summary = { todayKey, poolGenerated: false, batchGenerated: false };

    try {
        const matSnap = await db.collection('mem_free_materials').get();
        const materials = [];
        matSnap.forEach((d) => {
            const dt = d.data() || {};
            if (dt.content && dt.content.trim().length > 20) {
                materials.push({ id: d.id, ...dt });
            }
        });
        if (materials.length === 0) {
            return { skipped: true, reason: 'no_materials' };
        }

        // Pilih materi acuan harian berbasis tanggal WIB (atau primary aktif)
        const daySum = todayKey.split('-').reduce((a, b) => a + (parseInt(b, 10) || 0), 0);
        const primary = materials.find(m => m.isPrimaryActive) || materials[daySum % materials.length];
        const title = primary.title || 'Kurikulum Literasi';
        const refText = (primary.sections && Array.isArray(primary.sections) && primary.sections.length > 0)
            ? primary.sections.map((s, idx) => `--- [BAGIAN ${idx + 1}: ${s.title || ''}] ---\n${String(s.content || '').slice(0, 1200)}`).join('\n\n').slice(0, 5000)
            : String(primary.rawContent || primary.content || '').slice(0, 5000);

        const poolRef = db.doc('mem_free_daily_pool/active_pool');
        const poolSnap = await poolRef.get();
        const poolActive = poolSnap.exists && poolSnap.data()?.dateKey === todayKey && poolSnap.data()?.expiresAt > Date.now();

        if (!poolActive && refText.trim().length >= 20) {
            const sysPrompt = `Anda Kurator Bank Soal Cendekia Aksara (${todayKey}). Susun JSON MURNI berisi paket soal segar berbasis materi "${title}":
- Verifikasi istilah KBBI V, EYD V, & sastra secara akurat (contoh: "IN MEDIAS RES", bukan "IN MEDIA STRES").
- Format JSON:
{"kuis_pintar":[{"difficulty":"santai","q":"...","options":["A","B","C","D"],"answer":0,"exp":"...","kutipanMateri":"..."}],
"tebak_kata":[{"difficulty":"santai","word":"ISTILAH","acceptedVariants":["ISTILAH"],"clue":"...","hintTrigger":"...","kutipanMateri":"..."}],
"perbaiki_kalimat":[{"difficulty":"santai","err":"...","options":["Benar","Salah 1","Salah 2","Salah 3"],"correct":0,"exp":"...","kutipanMateri":"..."}],
"susun_kata":[{"difficulty":"santai","word":"KATA","clue":"...","kutipanMateri":"..."}],
"teka_teki":[{"difficulty":"santai","riddle":"...","answer":"JAWABAN","clue":"...","kutipanMateri":"..."}],
"tebak_sastra":[{"difficulty":"santai","quote":"...","question":"...","options":["A","B","C","D"],"answer":0,"desc":"...","kutipanMateri":"..."}],
"sambung_cerita":[{"difficulty":"santai","opener":"...","guide":"...","kutipanMateri":"..."}],
"tantangan_cepat":[{"difficulty":"santai","word":"KATA","isBaku":true,"bakuForm":"kata","exp":"...","kutipanMateri":"..."}]}
Jumlah: kuis_pintar 15, tebak_kata 8, perbaiki_kalimat 10, susun_kata 6, teka_teki 6, tebak_sastra 5, sambung_cerita 3, tantangan_cepat 8.`;

            const aiOut = await callAIJson(sysPrompt, `MATERI SUMBER (${title}):\n\n${refText}`);
            if (aiOut && aiOut.parsed) {
                const stamp = Date.now().toString(36);
                const normalized = {};
                const keys = ['kuis_pintar', 'tebak_kata', 'perbaiki_kalimat', 'susun_kata', 'teka_teki', 'tebak_sastra', 'sambung_cerita', 'tantangan_cepat'];
                keys.forEach((k) => {
                    const arr = Array.isArray(aiOut.parsed[k]) ? aiOut.parsed[k] : [];
                    normalized[k] = arr.map((it, idx) => ({
                        ...it,
                        id: `${k}_${todayKey}_${stamp}_${idx}`,
                        difficulty: (it.difficulty === 'tantangan' || it.difficulty === 'santai') ? it.difficulty : (idx % 2 === 0 ? 'santai' : 'tantangan'),
                        materialTitle: title,
                        kutipanMateri: it.kutipanMateri || `Rujukan materi "${title}"`
                    }));
                });

                await poolRef.set({
                    generatedAt: Date.now(),
                    expiresAt: getNextMidnightWibMs(),
                    dateKey: todayKey,
                    questions: normalized,
                    materialsCount: materials.length,
                    activeMaterialTitle: title,
                    modelUsed: aiOut.modelUsed || 'Cron AI Engine',
                    status: 'active'
                });
                summary.poolGenerated = true;

                // Simpan pula ke koleksi bank_soal_batches terpusat untuk akumulasi menuju 500/1000 soal unik
                const batchWrites = keys.map(async (k) => {
                    const items = normalized[k] || [];
                    if (items.length === 0) return;
                    const batchDocId = `${k}_cron_${todayKey}`;
                    await db.doc(`bank_soal_batches/${batchDocId}`).set({
                        gameKey: k,
                        dateKey: todayKey,
                        materialTitle: title,
                        count: items.length,
                        items,
                        createdAt: Date.now()
                    }, { merge: true });
                });
                await Promise.all(batchWrites);
                summary.batchGenerated = true;
            }
        }
    } catch (err) {
        console.warn('[CronGame] preGenerateDailyAndBank error:', err.message);
        summary.error = err.message;
    }

    return summary;
}

export default async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // 1. Pra-generasi pool harian & penambahan Bank Soal otomatis dari materi Admin sebelum siswa masuk
    const bankPreGenResult = await preGenerateDailyAndBank();

    // 2. Pancarkan push notification harian
    const ONESIGNAL_APP_ID = 'a64fbdf1-dc29-48a3-a3a9-09e61157bca9';
    const ONESIGNAL_REST_API_KEY = process.env.ONESIGNAL_API_KEY;

    if (!ONESIGNAL_REST_API_KEY) {
        return res.status(200).json({
            success: true,
            mode: 'simulation',
            bankPreGen: bankPreGenResult,
            message: 'Bank soal harian diperiksa/disiapkan. OneSignal REST API Key belum diset.'
        });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const payload = {
        app_id: ONESIGNAL_APP_ID,
        target_channel: 'push',
        included_segments: ['Total Subscriptions'],
        headings: {
            en: '🎮 Mode Bermain Terbuka!',
            id: '🎮 Mode Bermain Terbuka!'
        },
        contents: {
            en: 'Bank soal terbaru hari ini siap dimainkan untuk Mode Santai, Tantangan, & Acak!',
            id: 'Bank soal terbaru hari ini siap dimainkan untuk Mode Santai, Tantangan, & Acak!'
        },
        url: 'https://www.edu-cendekia.my.id/mem-free/bermain.html',
        chrome_web_icon: 'https://www.edu-cendekia.my.id/img/icon-192x192.png',
        chrome_web_badge: 'https://www.edu-cendekia.my.id/img/badge-96x96.png',
        firefox_icon: 'https://www.edu-cendekia.my.id/img/icon-192x192.png',
        priority: 10,
        ttl: 86400,
        web_push_topic: 'cendekia-game-' + todayStr
    };

    try {
        const response = await fetch('https://onesignal.com/api/v1/notifications', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: 'Basic ' + ONESIGNAL_REST_API_KEY
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json().catch(() => ({}));
        return res.status(200).json({
            success: true,
            bankPreGen: bankPreGenResult,
            message: 'Pre-generate soal harian & push notifikasi selesai.',
            data
        });
    } catch (err) {
        return res.status(200).json({
            success: false,
            bankPreGen: bankPreGenResult,
            message: 'Gagal mengirim push via OneSignal',
            error: err.message
        });
    }
}
