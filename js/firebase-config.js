import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";

// --- KONFIGURASI FIREBASE ---
// Pastikan API KEY ini sama dengan yang ada di index.html kamu
const firebaseConfig = {
    apiKey: "AIzaSyDpUWUIzPXIZN6rrNtsIqcL6VfOE2RLVl0", 
    authDomain: "mading-cf676.firebaseapp.com", 
    projectId: "mading-cf676", 
    storageBucket: "mading-cf676.firebasestorage.app", 
    messagingSenderId: "72175203671", 
    appId: "1:72175203671:web:7a0676a55beb64bc96ba12"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

function isAdminCategoryEmail(email) {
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

// --- FUNGSI CEK HAK AKSES (GATEKEEPER) ---
async function checkAuth(roleRequired) {
    return new Promise((resolve) => {
        onAuthStateChanged(auth, async (user) => {
            // 1. Jika User Tidak Login
            if (!user) {
                sessionStorage.setItem('redirect_after_login', window.location.href);
                window.location.href = '/login.html';
                resolve(null);
                return;
            }

            try {
                const emailIsAdmin = isAdminCategoryEmail(user.email);
                const docSnap = await getDoc(doc(db, "users", user.uid));

                if (docSnap.exists() || emailIsAdmin) {
                    const userData = docSnap.exists() ? docSnap.data() : {
                        name: 'Super Administrator',
                        email: user.email || '',
                        role: 'admin',
                        emailVerified: true,
                        status: 'active'
                    };
                    const userRole = emailIsAdmin ? 'admin' : userData.role; // 'admin', 'pengajar', atau 'siswa'

                    // KASUS A: Halaman Admin (roleRequired = 'admin')
                    if (roleRequired === 'admin') {
                        if (userRole === 'admin' || userRole === 'pengajar' || emailIsAdmin) {
                            resolve({ uid: user.uid, email: user.email || '', ...userData, role: userRole });
                        } else {
                            alert("Akses Ditolak! Halaman ini khusus Pengajar/Admin.");
                            window.location.href = '../siswa/index.html';
                            resolve(null);
                        }
                    } 
                    // KASUS B: Halaman Siswa (roleRequired = 'siswa')
                    else if (roleRequired === 'siswa') {
                        if (userRole === 'siswa' || userRole === 'admin' || userRole === 'pengajar' || emailIsAdmin) {
                            resolve({ uid: user.uid, email: user.email || '', ...userData, role: userRole });
                        } else {
                            alert("Anda tidak memiliki akses.");
                            window.location.href = '/login.html';
                            resolve(null);
                        }
                    }
                    // KASUS C: Tidak butuh role khusus (Umum)
                    else {
                        resolve({ uid: user.uid, email: user.email || '', ...userData, role: userRole });
                    }

                } else {
                    // User di Auth ada, tapi di Database 'users' tidak ada
                    console.error("Data user hilang di database!");
                    await signOut(auth);
                    window.location.href = '/login.html';
                    resolve(null);
                }
            } catch (e) {
                console.error("Error Check Auth:", e);
                if (isAdminCategoryEmail(user.email)) {
                    resolve({ uid: user.uid, email: user.email || '', name: 'Super Administrator', role: 'admin' });
                    return;
                }
                alert("Gagal memuat data pengguna. Periksa koneksi internet.");
                resolve(null);
            }
        });
    });
}

// --- FUNGSI LOGOUT ---
async function logout() {
    if(confirm("Yakin ingin keluar?")) {
        try {
            localStorage.removeItem('cendekia_user');
            localStorage.removeItem('user_status');
            localStorage.removeItem('user_semester');
            localStorage.removeItem('user_package');
            localStorage.removeItem('cendekia_free_user');
            localStorage.removeItem('user_photo');
        } catch (_) {}
        await signOut(auth);
        window.location.replace('/login.html');
    }
}

// Export agar bisa dipakai di semua halaman
export { auth, db, storage, checkAuth, logout };
