import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getFirestore, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

function handleSearch(query) {
    const term = String(query || '').toLowerCase().trim();
    const serviceCards = document.querySelectorAll('.service-card');
    const packageCards = document.querySelectorAll('.package-card');

    if (!term) {
        serviceCards.forEach((card) => { card.style.display = 'flex'; });
        packageCards.forEach((card) => { card.style.display = 'block'; });
        return;
    }

    serviceCards.forEach((card) => {
        const text = card.textContent.toLowerCase();
        card.style.display = text.includes(term) ? 'flex' : 'none';
    });

    packageCards.forEach((card) => {
        const text = card.textContent.toLowerCase();
        card.style.display = text.includes(term) ? 'block' : 'none';
    });
}

function showUnavailableTierModal(tierLabel) {
    const existing = document.getElementById('caTierLockedModalOverlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'caTierLockedModalOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(11,19,41,0.78);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;z-index:99999;padding:16px;';

    const card = document.createElement('div');
    card.style.cssText = 'width:100%;max-width:360px;background:#ffffff;border-radius:20px;padding:22px 18px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.45);border:2px solid #dc2626;font-family:inherit;';

    card.innerHTML = `
        <div style="width:58px;height:58px;border-radius:50%;background:#fee2e2;color:#dc2626;display:flex;align-items:center;justify-content:center;margin:0 auto 12px;font-size:1.5rem;border:1.5px solid #fca5a5;">
            <i class="fa-solid fa-triangle-exclamation"></i>
        </div>
        <div style="display:inline-block;background:#fee2e2;color:#b91c1c;font-size:0.65rem;font-weight:800;padding:3px 10px;border-radius:999px;border:1px solid #fca5a5;margin-bottom:8px;">
            BELUM DAPAT DIAKSES
        </div>
        <h3 style="font-size:1.05rem;font-weight:800;color:#0f172a;margin:0 0 8px;">${tierLabel} Belum Tersedia</h3>
        <p style="font-size:0.76rem;color:#475569;line-height:1.5;margin:0 0 16px;">
            Halaman dan paket <b>Member 10K sampai Member Pro</b> saat ini masih ditutup dan belum bisa diakses.<br>
            Saat ini paket yang tersedia hanya <b>Member Free</b> dan <b>Member 5K</b>.
        </p>
        <div style="display:flex;flex-direction:column;gap:8px;">
            <a href="/checkout.html?paket=5k" style="display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:11px;border-radius:999px;background:linear-gradient(135deg,#003366,#001f3f);color:#ffffff;font-weight:800;font-size:0.8rem;text-decoration:none;">
                <i class="fa-solid fa-check-circle"></i> Daftar Member 5K (Tersedia)
            </a>
            <button type="button" id="caTierLockedCloseBtn" style="width:100%;padding:10px;border-radius:999px;background:#f1f5f9;color:#475569;font-weight:700;font-size:0.78rem;border:none;cursor:pointer;">
                Tutup Peringatan
            </button>
        </div>
    `;

    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const closeBtn = document.getElementById('caTierLockedCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.remove();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => handleSearch(e.target.value));
    }

    document.querySelectorAll('[data-locked-tier]').forEach((el) => {
        el.addEventListener('click', (e) => {
            e.preventDefault();
            const label = el.getAttribute('data-locked-tier') || 'Member 10K – Member Pro';
            showUnavailableTierModal(label);
        });
    });

    try {
        const rawUser = localStorage.getItem('cendekia_user');
        let parsedUser = null;
        try { parsedUser = rawUser ? JSON.parse(rawUser) : null; } catch (_) {}
        const userSession = rawUser || localStorage.getItem('user_status');
        const userPkg = (localStorage.getItem('user_package') || parsedUser?.packageId || 'free').toLowerCase();
        const userEmail = String(parsedUser?.email || '').trim().toLowerCase();
        const userRole = String(parsedUser?.role || '').toLowerCase();
        const isAdminEmail = userEmail === 'admin@ac.id' || (
            (userEmail.endsWith('@ac.id') || /\.ac\.id$/.test(userEmail)) &&
            (/^admin([._+-]|\d|$)/.test(userEmail.split('@')[0]) || /(^|[._+-])admin(\d*)$/.test(userEmail.split('@')[0]) || userEmail.split('@')[0] === 'superadmin')
        );

        if (userSession) {
            const navAcc = document.getElementById('navAccountItem');
            const navText = document.getElementById('navAccountText');
            const headerAuthBtn = document.getElementById('headerAuthBtn');

            let targetUrl = '/mem-free/';
            let btnLabel = 'Ruang Belajar';

            if (userRole === 'admin' || isAdminEmail || userPkg === 'admin') {
                targetUrl = '/admin/index.html';
                btnLabel = 'Portal Admin';
            } else if (userRole === 'pengajar' || userPkg === 'pengajar') {
                targetUrl = '/pengajar/index.html';
                btnLabel = 'Portal Pengajar';
            } else if (userPkg === '5k' || userPkg === 'mem-5k') targetUrl = '/mem-5k/';
            else if (userPkg === '10k' || userPkg === 'mem-10k') targetUrl = '/mem-10k/';
            else if (userPkg === '15k' || userPkg === 'mem-pro' || userPkg === 'pro') targetUrl = '/mem-pro/';
            else if (userPkg === 'kelas') targetUrl = '/dashboard/index.html';

            if (navText) navText.textContent = btnLabel;
            if (navAcc) navAcc.href = targetUrl;
            if (headerAuthBtn) {
                headerAuthBtn.innerHTML = `<i class="fa-solid fa-circle-user"></i> <span>${btnLabel}</span>`;
                headerAuthBtn.href = targetUrl;
            }
        }
    } catch (e) {}

    const firebaseConfig = {
        apiKey: "AIzaSyDpUWUIzPXIZN6rrNtsIqcL6VfOE2RLVl0",
        authDomain: "mading-cf676.firebaseapp.com",
        projectId: "mading-cf676",
        storageBucket: "mading-cf676.firebasestorage.app",
        messagingSenderId: "72175203671",
        appId: "1:72175203671:web:7a0676a55beb64bc96ba12"
    };

    try {
        const app = initializeApp(firebaseConfig);
        const db = getFirestore(app);
        const settingRef = doc(db, 'settings', 'beranda');

        onSnapshot(settingRef, (snap) => {
            if (snap.exists()) {
                const data = snap.data();
                const strip = document.getElementById('pendaftaranStrip');
                const titleEl = document.getElementById('pendaftaranTitle');
                const descEl = document.getElementById('pendaftaranDesc');

                if (data.showPendaftaran === false || data.pendaftaranStatus === 'hide' || data.pengumumanStatus === 'hidden') {
                    if (strip) strip.style.display = 'none';
                } else {
                    if (strip) strip.style.display = 'flex';
                    if (titleEl && data.pengumumanTitle) titleEl.textContent = data.pengumumanTitle;
                    if (descEl && data.pengumumanDesc) descEl.textContent = data.pengumumanDesc;
                }
            }
        });
    } catch (e) {}
});
