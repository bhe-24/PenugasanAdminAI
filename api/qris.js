/* SATU FILE untuk seluruh sistem QRIS Kaskuy (serverless function).
   POST /api/qris?action=create            -> dipanggil keuangan / payment.html (siswa login)
   POST /api/qris?action=check             -> dipanggil keuangan / payment.html
   POST /api/qris?action=create-checkout   -> dipanggil payment-checkout.html (pembayaran paket checkout)
   POST /api/qris?action=check-checkout    -> dipanggil payment-checkout.html (polling verifikasi checkout)
   POST /api/qris?action=webhook           -> didaftarkan di dashboard Kaskuy */
import crypto from 'crypto';
import admin from 'firebase-admin';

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

// POST /payments  (Idempotency-Key wajib; invoice unik per merchant)
async function gwCreate({ orderId, amount, description }) {
  const d = await gw('/payments', {
    method: 'POST',
    headers: { 'Idempotency-Key': orderId },
    body: JSON.stringify({ invoice: orderId, amount, description, expires_in: 1800 }), // 30 menit
  });
  return {
    gatewayId: d.payment_id,
    qrString: d.qr_string || null,
    qrImage: d.qr_url || null,
    amount: Number(d.total_amount),                  // sudah termasuk kode unik dari gateway
    expiresAtMs: new Date(d.expires_at).getTime(),
  };
}

// GET /payments/{payment_id}  -> PENDING | PAID | EXPIRED | FAILED
async function gwStatus(paymentId) {
  const d = await gw('/payments/' + encodeURIComponent(paymentId));
  return { status: d.status, paid: d.status === 'PAID', amount: Number(d.total_amount) };
}

function normalizePayStatus(raw) {
  const s = String(raw || 'pending').toLowerCase().trim();
  if (s === 'paid' || s === 'lunas' || s === 'success') return 'paid';
  if (s === 'cancelled' || s === 'canceled' || s === 'dibatalkan') return 'cancelled';
  if (s === 'expired' || s === 'kedaluwarsa') return 'expired';
  if (s === 'failed' || s === 'gagal' || s === 'rejected') return 'failed';
  return 'pending';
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
  if (p && p.stage === stage && p.baseAmount === amount && p.expiresAtMs > Date.now() + 60000) {
    return res.json({ label, amount: p.amount, qrImage: p.qrImage, qrString: p.qrString, expiresAtMs: p.expiresAtMs });
  }

  const orderId = `CA-${uid.slice(0, 6)}-${Date.now()}`;
  let inv;
  if (process.env.KASKUY_API_KEY) {
    inv = await gwCreate({ orderId, amount, description: label });
  } else {
    // Fallback simulasi kode unik jika API KEY gateway belum diisi
    const uniqueCode = Math.floor(100 + Math.random() * 899);
    const totalAmount = amount + uniqueCode;
    inv = {
      gatewayId: 'SIM-' + Date.now(),
      qrString: `00020101021226670016ID.CO.QRIS.WWW01189360099800000000000215CA${Date.now().toString().slice(-8)}52045812530336054${String(totalAmount).length.toString().padStart(2, '0')}${totalAmount}5802ID5915CENDEKIA AKSARA6010TEMANGGUNG61055625262190115${orderId}6304ABCD`,
      qrImage: null,
      amount: totalAmount,
      expiresAtMs: Date.now() + 1800 * 1000
    };
  }

  const rec = { orderId, gatewayId: inv.gatewayId, stage, baseAmount: amount, amount: inv.amount,
                qrImage: inv.qrImage, qrString: inv.qrString, expiresAtMs: inv.expiresAtMs, label };

  await db.doc('payments/' + orderId).set({ uid, ...rec, status: 'pending', createdAt: FV.serverTimestamp() });
  await ref.update(sem >= 3
    ? { pendingInvoice: rec, sem3_paymentStatus: 'waiting', sem3_pendingAmount: inv.amount, sem3_pendingStage: stage }
    : { pendingInvoice: rec, paymentStatus: 'waiting', pendingAmount: inv.amount });

  await recordPaymentNotification(orderId, 'pending', {
    packageName: label,
    userName: user.name || 'Siswa Cendekia',
    userEmail: user.email || '',
    uid,
    amount: inv.amount,
    source: sem < 3 ? 'ujian' : 'sem3'
  });

  res.json({ ok: true, orderId, label, amount: inv.amount, qrImage: inv.qrImage, qrString: inv.qrString, expiresAtMs: inv.expiresAtMs });
}

/* ===== action: create-checkout (Untuk Form Checkout Siswa Baru / payment-checkout.html) ===== */
async function handleCreateCheckout(req, res, raw) {
  const body = JSON.parse(raw || '{}');
  const baseAmount = parseInt(body.amount) || 5000;
  const packageName = body.packageName || 'Paket Belajar Literasi';
  const userName = body.userName || 'Siswa Cendekia';
  const userEmail = body.userEmail || 'siswa@cendekia.id';
  const userPhone = body.userPhone || '-';
  const orderId = body.orderId || `CHK-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 899)}`;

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
        gatewayId: 'SIM-' + Date.now(),
        qrString: `00020101021226670016ID.CO.QRIS.WWW01189360099800000000000215CA${Date.now().toString().slice(-8)}52045812530336054${String(totalAmount).length.toString().padStart(2, '0')}${totalAmount}5802ID5915CENDEKIA AKSARA6010TEMANGGUNG61055625262190115${orderId.replace(/[^a-zA-Z0-9]/g, '')}6304ABCD`,
        qrImage: null,
        amount: totalAmount,
        expiresAtMs: Date.now() + 15 * 60 * 1000
      };
    }
  } else {
    // Generate 3 digit unique code
    uniqueCode = Math.floor(100 + Math.random() * 899);
    const totalAmount = baseAmount + uniqueCode;
    inv = {
      gatewayId: 'SIM-' + Date.now(),
      qrString: `00020101021226670016ID.CO.QRIS.WWW01189360099800000000000215CA${Date.now().toString().slice(-8)}52045812530336054${String(totalAmount).length.toString().padStart(2, '0')}${totalAmount}5802ID5915CENDEKIA AKSARA6010TEMANGGUNG61055625262190115${orderId.replace(/[^a-zA-Z0-9]/g, '')}6304ABCD`,
      qrImage: null,
      amount: totalAmount,
      expiresAtMs: Date.now() + 15 * 60 * 1000
    };
  }

  const record = {
    orderId,
    gatewayId: inv.gatewayId,
    baseAmount,
    uniqueCode,
    amount: inv.amount,
    qrImage: inv.qrImage,
    qrString: inv.qrString,
    expiresAtMs: inv.expiresAtMs,
    packageName,
    userName,
    userEmail,
    userPhone,
    status: 'pending',
    createdAt: FV ? FV.serverTimestamp() : new Date()
  };

  if (db) {
    try {
      await db.doc('checkout_orders/' + orderId).set({ ...record, createdAtMs: Date.now() });
      await recordPaymentNotification(orderId, 'pending', {
        packageName,
        userName,
        userEmail,
        userPhone,
        amount: inv.amount,
        source: 'checkout'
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
        if (savedSt === 'paid') return res.json({ paid: true, status: 'PAID', amount: existingOrder.amount });
        if (savedSt === 'cancelled' || savedSt === 'expired' || savedSt === 'failed') {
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
      const norm = normalizePayStatus(st.status);
      if (st.paid || norm === 'paid') {
        if (db && orderId) {
          try {
            await db.doc('checkout_orders/' + orderId).update({
              status: 'paid',
              paidAt: FV ? FV.serverTimestamp() : new Date()
            });
            await recordPaymentNotification(orderId, 'paid', {
              packageName: existingOrder?.packageName,
              userName: existingOrder?.userName,
              userEmail: existingOrder?.userEmail,
              userPhone: existingOrder?.userPhone,
              amount: st.amount || existingOrder?.amount,
              source: 'checkout'
            });
          } catch(e) {}
        }
        return res.json({ paid: true, status: 'PAID', amount: st.amount });
      }
      if (norm === 'expired' || norm === 'failed' || norm === 'cancelled') {
        if (db && orderId) {
          try {
            await db.doc('checkout_orders/' + orderId).update({
              status: norm,
              updatedAt: FV ? FV.serverTimestamp() : new Date()
            });
            await recordPaymentNotification(orderId, norm, {
              packageName: existingOrder?.packageName,
              userName: existingOrder?.userName,
              userEmail: existingOrder?.userEmail,
              userPhone: existingOrder?.userPhone,
              amount: existingOrder?.amount,
              source: 'checkout'
            });
          } catch (e) {}
        }
        return res.json({ paid: false, status: norm.toUpperCase(), amount: st.amount });
      }
      return res.json({ paid: false, status: st.status || 'PENDING' });
    } catch(err) {
      console.warn('Kaskuy direct status check err:', err.message);
    }
  }

  // 2. Cek kedaluwarsa lokal pada SIM invoice bila lewat expiresAtMs
  if (existingOrder && existingOrder.expiresAtMs && Date.now() > Number(existingOrder.expiresAtMs)) {
    if (db && orderId) {
      try {
        await db.doc('checkout_orders/' + orderId).update({ status: 'expired', updatedAt: FV ? FV.serverTimestamp() : new Date() });
        await recordPaymentNotification(orderId, 'expired', {
          packageName: existingOrder.packageName,
          userName: existingOrder.userName,
          userEmail: existingOrder.userEmail,
          amount: existingOrder.amount,
          source: 'checkout'
        });
      } catch (e) {}
    }
    return res.json({ paid: false, status: 'EXPIRED', amount: existingOrder.amount });
  }

  return res.json({ paid: false, status: 'PENDING' });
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
          return res.json({ ok: true, paid: true, status: 'PAID' });
        }
        await ref.update({
          status,
          cancelReason: reason,
          updatedAt: FV ? FV.serverTimestamp() : new Date()
        });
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

  await db.doc('payments/' + inv.orderId).set({
    status: targetStatus,
    cancelReason: body.reason || 'Dibatalkan siswa',
    updatedAt: FV.serverTimestamp()
  }, { merge: true });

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
  const amtStr = String(totalAmount);
  return `00020101021226670016ID.CO.QRIS.WWW01189360099800000000000215CA${Date.now().toString().slice(-8)}52045812530336054${amtStr.length.toString().padStart(2, '0')}${amtStr}5802ID5915CENDEKIA AKSARA6010TEMANGGUNG61055625262190115${cleanId}6304ABCD`;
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

  const principalAmount = baseAmount + itemsTotal;
  if (principalAmount <= 0) {
    return res.json({
      ok: true,
      freeOrder: true,
      baseAmount: 0,
      itemsTotal: 0,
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

  const orderId = body.orderId || `FRM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 899)}`;
  const responderName = String(body.responderName || 'Responden Formulir').slice(0, 80);
  const responderEmail = String(body.responderEmail || '').slice(0, 120);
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
        gatewayId: 'SIM-FRM-' + Date.now(),
        qrString: null,
        qrImage: fallbackStaticQrImage || null,
        amount: subtotal,
        expiresAtMs: Date.now() + 20 * 60 * 1000
      };
    }
  } else {
    mode = 'fallback_static';
    inv = {
      gatewayId: 'SIM-FRM-' + Date.now(),
      qrString: null,
      qrImage: fallbackStaticQrImage || null,
      amount: subtotal,
      expiresAtMs: Date.now() + 20 * 60 * 1000
    };
  }

  const record = {
    orderId,
    gatewayId: inv.gatewayId,
    mode,
    slug,
    formTitle,
    baseAmount,
    itemsTotal,
    lineItems,
    adminFee,
    subtotal,
    uniqueCode,
    amount: inv.amount,
    qrImage: inv.qrImage,
    qrString: inv.qrString,
    expiresAtMs: inv.expiresAtMs,
    responderName,
    responderEmail,
    status: 'pending',
    source: 'formulir',
    createdAtMs: Date.now(),
    createdAt: FV ? FV.serverTimestamp() : new Date()
  };

  if (db) {
    try {
      await db.doc('form_payments/' + orderId).set(record);
      await recordPaymentNotification(orderId, 'pending', {
        packageName: `Formulir: ${formTitle}${itemSummaryNote ? ` (${lineItems.map(x => `${x.qty}x ${x.itemName}`).join(', ')})` : ''}`.slice(0, 120),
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
      const norm = normalizePayStatus(st.status);
      if (st.paid || norm === 'paid') {
        if (db && orderId) {
          await db.doc('form_payments/' + orderId).set({
            status: 'paid',
            paidAtMs: Date.now(),
            paidAt: FV ? FV.serverTimestamp() : new Date()
          }, { merge: true }).catch(() => {});
          await recordPaymentNotification(orderId, 'paid', {
            packageName: `Formulir: ${existing?.formTitle || ''}`,
            userName: existing?.responderName || 'Responden',
            userEmail: existing?.responderEmail || '',
            amount: st.amount || existing?.amount,
            source: 'formulir'
          });
        }
        return res.json({ paid: true, status: 'PAID', amount: st.amount || existing?.amount, mode: 'gateway' });
      }
      if (norm === 'expired' || norm === 'failed' || norm === 'cancelled') {
        if (db && orderId) {
          await db.doc('form_payments/' + orderId).set({ status: norm, updatedAt: FV ? FV.serverTimestamp() : new Date() }, { merge: true }).catch(() => {});
        }
        return res.json({ paid: false, status: norm.toUpperCase(), amount: st.amount || existing?.amount });
      }
      return res.json({ paid: false, status: st.status || 'PENDING', mode: 'gateway' });
    } catch (err) {
      console.warn('Kaskuy check-form warn:', err.message);
    }
  }

  if (existing && existing.expiresAtMs && Date.now() > Number(existing.expiresAtMs)) {
    if (db && orderId) {
      await db.doc('form_payments/' + orderId).set({ status: 'expired', updatedAt: FV ? FV.serverTimestamp() : new Date() }, { merge: true }).catch(() => {});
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
      await db.doc('form_payments/' + orderId).set({
        status: 'paid_fallback',
        fallbackReason: body.reason || (isSimMode ? 'Verifikasi Fallback Sistem (Non-Gateway)' : 'Konfirmasi Fallback dengan Bukti Transfer'),
        proofImage,
        paidAtMs: Date.now(),
        paidAt: FV ? FV.serverTimestamp() : new Date(),
        updatedAt: FV ? FV.serverTimestamp() : new Date()
      }, { merge: true });
      await recordPaymentNotification(orderId, 'paid', {
        packageName: `Formulir (Fallback): ${existing?.formTitle || slug || orderId}`,
        userName: existing?.responderName || body.responderName || 'Responden',
        userEmail: existing?.responderEmail || '',
        amount: existing?.amount || Number(body.amount) || 0,
        source: 'formulir_fallback'
      });
    } catch (err) {
      console.warn('Firestore fallback-form warn:', err.message);
    }
  }

  return res.json({ ok: true, paid: true, status: 'PAID_FALLBACK', mode: 'fallback_system' });
}

/* ===== settle: tandai lunas (idempoten, selalu konfirmasi ke gateway) ===== */
async function settle(orderId) {
  if (!db) return { error: 'Database belum aktif', code: 500 };
  const pRef = db.doc('payments/' + orderId);
  const p = (await pRef.get()).data();
  if (!p) {
    // Periksa apakah ini checkout order
    const cRef = db.doc('checkout_orders/' + orderId);
    const c = (await cRef.get()).data();
    if (c) {
      if (c.status === 'paid') return { paid: true, status: 'PAID' };
      if (c.gatewayId && process.env.KASKUY_API_KEY && !c.gatewayId.startsWith('SIM-')) {
        const st = await gwStatus(c.gatewayId);
        const normC = normalizePayStatus(st.status);
        if (st.paid || normC === 'paid') {
          await cRef.update({ status: 'paid', paidAt: FV.serverTimestamp() });
          await recordPaymentNotification(orderId, 'paid', {
            packageName: c.packageName, userName: c.userName, userEmail: c.userEmail, userPhone: c.userPhone, amount: c.amount, source: 'checkout'
          });
          return { paid: true, status: 'PAID' };
        }
        if (normC === 'expired' || normC === 'failed' || normC === 'cancelled') {
          await cRef.update({ status: normC, updatedAt: FV.serverTimestamp() });
          await recordPaymentNotification(orderId, normC, {
            packageName: c.packageName, userName: c.userName, userEmail: c.userEmail, amount: c.amount, source: 'checkout'
          });
          return { paid: false, status: normC.toUpperCase() };
        }
      }
      return { paid: false, status: (c.status || 'pending').toUpperCase() };
    }
    const fRef = db.doc('form_payments/' + orderId);
    const f = (await fRef.get()).data();
    if (f) {
      if (f.status === 'paid' || f.status === 'paid_fallback') return { paid: true, status: f.status.toUpperCase() };
      if (f.gatewayId && process.env.KASKUY_API_KEY && !String(f.gatewayId).startsWith('SIM-')) {
        const st = await gwStatus(f.gatewayId);
        const normF = normalizePayStatus(st.status);
        if (st.paid || normF === 'paid') {
          await fRef.set({ status: 'paid', paidAtMs: Date.now(), paidAt: FV.serverTimestamp() }, { merge: true });
          await recordPaymentNotification(orderId, 'paid', {
            packageName: `Formulir: ${f.formTitle || f.slug}`, userName: f.responderName, userEmail: f.responderEmail, amount: f.amount, source: 'formulir'
          });
          return { paid: true, status: 'PAID' };
        }
        if (normF === 'expired' || normF === 'failed' || normF === 'cancelled') {
          await fRef.set({ status: normF, updatedAt: FV.serverTimestamp() }, { merge: true });
          await recordPaymentNotification(orderId, normF, {
            packageName: `Formulir: ${f.formTitle || f.slug}`, userName: f.responderName, userEmail: f.responderEmail, amount: f.amount, source: 'formulir'
          });
          return { paid: false, status: normF.toUpperCase() };
        }
      }
      return { paid: false, status: (f.status || 'pending').toUpperCase() };
    }
    return { error: 'order tidak dikenal', code: 404 };
  }

  if (p.status === 'paid') return { paid: true };

  const st = await gwStatus(p.gatewayId);
  const normStatus = normalizePayStatus(st.status);
  if (normStatus === 'expired' || normStatus === 'failed' || normStatus === 'cancelled') {
    await pRef.set({ status: normStatus, updatedAt: FV.serverTimestamp() }, { merge: true });
    await db.doc('users/' + p.uid).update({
      pendingInvoice: FV.delete(),
      paymentStatus: normStatus,
      sem3_paymentStatus: normStatus
    }).catch(() => {});
    await recordPaymentNotification(orderId, normStatus, {
      packageName: p.label || 'Tagihan Siswa',
      uid: p.uid,
      amount: p.amount,
      source: p.stage || 'qris'
    });
    return { paid: false, status: normStatus.toUpperCase() };
  }
  if (!st.paid || (Number.isFinite(st.amount) && st.amount !== p.amount)) return { paid: false, status: st.status };

  await db.runTransaction(async (t) => {
    const uRef = db.doc('users/' + p.uid);
    const [pSnap, uSnap] = await Promise.all([t.get(pRef), t.get(uRef)]);
    if (pSnap.data().status === 'paid') return;
    const u = uSnap.data(), now = Date.now();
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
    t.update(pRef, { status: 'paid', paidAt: FV.serverTimestamp() });
    t.update(uRef, upd);
  });
  await recordPaymentNotification(orderId, 'paid', {
    packageName: p.label || 'Tagihan Siswa',
    uid: p.uid,
    amount: p.amount,
    source: p.stage || 'qris'
  });
  return { paid: true, status: 'PAID' };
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
  let orderId = d.invoice || d.order_id;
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
  const r = await settle(orderId);
  if (r.error) return res.status(r.code).json({ error: r.error });
  res.json({ ok: true });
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
  res.json({ paid: !!r.paid, status: r.status || null });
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
    res.status(400).json({ error: 'action tidak dikenal' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || 'internal' });
  }
}
export const config = { api: { bodyParser: false } };
