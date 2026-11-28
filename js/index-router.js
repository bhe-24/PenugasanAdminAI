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
}, 500);

function routeUser(userStatus) {
    if (routed) return;
    routed = true;
    clearTimeout(checkTimeout);

    const localUser = localStorage.getItem('cendekia_user') || localStorage.getItem('user_status');
    const localPackage = localStorage.getItem('user_package') || 'home';

    if (!userStatus && !localUser) {
        window.location.replace('/home/');
        return;
    }

    const pkg = String(userStatus?.packageId || userStatus?.paket || localPackage || '').toLowerCase();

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
                    routeUser(snap.data());
                    return;
                }
            } catch (e) {}
            routeUser({ uid: user.uid, role: 'siswa' });
        } else {
            routeUser(null);
        }
    });
} catch (e) {
    routeUser(null);
}
