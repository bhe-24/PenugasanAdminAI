import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyDpUWUIzPXIZN6rrNtsIqcL6VfOE2RLVl0",
    authDomain: "mading-cf676.firebaseapp.com",
    projectId: "mading-cf676",
    storageBucket: "mading-cf676.firebasestorage.app",
    messagingSenderId: "72175203671",
    appId: "1:72175203671:web:7a0676a55beb64bc96ba12"
};

let routed = false;
const checkTimeout = setTimeout(() => {
    routeUser(null);
}, 1800);

function isAdminEmail(email) {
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

function isCorporateAcIdEmail(email) {
    const e = String(email || '').trim().toLowerCase();
    return e.endsWith('@ac.id') || /\.ac\.id$/.test(e);
}

function parseLocalUserObj() {
    try {
        const raw = localStorage.getItem('cendekia_user');
        return raw ? JSON.parse(raw) : null;
    } catch (_) {
        return null;
    }
}

function clearAuthLocalStorage() {
    try {
        localStorage.removeItem('cendekia_user');
        localStorage.removeItem('user_status');
        localStorage.removeItem('user_semester');
        localStorage.removeItem('user_package');
        localStorage.removeItem('cendekia_free_user');
        localStorage.removeItem('user_photo');
        localStorage.removeItem('checkout_payment_status');
    } catch (_) {}
}

function routeUser(userStatus) {
    if (routed) return;
    routed = true;
    clearTimeout(checkTimeout);

    const localObj = parseLocalUserObj();
    const localUser = localObj || localStorage.getItem('user_status');
    const localPackage = String(localStorage.getItem('user_package') || '').toLowerCase();

    if (userStatus && userStatus.__signedOut) {
        const staleAdminOrStaff = localPackage === 'admin'
            || localPackage === 'pengajar'
            || String(localObj?.role || '').toLowerCase() === 'admin'
            || String(localObj?.role || '').toLowerCase() === 'pengajar'
            || isAdminEmail(localObj?.email);
        if (staleAdminOrStaff || !localUser) {
            clearAuthLocalStorage();
            window.location.replace('/home/');
            return;
        }
        // Izinkan sesi registrasi lokal dari checkout.html non-admin
        userStatus = null;
    }

    if (!userStatus && !localUser) {
        window.location.replace('/home/');
        return;
    }

    const email = String(userStatus?.email || localObj?.email || '').trim().toLowerCase();
    const role = String(userStatus?.role || localObj?.role || '').toLowerCase();
    const pkg = String(userStatus?.packageId || userStatus?.paket || localPackage || '').toLowerCase();

    if (role === 'admin' || isAdminEmail(email) || pkg === 'admin') {
        window.location.replace('/admin/index.html');
        return;
    }
    if (role === 'pengajar' || (!isAdminEmail(email) && isCorporateAcIdEmail(email)) || pkg === 'pengajar') {
        window.location.replace('/pengajar/index.html');
        return;
    }

    if (pkg === 'free' || pkg === 'mem-free') {
        window.location.replace('/mem-free/');
    } else if (pkg === '5k' || pkg === 'mem-5k') {
        window.location.replace('/mem-5k/');
    } else if (pkg === '10k' || pkg === 'mem-10k') {
        window.location.replace('/mem-10k/');
    } else if (pkg === '15k' || pkg === 'pro' || pkg === 'mem-pro') {
        window.location.replace('/mem-pro/');
    } else {
        window.location.replace('/dashboard/index.html');
    }
}

try {
    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = getFirestore(app);

    onAuthStateChanged(auth, async (user) => {
        if (user) {
            try {
                const snap = await getDoc(doc(db, 'users', user.uid));
                if (snap.exists()) {
                    routeUser({ email: user.email || '', ...snap.data() });
                    return;
                }
            } catch (e) {}
            const fallbackRole = isAdminEmail(user.email)
                ? 'admin'
                : (isCorporateAcIdEmail(user.email) ? 'pengajar' : 'siswa');
            routeUser({ uid: user.uid, email: user.email || '', role: fallbackRole });
        } else {
            routeUser({ __signedOut: true });
        }
    });
} catch (e) {
    routeUser(null);
}
