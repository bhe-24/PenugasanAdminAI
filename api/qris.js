/* SATU FILE untuk seluruh sistem QRIS Kaskuy (serverless function).
   POST /api/qris?action=create            -> dipanggil keuangan / payment.html (siswa login)
   POST /api/qris?action=check             -> dipanggil keuangan / payment.html
   POST /api/qris?action=create-checkout   -> dipanggil payment-checkout.html (pembayaran paket checkout)
   POST /api/qris?action=check-checkout    -> dipanggil payment-checkout.html (polling verifikasi checkout)
   POST /api/qris?action=webhook           -> didaftarkan di dashboard Kaskuy */
import crypto from 'crypto';
import admin from 'firebase-admin';
import { computeFormShippingServer } from './_shipping.js';

let db = null;
let TS = null, FV = null;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    if (!admin.apps.length) {
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
    }
    db = admin.firestore();
    TS = admin.firestore.Timestamp;
    FV = admin.firestore.FieldValue;
  }
} catch (e) {
  console.warn('Firebase admin init warning:', e.message);
}

const BIAYA_LUNAS = 75450, BIAYA_CICILAN = 37725, DENDA = 0.10, MINGGU = 7 * 864e5;
const CICILAN2_HARI = 30; // ASUMSI: jatuh tempo cicilan 2 = 30 hari setelah cicilan 1.
const QR_LOCK_MS = 15 * 60 * 1000; // Ketat 15 menit (900 detik)
const QR_EXPIRE_SECONDS = 900;

/* ===== ADAPTER KASKUY (API v1) ===== */
const GW_BASE = (process.env.KASKUY_BASE_URL || 'https://qris.kaskuy.com/api/v1').replace(/\/$/, '');

async function gw(path, opt = {}) {
  const r = await fetch(GW_BASE + path, {
    ...opt,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.KASKUY_API_KEY}`, ...(opt.headers || {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error((j.error && j.error.message) || `Gateway error ${r.status}`);
  return j.data;
}

function capExpiresAt(gwExpiresAtMs, nowMs = Date.now()) {
  const parsed = Number(gwExpiresAtMs);
  if (Number.isFinite(parsed) && parsed > nowMs) {
    return Math.min(parsed, nowMs + QR_LOCK_MS);
  }
  return nowMs + QR_LOCK_MS;
}

function crc16ccitt(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function makeLockKey(parts) {
  return crypto.createHash('sha256').update(parts.map(x => String(x || '')).join('|')).digest('hex').slice(0, 28);
}

function normalizeIdentityKey({ uid, email, clientSessionId, orderId }) {
  const cleanUid = String(uid || '').trim();
  if (cleanUid) return `uid:${cleanUid}`;
  const e = String(email || '').trim().toLowerCase();
  const placeholderEmails = new Set(['', '-', 'siswa@cendekia.id', 'member@cendekia.id', 'siswa@cendekiaaksara.com']);
  if (e && !placeholderEmails.has(e) && e.includes('@')) return `email:${e}`;
  const sid = String(clientSessionId || '').trim();
  if (sid) return `sid:${sid}`;
  if (orderId) return `ord:${String(orderId).trim()}`;
  return '';
}

// POST /payments  (Idempotency-Key wajib; invoice unik per merchant)
async function gwCreate({ orderId, amount, description }) {
  const nowMs = Date.now();
  const d = await gw('/payments', {
    method: 'POST',
    headers: { 'Idempotency-Key': orderId },
    body: JSON.stringify({ invoice: orderId, amount, description, expires_in: QR_EXPIRE_SECONDS }), // 15 menit (900 detik)
  });
  return {
    gatewayId: d.payment_id,
    qrString: d.qr_string || null,
    qrImage: d.qr_url || null,
    amount: Number(d.total_amount),                  // sudah termasuk kode unik dari gateway
    expiresAtMs: capExpiresAt(d.expires_at ? new Date(d.expires_at).getTime() : 0, nowMs),
    createdAtMs: nowMs
  };
}

// GET /payments/{payment_id} -> parse detail status, nominal masuk nyata, & metadata gateway
function parseGatewayPayloadDetails(d = {}, fallbackPaymentId = '') {
  const rawStatus = String(d.status || d.transaction_status || 'PENDING');
  const gatewayAmount = [d.total_amount, d.amount, d.nominal]
    .map(Number)
    .find(v => Number.isFinite(v) && v > 0);
  const receivedRaw = [d.paid_amount, d.amount_received, d.received_amount, d.settled_amount, d.gross_amount, d.total_amount, d.amount]
    .map(Number)
    .find(v => Number.isFinite(v) && v > 0);
  const normSt = normalizePayStatus(rawStatus);
  const paidFlag = normSt === 'paid';
  const gatewayMeta = {
    paymentId: String(d.payment_id || d.id || fallbackPaymentId || ''),
    referenceId: String(d.reference_id || d.invoice || d.order_id || ''),
    paymentMethod: String(d.payment_method || d.channel || d.issuer || d.bank || d.ewallet || 'QRIS'),
    issuer: String(d.issuer || d.bank || d.ewallet || d.wallet || ''),
    payerName: String(d.payer_name || d.sender_name || d.customer_name || d.account_name || ''),
    rrn: String(d.rrn || d.reference_number || d.trx_id || ''),
    paidAtRaw: String(d.paid_at || d.settled_at || ''),
    refundStatusRaw: String(d.refund_status || '')
  };
  return {
    status: rawStatus,
    normStatus: normSt,
    paid: paidFlag,
    amount: gatewayAmount || 0,
    receivedAmount: receivedRaw ?? gatewayAmount ?? null,
    gatewayMeta
  };
}

async function gwStatus(paymentId) {
  const d = await gw('/payments/' + encodeURIComponent(paymentId));
  return parseGatewayPayloadDetails(d, paymentId);
}

function normalizePayStatus(raw) {
  const s = String(raw || 'pending').toLowerCase().trim();
  if (s === 'paid' || s === 'completed' || s === 'settled' || s === 'lunas' || s === 'success') return 'paid';
  if (s === 'paid_fallback') return 'paid_fallback';
  if (s === 'refunded' || s === 'refund_completed' || s === 'dikembalikan') return 'refunded';
  if (s === 'refund_processing' || s === 'refund_pending' || s === 'auto_refund' || s === 'refund_dispatched') return 'refund_processing';
  if (s === 'underpaid' || s === 'overpaid' || s === 'mismatch' || s === 'amount_mismatch' || s === 'rejected_mismatch') return 'rejected_mismatch';
  if (s === 'rejected_duplicate' || s === 'duplicate') return 'rejected_duplicate';
  if (s === 'rejected_cancelled' || s === 'rejected_expired') return s;
  if (s === 'cancelled' || s === 'canceled' || s === 'dibatalkan') return 'cancelled';
  if (s === 'expired' || s === 'kedaluwarsa') return 'expired';
  if (s === 'failed' || s === 'gagal' || s === 'rejected') return 'failed';
  return 'pending';
}

function isAdminEmailAddress(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  if (e === 'admin@ac.id') return true;
  const at = e.indexOf('@');
  if (at < 1) return false;
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  if (domain !== 'ac.id' && !domain.endsWith('.ac.id')) return false;
  return local === 'admin'
    || /^admin([._+-]|\d|$)/.test(local)
    || /(^|[._+-])admin(\d*)$/.test(local)
    || local === 'superadmin';
}

async function verifyAdminCaller(req) {
  if (!db) throw Object.assign(new Error('Database belum aktif'), { statusCode: 500 });
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) throw Object.assign(new Error('Autentikasi admin diperlukan.'), { statusCode: 401 });
  const decoded = await admin.auth().verifyIdToken(token);
  const allowList = (process.env.ADMIN_UID_ALLOWLIST || '').split(',').map(s => s.trim()).filter(Boolean);
  const userSnap = await db.doc('users/' + decoded.uid).get();
  const uData = userSnap.exists ? (userSnap.data() || {}) : {};
  const email = String(decoded.email || uData.email || '').trim().toLowerCase();
  const emailAdmin = isAdminEmailAddress(email);
  const role = emailAdmin ? 'admin' : String(uData.role || '').toLowerCase();
  if (role !== 'admin' && role !== 'pengajar' && !allowList.includes(decoded.uid) && !emailAdmin) {
    throw Object.assign(new Error('Akses ditolak: akun bukan Admin/Pengajar.'), { statusCode: 403 });
  }
  return { uid: decoded.uid, name: uData.name || decoded.name || 'Admin', email, role };
}

function formatRpServer(num) {
  return 'Rp ' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

function toMs(val) {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val.seconds) return val.seconds * 1000;
  if (typeof val.toMillis === 'function') return val.toMillis();
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function triggerAutoRefundHook(orderId, payload) {
  const hookUrl = String(process.env.KASKUY_REFUND_URL || '').trim();
  if (!hookUrl) {
    return {
      attempted: false,
      refundStatus: 'needs_refund',
      note: 'Ditandai sistem untuk pengembalian dana otomatis/admin (QRIS langsung ke rekening merchant).'
    };
  }
  try {
    const r = await fetch(hookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.KASKUY_API_KEY ? { Authorization: `Bearer ${process.env.KASKUY_API_KEY}` } : {})
      },
      body: JSON.stringify({ orderId, ...payload }),
      signal: AbortSignal.timeout(5000)
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok !== false) {
      return {
        attempted: true,
        refundStatus: j.refunded ? 'refunded' : 'refund_processing',
        refundRef: j.refundRef || j.refund_id || '',
        note: j.message || 'Permintaan auto-refund terkirim ke webhook/acquirer.'
      };
    }
    return {
      attempted: true,
      refundStatus: 'needs_refund',
      note: j.error || `Webhook refund mengembalikan HTTP ${r.status}; perlu proses admin.`
    };
  } catch (err) {
    return {
      attempted: true,
      refundStatus: 'needs_refund',
      note: `Auto-refund endpoint gagal (${err.message}); masuk antrean refund admin.`
    };
  }
}

async function upsertPaymentAudit(orderId, patch = {}, timelineEvent = null) {
  if (!db || !orderId) return;
  try {
    const ref = db.doc('payment_audit/' + orderId);
    const snap = await ref.get();
    const cur = snap.exists ? (snap.data() || {}) : {};
    const prevTimeline = Array.isArray(cur.timeline) ? cur.timeline : [];
    const nextTimeline = timelineEvent
      ? [...prevTimeline.slice(-24), { atMs: Date.now(), ...timelineEvent }]
      : prevTimeline;

    const cleanPatch = Object.fromEntries(
      Object.entries(patch).filter(([, v]) => v !== undefined)
    );
    await ref.set({
      ...cleanPatch,
      orderId,
      timeline: nextTimeline,
      createdAtMs: cur.createdAtMs || cleanPatch.createdAtMs || Date.now(),
      updatedAtMs: Date.now(),
      updatedAt: FV ? FV.serverTimestamp() : new Date()
    }, { merge: true });
  } catch (err) {
    console.warn('upsertPaymentAudit warn:', err.message);
  }
}

async function syncConfirmedFinanceLog(orderId, data = {}) {
  if (!db || !orderId) return;
  try {
    const ref = db.doc('finance_logs/' + orderId);
    const existing = await ref.get();
    const prev = existing.exists ? (existing.data() || {}) : {};
    await ref.set({
      orderId,
      gatewayId: data.gatewayId || prev.gatewayId || '',
      studentName: data.payerName || data.studentName || data.userName || prev.studentName || 'Pembayar Cendekia',
      studentEmail: data.payerEmail || data.userEmail || prev.studentEmail || '',
      studentPhone: data.payerPhone || data.userPhone || prev.studentPhone || '',
      studentUid: data.payerUid || data.uid || prev.studentUid || '',
      semester: data.payerSemester || data.semester || prev.semester || '-',
      baseAmount: Number(data.baseAmount ?? prev.baseAmount ?? 0),
      adminFee: Number(data.adminFee ?? prev.adminFee ?? 0),
      uniqueCode: Number(data.uniqueCode ?? prev.uniqueCode ?? 0),
      expectedAmount: Number(data.expectedAmount ?? data.amount ?? prev.expectedAmount ?? 0),
      receivedAmount: Number(data.receivedAmount ?? data.amount ?? prev.receivedAmount ?? 0),
      amount: Number(data.amount ?? data.receivedAmount ?? data.expectedAmount ?? prev.amount ?? 0),
      type: data.type || data.label || data.packageName || prev.type || 'Pembayaran QRIS Otomatis',
      channel: data.channel || data.sourceChannel || prev.channel || 'qris',
      lineItems: Array.isArray(data.lineItems) ? data.lineItems : (prev.lineItems || []),
      adminName: data.adminName || prev.adminName || 'Sistem Otomatis (KasKuy QRIS)',
      status: 'LUNAS',
      verifiedByGateway: data.verifiedByGateway !== false,
      createdAtMs: prev.createdAtMs || data.paidAtMs || Date.now(),
      timestamp: prev.timestamp || (FV ? FV.serverTimestamp() : new Date())
    }, { merge: true });
  } catch (err) {
    console.warn('syncConfirmedFinanceLog warn:', err.message);
  }
}

function evaluateGatewayOutcome({ savedOrder = {}, gw = {}, nowMs = Date.now() }) {
  const expectedAmount = Math.round(Number(savedOrder.expectedAmount ?? savedOrder.amount ?? 0));
  const savedStatus = normalizePayStatus(savedOrder.status);
  const normGw = gw.normStatus || normalizePayStatus(gw.status);
  const receivedRaw = Number(gw.receivedAmount ?? gw.amount ?? 0);
  const hasReceived = Number.isFinite(receivedRaw) && receivedRaw > 0;
  const gwPayId = String(gw.gatewayMeta?.paymentId || '');
  const savedPayId = String(savedOrder.gatewayId || '');

  if (normGw === 'refunded' || String(gw.gatewayMeta?.refundStatusRaw || '').toLowerCase() === 'refunded') {
    return {
      outcome: 'refunded',
      status: 'refunded',
      paid: false,
      expectedAmount,
      receivedAmount: hasReceived ? receivedRaw : expectedAmount,
      deltaAmount: 0,
      needsRefund: false,
      refundStatus: 'refunded',
      rejectionReason: savedOrder.rejectionReason || 'Dana dikembalikan oleh gateway'
    };
  }
  if (normGw === 'refund_processing') {
    return {
      outcome: 'refund_processing',
      status: 'refund_processing',
      paid: false,
      expectedAmount,
      receivedAmount: hasReceived ? receivedRaw : expectedAmount,
      deltaAmount: 0,
      needsRefund: true,
      refundStatus: 'refund_processing'
    };
  }

  // Tolak otomatis jika gateway melaporkan mismatch / underpaid / overpaid ATAU nominal masuk != tagihan
  if (normGw === 'rejected_mismatch' || ((gw.paid || normGw === 'paid') && hasReceived && expectedAmount > 0 && Math.round(receivedRaw) !== expectedAmount)) {
    const rec = hasReceived ? Math.round(receivedRaw) : expectedAmount;
    const delta = rec - expectedAmount;
    const reason = delta < 0
      ? `Dana masuk (${formatRpServer(rec)}) kurang dari tagihan wajib (${formatRpServer(expectedAmount)}), kurang ${formatRpServer(Math.abs(delta))}. Ditolak otomatis oleh sistem.`
      : delta > 0
        ? `Dana masuk (${formatRpServer(rec)}) melebihi tagihan wajib (${formatRpServer(expectedAmount)}), lebih ${formatRpServer(delta)}. Ditolak otomatis & ditandai pengembalian dana.`
        : `Nominal dana masuk dari gateway (${formatRpServer(rec)}) tidak sesuai tagihan (${formatRpServer(expectedAmount)}). Ditolak otomatis oleh sistem.`;
    return {
      outcome: 'rejected',
      status: 'rejected_mismatch',
      paid: false,
      rejected: true,
      expectedAmount,
      receivedAmount: rec,
      deltaAmount: delta,
      needsRefund: true,
      refundAmount: rec,
      rejectionReason: reason
    };
  }

  // Tolak otomatis jika pembayaran masuk ke invoice yang sudah dibatalkan atau pembayaran ganda beda payment_id
  if ((gw.paid || normGw === 'paid') && (savedStatus === 'cancelled' || savedStatus === 'rejected_mismatch' || savedStatus === 'rejected_cancelled')) {
    const rec = hasReceived ? Math.round(receivedRaw) : expectedAmount;
    return {
      outcome: 'rejected',
      status: 'rejected_cancelled',
      paid: false,
      rejected: true,
      expectedAmount,
      receivedAmount: rec,
      deltaAmount: rec - expectedAmount,
      needsRefund: true,
      refundAmount: rec,
      rejectionReason: `Dana masuk (${formatRpServer(rec)}) pada invoice yang sudah dibatalkan/ditolak. Ditolak sistem & wajib dikembalikan.`
    };
  }

  if ((gw.paid || normGw === 'paid') && (savedStatus === 'paid' || savedStatus === 'paid_fallback') && gwPayId && savedPayId && gwPayId !== savedPayId) {
    const rec = hasReceived ? Math.round(receivedRaw) : expectedAmount;
    return {
      outcome: 'rejected',
      status: 'rejected_duplicate',
      paid: false,
      rejected: true,
      expectedAmount,
      receivedAmount: rec,
      deltaAmount: 0,
      needsRefund: true,
      refundAmount: rec,
      rejectionReason: `Terdeteksi pembayaran ganda (${gwPayId}) untuk invoice yang sudah lunas (${savedPayId}). Dana ${formatRpServer(rec)} wajib dikembalikan.`
    };
  }

  if (gw.paid || normGw === 'paid') {
    const rec = hasReceived ? Math.round(receivedRaw) : expectedAmount;
    return {
      outcome: 'paid',
      status: 'paid',
      paid: true,
      rejected: false,
      expectedAmount,
      receivedAmount: rec,
      deltaAmount: 0,
      needsRefund: false,
      refundStatus: 'none',
      paidAtMs: nowMs
    };
  }

  if (normGw === 'expired' || normGw === 'failed' || normGw === 'cancelled') {
    return {
      outcome: 'terminal_unpaid',
      status: normGw,
      paid: false,
      rejected: normGw === 'failed',
      expectedAmount,
      receivedAmount: 0,
      deltaAmount: 0,
      needsRefund: false
    };
  }

  return {
    outcome: 'pending',
    status: 'pending',
    paid: false,
    rejected: false,
    expectedAmount,
    receivedAmount: 0,
    deltaAmount: 0,
    needsRefund: false
  };
}

async function reconcileSourceOrder({ collectionName, lockCollectionName, orderId, savedOrder = {}, gw, sourceChannel, payerFallback = {} }) {
  const evalRes = evaluateGatewayOutcome({ savedOrder, gw });
  const gMeta = gw?.gatewayMeta || {};
  const label = savedOrder.packageName || savedOrder.formTitle || savedOrder.label || payerFallback.label || 'Pembayaran QRIS';
  const payerName = gMeta.payerName || savedOrder.userName || savedOrder.responderName || payerFallback.userName || 'Pembayar Cendekia';
  const payerEmail = savedOrder.userEmail || savedOrder.responderEmail || payerFallback.userEmail || '';
  const payerPhone = savedOrder.userPhone || payerFallback.userPhone || '';
  const payerUid = savedOrder.uid || payerFallback.uid || '';

  if (evalRes.outcome === 'paid') {
    if (db && orderId) {
      await db.doc(`${collectionName}/${orderId}`).set({
        status: 'paid',
        receivedAmount: evalRes.receivedAmount,
        expectedAmount: evalRes.expectedAmount,
        deltaAmount: 0,
        gatewayMeta: gMeta,
        needsRefund: false,
        refundStatus: 'none',
        paidAtMs: evalRes.paidAtMs,
        paidAt: FV ? FV.serverTimestamp() : new Date(),
        updatedAt: FV ? FV.serverTimestamp() : new Date()
      }, { merge: true }).catch(() => {});
      await releaseLockDoc(lockCollectionName, savedOrder.lockKey);
      await upsertPaymentAudit(orderId, {
        sourceCollection: collectionName,
        sourceChannel,
        gatewayId: savedOrder.gatewayId || gMeta.paymentId || '',
        payerName,
        payerEmail,
        payerPhone,
        payerUid,
        payerBank: gMeta.issuer || gMeta.paymentMethod || '',
        rrn: gMeta.rrn || '',
        gatewayMeta: gMeta,
        baseAmount: savedOrder.baseAmount || 0,
        adminFee: savedOrder.adminFee || 0,
        uniqueCode: savedOrder.uniqueCode || 0,
        expectedAmount: evalRes.expectedAmount,
        receivedAmount: evalRes.receivedAmount,
        deltaAmount: 0,
        amount: evalRes.receivedAmount,
        lineItems: savedOrder.lineItems || [],
        label,
        status: 'paid',
        systemDecision: 'DITERIMA OTOMATIS (NOMINAL SESUAI)',
        rejectionReason: '',
        needsRefund: false,
        refundStatus: 'none',
        paidAtMs: evalRes.paidAtMs,
        expiresAtMs: savedOrder.expiresAtMs || 0
      }, {
        status: 'paid',
        title: 'Pembayaran Diverifikasi Lunas',
        detail: `Dana masuk ${formatRpServer(evalRes.receivedAmount)} cocok dengan tagihan ${formatRpServer(evalRes.expectedAmount)} via ${gMeta.issuer || gMeta.paymentMethod || 'QRIS KasKuy'}.`,
        expectedAmount: evalRes.expectedAmount,
        receivedAmount: evalRes.receivedAmount,
        actor: 'KasKuy Gateway'
      });
      await syncConfirmedFinanceLog(orderId, {
        gatewayId: savedOrder.gatewayId || gMeta.paymentId || '',
        payerName,
        payerEmail,
        payerPhone,
        payerUid,
        semester: savedOrder.semester || '-',
        baseAmount: savedOrder.baseAmount || 0,
        adminFee: savedOrder.adminFee || 0,
        uniqueCode: savedOrder.uniqueCode || 0,
        expectedAmount: evalRes.expectedAmount,
        receivedAmount: evalRes.receivedAmount,
        amount: evalRes.receivedAmount,
        type: label,
        channel: sourceChannel,
        lineItems: savedOrder.lineItems || [],
        paidAtMs: evalRes.paidAtMs
      });
      await recordPaymentNotification(orderId, 'paid', {
        packageName: label,
        userName: payerName,
        userEmail: payerEmail,
        userPhone: payerPhone,
        uid: payerUid,
        amount: evalRes.receivedAmount,
        source: sourceChannel
      });
    }
    return { paid: true, rejected: false, status: 'PAID', amount: evalRes.receivedAmount, uniqueCode: savedOrder.uniqueCode || 0, evalRes };
  }

  if (evalRes.outcome === 'rejected') {
    const hookRes = await triggerAutoRefundHook(orderId, {
      gatewayId: savedOrder.gatewayId || gMeta.paymentId || '',
      expectedAmount: evalRes.expectedAmount,
      receivedAmount: evalRes.receivedAmount,
      deltaAmount: evalRes.deltaAmount,
      reason: evalRes.rejectionReason,
      payerName,
      payerEmail,
      payerPhone
    });
    if (db && orderId) {
      await db.doc(`${collectionName}/${orderId}`).set({
        status: evalRes.status,
        receivedAmount: evalRes.receivedAmount,
        expectedAmount: evalRes.expectedAmount,
        deltaAmount: evalRes.deltaAmount,
        gatewayMeta: gMeta,
        rejectionReason: evalRes.rejectionReason,
        needsRefund: true,
        refundStatus: hookRes.refundStatus,
        refundAmount: evalRes.refundAmount,
        refundReason: evalRes.rejectionReason,
        refundRef: hookRes.refundRef || '',
        refundNote: hookRes.note,
        rejectedAtMs: Date.now(),
        updatedAt: FV ? FV.serverTimestamp() : new Date()
      }, { merge: true }).catch(() => {});
      await releaseLockDoc(lockCollectionName, savedOrder.lockKey);
      await upsertPaymentAudit(orderId, {
        sourceCollection: collectionName,
        sourceChannel,
        gatewayId: savedOrder.gatewayId || gMeta.paymentId || '',
        payerName,
        payerEmail,
        payerPhone,
        payerUid,
        payerBank: gMeta.issuer || gMeta.paymentMethod || '',
        rrn: gMeta.rrn || '',
        gatewayMeta: gMeta,
        baseAmount: savedOrder.baseAmount || 0,
        adminFee: savedOrder.adminFee || 0,
        uniqueCode: savedOrder.uniqueCode || 0,
        expectedAmount: evalRes.expectedAmount,
        receivedAmount: evalRes.receivedAmount,
        deltaAmount: evalRes.deltaAmount,
        amount: evalRes.receivedAmount,
        lineItems: savedOrder.lineItems || [],
        label,
        status: evalRes.status,
        systemDecision: 'DITOLAK OTOMATIS (PERLU PENGEMBALIAN DANA)',
        rejectionReason: evalRes.rejectionReason,
        needsRefund: hookRes.refundStatus !== 'refunded',
        refundStatus: hookRes.refundStatus,
        refundAmount: evalRes.refundAmount,
        refundReason: evalRes.rejectionReason,
        refundRef: hookRes.refundRef || '',
        refundNote: hookRes.note,
        rejectedAtMs: Date.now(),
        expiresAtMs: savedOrder.expiresAtMs || 0
      }, {
        status: evalRes.status,
        title: 'Ditolak Sistem • Antre Pengembalian Dana',
        detail: `${evalRes.rejectionReason} Status refund: ${hookRes.refundStatus}.`,
        expectedAmount: evalRes.expectedAmount,
        receivedAmount: evalRes.receivedAmount,
        actor: 'Sistem Validasi Otomatis'
      });
      await recordPaymentNotification(orderId, evalRes.status, {
        packageName: `[DITOLAK / PERLU REFUND] ${label}`,
        userName: payerName,
        userEmail: payerEmail,
        userPhone: payerPhone,
        uid: payerUid,
        amount: evalRes.receivedAmount,
        source: sourceChannel,
        reason: evalRes.rejectionReason
      });
    }
    return {
      paid: false,
      rejected: true,
      needsRefund: true,
      refundStatus: hookRes.refundStatus,
      status: evalRes.status.toUpperCase(),
      expectedAmount: evalRes.expectedAmount,
      receivedAmount: evalRes.receivedAmount,
      deltaAmount: evalRes.deltaAmount,
      rejectionReason: evalRes.rejectionReason,
      amount: evalRes.receivedAmount,
      evalRes
    };
  }

  if (evalRes.outcome === 'refunded' || evalRes.outcome === 'refund_processing') {
    if (db && orderId) {
      await db.doc(`${collectionName}/${orderId}`).set({
        refundStatus: evalRes.refundStatus,
        needsRefund: evalRes.needsRefund,
        refundedAtMs: evalRes.outcome === 'refunded' ? Date.now() : undefined,
        updatedAt: FV ? FV.serverTimestamp() : new Date()
      }, { merge: true }).catch(() => {});
      await upsertPaymentAudit(orderId, {
        refundStatus: evalRes.refundStatus,
        needsRefund: evalRes.needsRefund,
        refundAmount: evalRes.receivedAmount,
        refundedAtMs: evalRes.outcome === 'refunded' ? Date.now() : undefined
      }, {
        status: evalRes.refundStatus,
        title: evalRes.outcome === 'refunded' ? 'Dana Dikembalikan (Gateway)' : 'Pengembalian Dana Diproses',
        detail: `Gateway melaporkan status pengembalian ${evalRes.refundStatus} sebesar ${formatRpServer(evalRes.receivedAmount)}.`,
        actor: 'KasKuy Gateway'
      });
    }
    return { paid: false, rejected: true, status: evalRes.status.toUpperCase(), amount: evalRes.receivedAmount, evalRes };
  }

  if (evalRes.outcome === 'terminal_unpaid') {
    if (db && orderId) {
      await db.doc(`${collectionName}/${orderId}`).set({
        status: evalRes.status,
        updatedAt: FV ? FV.serverTimestamp() : new Date()
      }, { merge: true }).catch(() => {});
      await releaseLockDoc(lockCollectionName, savedOrder.lockKey);
      await upsertPaymentAudit(orderId, {
        status: evalRes.status,
        systemDecision: evalRes.status === 'expired' ? 'KEDALUWARSA (> 15 MENIT)' : (evalRes.status === 'cancelled' ? 'DIBATALKAN' : 'GAGAL DI GATEWAY')
      }, {
        status: evalRes.status,
        title: `Transaksi ${evalRes.status.toUpperCase()}`,
        detail: `Status gateway diperbarui menjadi ${evalRes.status.toUpperCase()}.`,
        actor: 'KasKuy Gateway'
      });
      await recordPaymentNotification(orderId, evalRes.status, {
        packageName: label,
        userName: payerName,
        userEmail: payerEmail,
        userPhone: payerPhone,
        uid: payerUid,
        amount: evalRes.expectedAmount,
        source: sourceChannel
      });
    }
    return { paid: false, rejected: evalRes.rejected, status: evalRes.status.toUpperCase(), amount: evalRes.expectedAmount, evalRes };
  }

  return { paid: false, rejected: false, status: gw.status || 'PENDING', amount: evalRes.expectedAmount, uniqueCode: savedOrder.uniqueCode || 0, evalRes };
}

async function recordPaymentNotification(orderId, status, extra = {}) {
  if (!db || !orderId) return;
  try {
    const cleanStatus = normalizePayStatus(status);
    await db.doc('payment_notifications/' + orderId).set({
      orderId,
      status: cleanStatus,
      packageName: extra.packageName || 'Pembayaran Cendekia',
      userName: extra.userName || 'Siswa Cendekia',
      userEmail: extra.userEmail || '',
      userPhone: extra.userPhone || '',
      uid: extra.uid || '',
      amount: Number(extra.amount) || 0,
      source: extra.source || 'qris',
      reason: extra.reason || '',
      readByAdmin: false,
      createdAtMs: Date.now(),
      updatedAt: FV ? FV.serverTimestamp() : new Date()
    }, { merge: true });
  } catch (err) {
    console.warn('recordPaymentNotification warn:', err.message);
  }
}

/* ===== util ===== */
const readRaw = (req) => new Promise((ok, no) => { let b = ''; req.on('data', c => b += c); req.on('end', () => ok(b)); req.on('error', no); });

function nominalCicilan2(user) {
  const due = user.sem3_cicilan2_due && user.sem3_cicilan2_due.toDate ? user.sem3_cicilan2_due.toDate() : null;
  if (!due) return BIAYA_CICILAN;
  const selisih = Date.now() - due.getTime();
  if (selisih <= MINGGU) return BIAYA_CICILAN;
  return Math.round(BIAYA_CICILAN * Math.pow(1 + DENDA, Math.floor(selisih / MINGGU)));
}

/* ===== action: create (Untuk Siswa Terdaftar / payment.html) ===== */
async function handleCreate(req, res, raw) {
  if (!db) return res.status(500).json({ error: 'Database belum dikonfigurasi' });
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const { uid } = await admin.auth().verifyIdToken(token);
  const ref = db.doc('users/' + uid);
  const user = (await ref.get()).data();
  const sem = parseInt(String(user.semester || 1).replace(/\D/g, '')) || 1;
  const stageReq = (JSON.parse(raw || '{}').stage) || '';

  let amount, label, stage;
  if (sem < 3) {
    if (user.statusPembayaran === 'Lunas') return res.status(400).json({ error: 'Sudah lunas' });
    const n = (await db.collection('exams').where('status', '==', 'active').get()).size;
    amount = n * 1000; label = 'Uang Ujian'; stage = 'ujian';
  } else {
    const st = user.sem3_status || 'belum';
    if (st === 'lunas') return res.status(400).json({ error: 'Sudah lunas' });
    if (st === 'cicilan1_lunas') { amount = nominalCicilan2(user); label = 'Pelunasan Cicilan Tahap 2'; stage = 'cicilan2'; }
    else if (stageReq === 'cicilan1') { amount = BIAYA_CICILAN; label = 'Cicilan Tahap 1 (50%)'; stage = 'cicilan1'; }
    else if (stageReq === 'lunas') { amount = BIAYA_LUNAS; label = 'Lunas Penuh'; stage = 'lunas'; }
    else return res.status(400).json({ error: 'Tahap tidak valid' });
  }
  if (!amount) return res.status(400).json({ error: 'Tidak ada tagihan aktif' });

  const p = user.pendingInvoice;
  if (p && p.orderId) {
    // Selalu sinkronkan status ke gateway terlebih dahulu sebelum memutuskan kedaluwarsa/buat baru
    const chk = await settle(p.orderId).catch(() => ({ paid: false }));
    if (chk && chk.paid) {
      return res.json({
        ok: true,
        paid: true,
        status: 'PAID',
        orderId: p.orderId,
        gatewayId: p.gatewayId || '',
        label: p.label || label,
        baseAmount: p.baseAmount || amount,
        uniqueCode: p.uniqueCode ?? Math.max(0, Number(p.amount) - Number(p.baseAmount || amount)),
        amount: p.amount,
        totalAmount: p.amount
      });
    }
    const chkSt = String(chk?.status || '').toUpperCase();
    const stillValid = !chk?.rejected
      && Number(p.expiresAtMs) > Date.now()
      && !['EXPIRED', 'FAILED', 'CANCELLED', 'REJECTED_MISMATCH', 'REJECTED_CANCELLED', 'REJECTED_DUPLICATE'].includes(chkSt);
    if (stillValid) {
      // KUNCI KETAT 15 MENIT: Tidak boleh membuat QR/kode unik baru selama tagihan aktif masih berlaku
      return res.json({
        ok: true,
        resumed: true,
        lockedPending: true,
        orderId: p.orderId,
        gatewayId: p.gatewayId || '',
        stage: p.stage || stage,
        label: p.label || label,
        baseAmount: p.baseAmount || amount,
        uniqueCode: p.uniqueCode ?? Math.max(0, Number(p.amount) - Number(p.baseAmount || amount)),
        amount: p.amount,
        totalAmount: p.amount,
        qrImage: p.qrImage || null,
        qrString: p.qrString || null,
        expiresAtMs: p.expiresAtMs,
        createdAtMs: p.createdAtMs || (Number(p.expiresAtMs) - QR_LOCK_MS)
      });
    }
    if (!chk?.rejected) {
      // Sudah melewati 15 menit & belum dibayar -> tandai kedaluwarsa sebelum membuat invoice baru
      await db.doc('payments/' + p.orderId).set({ status: 'expired', updatedAt: FV.serverTimestamp() }, { merge: true }).catch(() => {});
      await upsertPaymentAudit(p.orderId, {
        status: 'expired',
        systemDecision: 'KEDALUWARSA (> 15 MENIT)'
      }, {
        status: 'expired',
        title: 'Kedaluwarsa Setelah 15 Menit',
        detail: `Invoice ${p.orderId} melewati batas 15 menit tanpa pembayaran.`,
        actor: 'Sistem Kunci 15 Menit'
      });
    }
  }

  const nowMs = Date.now();
  const orderId = `CA-${uid.slice(0, 6)}-${nowMs}`;
  let inv;
  let uniqueCode = 0;
  if (process.env.KASKUY_API_KEY) {
    inv = await gwCreate({ orderId, amount, description: label });
    uniqueCode = Math.max(0, Number(inv.amount) - amount);
  } else {
    uniqueCode = Math.floor(100 + Math.random() * 899);
    const totalAmount = amount + uniqueCode;
    inv = {
      gatewayId: 'SIM-' + nowMs,
      qrString: buildFallbackQrisString(orderId, totalAmount),
      qrImage: null,
      amount: totalAmount,
      expiresAtMs: nowMs + QR_LOCK_MS,
      createdAtMs: nowMs
    };
  }

  const sourceChannel = sem < 3 ? 'ujian' : 'sem3';
  const rec = {
    orderId,
    gatewayId: inv.gatewayId,
    stage,
    sourceChannel,
    baseAmount: amount,
    uniqueCode,
    expectedAmount: inv.amount,
    amount: inv.amount,
    qrImage: inv.qrImage,
    qrString: inv.qrString,
    expiresAtMs: inv.expiresAtMs,
    createdAtMs: inv.createdAtMs || nowMs,
    label
  };

  await db.doc('payments/' + orderId).set({
    uid,
    userName: user.name || 'Siswa Cendekia',
    userEmail: user.email || '',
    userPhone: user.phone || '',
    semester: user.semester || sem,
    needsRefund: false,
    refundStatus: 'none',
    ...rec,
    status: 'pending',
    createdAt: FV.serverTimestamp()
  });
  await ref.update(sem >= 3
    ? { pendingInvoice: rec, sem3_paymentStatus: 'waiting', sem3_pendingAmount: inv.amount, sem3_pendingStage: stage }
    : { pendingInvoice: rec, paymentStatus: 'waiting', pendingAmount: inv.amount });

  await upsertPaymentAudit(orderId, {
    sourceCollection: 'payments',
    sourceChannel,
    gatewayId: inv.gatewayId,
    payerName: user.name || 'Siswa Cendekia',
    payerEmail: user.email || '',
    payerPhone: user.phone || '',
    payerUid: uid,
    payerSemester: user.semester || sem,
    baseAmount: amount,
    adminFee: 0,
    uniqueCode,
    expectedAmount: inv.amount,
    receivedAmount: 0,
    deltaAmount: 0,
    amount: inv.amount,
    label,
    status: 'pending',
    systemDecision: 'MENUNGGU PEMBAYARAN (TERKUNCI 15 MENIT)',
    needsRefund: false,
    refundStatus: 'none',
    expiresAtMs: inv.expiresAtMs,
    createdAtMs: rec.createdAtMs
  }, {
    status: 'pending',
    title: 'Kode QRIS Dibuat',
    detail: `Tagihan ${label} sebesar ${formatRpServer(inv.amount)} (pokok ${formatRpServer(amount)} + kode unik Rp ${uniqueCode}) diterbitkan untuk ${user.name || uid}.`,
    expectedAmount: inv.amount,
    receivedAmount: 0,
    actor: 'Sistem QRIS Cendekia'
  });

  await recordPaymentNotification(orderId, 'pending', {
    packageName: label,
    userName: user.name || 'Siswa Cendekia',
    userEmail: user.email || '',
    userPhone: user.phone || '',
    uid,
    amount: inv.amount,
    source: sourceChannel
  });

  res.json({ ok: true, orderId, gatewayId: inv.gatewayId, stage, label, baseAmount: amount, uniqueCode, amount: inv.amount, totalAmount: inv.amount, qrImage: inv.qrImage, qrString: inv.qrString, expiresAtMs: inv.expiresAtMs, createdAtMs: rec.createdAtMs });
}

async function releaseLockDoc(collectionName, lockKey) {
  if (!db || !lockKey) return;
  try {
    await db.doc(`${collectionName}/${lockKey}`).delete();
  } catch (_) {}
}

/* ===== action: create-checkout (Untuk Form Checkout & Upgrade / payment-checkout.html & langganan.html) ===== */
async function handleCreateCheckout(req, res, raw) {
  const body = JSON.parse(raw || '{}');
  const baseAmount = parseInt(body.amount) || 5000;
  const packageName = body.packageName || 'Paket Belajar Literasi';
  const userName = body.userName || 'Siswa Cendekia';
  const userEmail = body.userEmail || 'siswa@cendekia.id';
  const userPhone = body.userPhone || '-';
  const payerUid = String(body.uid || '').trim();
  const sourceChannel = /denda|withdrawal/i.test(packageName)
    ? 'denda'
    : (/upgrade|perpanjang|member/i.test(packageName) ? 'upgrade' : 'checkout');
  const requestedOrderId = String(body.orderId || '').trim();
  const identityKey = normalizeIdentityKey({
    uid: body.uid,
    email: userEmail,
    clientSessionId: body.clientSessionId,
    orderId: requestedOrderId
  });
  const lockKey = identityKey ? makeLockKey(['checkout', identityKey]) : '';

  // 1. Cek invoice aktif yang sedang terkunci (berdasarkan lockKey identitas ATAU orderId)
  let existingOrder = null;
  if (db) {
    try {
      if (lockKey) {
        const lSnap = await db.doc('checkout_locks/' + lockKey).get();
        if (lSnap.exists && lSnap.data()?.orderId) {
          const oSnap = await db.doc('checkout_orders/' + lSnap.data().orderId).get();
          if (oSnap.exists) existingOrder = oSnap.data();
        }
      }
      if (!existingOrder && requestedOrderId) {
        const oSnap = await db.doc('checkout_orders/' + requestedOrderId).get();
        if (oSnap.exists) existingOrder = oSnap.data();
      }
    } catch (e) {
      console.warn('Read checkout lock warn:', e.message);
    }
  }

  if (existingOrder) {
    const savedSt = normalizePayStatus(existingOrder.status);
    if (savedSt === 'paid') {
      await releaseLockDoc('checkout_locks', lockKey || existingOrder.lockKey);
      return res.json({
        ok: true,
        paid: true,
        status: 'PAID',
        resumed: true,
        orderId: existingOrder.orderId,
        gatewayId: existingOrder.gatewayId,
        baseAmount: existingOrder.baseAmount,
        uniqueCode: existingOrder.uniqueCode || 0,
        totalAmount: existingOrder.amount,
        amount: existingOrder.amount,
        qrImage: existingOrder.qrImage,
        qrString: existingOrder.qrString,
        expiresAtMs: existingOrder.expiresAtMs,
        createdAtMs: existingOrder.createdAtMs,
        packageName: existingOrder.packageName || packageName,
        label: existingOrder.packageName || packageName
      });
    }

    if (savedSt === 'pending') {
      // Cek status terkini ke KasKuy Gateway terlebih dahulu (penting bila user sudah bayar sesaat sebelum refresh!)
      const gId = existingOrder.gatewayId;
      if (gId && process.env.KASKUY_API_KEY && !String(gId).startsWith('SIM-')) {
        try {
          const st = await gwStatus(gId);
          const recRes = await reconcileSourceOrder({
            collectionName: 'checkout_orders',
            lockCollectionName: 'checkout_locks',
            orderId: existingOrder.orderId,
            savedOrder: existingOrder,
            gw: st,
            sourceChannel: existingOrder.sourceChannel || sourceChannel
          });
          if (recRes.paid) {
            return res.json({
              ok: true,
              paid: true,
              status: 'PAID',
              resumed: true,
              orderId: existingOrder.orderId,
              gatewayId: existingOrder.gatewayId,
              baseAmount: existingOrder.baseAmount,
              uniqueCode: existingOrder.uniqueCode || 0,
              totalAmount: recRes.amount || existingOrder.amount,
              amount: recRes.amount || existingOrder.amount,
              packageName: existingOrder.packageName || packageName,
              label: existingOrder.packageName || packageName
            });
          }
          if (recRes.rejected || recRes.status === 'EXPIRED' || recRes.status === 'FAILED' || recRes.status === 'CANCELLED') {
            existingOrder = null;
          }
        } catch (err) {
          console.warn('Kaskuy pre-check on create-checkout warn:', err.message);
        }
      }

      if (existingOrder && Number(existingOrder.expiresAtMs) > Date.now()) {
        // KUNCI KETAT 15 MENIT: Kembalikan persis invoice, kode unik, QRIS, dan sisa waktu yang sedang berjalan!
        return res.json({
          ok: true,
          resumed: true,
          lockedPending: true,
          orderId: existingOrder.orderId,
          gatewayId: existingOrder.gatewayId,
          baseAmount: existingOrder.baseAmount,
          uniqueCode: existingOrder.uniqueCode || 0,
          totalAmount: existingOrder.amount,
          amount: existingOrder.amount,
          qrImage: existingOrder.qrImage,
          qrString: existingOrder.qrString,
          expiresAtMs: existingOrder.expiresAtMs,
          createdAtMs: existingOrder.createdAtMs || (Number(existingOrder.expiresAtMs) - QR_LOCK_MS),
          packageName: existingOrder.packageName || packageName,
          label: existingOrder.packageName || packageName
        });
      }

      if (existingOrder && Number(existingOrder.expiresAtMs) <= Date.now()) {
        await db.doc('checkout_orders/' + existingOrder.orderId).set({ status: 'expired', updatedAt: FV ? FV.serverTimestamp() : new Date() }, { merge: true }).catch(() => {});
        await upsertPaymentAudit(existingOrder.orderId, {
          status: 'expired',
          systemDecision: 'KEDALUWARSA (> 15 MENIT)'
        }, {
          status: 'expired',
          title: 'Kedaluwarsa Setelah 15 Menit',
          detail: `Invoice ${existingOrder.orderId} melewati batas waktu 15 menit tanpa pembayaran.`,
          actor: 'Sistem Kunci 15 Menit'
        });
        await releaseLockDoc('checkout_locks', lockKey || existingOrder.lockKey);
      }
    } else if (savedSt === 'cancelled' || savedSt === 'expired' || savedSt === 'failed' || savedSt.startsWith('rejected')) {
      // Hanya buka kunci bila sudah melewati masa aktif 15 menit (atau sudah expired/failed/ditolak)
      if (savedSt === 'cancelled' && Number(existingOrder.expiresAtMs) > Date.now()) {
        return res.status(409).json({
          error: 'Tagihan sebelumnya masih terkunci dalam periode 15 menit. Silakan tunggu batas waktu QR berakhir.',
          lockedPending: true,
          expiresAtMs: existingOrder.expiresAtMs
        });
      }
      await releaseLockDoc('checkout_locks', lockKey || existingOrder.lockKey);
    }
  }

  const nowMs = Date.now();
  const orderId = (requestedOrderId && !existingOrder)
    ? requestedOrderId
    : `CHK-${nowMs.toString().slice(-6)}-${Math.floor(100 + Math.random() * 899)}`;

  let inv;
  let uniqueCode = 0;

  if (process.env.KASKUY_API_KEY) {
    try {
      inv = await gwCreate({ orderId, amount: baseAmount, description: `Cendekia: ${packageName}` });
      uniqueCode = Math.max(0, inv.amount - baseAmount);
    } catch (gwErr) {
      console.warn('Gateway create failed, using dynamic local QRIS:', gwErr.message);
      uniqueCode = Math.floor(100 + Math.random() * 899);
      const totalAmount = baseAmount + uniqueCode;
      inv = {
        gatewayId: 'SIM-' + nowMs,
        qrString: buildFallbackQrisString(orderId, totalAmount),
        qrImage: null,
        amount: totalAmount,
        expiresAtMs: nowMs + QR_LOCK_MS,
        createdAtMs: nowMs
      };
    }
  } else {
    uniqueCode = Math.floor(100 + Math.random() * 899);
    const totalAmount = baseAmount + uniqueCode;
    inv = {
      gatewayId: 'SIM-' + nowMs,
      qrString: buildFallbackQrisString(orderId, totalAmount),
      qrImage: null,
      amount: totalAmount,
      expiresAtMs: nowMs + QR_LOCK_MS,
      createdAtMs: nowMs
    };
  }

  const record = {
    orderId,
    gatewayId: inv.gatewayId,
    lockKey,
    uid: payerUid,
    sourceChannel,
    baseAmount,
    uniqueCode,
    expectedAmount: inv.amount,
    amount: inv.amount,
    qrImage: inv.qrImage,
    qrString: inv.qrString,
    expiresAtMs: inv.expiresAtMs,
    createdAtMs: inv.createdAtMs || nowMs,
    packageName,
    userName,
    userEmail,
    userPhone,
    needsRefund: false,
    refundStatus: 'none',
    status: 'pending',
    createdAt: FV ? FV.serverTimestamp() : new Date()
  };

  if (db) {
    try {
      await db.doc('checkout_orders/' + orderId).set(record);
      if (lockKey) {
        await db.doc('checkout_locks/' + lockKey).set({
          orderId,
          status: 'pending',
          expiresAtMs: inv.expiresAtMs,
          createdAtMs: record.createdAtMs,
          amount: inv.amount,
          updatedAt: FV ? FV.serverTimestamp() : new Date()
        });
      }
      await upsertPaymentAudit(orderId, {
        sourceCollection: 'checkout_orders',
        sourceChannel,
        gatewayId: inv.gatewayId,
        payerName: userName,
        payerEmail: userEmail,
        payerPhone: userPhone,
        payerUid,
        baseAmount,
        adminFee: 0,
        uniqueCode,
        expectedAmount: inv.amount,
        receivedAmount: 0,
        deltaAmount: 0,
        amount: inv.amount,
        label: packageName,
        status: 'pending',
        systemDecision: 'MENUNGGU PEMBAYARAN (TERKUNCI 15 MENIT)',
        needsRefund: false,
        refundStatus: 'none',
        expiresAtMs: inv.expiresAtMs,
        createdAtMs: record.createdAtMs
      }, {
        status: 'pending',
        title: 'Kode QRIS Diterbitkan',
        detail: `Tagihan ${packageName} sebesar ${formatRpServer(inv.amount)} (pokok ${formatRpServer(baseAmount)} + kode unik Rp ${uniqueCode}) untuk ${userName}.`,
        expectedAmount: inv.amount,
        receivedAmount: 0,
        actor: 'Sistem QRIS Cendekia'
      });
      await recordPaymentNotification(orderId, 'pending', {
        packageName,
        userName,
        userEmail,
        userPhone,
        uid: payerUid,
        amount: inv.amount,
        source: sourceChannel
      });
    } catch(err) {
      console.warn('Firestore write checkout_orders warning:', err.message);
    }
  }

  res.json({
    ok: true,
    orderId,
    gatewayId: inv.gatewayId,
    baseAmount,
    uniqueCode,
    totalAmount: inv.amount,
    amount: inv.amount,
    qrImage: inv.qrImage,
    qrString: inv.qrString,
    expiresAtMs: inv.expiresAtMs,
    createdAtMs: record.createdAtMs,
    packageName,
    label: packageName
  });
}

/* ===== action: check-checkout (Polling otomatis / manual cek checkout) ===== */
async function handleCheckCheckout(req, res, raw) {
  const body = JSON.parse(raw || '{}');
  const urlObj = new URL(req.url, 'http://x');
  const orderId = body.orderId || urlObj.searchParams.get('orderId');
  const gatewayId = body.gatewayId || urlObj.searchParams.get('gatewayId');

  if (!orderId && !gatewayId) return res.status(400).json({ error: 'orderId atau gatewayId wajib' });

  let existingOrder = null;
  if (db && orderId) {
    try {
      const snap = await db.doc('checkout_orders/' + orderId).get();
      if (snap.exists) {
        existingOrder = snap.data();
        const savedSt = normalizePayStatus(existingOrder.status);
        if (savedSt === 'paid') {
          await releaseLockDoc('checkout_locks', existingOrder.lockKey);
          return res.json({
            paid: true,
            status: 'PAID',
            orderId: existingOrder.orderId,
            amount: existingOrder.amount,
            uniqueCode: existingOrder.uniqueCode || 0
          });
        }
        if (savedSt.startsWith('rejected') || savedSt === 'refunded' || savedSt === 'refund_processing') {
          await releaseLockDoc('checkout_locks', existingOrder.lockKey);
          return res.json({
            paid: false,
            rejected: true,
            status: savedSt.toUpperCase(),
            needsRefund: !!existingOrder.needsRefund,
            refundStatus: existingOrder.refundStatus || 'needs_refund',
            rejectionReason: existingOrder.rejectionReason || '',
            expectedAmount: existingOrder.expectedAmount || existingOrder.amount,
            receivedAmount: existingOrder.receivedAmount || 0,
            amount: existingOrder.amount
          });
        }
        if (savedSt === 'cancelled' || savedSt === 'expired' || savedSt === 'failed') {
          await releaseLockDoc('checkout_locks', existingOrder.lockKey);
          return res.json({ paid: false, status: savedSt.toUpperCase(), amount: existingOrder.amount });
        }
      }
    } catch (e) {}
  }

  // 1. Cek langsung status transaksi ke Kaskuy Gateway jika gatewayId tersedia
  const gId = gatewayId || existingOrder?.gatewayId;
  if (gId && process.env.KASKUY_API_KEY && !gId.startsWith('SIM-')) {
    try {
      const st = await gwStatus(gId);
      const recRes = await reconcileSourceOrder({
        collectionName: 'checkout_orders',
        lockCollectionName: 'checkout_locks',
        orderId: orderId || existingOrder?.orderId,
        savedOrder: existingOrder || { expectedAmount: st.amount, amount: st.amount, gatewayId: gId },
        gw: st,
        sourceChannel: existingOrder?.sourceChannel || 'checkout'
      });
      return res.json({
        paid: !!recRes.paid,
        rejected: !!recRes.rejected,
        needsRefund: !!recRes.needsRefund,
        refundStatus: recRes.refundStatus,
        rejectionReason: recRes.rejectionReason,
        expectedAmount: recRes.expectedAmount,
        receivedAmount: recRes.receivedAmount,
        status: recRes.status,
        orderId: orderId || existingOrder?.orderId,
        amount: recRes.amount || existingOrder?.amount,
        uniqueCode: existingOrder?.uniqueCode || 0,
        expiresAtMs: existingOrder?.expiresAtMs
      });
    } catch(err) {
      console.warn('Kaskuy direct status check err:', err.message);
    }
  }

  // 2. Cek kedaluwarsa lokal pada SIM invoice bila lewat expiresAtMs
  if (existingOrder && existingOrder.expiresAtMs && Date.now() > Number(existingOrder.expiresAtMs)) {
    if (db && orderId) {
      try {
        await db.doc('checkout_orders/' + orderId).update({ status: 'expired', updatedAt: FV ? FV.serverTimestamp() : new Date() });
        await releaseLockDoc('checkout_locks', existingOrder.lockKey);
        await upsertPaymentAudit(orderId, {
          status: 'expired',
          systemDecision: 'KEDALUWARSA (> 15 MENIT)'
        }, {
          status: 'expired',
          title: 'Kedaluwarsa Setelah 15 Menit',
          detail: `Tagihan ${orderId} melewati batas waktu 15 menit.`,
          actor: 'Sistem Kunci 15 Menit'
        });
        await recordPaymentNotification(orderId, 'expired', {
          packageName: existingOrder.packageName,
          userName: existingOrder.userName,
          userEmail: existingOrder.userEmail,
          amount: existingOrder.amount,
          source: existingOrder.sourceChannel || 'checkout'
        });
      } catch (e) {}
    }
    return res.json({ paid: false, status: 'EXPIRED', amount: existingOrder.amount });
  }

  return res.json({
    paid: false,
    status: 'PENDING',
    orderId: orderId || existingOrder?.orderId,
    amount: existingOrder?.amount,
    uniqueCode: existingOrder?.uniqueCode || 0,
    expiresAtMs: existingOrder?.expiresAtMs
  });
}

async function handleCancelCheckout(req, res, raw) {
  const body = JSON.parse(raw || '{}');
  const orderId = body.orderId;
  const status = normalizePayStatus(body.status || 'cancelled');
  const reason = body.reason || (status === 'expired' ? 'Waktu pembayaran habis' : 'Dibatalkan oleh pengguna');
  if (!orderId) return res.status(400).json({ error: 'orderId wajib diisi' });

  let orderMeta = {};
  if (db) {
    try {
      const ref = db.doc('checkout_orders/' + orderId);
      const snap = await ref.get();
      if (snap.exists) {
        orderMeta = snap.data() || {};
        if (normalizePayStatus(orderMeta.status) === 'paid') {
          await releaseLockDoc('checkout_locks', orderMeta.lockKey);
          return res.json({ ok: true, paid: true, status: 'PAID' });
        }
        if (orderMeta.gatewayId && process.env.KASKUY_API_KEY && !String(orderMeta.gatewayId).startsWith('SIM-')) {
          try {
            const st = await gwStatus(orderMeta.gatewayId);
            const recRes = await reconcileSourceOrder({
              collectionName: 'checkout_orders',
              lockCollectionName: 'checkout_locks',
              orderId,
              savedOrder: orderMeta,
              gw: st,
              sourceChannel: orderMeta.sourceChannel || 'checkout'
            });
            if (recRes.paid) return res.json({ ok: true, paid: true, status: 'PAID' });
            if (recRes.rejected) return res.json({ ok: false, paid: false, rejected: true, status: recRes.status, rejectionReason: recRes.rejectionReason });
          } catch (_) {}
        }
        if (status !== 'expired' && Number(orderMeta.expiresAtMs || 0) > Date.now()) {
          return res.status(409).json({
            ok: false,
            lockedPending: true,
            status: 'PENDING',
            expiresAtMs: orderMeta.expiresAtMs,
            error: 'Kode QRIS masih aktif dalam masa berlaku 15 menit dan tidak dapat diganti sebelum kedaluwarsa.'
          });
        }
        await ref.update({
          status,
          cancelReason: reason,
          updatedAt: FV ? FV.serverTimestamp() : new Date()
        });
        await releaseLockDoc('checkout_locks', orderMeta.lockKey);
      } else {
        await ref.set({
          orderId,
          status,
          cancelReason: reason,
          packageName: body.packageName || 'Paket Belajar',
          userName: body.userName || 'Siswa',
          userEmail: body.userEmail || '',
          amount: Number(body.amount) || 0,
          createdAtMs: Date.now(),
          updatedAt: FV ? FV.serverTimestamp() : new Date()
        }, { merge: true });
      }
      await upsertPaymentAudit(orderId, {
        status,
        systemDecision: status === 'expired' ? 'KEDALUWARSA (> 15 MENIT)' : 'DIBATALKAN',
        rejectionReason: status === 'cancelled' ? reason : ''
      }, {
        status,
        title: status === 'expired' ? 'Invoice Kedaluwarsa' : 'Invoice Dibatalkan',
        detail: reason,
        actor: 'Sistem / Pengguna'
      });
      await recordPaymentNotification(orderId, status, {
        packageName: orderMeta.packageName || body.packageName,
        userName: orderMeta.userName || body.userName,
        userEmail: orderMeta.userEmail || body.userEmail,
        amount: orderMeta.amount || body.amount,
        source: 'checkout',
        reason
      });
    } catch (e) {
      console.warn('Cancel checkout firestore warn:', e.message);
    }
  }

  return res.json({ ok: true, paid: false, status: status.toUpperCase(), reason });
}

async function handleCancel(req, res, raw) {
  if (!db) return res.status(500).json({ error: 'Database belum aktif' });
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const { uid } = await admin.auth().verifyIdToken(token);
  const body = JSON.parse(raw || '{}');
  const targetStatus = normalizePayStatus(body.status || 'cancelled');
  const ref = db.doc('users/' + uid);
  const user = (await ref.get()).data() || {};
  const sem = parseInt(String(user.semester || 1).replace(/\D/g, '')) || 1;
  const inv = user.pendingInvoice;
  if (!inv || !inv.orderId) {
    return res.json({ ok: true, status: targetStatus.toUpperCase() });
  }

  const chk = await settle(inv.orderId).catch(() => ({ paid: false }));
  if (chk && chk.paid) {
    return res.json({ ok: true, paid: true, status: 'PAID', orderId: inv.orderId });
  }

  if (targetStatus !== 'expired' && Number(inv.expiresAtMs || 0) > Date.now()) {
    return res.status(409).json({
      ok: false,
      lockedPending: true,
      status: 'PENDING',
      expiresAtMs: inv.expiresAtMs,
      error: 'Tagihan QRIS masih aktif selama periode 15 menit. Tunggu batas waktu habis atau selesaikan pembayaran.'
    });
  }

  await db.doc('payments/' + inv.orderId).set({
    status: targetStatus,
    cancelReason: body.reason || 'Dibatalkan siswa',
    updatedAt: FV.serverTimestamp()
  }, { merge: true });

  await upsertPaymentAudit(inv.orderId, {
    status: targetStatus,
    systemDecision: targetStatus === 'expired' ? 'KEDALUWARSA (> 15 MENIT)' : 'DIBATALKAN SISWA',
    rejectionReason: body.reason || ''
  }, {
    status: targetStatus,
    title: targetStatus === 'expired' ? 'Kedaluwarsa' : 'Dibatalkan',
    detail: body.reason || 'Penutupan tagihan QRIS',
    actor: 'Siswa / Timer'
  });

  await ref.update(sem >= 3
    ? { pendingInvoice: FV.delete(), sem3_paymentStatus: targetStatus, sem3_pendingAmount: 0, sem3_pendingStage: FV.delete() }
    : { pendingInvoice: FV.delete(), paymentStatus: targetStatus, pendingAmount: 0 }
  );

  await recordPaymentNotification(inv.orderId, targetStatus, {
    packageName: inv.label || 'Tagihan Administrasi',
    userName: user.name || 'Siswa',
    userEmail: user.email || '',
    uid,
    amount: inv.amount,
    source: sem < 3 ? 'ujian' : 'sem3',
    reason: body.reason || ''
  });

  return res.json({ ok: true, status: targetStatus.toUpperCase(), orderId: inv.orderId });
}

/* ===== helper biaya admin formulir ===== */
function calculateFormAdminFee(baseAmount, feeMode = 'auto', feeValue = 0) {
  const base = Math.max(0, Math.round(Number(baseAmount) || 0));
  if (base <= 0) return 0;
  if (feeMode === 'none') return 0;
  if (feeMode === 'fixed') return Math.max(0, Math.round(Number(feeValue) || 0));
  if (feeMode === 'percent') return Math.max(0, Math.round(base * ((Number(feeValue) || 0) / 100)));
  // Mode 'auto' default: 1.5% min Rp 500
  return Math.max(500, Math.round(base * 0.015));
}

function buildFallbackQrisString(orderId, totalAmount) {
  const cleanId = String(orderId || 'FORM').replace(/[^a-zA-Z0-9]/g, '').slice(-15) || 'FORM01';
  const amtNum = Math.max(0, Math.round(Number(totalAmount) || 0));
  const amtStr = String(amtNum);
  const tag01 = '01189360099800000000000215CA' + Date.now().toString().slice(-8);
  const tag26Val = '0016ID.CO.QRIS.WWW' + tag01;
  const tag26 = '26' + String(tag26Val.length).padStart(2, '0') + tag26Val;
  const tag54 = amtNum > 0 ? ('54' + String(amtStr.length).padStart(2, '0') + amtStr) : '';
  const tag62Sub = '01' + String(cleanId.length).padStart(2, '0') + cleanId;
  const tag62 = '62' + String(tag62Sub.length).padStart(2, '0') + tag62Sub;
  const body = `000201010212${tag26}520458125303360${tag54}5802ID5915CENDEKIA AKSARA6010TEMANGGUNG610556252${tag62}6304`;
  return body + crc16ccitt(body);
}

async function getStaticMerchantQrFallback(formQrisImage = null) {
  if (formQrisImage) return formQrisImage;
  if (db) {
    try {
      const qSnap = await db.doc('settings/qris').get();
      if (qSnap.exists && qSnap.data()?.image) return qSnap.data().image;
    } catch (_) {}
  }
  try {
    const r = await fetch('https://firestore.googleapis.com/v1/projects/mading-cf676/databases/(default)/documents/settings/qris', {
      signal: AbortSignal.timeout(4000)
    });
    if (r.ok) {
      const j = await r.json();
      if (j?.fields?.image?.stringValue) return j.fields.image.stringValue;
    }
  } catch (_) {}
  return null;
}

function computeServerFormItems(formSchema, answers = {}, quantities = {}) {
  const lineItems = [];
  let itemsTotal = 0;
  const sections = Array.isArray(formSchema?.sections) ? formSchema.sections : [];
  for (const sec of sections) {
    for (const item of (sec.items || [])) {
      if (!item.enablePricing || !['multiple_choice', 'checkboxes', 'dropdown'].includes(item.type)) continue;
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
        const lineTotal = unitPrice * qty;
        itemsTotal += lineTotal;
        lineItems.push({
          questionId: item.id,
          questionTitle: String(item.title || '').slice(0, 80),
          itemName: String(opt.text || '').slice(0, 100),
          unitPrice,
          qty,
          lineTotal
        });
      }
    }
  }
  return { lineItems, itemsTotal };
}

/* ===== action: create-form & create-form-open (KasKuy Gateway persis payment.html + fallback QRIS merchant resmi) ===== */
async function handleCreateFormPayment(req, res, raw, isOpenAmount = false) {
  const body = JSON.parse(raw || '{}');
  const slug = String(body.slug || '').trim().toLowerCase();
  let formTitle = String(body.formTitle || 'Pembayaran Formulir Cendekia');
  let baseAmount = Math.max(0, Math.round(Number(body.baseAmount) || 0));
  let adminFeeMode = isOpenAmount ? 'none' : (body.adminFeeMode || 'auto');
  let adminFeeValue = isOpenAmount ? 0 : (Number(body.adminFeeValue) || 0);
  let formCustomQr = null;
  let lineItems = [];
  let itemsTotal = 0;
  let shippingCost = 0;
  let shippingMeta = null;

  // Prioritaskan nominal & harga item otoritatif dari Firestore formulir
  let fData = null;
  if (db && slug) {
    try {
      const fSnap = await db.doc('forms/' + slug).get();
      if (fSnap.exists) fData = fSnap.data() || {};
    } catch (e) {
      console.warn('Read form schema for payment warn:', e.message);
    }
  }

  if (fData) {
    formTitle = fData.title || formTitle;
    if (fData.payment && fData.payment.qrImage) {
      formCustomQr = fData.payment.qrImage;
    }
    if (!isOpenAmount) {
      const computed = computeServerFormItems(fData, body.answers, body.quantities);
      lineItems = computed.lineItems;
      itemsTotal = computed.itemsTotal;

      const shipCalc = await computeFormShippingServer(fData, body.answers, body.quantities);
      if (shipCalc.hasShippingQuestion) {
        if (shipCalc.required && !shipCalc.isComplete) {
          return res.status(400).json({ error: 'Lengkapi Provinsi, Kabupaten/Kota, Kecamatan, Detail Alamat, dan pilih kurir pengiriman (J&T / JNE / POS) terlebih dahulu.' });
        }
        shippingCost = shipCalc.shippingCost || 0;
        shippingMeta = {
          courier: shipCalc.courier,
          courierName: shipCalc.courierName,
          service: shipCalc.service,
          etd: shipCalc.etd,
          weightKg: shipCalc.weightKg,
          weightGram: shipCalc.weightGram,
          originLabel: shipCalc.originLabel,
          destinationLabel: shipCalc.destinationLabel,
          fullAddress: shipCalc.fullAddress,
          cost: shippingCost
        };
      }

      if (fData.payment?.mode === 'mandatory') {
        baseAmount = Math.max(0, Math.round(Number(fData.payment.baseAmount) || 0));
        adminFeeMode = fData.payment.adminFeeMode || 'auto';
        adminFeeValue = Number(fData.payment.adminFeeValue) || 0;
      } else {
        baseAmount = 0;
        adminFeeMode = fData.payment?.adminFeeMode || 'auto';
        adminFeeValue = Number(fData.payment?.adminFeeValue) || 0;
      }
    }
  }

  if (isOpenAmount) {
    baseAmount = Math.max(1000, baseAmount);
  }

  const principalAmount = baseAmount + itemsTotal + shippingCost;
  if (principalAmount <= 0) {
    return res.json({
      ok: true,
      freeOrder: true,
      baseAmount: 0,
      itemsTotal: 0,
      shippingCost: 0,
      shipping: null,
      lineItems: [],
      adminFee: 0,
      subtotal: 0,
      uniqueCode: 0,
      totalAmount: 0
    });
  }

  const fallbackStaticQrImage = await getStaticMerchantQrFallback(formCustomQr);
  const adminFee = calculateFormAdminFee(principalAmount, adminFeeMode, adminFeeValue);
  const subtotal = principalAmount + adminFee;
  if (subtotal < 1000) {
    return res.status(400).json({ error: 'Minimal transaksi QRIS Gateway adalah Rp 1.000.' });
  }

  const responderName = String(body.responderName || 'Responden Formulir').slice(0, 80);
  const responderEmail = String(body.responderEmail || '').slice(0, 120);
  const requestedOrderId = String(body.orderId || '').trim();
  const identityKey = normalizeIdentityKey({
    uid: body.uid,
    email: responderEmail,
    clientSessionId: body.clientSessionId,
    orderId: requestedOrderId
  });
  const formLockKey = (slug && identityKey) ? makeLockKey(['form', slug, identityKey]) : '';

  let existingFormOrder = null;
  if (db) {
    try {
      if (formLockKey) {
        const lSnap = await db.doc('form_payment_locks/' + formLockKey).get();
        if (lSnap.exists && lSnap.data()?.orderId) {
          const fOrdSnap = await db.doc('form_payments/' + lSnap.data().orderId).get();
          if (fOrdSnap.exists) existingFormOrder = fOrdSnap.data();
        }
      }
      if (!existingFormOrder && requestedOrderId) {
        const fOrdSnap = await db.doc('form_payments/' + requestedOrderId).get();
        if (fOrdSnap.exists) existingFormOrder = fOrdSnap.data();
      }
    } catch (e) {
      console.warn('Read form_payment_locks warn:', e.message);
    }
  }

  if (existingFormOrder) {
    const fNorm = normalizePayStatus(existingFormOrder.status);
    if (fNorm === 'paid' || existingFormOrder.status === 'paid_fallback') {
      await releaseLockDoc('form_payment_locks', formLockKey || existingFormOrder.lockKey);
      return res.json({
        ok: true,
        paid: true,
        status: existingFormOrder.status.toUpperCase(),
        resumed: true,
        mode: existingFormOrder.mode || 'gateway',
        orderId: existingFormOrder.orderId,
        gatewayId: existingFormOrder.gatewayId,
        baseAmount: existingFormOrder.baseAmount || 0,
        itemsTotal: existingFormOrder.itemsTotal || 0,
        shippingCost: existingFormOrder.shippingCost || 0,
        shipping: existingFormOrder.shipping || shippingMeta,
        lineItems: existingFormOrder.lineItems || lineItems,
        adminFee: existingFormOrder.adminFee || 0,
        subtotal: existingFormOrder.subtotal || 0,
        uniqueCode: existingFormOrder.uniqueCode || 0,
        totalAmount: existingFormOrder.amount,
        amount: existingFormOrder.amount,
        qrImage: existingFormOrder.qrImage,
        qrString: existingFormOrder.qrString,
        fallbackStaticQrImage,
        expiresAtMs: existingFormOrder.expiresAtMs,
        createdAtMs: existingFormOrder.createdAtMs,
        label: existingFormOrder.formTitle || formTitle
      });
    }

    if (fNorm === 'pending') {
      const gId = existingFormOrder.gatewayId;
      if (gId && process.env.KASKUY_API_KEY && !String(gId).startsWith('SIM-')) {
        try {
          const st = await gwStatus(gId);
          const recRes = await reconcileSourceOrder({
            collectionName: 'form_payments',
            lockCollectionName: 'form_payment_locks',
            orderId: existingFormOrder.orderId,
            savedOrder: existingFormOrder,
            gw: st,
            sourceChannel: 'formulir'
          });
          if (recRes.paid) {
            return res.json({
              ok: true,
              paid: true,
              status: 'PAID',
              resumed: true,
              mode: 'gateway',
              orderId: existingFormOrder.orderId,
              gatewayId: existingFormOrder.gatewayId,
              baseAmount: existingFormOrder.baseAmount || 0,
              itemsTotal: existingFormOrder.itemsTotal || 0,
              shippingCost: existingFormOrder.shippingCost || 0,
              shipping: existingFormOrder.shipping || shippingMeta,
              lineItems: existingFormOrder.lineItems || lineItems,
              adminFee: existingFormOrder.adminFee || 0,
              subtotal: existingFormOrder.subtotal || 0,
              uniqueCode: existingFormOrder.uniqueCode || 0,
              totalAmount: recRes.amount || existingFormOrder.amount,
              amount: recRes.amount || existingFormOrder.amount,
              expiresAtMs: existingFormOrder.expiresAtMs,
              createdAtMs: existingFormOrder.createdAtMs,
              label: existingFormOrder.formTitle || formTitle
            });
          }
          if (recRes.rejected || recRes.status === 'EXPIRED' || recRes.status === 'FAILED' || recRes.status === 'CANCELLED') {
            existingFormOrder = null;
          }
        } catch (err) {
          console.warn('Kaskuy pre-check on create-form warn:', err.message);
        }
      }

      if (existingFormOrder && Number(existingFormOrder.expiresAtMs) > Date.now()) {
        return res.json({
          ok: true,
          resumed: true,
          lockedPending: true,
          mode: existingFormOrder.mode || 'gateway',
          orderId: existingFormOrder.orderId,
          gatewayId: existingFormOrder.gatewayId,
          baseAmount: existingFormOrder.baseAmount || 0,
          itemsTotal: existingFormOrder.itemsTotal || 0,
          shippingCost: existingFormOrder.shippingCost || 0,
          shipping: existingFormOrder.shipping || shippingMeta,
          lineItems: existingFormOrder.lineItems || lineItems,
          adminFee: existingFormOrder.adminFee || 0,
          subtotal: existingFormOrder.subtotal || 0,
          uniqueCode: existingFormOrder.uniqueCode || 0,
          totalAmount: existingFormOrder.amount,
          amount: existingFormOrder.amount,
          qrImage: existingFormOrder.qrImage,
          qrString: existingFormOrder.qrString,
          fallbackStaticQrImage,
          expiresAtMs: existingFormOrder.expiresAtMs,
          createdAtMs: existingFormOrder.createdAtMs || (Number(existingFormOrder.expiresAtMs) - QR_LOCK_MS),
          label: existingFormOrder.formTitle || formTitle
        });
      }

      if (existingFormOrder && Number(existingFormOrder.expiresAtMs) <= Date.now()) {
        await db.doc('form_payments/' + existingFormOrder.orderId).set({ status: 'expired', updatedAt: FV ? FV.serverTimestamp() : new Date() }, { merge: true }).catch(() => {});
        await upsertPaymentAudit(existingFormOrder.orderId, {
          status: 'expired',
          systemDecision: 'KEDALUWARSA (> 15 MENIT)'
        }, {
          status: 'expired',
          title: 'Kedaluwarsa Setelah 15 Menit',
          detail: `Tagihan formulir ${existingFormOrder.orderId} melewati batas 15 menit.`,
          actor: 'Sistem Kunci 15 Menit'
        });
        await releaseLockDoc('form_payment_locks', formLockKey || existingFormOrder.lockKey);
      }
    } else if (fNorm.startsWith('rejected') || fNorm === 'cancelled' || fNorm === 'expired' || fNorm === 'failed') {
      await releaseLockDoc('form_payment_locks', formLockKey || existingFormOrder.lockKey);
    }
  }

  const nowMs = Date.now();
  const orderId = (requestedOrderId && !existingFormOrder)
    ? requestedOrderId
    : `FRM-${nowMs.toString().slice(-6)}-${Math.floor(100 + Math.random() * 899)}`;
  const itemSummaryNote = lineItems.length ? ` - ${lineItems.map(li => `${li.qty}x ${li.itemName}`).join(', ')}` : '';
  const cleanDesc = (`${formTitle}${itemSummaryNote}`).replace(/[^a-zA-Z0-9 .,:()/-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48) || 'Pembayaran Formulir';

  let inv;
  let uniqueCode = 0;
  let mode = 'gateway';

  if (process.env.KASKUY_API_KEY) {
    try {
      inv = await gwCreate({ orderId, amount: subtotal, description: cleanDesc });
      uniqueCode = Math.max(0, Number(inv.amount) - subtotal);
    } catch (gwErr) {
      console.warn('Gateway form payment failed, falling back to verified merchant QRIS image:', gwErr.message);
      mode = 'fallback_static';
      inv = {
        gatewayId: 'SIM-FRM-' + nowMs,
        qrString: null,
        qrImage: fallbackStaticQrImage || null,
        amount: subtotal,
        expiresAtMs: nowMs + QR_LOCK_MS,
        createdAtMs: nowMs
      };
    }
  } else {
    mode = 'fallback_static';
    inv = {
      gatewayId: 'SIM-FRM-' + nowMs,
      qrString: null,
      qrImage: fallbackStaticQrImage || null,
      amount: subtotal,
      expiresAtMs: nowMs + QR_LOCK_MS,
      createdAtMs: nowMs
    };
  }

  const record = {
    orderId,
    gatewayId: inv.gatewayId,
    lockKey: formLockKey,
    uid: String(body.uid || ''),
    mode,
    slug,
    formTitle,
    baseAmount,
    itemsTotal,
    shippingCost,
    shipping: shippingMeta,
    lineItems,
    adminFee,
    subtotal,
    uniqueCode,
    expectedAmount: inv.amount,
    amount: inv.amount,
    qrImage: inv.qrImage,
    qrString: inv.qrString,
    expiresAtMs: inv.expiresAtMs,
    responderName,
    responderEmail,
    needsRefund: false,
    refundStatus: 'none',
    status: 'pending',
    source: 'formulir',
    createdAtMs: inv.createdAtMs || nowMs,
    createdAt: FV ? FV.serverTimestamp() : new Date()
  };

  if (db) {
    try {
      await db.doc('form_payments/' + orderId).set(record);
      if (formLockKey) {
        await db.doc('form_payment_locks/' + formLockKey).set({
          orderId,
          status: 'pending',
          expiresAtMs: inv.expiresAtMs,
          createdAtMs: record.createdAtMs,
          amount: inv.amount,
          updatedAt: FV ? FV.serverTimestamp() : new Date()
        });
      }
      const auditLabel = `Formulir: ${formTitle}${itemSummaryNote ? ` (${lineItems.map(x => `${x.qty}x ${x.itemName}`).join(', ')})` : ''}`.slice(0, 140);
      await upsertPaymentAudit(orderId, {
        sourceCollection: 'form_payments',
        sourceChannel: 'formulir',
        gatewayId: inv.gatewayId,
        payerName: responderName,
        payerEmail: responderEmail,
        payerUid: String(body.uid || ''),
        baseAmount: baseAmount + itemsTotal + shippingCost,
        adminFee,
        uniqueCode,
        expectedAmount: inv.amount,
        receivedAmount: 0,
        deltaAmount: 0,
        amount: inv.amount,
        shippingCost,
        shipping: shippingMeta,
        lineItems,
        label: auditLabel,
        slug,
        status: 'pending',
        systemDecision: 'MENUNGGU PEMBAYARAN (TERKUNCI 15 MENIT)',
        needsRefund: false,
        refundStatus: 'none',
        expiresAtMs: inv.expiresAtMs,
        createdAtMs: record.createdAtMs
      }, {
        status: 'pending',
        title: 'Tagihan Formulir QRIS Diterbitkan',
        detail: `Tagihan ${auditLabel} total ${formatRpServer(inv.amount)} (pokok ${formatRpServer(baseAmount + itemsTotal)}${shippingCost > 0 ? `, ongkir ${formatRpServer(shippingCost)} via ${shippingMeta?.courierName || ''}` : ''}, admin ${formatRpServer(adminFee)}, kode unik Rp ${uniqueCode}) atas nama ${responderName}.`,
        expectedAmount: inv.amount,
        receivedAmount: 0,
        actor: 'Sistem Formulir Cendekia'
      });
      await recordPaymentNotification(orderId, 'pending', {
        packageName: auditLabel.slice(0, 120),
        userName: responderName,
        userEmail: responderEmail,
        amount: inv.amount,
        source: 'formulir'
      });
    } catch (err) {
      console.warn('Firestore write form_payments warn:', err.message);
    }
  }

  return res.json({
    ok: true,
    mode,
    orderId,
    gatewayId: inv.gatewayId,
    baseAmount,
    itemsTotal,
    shippingCost,
    shipping: shippingMeta,
    lineItems,
    adminFee,
    subtotal,
    uniqueCode,
    totalAmount: inv.amount,
    amount: inv.amount,
    qrImage: inv.qrImage,
    qrString: inv.qrString,
    fallbackStaticQrImage,
    expiresAtMs: inv.expiresAtMs,
    createdAtMs: record.createdAtMs,
    label: formTitle
  });
}

/* ===== action: check-form (Callback / Polling status pembayaran formulir) ===== */
async function handleCheckFormPayment(req, res, raw) {
  const body = JSON.parse(raw || '{}');
  const urlObj = new URL(req.url, 'http://x');
  const orderId = body.orderId || urlObj.searchParams.get('orderId');
  const gatewayId = body.gatewayId || urlObj.searchParams.get('gatewayId');

  if (!orderId && !gatewayId) return res.status(400).json({ error: 'orderId atau gatewayId wajib diisi' });

  let existing = null;
  if (db && orderId) {
    try {
      const snap = await db.doc('form_payments/' + orderId).get();
      if (snap.exists) {
        existing = snap.data() || {};
        const norm = normalizePayStatus(existing.status);
        if (norm === 'paid' || existing.status === 'paid_fallback') {
          return res.json({ paid: true, status: existing.status.toUpperCase(), amount: existing.amount, mode: existing.mode || 'gateway' });
        }
        if (norm.startsWith('rejected') || norm === 'refunded' || norm === 'refund_processing') {
          return res.json({
            paid: false,
            rejected: true,
            needsRefund: !!existing.needsRefund,
            refundStatus: existing.refundStatus || 'needs_refund',
            rejectionReason: existing.rejectionReason || '',
            expectedAmount: existing.expectedAmount || existing.amount,
            receivedAmount: existing.receivedAmount || 0,
            status: norm.toUpperCase(),
            amount: existing.amount
          });
        }
        if (norm === 'cancelled' || norm === 'expired' || norm === 'failed') {
          return res.json({ paid: false, status: norm.toUpperCase(), amount: existing.amount });
        }
      }
    } catch (e) {}
  }

  const gId = gatewayId || existing?.gatewayId;
  if (gId && process.env.KASKUY_API_KEY && !String(gId).startsWith('SIM-')) {
    try {
      const st = await gwStatus(gId);
      const recRes = await reconcileSourceOrder({
        collectionName: 'form_payments',
        lockCollectionName: 'form_payment_locks',
        orderId: orderId || existing?.orderId,
        savedOrder: existing || { expectedAmount: st.amount, amount: st.amount, gatewayId: gId },
        gw: st,
        sourceChannel: 'formulir'
      });
      return res.json({
        paid: !!recRes.paid,
        rejected: !!recRes.rejected,
        needsRefund: !!recRes.needsRefund,
        refundStatus: recRes.refundStatus,
        rejectionReason: recRes.rejectionReason,
        expectedAmount: recRes.expectedAmount,
        receivedAmount: recRes.receivedAmount,
        status: recRes.status,
        amount: recRes.amount || existing?.amount,
        mode: 'gateway'
      });
    } catch (err) {
      console.warn('Kaskuy check-form warn:', err.message);
    }
  }

  if (existing && existing.expiresAtMs && Date.now() > Number(existing.expiresAtMs)) {
    if (db && orderId) {
      await db.doc('form_payments/' + orderId).set({ status: 'expired', updatedAt: FV ? FV.serverTimestamp() : new Date() }, { merge: true }).catch(() => {});
      await releaseLockDoc('form_payment_locks', existing.lockKey);
      await upsertPaymentAudit(orderId, {
        status: 'expired',
        systemDecision: 'KEDALUWARSA (> 15 MENIT)'
      }, {
        status: 'expired',
        title: 'Kedaluwarsa Setelah 15 Menit',
        detail: `Tagihan formulir ${orderId} kedaluwarsa.`,
        actor: 'Sistem Kunci 15 Menit'
      });
    }
    return res.json({ paid: false, status: 'EXPIRED', amount: existing.amount });
  }

  return res.json({ paid: false, status: 'PENDING', mode: existing?.mode || 'fallback_sim' });
}

/* ===== action: fallback-form (Fallback otomatis/bukti manual bila gateway belum menyambung callback) ===== */
async function handleFallbackFormPayment(req, res, raw) {
  const body = JSON.parse(raw || '{}');
  const orderId = String(body.orderId || '').trim();
  const slug = String(body.slug || '').trim().toLowerCase();
  if (!orderId) return res.status(400).json({ error: 'orderId wajib diisi' });

  let existing = null;
  if (db) {
    try {
      const snap = await db.doc('form_payments/' + orderId).get();
      if (snap.exists) existing = snap.data() || {};
    } catch (_) {}
  }

  if (existing && (normalizePayStatus(existing.status) === 'paid' || existing.status === 'paid_fallback')) {
    return res.json({ ok: true, paid: true, status: existing.status.toUpperCase() });
  }

  // Izinkan fallback jika order berasal dari SIM- fallback, ATAU formulir mengaktifkan fallback bukti manual
  const isSimMode = String(existing?.gatewayId || body.gatewayId || '').startsWith('SIM-') || !process.env.KASKUY_API_KEY;
  let allowManualFallback = isSimMode;
  if (!allowManualFallback && db && slug) {
    try {
      const fSnap = await db.doc('forms/' + slug).get();
      if (fSnap.exists && fSnap.data()?.payment?.allowFallbackManual !== false) {
        allowManualFallback = true;
      }
    } catch (_) {}
  }

  if (!allowManualFallback) {
    return res.status(400).json({ ok: false, paid: false, error: 'Menunggu callback resmi gateway pembayaran.' });
  }

  const proofImage = typeof body.proofImage === 'string' && body.proofImage.startsWith('data:image/')
    ? body.proofImage.slice(0, 650000)
    : '';

  if (db) {
    try {
      const paidAtMs = Date.now();
      const fbAmount = existing?.amount || Number(body.amount) || 0;
      const fbLabel = `Formulir (Fallback): ${existing?.formTitle || slug || orderId}`;
      const fbName = existing?.responderName || body.responderName || 'Responden';
      const fbEmail = existing?.responderEmail || '';
      await db.doc('form_payments/' + orderId).set({
        status: 'paid_fallback',
        fallbackReason: body.reason || (isSimMode ? 'Verifikasi Fallback Sistem (Non-Gateway)' : 'Konfirmasi Fallback dengan Bukti Transfer'),
        proofImage,
        receivedAmount: fbAmount,
        expectedAmount: existing?.expectedAmount || fbAmount,
        deltaAmount: 0,
        paidAtMs,
        paidAt: FV ? FV.serverTimestamp() : new Date(),
        updatedAt: FV ? FV.serverTimestamp() : new Date()
      }, { merge: true });
      await releaseLockDoc('form_payment_locks', existing?.lockKey);
      await upsertPaymentAudit(orderId, {
        sourceCollection: 'form_payments',
        sourceChannel: 'formulir_fallback',
        payerName: fbName,
        payerEmail: fbEmail,
        receivedAmount: fbAmount,
        expectedAmount: existing?.expectedAmount || fbAmount,
        deltaAmount: 0,
        amount: fbAmount,
        label: fbLabel,
        proofImage,
        status: 'paid_fallback',
        systemDecision: 'DITERIMA VIA FALLBACK / BUKTI BAYAR',
        needsRefund: false,
        refundStatus: 'none',
        paidAtMs
      }, {
        status: 'paid_fallback',
        title: 'Dikonfirmasi via Fallback Sistem',
        detail: body.reason || `Nominal ${formatRpServer(fbAmount)} dikirim via konfirmasi fallback formulir.`,
        expectedAmount: existing?.expectedAmount || fbAmount,
        receivedAmount: fbAmount,
        actor: 'Sistem Fallback Formulir'
      });
      await syncConfirmedFinanceLog(orderId, {
        gatewayId: existing?.gatewayId || '',
        payerName: fbName,
        payerEmail: fbEmail,
        baseAmount: (existing?.baseAmount || 0) + (existing?.itemsTotal || 0) + (existing?.shippingCost || 0),
        adminFee: existing?.adminFee || 0,
        uniqueCode: existing?.uniqueCode || 0,
        expectedAmount: existing?.expectedAmount || fbAmount,
        receivedAmount: fbAmount,
        amount: fbAmount,
        type: fbLabel,
        channel: 'formulir_fallback',
        lineItems: existing?.lineItems || [],
        verifiedByGateway: false,
        adminName: 'Fallback Sistem / Bukti Manual',
        paidAtMs
      });
      await recordPaymentNotification(orderId, 'paid', {
        packageName: fbLabel,
        userName: fbName,
        userEmail: fbEmail,
        amount: fbAmount,
        source: 'formulir_fallback'
      });
    } catch (err) {
      console.warn('Firestore fallback-form warn:', err.message);
    }
  }

  return res.json({ ok: true, paid: true, status: 'PAID_FALLBACK', mode: 'fallback_system' });
}

/* ===== settle: tandai lunas / tolak mismatch (idempoten, konfirmasi ke gateway atau payload webhook) ===== */
async function settle(orderId, webhookRawData = null) {
  if (!db) return { error: 'Database belum aktif', code: 500 };
  const pRef = db.doc('payments/' + orderId);
  const p = (await pRef.get()).data();
  if (!p) {
    // Periksa apakah ini checkout order
    const cRef = db.doc('checkout_orders/' + orderId);
    const c = (await cRef.get()).data();
    if (c) {
      const savedStC = normalizePayStatus(c.status);
      if (savedStC === 'paid' && !webhookRawData) return { paid: true, status: 'PAID' };
      let gw = null;
      if (webhookRawData) {
        gw = parseGatewayPayloadDetails(webhookRawData, c.gatewayId || webhookRawData.payment_id || '');
      } else if (c.gatewayId && process.env.KASKUY_API_KEY && !c.gatewayId.startsWith('SIM-')) {
        gw = await gwStatus(c.gatewayId);
      }
      if (gw) {
        return await reconcileSourceOrder({
          collectionName: 'checkout_orders',
          lockCollectionName: 'checkout_locks',
          orderId,
          savedOrder: c,
          gw,
          sourceChannel: c.sourceChannel || 'checkout'
        });
      }
      return { paid: savedStC === 'paid', status: (c.status || 'pending').toUpperCase() };
    }
    const fRef = db.doc('form_payments/' + orderId);
    const f = (await fRef.get()).data();
    if (f) {
      const savedStF = normalizePayStatus(f.status);
      if ((savedStF === 'paid' || savedStF === 'paid_fallback') && !webhookRawData) {
        return { paid: true, status: f.status.toUpperCase() };
      }
      let gw = null;
      if (webhookRawData) {
        gw = parseGatewayPayloadDetails(webhookRawData, f.gatewayId || webhookRawData.payment_id || '');
      } else if (f.gatewayId && process.env.KASKUY_API_KEY && !String(f.gatewayId).startsWith('SIM-')) {
        gw = await gwStatus(f.gatewayId);
      }
      if (gw) {
        return await reconcileSourceOrder({
          collectionName: 'form_payments',
          lockCollectionName: 'form_payment_locks',
          orderId,
          savedOrder: f,
          gw,
          sourceChannel: 'formulir'
        });
      }
      return { paid: savedStF === 'paid', status: (f.status || 'pending').toUpperCase() };
    }
    return { error: 'order tidak dikenal', code: 404 };
  }

  if (p.status === 'paid' && !webhookRawData) return { paid: true, status: 'PAID' };

  let gw = null;
  if (webhookRawData) {
    gw = parseGatewayPayloadDetails(webhookRawData, p.gatewayId || webhookRawData.payment_id || '');
  } else if (!p.gatewayId || String(p.gatewayId).startsWith('SIM-') || !process.env.KASKUY_API_KEY) {
    if (p.expiresAtMs && Date.now() > Number(p.expiresAtMs)) {
      await pRef.set({ status: 'expired', updatedAt: FV.serverTimestamp() }, { merge: true }).catch(() => {});
      await upsertPaymentAudit(orderId, {
        status: 'expired',
        systemDecision: 'KEDALUWARSA (> 15 MENIT)'
      }, {
        status: 'expired',
        title: 'Kedaluwarsa Setelah 15 Menit',
        detail: `Tagihan siswa ${orderId} kedaluwarsa.`,
        actor: 'Sistem Kunci 15 Menit'
      });
      await db.doc('users/' + p.uid).update({
        pendingInvoice: FV.delete(),
        paymentStatus: 'expired',
        sem3_paymentStatus: 'expired'
      }).catch(() => {});
      return { paid: false, status: 'EXPIRED' };
    }
    return { paid: false, status: 'PENDING' };
  } else {
    gw = await gwStatus(p.gatewayId);
  }

  const uSnapInfo = await db.doc('users/' + p.uid).get().catch(() => null);
  const uInfo = (uSnapInfo && uSnapInfo.exists) ? (uSnapInfo.data() || {}) : {};
  const studentName = p.userName || uInfo.name || gw?.gatewayMeta?.payerName || 'Siswa Cendekia';
  const studentEmail = p.userEmail || uInfo.email || '';
  const studentPhone = p.userPhone || uInfo.phone || '';
  const studentSem = p.semester || uInfo.semester || (p.stage === 'ujian' ? 1 : 3);
  const evalRes = evaluateGatewayOutcome({ savedOrder: p, gw });
  const gMeta = gw?.gatewayMeta || {};

  if (evalRes.outcome === 'rejected') {
    const hookRes = await triggerAutoRefundHook(orderId, {
      gatewayId: p.gatewayId || gMeta.paymentId || '',
      expectedAmount: evalRes.expectedAmount,
      receivedAmount: evalRes.receivedAmount,
      deltaAmount: evalRes.deltaAmount,
      reason: evalRes.rejectionReason,
      payerName: studentName,
      payerEmail: studentEmail,
      payerPhone: studentPhone,
      uid: p.uid
    });
    await pRef.set({
      status: evalRes.status,
      receivedAmount: evalRes.receivedAmount,
      expectedAmount: evalRes.expectedAmount,
      deltaAmount: evalRes.deltaAmount,
      gatewayMeta: gMeta,
      rejectionReason: evalRes.rejectionReason,
      needsRefund: hookRes.refundStatus !== 'refunded',
      refundStatus: hookRes.refundStatus,
      refundAmount: evalRes.refundAmount,
      refundReason: evalRes.rejectionReason,
      refundRef: hookRes.refundRef || '',
      refundNote: hookRes.note,
      rejectedAtMs: Date.now(),
      updatedAt: FV.serverTimestamp()
    }, { merge: true }).catch(() => {});
    await db.doc('users/' + p.uid).update(p.stage === 'ujian'
      ? { pendingInvoice: FV.delete(), paymentStatus: evalRes.status, pendingAmount: 0 }
      : { pendingInvoice: FV.delete(), sem3_paymentStatus: evalRes.status, sem3_pendingAmount: 0 }
    ).catch(() => {});
    await upsertPaymentAudit(orderId, {
      sourceCollection: 'payments',
      sourceChannel: p.sourceChannel || (p.stage === 'ujian' ? 'ujian' : 'sem3'),
      gatewayId: p.gatewayId || gMeta.paymentId || '',
      payerName: studentName,
      payerEmail: studentEmail,
      payerPhone: studentPhone,
      payerUid: p.uid,
      payerSemester: studentSem,
      payerBank: gMeta.issuer || gMeta.paymentMethod || '',
      rrn: gMeta.rrn || '',
      gatewayMeta: gMeta,
      baseAmount: p.baseAmount || 0,
      adminFee: 0,
      uniqueCode: p.uniqueCode || 0,
      expectedAmount: evalRes.expectedAmount,
      receivedAmount: evalRes.receivedAmount,
      deltaAmount: evalRes.deltaAmount,
      amount: evalRes.receivedAmount,
      label: p.label || 'Tagihan Siswa',
      status: evalRes.status,
      systemDecision: 'DITOLAK OTOMATIS (PERLU PENGEMBALIAN DANA)',
      rejectionReason: evalRes.rejectionReason,
      needsRefund: hookRes.refundStatus !== 'refunded',
      refundStatus: hookRes.refundStatus,
      refundAmount: evalRes.refundAmount,
      refundReason: evalRes.rejectionReason,
      refundRef: hookRes.refundRef || '',
      refundNote: hookRes.note,
      rejectedAtMs: Date.now(),
      expiresAtMs: p.expiresAtMs || 0
    }, {
      status: evalRes.status,
      title: 'Ditolak Sistem • Antre Pengembalian Dana',
      detail: `${evalRes.rejectionReason} Status refund: ${hookRes.refundStatus}.`,
      expectedAmount: evalRes.expectedAmount,
      receivedAmount: evalRes.receivedAmount,
      actor: 'Sistem Validasi Otomatis'
    });
    await recordPaymentNotification(orderId, evalRes.status, {
      packageName: `[DITOLAK / PERLU REFUND] ${p.label || 'Tagihan Siswa'}`,
      userName: studentName,
      userEmail: studentEmail,
      userPhone: studentPhone,
      uid: p.uid,
      amount: evalRes.receivedAmount,
      source: p.stage || 'qris',
      reason: evalRes.rejectionReason
    });
    return {
      paid: false,
      rejected: true,
      needsRefund: true,
      refundStatus: hookRes.refundStatus,
      status: evalRes.status.toUpperCase(),
      expectedAmount: evalRes.expectedAmount,
      receivedAmount: evalRes.receivedAmount,
      rejectionReason: evalRes.rejectionReason
    };
  }

  if (evalRes.outcome === 'refunded' || evalRes.outcome === 'refund_processing') {
    await pRef.set({
      refundStatus: evalRes.refundStatus,
      needsRefund: evalRes.needsRefund,
      refundedAtMs: evalRes.outcome === 'refunded' ? Date.now() : undefined,
      updatedAt: FV.serverTimestamp()
    }, { merge: true }).catch(() => {});
    await upsertPaymentAudit(orderId, {
      refundStatus: evalRes.refundStatus,
      needsRefund: evalRes.needsRefund,
      refundAmount: evalRes.receivedAmount
    }, {
      status: evalRes.refundStatus,
      title: evalRes.outcome === 'refunded' ? 'Dana Dikembalikan (Gateway)' : 'Pengembalian Dana Diproses',
      detail: `Gateway melaporkan status ${evalRes.refundStatus}.`,
      actor: 'KasKuy Gateway'
    });
    return { paid: false, rejected: true, status: evalRes.status.toUpperCase() };
  }

  if (evalRes.outcome === 'terminal_unpaid') {
    const normStatus = evalRes.status;
    await pRef.set({ status: normStatus, updatedAt: FV.serverTimestamp() }, { merge: true });
    await db.doc('users/' + p.uid).update(p.stage === 'ujian'
      ? { pendingInvoice: FV.delete(), paymentStatus: normStatus }
      : { pendingInvoice: FV.delete(), sem3_paymentStatus: normStatus }
    ).catch(() => {});
    await upsertPaymentAudit(orderId, {
      status: normStatus,
      systemDecision: normStatus === 'expired' ? 'KEDALUWARSA (> 15 MENIT)' : 'GAGAL / DIBATALKAN'
    }, {
      status: normStatus,
      title: `Transaksi ${normStatus.toUpperCase()}`,
      detail: `Status gateway diperbarui menjadi ${normStatus.toUpperCase()}.`,
      actor: 'KasKuy Gateway'
    });
    await recordPaymentNotification(orderId, normStatus, {
      packageName: p.label || 'Tagihan Siswa',
      userName: studentName,
      userEmail: studentEmail,
      uid: p.uid,
      amount: p.amount,
      source: p.stage || 'qris'
    });
    return { paid: false, status: normStatus.toUpperCase() };
  }

  if (evalRes.outcome !== 'paid') return { paid: false, status: gw.status || 'PENDING' };

  await db.runTransaction(async (t) => {
    const uRef = db.doc('users/' + p.uid);
    const [pSnap, uSnap] = await Promise.all([t.get(pRef), t.get(uRef)]);
    if (pSnap.data().status === 'paid') return;
    const u = uSnap.data() || {}, now = Date.now();
    let upd = { pendingInvoice: FV.delete() };
    if (p.stage === 'ujian') {
      upd = { ...upd, statusPembayaran: 'Lunas', paymentStatus: 'verified' };
    } else {
      upd.sem3_paymentStatus = 'verified';
      if (p.stage === 'cicilan1') {
        upd.sem3_status = 'cicilan1_lunas';
        upd.sem3_cycle_start = TS.fromMillis(now);
        upd.sem3_cicilan2_due = TS.fromMillis(now + CICILAN2_HARI * 864e5);
      } else {
        upd.sem3_status = 'lunas';
        if (!u.sem3_cycle_start) upd.sem3_cycle_start = TS.fromMillis(now);
      }
    }
    t.update(pRef, {
      status: 'paid',
      receivedAmount: evalRes.receivedAmount,
      expectedAmount: evalRes.expectedAmount,
      deltaAmount: 0,
      gatewayMeta: gMeta,
      needsRefund: false,
      refundStatus: 'none',
      paidAtMs: now,
      paidAt: FV.serverTimestamp()
    });
    t.update(uRef, upd);
  });

  const paidAtMs = Date.now();
  const financeType = p.stage === 'ujian'
    ? 'QRIS Ujian (Otomatis)'
    : (p.stage === 'cicilan1' ? 'SPP Cicilan Tahap 1 (50%)' : (p.stage === 'cicilan2' ? 'SPP Cicilan Tahap 2 (Pelunasan)' : 'SPP Lunas Penuh'));
  await upsertPaymentAudit(orderId, {
    sourceCollection: 'payments',
    sourceChannel: p.sourceChannel || (p.stage === 'ujian' ? 'ujian' : 'sem3'),
    gatewayId: p.gatewayId || gMeta.paymentId || '',
    payerName: studentName,
    payerEmail: studentEmail,
    payerPhone: studentPhone,
    payerUid: p.uid,
    payerSemester: studentSem,
    payerBank: gMeta.issuer || gMeta.paymentMethod || '',
    rrn: gMeta.rrn || '',
    gatewayMeta: gMeta,
    baseAmount: p.baseAmount || 0,
    adminFee: 0,
    uniqueCode: p.uniqueCode || 0,
    expectedAmount: evalRes.expectedAmount,
    receivedAmount: evalRes.receivedAmount,
    deltaAmount: 0,
    amount: evalRes.receivedAmount,
    label: p.label || financeType,
    status: 'paid',
    systemDecision: 'DITERIMA OTOMATIS (NOMINAL SESUAI)',
    rejectionReason: '',
    needsRefund: false,
    refundStatus: 'none',
    paidAtMs,
    expiresAtMs: p.expiresAtMs || 0
  }, {
    status: 'paid',
    title: 'Pembayaran Diverifikasi Lunas',
    detail: `Dana masuk ${formatRpServer(evalRes.receivedAmount)} sesuai tagihan via ${gMeta.issuer || gMeta.paymentMethod || 'QRIS KasKuy'}. Status akademik siswa otomatis diaktifkan.`,
    expectedAmount: evalRes.expectedAmount,
    receivedAmount: evalRes.receivedAmount,
    actor: 'KasKuy Gateway'
  });
  await syncConfirmedFinanceLog(orderId, {
    gatewayId: p.gatewayId || gMeta.paymentId || '',
    payerName: studentName,
    payerEmail: studentEmail,
    payerPhone: studentPhone,
    payerUid: p.uid,
    semester: studentSem,
    baseAmount: p.baseAmount || 0,
    adminFee: 0,
    uniqueCode: p.uniqueCode || 0,
    expectedAmount: evalRes.expectedAmount,
    receivedAmount: evalRes.receivedAmount,
    amount: evalRes.receivedAmount,
    type: financeType,
    channel: p.stage === 'ujian' ? 'ujian' : 'sem3',
    paidAtMs
  });
  await recordPaymentNotification(orderId, 'paid', {
    packageName: p.label || 'Tagihan Siswa',
    userName: studentName,
    userEmail: studentEmail,
    userPhone: studentPhone,
    uid: p.uid,
    amount: evalRes.receivedAmount,
    source: p.stage || 'qris'
  });
  return { paid: true, status: 'PAID', amount: evalRes.receivedAmount };
}

/* ===== action: webhook (dipanggil Kaskuy) ===== */
async function handleWebhook(req, res, raw) {
  const secret = process.env.KASKUY_WEBHOOK_SECRET;
  if (secret) {
    const sig = String(req.headers['x-signature'] || '');
    const exp = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp)))
      return res.status(401).json({ error: 'bad signature' });
  }
  const body = JSON.parse(raw || '{}');
  const d = body.data || body;
  let orderId = d.invoice || d.order_id || d.reference_id;
  if (!orderId && d.payment_id && db) {
    const q = await db.collection('payments').where('gatewayId', '==', d.payment_id).limit(1).get();
    if (!q.empty) orderId = q.docs[0].id;
    else {
      const q2 = await db.collection('checkout_orders').where('gatewayId', '==', d.payment_id).limit(1).get();
      if (!q2.empty) orderId = q2.docs[0].id;
      else {
        const q3 = await db.collection('form_payments').where('gatewayId', '==', d.payment_id).limit(1).get();
        if (!q3.empty) orderId = q3.docs[0].id;
      }
    }
  }
  if (!orderId) return res.status(400).json({ error: 'invoice/payment_id kosong' });
  const r = await settle(orderId, d);
  if (r.error) return res.status(r.code).json({ error: r.error });
  res.json({ ok: true, status: r.status || 'OK', rejected: !!r.rejected, needsRefund: !!r.needsRefund });
}

/* ===== action: check (dipanggil halaman tiap 10 dtk sebagai cadangan webhook) ===== */
const lastCheck = new Map();
async function handleCheck(req, res) {
  if (!db) return res.json({ paid: false });
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const { uid } = await admin.auth().verifyIdToken(token);
  if (Date.now() - (lastCheck.get(uid) || 0) < 8000) return res.json({ paid: false, throttled: true });
  lastCheck.set(uid, Date.now());
  const u = (await db.doc('users/' + uid).get()).data();
  const p = u && u.pendingInvoice;
  if (!p) return res.json({ paid: false });
  const r = await settle(p.orderId);
  res.json({
    paid: !!r.paid,
    rejected: !!r.rejected,
    needsRefund: !!r.needsRefund,
    refundStatus: r.refundStatus,
    rejectionReason: r.rejectionReason,
    expectedAmount: r.expectedAmount,
    receivedAmount: r.receivedAmount,
    status: r.status || null
  });
}

/* ===== ADMIN FINANCE ENDPOINTS ===== */
function buildUnifiedOrderRow(sourceCollection, docId, d = {}, userMap = {}) {
  const orderId = String(d.orderId || docId);
  const uid = String(d.payerUid || d.uid || d.studentUid || '');
  const uProfile = uid && userMap[uid] ? userMap[uid] : {};
  const rawStatus = String(d.status || (d.adminName ? 'paid' : 'pending'));
  const normStatus = normalizePayStatus(rawStatus);
  const baseAmt = Math.round(Number(d.baseAmount ?? ((d.itemsTotal || 0) > 0 ? 0 : d.amount) ?? 0));
  const itemsTot = Math.round(Number(d.itemsTotal || 0));
  const principal = (sourceCollection === 'form_payments' && (baseAmt || itemsTot))
    ? (baseAmt + itemsTot)
    : Math.round(Number(d.baseAmount ?? 0));
  const adminFee = Math.round(Number(d.adminFee || 0));
  const uniqueCode = Math.round(Number(d.uniqueCode || 0));
  const expectedAmount = Math.round(Number(d.expectedAmount ?? d.amount ?? 0));
  const receivedAmount = Math.round(Number(
    d.receivedAmount !== undefined
      ? d.receivedAmount
      : ((normStatus === 'paid' || normStatus === 'paid_fallback') ? expectedAmount : 0)
  ));
  const deltaAmount = d.deltaAmount !== undefined
    ? Math.round(Number(d.deltaAmount))
    : ((receivedAmount > 0 && expectedAmount > 0) ? (receivedAmount - expectedAmount) : 0);

  let sourceChannel = String(d.sourceChannel || d.channel || d.source || '').toLowerCase();
  if (!sourceChannel) {
    if (sourceCollection === 'form_payments') sourceChannel = 'formulir';
    else if (sourceCollection === 'payments') sourceChannel = d.stage === 'ujian' ? 'ujian' : 'sem3';
    else if (sourceCollection === 'checkout_orders') sourceChannel = /upgrade|perpanjang/i.test(d.packageName || '') ? 'upgrade' : (/denda|withdrawal/i.test(d.packageName || '') ? 'denda' : 'checkout');
    else sourceChannel = 'manual_admin';
  }

  const label = d.label || d.packageName || (d.formTitle ? `Formulir: ${d.formTitle}` : '') || d.type || 'Pembayaran QRIS';
  const refundStatus = String(d.refundStatus || (d.needsRefund ? 'needs_refund' : (normStatus === 'refunded' ? 'refunded' : 'none')));
  const needsRefund = d.needsRefund !== undefined
    ? Boolean(d.needsRefund && refundStatus !== 'refunded')
    : (normStatus.startsWith('rejected') && refundStatus !== 'refunded');
  const createdAtMs = toMs(d.createdAtMs || d.createdAt || d.timestamp) || Date.now();
  const paidAtMs = toMs(d.paidAtMs || d.paidAt);
  const updatedAtMs = toMs(d.updatedAtMs || d.updatedAt) || paidAtMs || createdAtMs;

  let systemDecision = d.systemDecision || '';
  if (!systemDecision) {
    if (normStatus === 'paid') systemDecision = sourceCollection === 'finance_logs' ? (d.adminName || 'TERVERIFIKASI') : 'DITERIMA OTOMATIS (NOMINAL SESUAI)';
    else if (normStatus === 'paid_fallback') systemDecision = 'DITERIMA VIA FALLBACK / BUKTI BAYAR';
    else if (normStatus === 'rejected_mismatch') systemDecision = 'DITOLAK SISTEM (DANA TIDAK SESUAI)';
    else if (normStatus === 'rejected_duplicate') systemDecision = 'DITOLAK SISTEM (PEMBAYARAN GANDA)';
    else if (normStatus === 'rejected_cancelled') systemDecision = 'DITOLAK SISTEM (INVOICE SUDAH DIBATALKAN)';
    else if (normStatus === 'refunded') systemDecision = 'DANA DIKEMBALIKAN (REFUNDED)';
    else if (normStatus === 'refund_processing') systemDecision = 'PENGEMBALIAN DANA DIPROSES';
    else if (normStatus === 'expired') systemDecision = 'KEDALUWARSA (> 15 MENIT)';
    else if (normStatus === 'cancelled') systemDecision = 'DIBATALKAN';
    else if (normStatus === 'failed') systemDecision = 'GAGAL DI GATEWAY';
    else systemDecision = 'MENUNGGU PEMBAYARAN';
  }

  return {
    orderId,
    gatewayId: String(d.gatewayId || d.gatewayMeta?.paymentId || ''),
    sourceCollection,
    sourceChannel,
    payerName: d.payerName || d.userName || d.responderName || d.studentName || uProfile.name || 'Pembayar Cendekia',
    payerEmail: d.payerEmail || d.userEmail || d.responderEmail || d.studentEmail || uProfile.email || '',
    payerPhone: d.payerPhone || d.userPhone || d.studentPhone || uProfile.phone || '',
    payerUid: uid,
    payerSemester: d.payerSemester || d.semester || uProfile.semester || '-',
    payerBank: d.payerBank || d.gatewayMeta?.issuer || d.gatewayMeta?.paymentMethod || '',
    rrn: d.rrn || d.gatewayMeta?.rrn || '',
    baseAmount: principal,
    adminFee,
    uniqueCode,
    expectedAmount,
    receivedAmount,
    deltaAmount,
    amount: expectedAmount,
    label,
    slug: d.slug || '',
    lineItems: Array.isArray(d.lineItems) ? d.lineItems : [],
    status: normStatus,
    systemDecision,
    rejectionReason: d.rejectionReason || d.cancelReason || '',
    needsRefund,
    refundStatus,
    refundAmount: Math.round(Number(d.refundAmount ?? (needsRefund || refundStatus === 'refunded' ? (receivedAmount || expectedAmount) : 0))),
    refundReason: d.refundReason || '',
    refundRef: d.refundRef || '',
    refundNote: d.refundNote || '',
    refundedBy: d.refundedBy || '',
    refundedAtMs: toMs(d.refundedAtMs),
    hasProofImage: Boolean(d.proofImage || d.hasProofImage),
    expiresAtMs: Number(d.expiresAtMs || 0),
    createdAtMs,
    paidAtMs,
    rejectedAtMs: toMs(d.rejectedAtMs),
    updatedAtMs,
    timeline: Array.isArray(d.timeline) ? d.timeline : [],
    gatewayMeta: d.gatewayMeta || {}
  };
}

function mergeAuditRows(baseRow, auditRow) {
  if (!baseRow) return auditRow;
  if (!auditRow) return baseRow;
  const pickNonEmpty = (a, b) => (a !== undefined && a !== null && a !== '' && a !== '-' ? a : b);
  return {
    ...baseRow,
    ...auditRow,
    payerName: pickNonEmpty(auditRow.payerName, baseRow.payerName),
    payerEmail: pickNonEmpty(auditRow.payerEmail, baseRow.payerEmail),
    payerPhone: pickNonEmpty(auditRow.payerPhone, baseRow.payerPhone),
    payerUid: pickNonEmpty(auditRow.payerUid, baseRow.payerUid),
    payerSemester: pickNonEmpty(auditRow.payerSemester, baseRow.payerSemester),
    payerBank: pickNonEmpty(auditRow.payerBank, baseRow.payerBank),
    rrn: pickNonEmpty(auditRow.rrn, baseRow.rrn),
    gatewayId: pickNonEmpty(auditRow.gatewayId, baseRow.gatewayId),
    lineItems: (auditRow.lineItems && auditRow.lineItems.length) ? auditRow.lineItems : baseRow.lineItems,
    hasProofImage: Boolean(auditRow.hasProofImage || baseRow.hasProofImage),
    timeline: (auditRow.timeline && auditRow.timeline.length) ? auditRow.timeline : baseRow.timeline,
    updatedAtMs: Math.max(auditRow.updatedAtMs || 0, baseRow.updatedAtMs || 0)
  };
}

async function handleAdminPaymentLedger(req, res, raw) {
  await verifyAdminCaller(req);
  const body = JSON.parse(raw || '{}');

  const safeGet = (q) => q.get().catch(() => ({ docs: [] }));
  const [auditSnap, checkoutSnap, formSnap, paySnap, logSnap] = await Promise.all([
    safeGet(db.collection('payment_audit').limit(300)),
    safeGet(db.collection('checkout_orders').limit(250)),
    safeGet(db.collection('form_payments').limit(250)),
    safeGet(db.collection('payments').limit(250)),
    safeGet(db.collection('finance_logs').limit(250))
  ]);

  // Lengkapi profil siswa untuk dokumen lama di `payments` yg hanya menyimpan uid
  const uidsToLookup = new Set();
  for (const d of paySnap.docs) {
    const data = d.data() || {};
    if (data.uid && !data.userName) uidsToLookup.add(data.uid);
  }
  const userMap = {};
  const uidArr = Array.from(uidsToLookup).slice(0, 50);
  if (uidArr.length) {
    await Promise.all(uidArr.map(async (u) => {
      try {
        const s = await db.doc('users/' + u).get();
        if (s.exists) userMap[u] = s.data() || {};
      } catch (_) {}
    }));
  }

  const mergedMap = new Map();
  const putRow = (coll, docId, data) => {
    const row = buildUnifiedOrderRow(coll, docId, data, userMap);
    const prev = mergedMap.get(row.orderId);
    mergedMap.set(row.orderId, prev ? mergeAuditRows(prev, row) : row);
  };

  for (const d of paySnap.docs) putRow('payments', d.id, d.data() || {});
  for (const d of formSnap.docs) putRow('form_payments', d.id, d.data() || {});
  for (const d of checkoutSnap.docs) putRow('checkout_orders', d.id, d.data() || {});
  for (const d of auditSnap.docs) putRow('payment_audit', d.id, d.data() || {});
  for (const d of logSnap.docs) {
    const data = d.data() || {};
    const key = String(data.orderId || d.id);
    if (!mergedMap.has(key)) {
      putRow('finance_logs', d.id, { ...data, orderId: key, status: data.status || 'paid' });
    }
  }

  const allItems = Array.from(mergedMap.values()).sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));

  const summary = {
    totalTransactions: allItems.length,
    totalVerifiedPaid: 0,
    verifiedPaidCount: 0,
    totalPendingAmount: 0,
    pendingCount: 0,
    totalRejectedAmount: 0,
    rejectedCount: 0,
    totalNeedsRefundAmount: 0,
    needsRefundCount: 0,
    totalRefundedAmount: 0,
    refundedCount: 0,
    totalUniqueCodeCollected: 0,
    totalAdminFeeCollected: 0
  };

  for (const it of allItems) {
    const st = it.status;
    if ((st === 'paid' || st === 'paid_fallback') && it.refundStatus !== 'refunded') {
      summary.totalVerifiedPaid += (it.receivedAmount || it.expectedAmount);
      summary.verifiedPaidCount++;
      summary.totalUniqueCodeCollected += (it.uniqueCode || 0);
      summary.totalAdminFeeCollected += (it.adminFee || 0);
    } else if (st === 'pending' || st === 'waiting') {
      summary.totalPendingAmount += it.expectedAmount;
      summary.pendingCount++;
    }
    if (st.startsWith('rejected') || st === 'failed') {
      summary.totalRejectedAmount += (it.receivedAmount || it.expectedAmount);
      summary.rejectedCount++;
    }
    if (it.needsRefund && it.refundStatus !== 'refunded') {
      summary.totalNeedsRefundAmount += (it.refundAmount || it.receivedAmount || it.expectedAmount);
      summary.needsRefundCount++;
    }
    if (it.refundStatus === 'refunded' || st === 'refunded') {
      summary.totalRefundedAmount += (it.refundAmount || it.receivedAmount || it.expectedAmount);
      summary.refundedCount++;
    }
  }

  const limitNum = Math.min(400, Math.max(20, parseInt(body.limit, 10) || 250));
  return res.json({
    ok: true,
    summary,
    items: allItems.slice(0, limitNum)
  });
}

async function handleAdminSyncGateway(req, res, raw) {
  await verifyAdminCaller(req);
  const body = JSON.parse(raw || '{}');
  const orderId = String(body.orderId || '').trim();
  if (!orderId) return res.status(400).json({ error: 'orderId wajib diisi' });

  const settleRes = await settle(orderId).catch(err => ({ error: err.message || 'Gagal sinkronisasi gateway', code: 500 }));
  const [aSnap, pSnap, cSnap, fSnap] = await Promise.all([
    db.doc('payment_audit/' + orderId).get().catch(() => null),
    db.doc('payments/' + orderId).get().catch(() => null),
    db.doc('checkout_orders/' + orderId).get().catch(() => null),
    db.doc('form_payments/' + orderId).get().catch(() => null)
  ]);

  let row = null;
  if (pSnap?.exists) row = buildUnifiedOrderRow('payments', orderId, pSnap.data());
  if (cSnap?.exists) row = mergeAuditRows(row, buildUnifiedOrderRow('checkout_orders', orderId, cSnap.data()));
  if (fSnap?.exists) row = mergeAuditRows(row, buildUnifiedOrderRow('form_payments', orderId, fSnap.data()));
  if (aSnap?.exists) row = mergeAuditRows(row, buildUnifiedOrderRow('payment_audit', orderId, aSnap.data()));

  const proofImage = (fSnap?.exists && fSnap.data()?.proofImage)
    || (aSnap?.exists && aSnap.data()?.proofImage)
    || '';

  return res.json({
    ok: true,
    syncResult: settleRes,
    item: row,
    proofImage
  });
}

async function handleAdminUpdateRefund(req, res, raw) {
  const adminUser = await verifyAdminCaller(req);
  const body = JSON.parse(raw || '{}');
  const orderId = String(body.orderId || '').trim();
  const refundStatus = normalizePayStatus(body.refundStatus || 'needs_refund');
  const allowedStatuses = new Set(['needs_refund', 'refund_processing', 'refunded', 'none']);
  const finalRefundSt = allowedStatuses.has(refundStatus) ? refundStatus : String(body.refundStatus || 'needs_refund').toLowerCase();
  if (!orderId) return res.status(400).json({ error: 'orderId wajib diisi' });

  const refundAmount = Math.max(0, Math.round(Number(body.refundAmount) || 0));
  const refundRef = String(body.refundRef || '').trim().slice(0, 120);
  const refundNote = String(body.refundNote || '').trim().slice(0, 400);
  const nowMs = Date.now();

  const patch = {
    refundStatus: finalRefundSt,
    needsRefund: finalRefundSt === 'needs_refund' || finalRefundSt === 'refund_processing',
    ...(refundAmount > 0 ? { refundAmount } : {}),
    refundRef,
    refundNote,
    ...(finalRefundSt === 'refunded' ? { status: 'refunded', refundedBy: adminUser.name, refundedAtMs: nowMs } : {}),
    updatedAt: FV ? FV.serverTimestamp() : new Date()
  };

  for (const coll of ['checkout_orders', 'form_payments', 'payments']) {
    try {
      const ref = db.doc(`${coll}/${orderId}`);
      const s = await ref.get();
      if (s.exists) await ref.set(patch, { merge: true });
    } catch (_) {}
  }

  if (finalRefundSt === 'refunded') {
    try {
      const logRef = db.doc('finance_logs/' + orderId);
      const logSnap = await logRef.get();
      if (logSnap.exists) {
        await logRef.set({
          status: 'REFUNDED',
          refundedOriginalAmount: logSnap.data()?.amount || 0,
          amount: 0,
          refundRef,
          refundedBy: adminUser.name,
          refundedAtMs: nowMs
        }, { merge: true });
      }
    } catch (_) {}
  }

  const decisionText = finalRefundSt === 'refunded'
    ? 'DANA DIKEMBALIKAN (REFUNDED)'
    : (finalRefundSt === 'refund_processing' ? 'PENGEMBALIAN DANA SEDANG DIPROSES' : 'ANTREAN PENGEMBALIAN DANA');

  await upsertPaymentAudit(orderId, {
    ...patch,
    systemDecision: decisionText
  }, {
    status: finalRefundSt,
    title: finalRefundSt === 'refunded' ? 'Pengembalian Dana Selesai' : 'Status Pengembalian Dana Diperbarui',
    detail: `Admin ${adminUser.name} mengubah status refund -> ${finalRefundSt}${refundRef ? ` (Ref: ${refundRef})` : ''}${refundNote ? ` — ${refundNote}` : ''}`,
    actor: adminUser.name
  });

  await recordPaymentNotification(orderId, finalRefundSt === 'refunded' ? 'refunded' : 'rejected_mismatch', {
    packageName: `Update Refund ${orderId}`,
    userName: adminUser.name,
    amount: refundAmount,
    reason: refundNote || refundRef || decisionText
  });

  return res.json({ ok: true, orderId, refundStatus: finalRefundSt, systemDecision: decisionText });
}

/* ===== router ===== */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const raw = await readRaw(req);
    const action = new URL(req.url, 'http://x').searchParams.get('action');
    if (action === 'create') return await handleCreate(req, res, raw);
    if (action === 'check') return await handleCheck(req, res);
    if (action === 'cancel') return await handleCancel(req, res, raw);
    if (action === 'create-checkout') return await handleCreateCheckout(req, res, raw);
    if (action === 'check-checkout') return await handleCheckCheckout(req, res, raw);
    if (action === 'cancel-checkout') return await handleCancelCheckout(req, res, raw);
    if (action === 'create-form') return await handleCreateFormPayment(req, res, raw, false);
    if (action === 'create-form-open') return await handleCreateFormPayment(req, res, raw, true);
    if (action === 'check-form') return await handleCheckFormPayment(req, res, raw);
    if (action === 'fallback-form') return await handleFallbackFormPayment(req, res, raw);
    if (action === 'webhook') return await handleWebhook(req, res, raw);
    if (action === 'admin-payment-ledger') return await handleAdminPaymentLedger(req, res, raw);
    if (action === 'admin-sync-gateway') return await handleAdminSyncGateway(req, res, raw);
    if (action === 'admin-update-refund') return await handleAdminUpdateRefund(req, res, raw);
    res.status(400).json({ error: 'action tidak dikenal' });
  } catch (e) {
    console.error(e);
    res.status(e.statusCode || 500).json({ error: e.message || 'internal' });
  }
}
export const config = { api: { bodyParser: false } };
