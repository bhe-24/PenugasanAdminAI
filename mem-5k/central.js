/**
 * ==========================================================================
 * Cendekia Aksara - Member Free Central Engine (central.js)
 * Konfigurasi Global, Gamifikasi (XP/Level/Streak), Lucide Icon Loader,
 * Arsip Karya & Ide, Tantangan Harian, dan Telaah Kurasi Sistem Cendekia.
 * ==========================================================================
 */

const CendekiaApp = (function () {
    const IS_MEM_5K = typeof window !== 'undefined' && window.location && window.location.pathname.startsWith('/mem-5k');
    const PORTAL_PREFIX = IS_MEM_5K ? '/mem-5k' : '/mem-free';
    const MEMBERSHIP_DURATION_DAYS = 40;

    const STORAGE_KEY_USER = 'cendekia_free_user';
    const STORAGE_KEY_WORKS = 'cendekia_free_works';
    const STORAGE_KEY_IDEAS = 'cendekia_free_ideas';
    const STORAGE_KEY_CHALLENGES = 'cendekia_free_challenges';
    const STORAGE_KEY_HISTORY = 'cendekia_free_history';
    const STORAGE_KEY_DAILY_POOL = 'cendekia_free_daily_pool';
    const STORAGE_KEY_TRANSACTIONS = 'cendekia_user_transactions';
    const STORAGE_KEY_PUBLIC_STORIES = 'cendekia_public_stories';

    function isAdminAccountEmail(email) {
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

    function redirectAdminToAdminPortal(authUser, docData) {
        try {
            const emailNow = authUser?.email || docData?.email || '';
            localStorage.setItem('cendekia_user', JSON.stringify({
                uid: authUser?.uid || docData?.uid || '',
                name: docData?.name || authUser?.displayName || 'Super Administrator',
                email: emailNow,
                role: 'admin',
                tier: 'Administrator',
                packageId: 'admin',
                photoURL: docData?.photoURL || authUser?.photoURL || ''
            }));
            localStorage.setItem('user_status', 'registered');
            localStorage.setItem('user_package', 'admin');
            localStorage.removeItem(STORAGE_KEY_USER);
        } catch (_) {}
        if (typeof window !== 'undefined' && window.location) {
            window.location.replace('/admin/index.html');
        }
    }

    if (typeof window !== 'undefined') {
        try {
            const pkgNow = String(localStorage.getItem('user_package') || '').toLowerCase();
            const rawSession = localStorage.getItem('cendekia_user');
            const parsedSession = rawSession ? JSON.parse(rawSession) : null;
            const roleNow = String(parsedSession?.role || '').toLowerCase();
            const emailNow = parsedSession?.email || '';
            if (pkgNow === 'admin' || roleNow === 'admin' || isAdminAccountEmail(emailNow)) {
                redirectAdminToAdminPortal(parsedSession, parsedSession);
            }
        } catch (_) {}
    }

    // FORMAT LEVEL & SEMESTER (STANDAR: LEVEL X • SEMESTER Y, TANPA GELAR MAJEMUK)
    function formatLevelSemesterTitle(level, userSemester) {
        const lvl = Math.min(100, Math.max(1, parseInt(level) || 1));
        const sem = userSemester ? (parseInt(String(userSemester).replace(/\D/g, '')) || 1) : Math.min(10, Math.ceil(lvl / 10));
        return `Level ${lvl} • Semester ${sem}`;
    }

    // GENERATOR 100 LEVEL TINGKATAN LITERASI CENDEKIA (1 S/D 100)
    function buildLevelsCatalog() {
        const list = [];
        let curMin = 0;
        for (let i = 1; i <= 100; i++) {
            // Delta XP bertahap: level 1 butuh 100 XP, level berikutnya bertambah 30 XP per tingkat
            const delta = 100 + (i - 1) * 30;
            const curMax = curMin + delta;
            const sem = Math.min(10, Math.ceil(i / 10));
            list.push({
                level: i,
                semester: sem,
                title: `Level ${i} • Semester ${sem}`,
                minXp: curMin,
                maxXp: curMax
            });
            curMin = curMax;
        }
        return list;
    }

    const LEVELS = buildLevelsCatalog();

    // DEFAULT USER (Bersih tanpa data dummy)
    const defaultUser = {
        uid: 'guest_' + Math.random().toString(36).substring(2, 9),
        name: 'Siswa Cendekia',
        username: 'cendekia_muda',
        email: '',
        role: 'siswa',
        semester: 1,
        tier: 'Member Free',
        photoURL: '',
        noHp: '',
        tanggalLahir: '',
        alamat: '',
        bioSingkat: '',
        xp: 0,
        level: 1,
        levelTitle: 'Level 1 • Semester 1',
        streak: 1,
        lastActiveDate: new Date().toISOString().split('T')[0],
        privacyRank: true, // true: tampil nama asli, false: anonim
        badges: [],
        stats: {
            quizCompleted: 0,
            gamesCompleted: 0,
            materialsLearned: 0,
            worksCreated: 0,
            ideasArchived: 0
        }
    };

    // 6 LENCANA RESMI CENDEKIA AKSARA DENGAN SYARAT AKTUAL
    const BADGE_CATALOG = {
        'badge_first_step': {
            id: 'badge_first_step',
            name: 'Langkah Awal',
            icon: 'footprints',
            desc: 'Selesaikan aktivitas belajar pertama di portal Member Free.',
            target: 1,
            unit: 'Aktivitas',
            check: (user) => {
                const total = (user.stats?.materialsLearned || 0) + 
                              (user.stats?.gamesCompleted || 0) + 
                              (user.stats?.quizCompleted || 0) + 
                              (user.stats?.worksCreated || 0) + 
                              (user.stats?.ideasArchived || 0) + 
                              (user.xp > 0 ? 1 : 0);
                return total >= 1;
            },
            progress: (user) => {
                const total = (user.stats?.materialsLearned || 0) + 
                              (user.stats?.gamesCompleted || 0) + 
                              (user.stats?.quizCompleted || 0) + 
                              (user.stats?.worksCreated || 0) + 
                              (user.stats?.ideasArchived || 0) + 
                              (user.xp > 0 ? 1 : 0);
                return Math.min(1, total);
            }
        },
        'badge_reading_lover': {
            id: 'badge_reading_lover',
            name: 'Pembaca Buku',
            icon: 'book-open',
            desc: 'Membaca minimal 3 modul pembelajaran di Ruang Belajar.',
            target: 3,
            unit: 'Modul',
            check: (user) => (user.stats?.materialsLearned || 0) >= 3,
            progress: (user) => Math.min(3, user.stats?.materialsLearned || 0)
        },
        'badge_word_master': {
            id: 'badge_word_master',
            name: 'Pengrajin Kata',
            icon: 'pen-tool',
            desc: 'Menulis dan menyimpan minimal 1 karya naskah sastra pertamamu.',
            target: 1,
            unit: 'Karya',
            check: (user) => (user.stats?.worksCreated || 0) >= 1,
            progress: (user) => Math.min(1, user.stats?.worksCreated || 0)
        },
        'badge_quiz_champ': {
            id: 'badge_quiz_champ',
            name: 'Juara Kuis',
            icon: 'trophy',
            desc: 'Menyelesaikan minimal 3 ronde permainan atau latihan literasi.',
            target: 3,
            unit: 'Permainan',
            check: (user) => ((user.stats?.gamesCompleted || 0) + (user.stats?.quizCompleted || 0)) >= 3,
            progress: (user) => Math.min(3, (user.stats?.gamesCompleted || 0) + (user.stats?.quizCompleted || 0))
        },
        'badge_streak_3': {
            id: 'badge_streak_3',
            name: 'Api Konsisten',
            icon: 'flame',
            desc: 'Mempertahankan streak belajar minimal 3 hari berturut-turut.',
            target: 3,
            unit: 'Hari',
            check: (user) => (user.streak || 0) >= 3,
            progress: (user) => Math.min(3, user.streak || 0)
        },
        'badge_idea_spark': {
            id: 'badge_idea_spark',
            name: 'Pemantik Kreatif',
            icon: 'sparkles',
            desc: 'Menyimpan minimal 3 ide atau eksplorasi cerita di Ruang Kreasi.',
            target: 3,
            unit: 'Ide',
            check: (user) => (user.stats?.ideasArchived || 0) >= 3,
            progress: (user) => Math.min(3, user.stats?.ideasArchived || 0)
        }
    };

    // 1. GET & SYNC USER DATA (Terintegrasi penuh dengan data dashboard & profil luar)
    function getUser() {
        let user = null;
        try {
            const stored = localStorage.getItem(STORAGE_KEY_USER);
            if (stored) {
                user = JSON.parse(stored);
            }
        } catch (e) {}

        if (!user) {
            user = { ...defaultUser };
        }

        // Sinkronkan selalu data profil dari sumber login utama, dashboard/profil luar (cendekia_user, user_photo, dll)
        try {
            const legacy = localStorage.getItem('cendekia_user');
            if (legacy) {
                const l = JSON.parse(legacy);
                if (l.name) user.name = l.name;
                if (l.email) user.email = l.email;
                if (l.uid && (!user.uid || user.uid.startsWith('guest_'))) user.uid = l.uid;

                // Ambil foto profil dari properti apapun yang tersimpan di sistem luar
                const externalPhoto = l.photoURL || l.photo || l.foto || l.profilePic || l.avatar;
                if (externalPhoto) {
                    user.photoURL = externalPhoto;
                    user.photo = externalPhoto;
                }

                if (l.semester) user.semester = parseInt(l.semester) || user.semester || 1;
                if (l.noHp || l.phone || l.whatsapp) user.noHp = l.noHp || l.phone || l.whatsapp;
                if (l.tanggalLahir || l.dob) user.tanggalLahir = l.tanggalLahir || l.dob;
                if (l.alamat || l.address) user.alamat = l.alamat || l.address;
                if (l.bioSingkat || l.bio) user.bioSingkat = l.bioSingkat || l.bio;
                if (l.nis || l.nomorInduk || l.idSiswa) user.nis = l.nis || l.nomorInduk || l.idSiswa;
                if (l.ips !== undefined) user.ips = l.ips;
                if (l.level !== undefined && l.level !== null) {
                    const parsedLvl = parseInt(l.level);
                    if (!isNaN(parsedLvl) && parsedLvl > 0) user.level = Math.max(user.level || 1, parsedLvl);
                }
                if (l.levelTitle) user.levelTitle = l.levelTitle;
                if (typeof l.xp === 'number' && l.xp > (user.xp || 0)) user.xp = l.xp;
                if (l.tier) user.tier = l.tier;
                if (l.packageId) user.packageId = l.packageId;
                if (l.packageName) user.packageName = l.packageName;
                if (l.membershipStartedAt !== undefined) user.membershipStartedAt = l.membershipStartedAt;
                if (l.membershipExpiresAt !== undefined) user.membershipExpiresAt = l.membershipExpiresAt;
            }

            // Fallback pembacaan foto mandiri dari localStorage
            const standalonePhoto = localStorage.getItem('user_photo') || localStorage.getItem('profile_photo');
            if (standalonePhoto) {
                user.photoURL = standalonePhoto;
                user.photo = standalonePhoto;
            }

            // Fallback nama, semester & level mandiri dari localStorage
            const standaloneName = localStorage.getItem('user_name');
            if (standaloneName && (!user.name || user.name === 'Siswa Cendekia')) user.name = standaloneName;
            const standaloneSem = localStorage.getItem('user_semester');
            if (standaloneSem) user.semester = parseInt(standaloneSem) || user.semester || 1;
            const standaloneLvl = parseInt(localStorage.getItem('user_level') || localStorage.getItem('cendekia_user_level'));
            if (!isNaN(standaloneLvl) && standaloneLvl > 0) user.level = Math.max(user.level || 1, standaloneLvl);
            const standalonePkg = localStorage.getItem('user_package');
            if (standalonePkg && !user.packageId) user.packageId = standalonePkg;

            // Pastikan label tier konsisten di portal mem-5k jika packageId 5k
            if ((user.packageId === '5k' || IS_MEM_5K) && (!user.tier || user.tier === 'Member Free') && user.packageId !== 'free') {
                user.tier = 'Member 5K';
                user.packageId = '5k';
            }

        } catch (e) {}

        // Pastikan properti photo dan photoURL selalu berpasangan
        if (user.photoURL && !user.photo) user.photo = user.photoURL;
        if (user.photo && !user.photoURL) user.photoURL = user.photo;

        // Hitung streak otomatis berbasis kalender WIB
        checkStreak(user);

        // Selaraskan Level & Title dengan XP aktual secara presisi (Level 1 s/d 100)
        // PENTING: Jangan me-reset level pengguna yang sudah dicapai di database!
        const currentXp = user.xp || 0;
        let calculatedLevel = user.level || 1;
        for (let i = LEVELS.length - 1; i >= 0; i--) {
            if (currentXp >= LEVELS[i].minXp) {
                calculatedLevel = Math.max(calculatedLevel, LEVELS[i].level);
                break;
            }
        }
        user.level = Math.max(user.level || 1, calculatedLevel);
        const userSem = parseInt(user.semester) || 1;
        user.levelTitle = formatLevelSemesterTitle(user.level, userSem);

        // Selaraskan ambang minimal XP sesuai level yang telah dicapai user di database
        if (user.level > 1 && user.level <= LEVELS.length) {
            const minXpRequired = LEVELS[user.level - 1].minXp;
            if ((user.xp || 0) < minXpRequired) {
                user.xp = minXpRequired;
            }
        }

        return user;
    }

    let _cloudSyncTimer = null;
    function scheduleCloudMemorySync() {
        if (_cloudSyncTimer) clearTimeout(_cloudSyncTimer);
        _cloudSyncTimer = setTimeout(() => {
            syncMemoryToFirestore().catch(() => {});
        }, 900);
    }

    async function syncMemoryToFirestore() {
        try {
            const fb = await getFirebaseBridge();
            if (!fb || !fb.auth || !fb.auth.currentUser) return;
            const uid = fb.auth.currentUser.uid;
            const user = getUser();
            const todayKey = getTodayDateKeyWIB();

            // 1. Update ringkasan progres & streak pada dokumen utama users/{uid}
            await fb.setDoc(fb.doc(fb.db, "users", uid), {
                xp: user.xp || 0,
                level: user.level || 1,
                levelTitle: user.levelTitle || LEVELS[0].title,
                streak: user.streak || 1,
                streakStatus: user.streakStatus || 'active',
                lastActiveDate: user.lastActiveDate || todayKey,
                lastVisitDate: user.lastVisitDate || user.lastActiveDate || todayKey,
                visitDates: Array.isArray(user.visitDates) ? user.visitDates.slice(-60) : [todayKey],
                badges: Array.isArray(user.badges) ? user.badges : [],
                stats: user.stats || {},
                lastActive: new Date().toISOString()
            }, { merge: true });

            // 2. Simpan memori lengkap (riwayat aktivitas, karya, ide, tantangan hari ini, hasil game hari ini)
            let completedToday = {};
            try {
                completedToday = JSON.parse(localStorage.getItem('cendekia_completed_challenges_' + todayKey) || '{}');
            } catch (e) {}

            let readToday = null;
            try {
                readToday = JSON.parse(localStorage.getItem('cendekia_read_today_' + todayKey) || 'null');
            } catch (e) {}

            const allGameKeys = ['kuis_pintar', 'tebak_kata', 'susun_kata', 'teka_teki', 'tebak_sastra', 'sambung_cerita', 'perbaiki_kalimat', 'tantangan_cepat'];
            const todayResults = {};
            const allModes = ['santai', 'tantangan', 'acak'];
            const bankServedMap = {};
            allGameKeys.forEach(gk => {
                allModes.forEach(m => {
                    const r = getGameResult(gk, m);
                    if (r) todayResults[`${gk}_${m}`] = r;
                    const srv = getServedQuestionHistory(gk, m);
                    const ids = Object.keys(srv || {});
                    if (ids.length > 0) {
                        bankServedMap[`${gk}_${m}`] = ids.slice(-Math.min(ids.length, BANK_CYCLE_LIMIT));
                    }
                });
            });

            await fb.setDoc(fb.doc(fb.db, "mem_user_memory", uid), {
                uid,
                email: user.email || fb.auth.currentUser.email || '',
                history: getHistory().slice(0, 40),
                works: getWorks().slice(0, 50),
                ideas: getIdeas().slice(0, 50),
                todayDateKey: todayKey,
                completedChallengesToday: completedToday,
                readToday: readToday,
                gameResultsToday: todayResults,
                bankServedMap: bankServedMap,
                updatedAt: new Date().toISOString()
            }, { merge: true });
        } catch (err) {
            console.warn('[Cendekia Central] Cloud memory sync warn:', err);
        }
    }

    function saveUser(user, skipCloudSync = false) {
        try {
            // Pastikan properti photo dan photoURL sinkron
            if (user.photoURL && !user.photo) user.photo = user.photoURL;
            if (user.photo && !user.photoURL) user.photoURL = user.photo;

            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));

            // Sinkronkan juga ke sesi dashboard & profil luar
            if (user.semester) localStorage.setItem('user_semester', user.semester);
            if (user.name) localStorage.setItem('user_name', user.name);
            if (user.photoURL) localStorage.setItem('user_photo', user.photoURL);
            if (user.packageId) localStorage.setItem('user_package', user.packageId);

            try {
                const legacy = localStorage.getItem('cendekia_user');
                const legObj = legacy ? JSON.parse(legacy) : {};
                if (user.name) legObj.name = user.name;
                if (user.email) legObj.email = user.email;
                if (user.photoURL) {
                    legObj.photoURL = user.photoURL;
                    legObj.photo = user.photoURL;
                }
                if (user.semester) legObj.semester = user.semester;
                if (user.noHp) legObj.noHp = user.noHp;
                if (user.tanggalLahir) legObj.tanggalLahir = user.tanggalLahir;
                if (user.alamat) legObj.alamat = user.alamat;
                if (user.bioSingkat) legObj.bioSingkat = user.bioSingkat;
                if (user.tier) legObj.tier = user.tier;
                if (user.packageId) legObj.packageId = user.packageId;
                if (user.packageName) legObj.packageName = user.packageName;
                if (user.membershipStartedAt !== undefined) legObj.membershipStartedAt = user.membershipStartedAt;
                if (user.membershipExpiresAt !== undefined) legObj.membershipExpiresAt = user.membershipExpiresAt;
                if (typeof user.xp === 'number') legObj.xp = user.xp;
                if (typeof user.streak === 'number') legObj.streak = user.streak;
                localStorage.setItem('cendekia_user', JSON.stringify(legObj));
            } catch(e) {}

            if (!skipCloudSync) {
                scheduleCloudMemorySync();
            }
        } catch (e) {}
    }

    // 2. STREAK API ENGINE BERTINGKAT (BERBASIS KALENDER REALTIME WIB)
    // - Masuk hari berturut-turut (diff=1): Api menyala & hari +1
    // - Tidak berkunjung 1 hari (diff=2): Api sempat mati/redup, saat masuk dinyalakan kembali tanpa hangus
    // - Tidak berkunjung 2 hari penuh (diff>=3): Api padam total & mulai lagi dari 1 hari
    function parseYMDToUTC(ymd) {
        if (!ymd || typeof ymd !== 'string') return NaN;
        const parts = ymd.split('-').map(Number);
        if (parts.length !== 3 || parts.some(isNaN)) return NaN;
        return Date.UTC(parts[0], parts[1] - 1, parts[2]);
    }

    function getStreakFlameInfo(streak = 1, status = 'active') {
        const count = Math.max(1, parseInt(streak) || 1);
        const st = (status || 'active').toLowerCase();

        if (st === 'dead' || st === 'extinguished') {
            return {
                tierLevel: 0,
                tierName: 'Api Padam',
                emoji: '🕯️',
                flameColor: '#94a3b8',
                textColor: '#cbd5e1',
                bgStyle: 'rgba(148, 163, 184, 0.18)',
                borderStyle: 'rgba(148, 163, 184, 0.5)',
                glowStyle: 'none',
                statusLabel: 'Padam (Mulai Lagi)',
                isLit: false
            };
        }

        if (count >= 30) {
            return {
                tierLevel: 5,
                tierName: 'Api Abadi Legendaris',
                emoji: '👑🔥',
                flameColor: '#fde047',
                textColor: '#fef08a',
                bgStyle: 'linear-gradient(135deg, rgba(124, 58, 237, 0.85), rgba(212, 175, 55, 0.85))',
                borderStyle: '#fde047',
                glowStyle: '0 0 14px rgba(212, 175, 55, 0.65)',
                statusLabel: 'Menyala Abadi',
                isLit: true
            };
        }
        if (count >= 14) {
            return {
                tierLevel: 4,
                tierName: 'Api Biru Cendekia',
                emoji: '💙🔥',
                flameColor: '#38bdf8',
                textColor: '#e0f2fe',
                bgStyle: 'linear-gradient(135deg, rgba(2, 132, 199, 0.85), rgba(14, 165, 233, 0.7))',
                borderStyle: '#7dd3fc',
                glowStyle: '0 0 12px rgba(56, 189, 248, 0.55)',
                statusLabel: 'Menyala Biru',
                isLit: true
            };
        }
        if (count >= 7) {
            return {
                tierLevel: 3,
                tierName: 'Api Membara',
                emoji: '🔥',
                flameColor: '#fb923c',
                textColor: '#ffedd5',
                bgStyle: 'linear-gradient(135deg, rgba(220, 38, 38, 0.82), rgba(234, 88, 12, 0.78))',
                borderStyle: '#fdba74',
                glowStyle: '0 0 12px rgba(239, 68, 68, 0.5)',
                statusLabel: 'Membara Hebat',
                isLit: true
            };
        }
        if (count >= 3) {
            return {
                tierLevel: 2,
                tierName: 'Api Menyala',
                emoji: '🔥',
                flameColor: '#f97316',
                textColor: '#fef3c7',
                bgStyle: 'linear-gradient(135deg, rgba(234, 88, 12, 0.7), rgba(245, 158, 11, 0.6))',
                borderStyle: '#fbbf24',
                glowStyle: '0 0 10px rgba(249, 115, 22, 0.45)',
                statusLabel: 'Menyala Terang',
                isLit: true
            };
        }

        return {
            tierLevel: 1,
            tierName: st === 'reset' ? 'Api Baru Dimulai' : (st === 'rekindled' ? 'Api Dinyalakan Kembali' : 'Percikan Awal'),
            emoji: '🔥',
            flameColor: '#fbbf24',
            textColor: '#fef08a',
            bgStyle: 'rgba(245, 158, 11, 0.24)',
            borderStyle: 'rgba(251, 191, 36, 0.75)',
            glowStyle: '0 0 8px rgba(245, 158, 11, 0.35)',
            statusLabel: st === 'rekindled' ? 'Menyala Kembali' : 'Menyala',
            isLit: true
        };
    }

    let _streakToastShownKey = null;
    function checkStreak(user) {
        const today = getTodayDateKeyWIB ? getTodayDateKeyWIB() : new Date().toISOString().split('T')[0];
        if (!Array.isArray(user.visitDates)) user.visitDates = [];

        const lastRecorded = user.lastVisitDate || user.lastActiveDate;
        if (!lastRecorded) {
            user.lastVisitDate = today;
            user.lastActiveDate = today;
            user.streak = Math.max(1, parseInt(user.streak) || 1);
            user.streakStatus = 'active';
            if (!user.visitDates.includes(today)) user.visitDates.push(today);
            saveUser(user);
            return;
        }

        if (lastRecorded !== today) {
            const lastMs = parseYMDToUTC(lastRecorded);
            const nowMs = parseYMDToUTC(today);
            const diffDays = (!isNaN(lastMs) && !isNaN(nowMs))
                ? Math.round((nowMs - lastMs) / (1000 * 60 * 60 * 24))
                : 0;

            if (diffDays === 1) {
                // Berkunjung lagi keesokan harinya -> api menyala & bertambah +1 hari
                user.streak = (parseInt(user.streak) || 1) + 1;
                user.streakStatus = 'active';
                if (_streakToastShownKey !== today && typeof document !== 'undefined') {
                    _streakToastShownKey = today;
                    setTimeout(() => showEncouragementToast(`Api menyala! Kunjungan beruntun ${user.streak} Hari 🔥`), 700);
                }
            } else if (diffDays === 2) {
                // Tidak berkunjung 1 hari penuh -> api sempat mati sementara, dinyalakan kembali saat masuk hari ini
                user.streak = Math.max(1, parseInt(user.streak) || 1);
                user.streakStatus = 'rekindled';
                if (_streakToastShownKey !== today && typeof document !== 'undefined') {
                    _streakToastShownKey = today;
                    setTimeout(() => showEncouragementToast(`Api sempat mati 1 hari, berhasil dinyalakan lagi (${user.streak} Hari)! 🔥`), 700);
                }
            } else if (diffDays >= 3) {
                // 2 hari penuh atau lebih tidak berkunjung -> api padam total & mulai lagi dari 1
                user.previousStreak = user.streak || 1;
                user.streak = 1;
                user.streakStatus = 'reset';
                if (_streakToastShownKey !== today && typeof document !== 'undefined') {
                    _streakToastShownKey = today;
                    setTimeout(() => showEncouragementToast(`Api padam karena 2 hari tidak berkunjung. Mulai nyalakan lagi dari Hari ke-1! 🔥`), 700);
                }
            }

            user.lastVisitDate = today;
            user.lastActiveDate = today;
            if (!user.visitDates.includes(today)) {
                user.visitDates.push(today);
                if (user.visitDates.length > 60) user.visitDates = user.visitDates.slice(-60);
            }
            saveUser(user);
        } else {
            if (!user.streak || user.streak < 1) user.streak = 1;
            if (!user.streakStatus) user.streakStatus = 'active';
            if (!user.visitDates.includes(today)) {
                user.visitDates.push(today);
                saveUser(user, true);
            }
        }
    }

    function showStreakInfoModal() {
        const existing = document.getElementById('cendekiaStreakInfoModal');
        if (existing) existing.remove();
        const user = getUser();
        const info = getStreakFlameInfo(user.streak, user.streakStatus);

        const overlay = document.createElement('div');
        overlay.id = 'cendekiaStreakInfoModal';
        overlay.className = 'app-modal-overlay';
        overlay.style.display = 'flex';
        overlay.style.zIndex = '9999';
        overlay.innerHTML = `
            <div class="app-modal-card" style="text-align:left; max-width:360px;">
                <div style="text-align:center; margin-bottom:12px;">
                    <div style="width:62px; height:62px; border-radius:50%; background:${info.bgStyle}; border:2px solid ${info.borderStyle}; box-shadow:${info.glowStyle}; color:${info.flameColor}; display:flex; align-items:center; justify-content:center; margin:0 auto 10px; font-size:1.6rem;">
                        <i data-lucide="flame" style="width:32px; height:32px; color:${info.flameColor};"></i>
                    </div>
                    <span style="font-size:0.65rem; font-weight:800; color:#b45309; background:#fef3c7; padding:3px 10px; border-radius:99px; text-transform:uppercase;">
                        Tingkat ${info.tierLevel} &bull; ${info.tierName}
                    </span>
                    <h3 style="font-size:1.25rem; font-weight:800; color:var(--primary); margin:8px 0 2px;">${user.streak || 1} Hari Berturut-turut</h3>
                    <div style="font-size:0.72rem; color:#059669; font-weight:700;">Status Hari Ini: ${info.statusLabel} ✓</div>
                </div>

                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; font-size:0.72rem; color:#334155; line-height:1.55; margin-bottom:12px;">
                    <strong style="color:var(--primary); display:block; margin-bottom:4px;">Aturan Nyala Api Keaktifan:</strong>
                    • <b>Masuk tiap hari:</b> Api menyala &amp; hari bertambah <b>+1</b>.<br>
                    • <b>Absen 1 hari:</b> Api sempat mati sementara (segera masuk untuk menyalakannya lagi).<br>
                    • <b>2 hari tidak berkunjung:</b> Api <b>padam total</b> &amp; hitungan mulai lagi dari <b>1 Hari</b>.
                </div>

                <div style="font-size:0.68rem; color:#475569; margin-bottom:14px;">
                    <strong style="color:var(--primary); display:block; margin-bottom:5px;">Tingkatan Api:</strong>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px;">
                        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:6px; padding:4px 7px;"><b>1–2 Hr:</b> Percikan Awal</div>
                        <div style="background:#fff7ed; border:1px solid #fdba74; border-radius:6px; padding:4px 7px;"><b>3–6 Hr:</b> Api Menyala</div>
                        <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:4px 7px;"><b>7–13 Hr:</b> Api Membara</div>
                        <div style="background:#f0f9ff; border:1px solid #bae6fd; border-radius:6px; padding:4px 7px;"><b>14–29 Hr:</b> Api Biru</div>
                    </div>
                    <div style="background:#f5f3ff; border:1px solid #ddd6fe; border-radius:6px; padding:4px 7px; margin-top:5px; text-align:center;">
                        <b>30+ Hari:</b> 👑 Api Abadi Legendaris
                    </div>
                </div>

                <button type="button" class="btn-modal-primary" style="background:var(--primary); width:100%;" onclick="document.getElementById('cendekiaStreakInfoModal').remove()">
                    Siap Jaga Api Setiap Hari!
                </button>
            </div>
        `;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
        if (window.lucide) lucide.createIcons();
    }

    // 3. GAMIFIKASI: XP, LEVEL UP & TOAST
    let _lastXpAwardTime = 0;
    let _lastXpReason = '';
    let _lastXpPoints = 0;

    function addXP(points, reason = 'Aktivitas Belajar') {
        if (!points || typeof points !== 'number' || points <= 0) return null;

        // SAFEGUARD ANTI-CHEAT: Blokir spam klik beruntun / exploit multi-click
        const now = Date.now();
        if (now - _lastXpAwardTime < 800 && _lastXpReason === reason && _lastXpPoints === points) {
            console.warn('[Anti-Cheat] addXP duplikat tercegah (klik beruntun):', reason, points);
            const currentUser = getUser();
            return { xp: currentUser.xp, level: currentUser.level, leveledUp: false };
        }
        _lastXpAwardTime = now;
        _lastXpReason = reason;
        _lastXpPoints = points;

        const user = getUser();
        user.xp = (user.xp || 0) + points;

        if (!user.stats) {
            user.stats = { quizCompleted: 0, gamesCompleted: 0, materialsLearned: 0, worksCreated: 0, ideasArchived: 0 };
        }

        // Auto-increment statistik aktivitas berbasis alasan
        const rLower = (reason || '').toLowerCase();
        if (rLower.includes('bacaan') || rLower.includes('membaca') || rLower.includes('modul')) {
            user.stats.materialsLearned = (user.stats.materialsLearned || 0) + 1;
        } else if (rLower.includes('kuis')) {
            user.stats.quizCompleted = (user.stats.quizCompleted || 0) + 1;
        } else if (rLower.includes('tebak') || rLower.includes('susun') || rLower.includes('teka-teki') || rLower.includes('perbaikan') || rLower.includes('sambung') || rLower.includes('tantangan') || rLower.includes('game') || rLower.includes('permainan')) {
            user.stats.gamesCompleted = (user.stats.gamesCompleted || 0) + 1;
        } else if (rLower.includes('karya') || rLower.includes('menulis') || rLower.includes('naskah')) {
            user.stats.worksCreated = Math.max(user.stats.worksCreated || 0, getWorks().length || 1);
        } else if (rLower.includes('ide')) {
            user.stats.ideasArchived = Math.max(user.stats.ideasArchived || 0, getIdeas().length || 1);
        }

        // Cek Level (Rentang 1 s/d 100) - Level tidak boleh turun dari level database!
        const oldLevel = user.level || 1;
        let newLevel = oldLevel;

        for (let i = LEVELS.length - 1; i >= 0; i--) {
            if (user.xp >= LEVELS[i].minXp) {
                newLevel = Math.max(newLevel, LEVELS[i].level);
                break;
            }
        }

        const newTitle = formatLevelSemesterTitle(newLevel, user.semester);
        const leveledUp = newLevel > oldLevel;
        user.level = newLevel;
        user.levelTitle = newTitle;
        saveUser(user);

        if (leveledUp) {
            try {
                if (window.CendekiaNotifikasi && typeof window.CendekiaNotifikasi.notifPemerolehan === 'function') {
                    window.CendekiaNotifikasi.notifPemerolehan({ tipe: 'level_up', levelTitle: newTitle, level: newLevel });
                }
            } catch (_) {}
        }

        // Evaluasi otomatis 6 lencana resmi
        checkAndAwardBadges(user);

        // Catat Riwayat Aktivitas
        logActivity(reason, 'award', 'xp', points);

        // Sinkronisasi pembaruan XP ke Firestore jika pengguna login
        try {
            getFirebaseBridge().then(fb => {
                if (fb && fb.auth && fb.auth.currentUser) {
                    const uid = fb.auth.currentUser.uid;
                    fb.updateDoc(fb.doc(fb.db, "users", uid), {
                        xp: user.xp,
                        level: user.level,
                        levelTitle: user.levelTitle,
                        badges: user.badges || [],
                        stats: user.stats || {},
                        lastActive: new Date().toISOString()
                    }).catch(e => console.warn('[Cendekia Central] Sync XP Firestore tertunda:', e));
                }
            });
        } catch(e) {}

        // Tampilkan Notifikasi Toast
        showFloatingXP(points, (reason && reason.toLowerCase().includes('bonus')) ? 'Bonus Cepat! ⚡' : '');

        if (leveledUp) {
            showLevelUpModal(user.level, user.levelTitle);
        }

        // Perbarui elemen UI di halaman aktif jika ada
        updateDOMStats();
        return { xp: user.xp, level: user.level, leveledUp };
    }

    // PENCATATAN AKTIVITAS BACAAN & GAME KHUSUS
    function recordMaterialRead(category, title) {
        const todayKey = getTodayDateKeyWIB();
        try {
            localStorage.setItem('cendekia_read_today_' + todayKey, JSON.stringify({ category, title, timestamp: Date.now() }));
        } catch(e) {}

        const user = getUser();
        if (!user.stats) user.stats = { quizCompleted: 0, gamesCompleted: 0, materialsLearned: 0, worksCreated: 0, ideasArchived: 0 };
        user.stats.materialsLearned = (user.stats.materialsLearned || 0) + 1;
        saveUser(user);
        // Sesuai aturan: Modul materi dapat dibaca berulang kali secara penuh tanpa XP
        logActivity('Membaca Modul: ' + (title || category), 'book-open', 'read');
        completeChallenge('tc_read');
        checkAndAwardBadges(user);
    }

    function recordGameCompleted(gameName, score) {
        const user = getUser();
        if (!user.stats) user.stats = { quizCompleted: 0, gamesCompleted: 0, materialsLearned: 0, worksCreated: 0, ideasArchived: 0 };
        user.stats.gamesCompleted = (user.stats.gamesCompleted || 0) + 1;
        saveUser(user);
        checkAndAwardBadges(user);
    }

    function recordQuizCompleted(score) {
        const user = getUser();
        if (!user.stats) user.stats = { quizCompleted: 0, gamesCompleted: 0, materialsLearned: 0, worksCreated: 0, ideasArchived: 0 };
        user.stats.quizCompleted = (user.stats.quizCompleted || 0) + 1;
        saveUser(user);
        checkAndAwardBadges(user);
    }

    // Statistik aktual dinamis (Kuis Selesai, Game Selesai, Modul Membaca, Karya Dibuat)
    function getUserStats() {
        const user = getUser();
        const works = getWorks();
        const history = getHistory() || [];

        if (!user.stats) {
            user.stats = { quizCompleted: 0, gamesCompleted: 0, materialsLearned: 0, worksCreated: 0, ideasArchived: 0 };
        }

        let quizCount = user.stats.quizCompleted || 0;
        const quizHistory = history.filter(h => h.type === 'quiz' || (h.title && h.title.toLowerCase().includes('kuis'))).length;
        quizCount = Math.max(quizCount, quizHistory);

        const todayKey = getTodayDateKeyWIB();
        ['santai', 'tantangan', 'acak'].forEach(m => {
            if (getGameResult('kuis_pintar', m)) quizCount = Math.max(quizCount, 1);
        });

        let matCount = user.stats.materialsLearned || 0;
        const readHistory = history.filter(h => h.type === 'read' || (h.title && (h.title.toLowerCase().includes('baca') || h.title.toLowerCase().includes('modul')))).length;
        matCount = Math.max(matCount, readHistory);
        try {
            if (localStorage.getItem('cendekia_read_today_' + todayKey)) {
                matCount = Math.max(matCount, 1);
            }
        } catch(e) {}

        let gameCount = user.stats.gamesCompleted || 0;
        const gameHistory = history.filter(h => h.type === 'game' && !(h.title && h.title.toLowerCase().includes('kuis'))).length;
        gameCount = Math.max(gameCount, gameHistory);
        const allGameKeys = ['tebak_kata', 'susun_kata', 'teka_teki', 'tebak_sastra', 'sambung_cerita', 'perbaiki_kalimat', 'tantangan_cepat'];
        let activeResultsCount = 0;
        allGameKeys.forEach(gk => {
            ['santai', 'tantangan', 'acak'].forEach(m => {
                if (getGameResult(gk, m)) activeResultsCount++;
            });
        });
        gameCount = Math.max(gameCount, activeResultsCount);

        const worksCount = Math.max(user.stats.worksCreated || 0, works.length);
        const ideasCount = Math.max(user.stats.ideasArchived || 0, getIdeas().length);

        return {
            quizCompleted: quizCount,
            gamesCompleted: gameCount,
            materialsLearned: matCount,
            worksCreated: worksCount,
            ideasArchived: ideasCount
        };
    }

    // EVALUASI & NOTIFIKASI 6 LENCANA RESMI
    function checkAndAwardBadges(user) {
        if (!user) user = getUser();
        if (!Array.isArray(user.badges)) user.badges = [];

        let newlyUnlocked = [];

        Object.keys(BADGE_CATALOG).forEach(key => {
            const badge = BADGE_CATALOG[key];
            if (!user.badges.includes(badge.id)) {
                if (badge.check && badge.check(user)) {
                    user.badges.push(badge.id);
                    newlyUnlocked.push(badge);
                }
            }
        });

        if (newlyUnlocked.length > 0) {
            saveUser(user);
            newlyUnlocked.forEach((badge, idx) => {
                setTimeout(() => {
                    showBadgeUnlockedModal(badge);
                }, idx * 1200);
            });
        }

        return user.badges;
    }

    function showBadgeUnlockedModal(badge) {
        try {
            if (window.CendekiaNotifikasi && typeof window.CendekiaNotifikasi.notifPemerolehan === 'function') {
                window.CendekiaNotifikasi.notifPemerolehan({ tipe: 'lencana', nama: badge.name });
            }
        } catch (_) {}

        const overlay = document.createElement('div');
        overlay.className = 'app-modal-overlay';
        overlay.style.display = 'flex';
        overlay.style.zIndex = '9999';
        overlay.innerHTML = `
            <div class="app-modal-card" style="text-align:center; max-width:340px;">
                <div class="modal-icon-badge" style="background:#fef3c7; color:#b45309; width:68px; height:68px; border:2px solid var(--accent); margin:0 auto 12px; display:flex; align-items:center; justify-content:center; border-radius:50%;">
                    <i data-lucide="${badge.icon || 'medal'}" style="width:34px; height:34px;"></i>
                </div>
                <div style="font-size:0.7rem; font-weight:800; color:var(--accent-dark); text-transform:uppercase; letter-spacing:0.5px;">Pencapaian Baru Terbuka!</div>
                <h3 class="modal-title" style="color:var(--primary); font-size:1.15rem; margin:4px 0 8px;">${badge.name} 🏅</h3>
                <p class="modal-desc" style="font-size:0.75rem; line-height:1.45; color:var(--text-muted); margin-bottom:12px;">${badge.desc}</p>
                <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:var(--radius-sm); padding:6px 12px; margin-bottom:16px; font-size:0.72rem; font-weight:800; color:#065f46; display:inline-flex; align-items:center; gap:6px;">
                    <i data-lucide="sparkles" style="width:14px; height:14px; color:#059669;"></i> Lencana Resmi Aktif &bull; +25 XP
                </div>
                <button type="button" class="btn-modal-primary" style="background:var(--primary); width:100%;" onclick="this.closest('.app-modal-overlay').remove()">
                    Keren, Lanjutkan!
                </button>
            </div>
        `;
        document.body.appendChild(overlay);
        if (window.lucide) lucide.createIcons();
    }

    function showXPToast(text) {
        // Hapus elemen toast lama jika ada
        const oldToast = document.getElementById('cendekiaXPToast');
        if (oldToast) oldToast.remove();
        // Redirect ke floating XP toast tunggal tanpa background gelap
        const match = (text || '').match(/\+(\d+)\s*XP/i);
        const amount = match ? parseInt(match[1]) : 20;
        const isBonus = (text || '').toLowerCase().includes('bonus');
        showFloatingXP(amount, isBonus ? 'Bonus Cepat! ⚡' : '');
    }

    function showLevelUpModal(level, title) {
        const overlay = document.createElement('div');
        overlay.className = 'app-modal-overlay';
        overlay.style.display = 'flex';
        overlay.innerHTML = `
            <div class="app-modal-card">
                <div class="modal-icon-badge" style="background:#fef3c7; color:#b45309; width:68px; height:68px; font-size:1.8rem;">
                    <i data-lucide="trophy" style="width:34px; height:34px;"></i>
                </div>
                <h3 class="modal-title" style="color:#b45309;">Selamat! Naik Level ${level} 🎉</h3>
                <p class="modal-desc">Hebat sekali! Pencapaian Anda kini <b>${title}</b>. Terus tingkatkan karya dan kecakapan literasimu!</p>
                <button type="button" class="btn-modal-primary" style="background:var(--accent-dark);" onclick="this.closest('.app-modal-overlay').remove()">Lanjutkan Belajar</button>
            </div>
        `;
        document.body.appendChild(overlay);
        if (window.lucide) lucide.createIcons();
    }

    // 4. RIWAYAT AKTIVITAS
    function logActivity(title, icon = 'check-circle-2', type = 'info', value = null) {
        try {
            let history = JSON.parse(localStorage.getItem(STORAGE_KEY_HISTORY) || '[]');
            const now = new Date();
            const yyyy = now.getFullYear();
            const mm = String(now.getMonth() + 1).padStart(2, '0');
            const dd = String(now.getDate()).padStart(2, '0');
            history.unshift({
                id: 'act_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                title,
                icon,
                type,
                value,
                time: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
                date: now.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }),
                isoDate: getTodayDateKeyWIB ? getTodayDateKeyWIB() : `${yyyy}-${mm}-${dd}`,
                timestamp: Date.now()
            });
            if (history.length > 40) history = history.slice(0, 40);
            localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(history));
            scheduleCloudMemorySync();
        } catch (e) {}
    }

    function getHistory() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY_HISTORY) || '[]');
        } catch (e) {
            return [];
        }
    }

    // ANALITIK AKTIVITAS REALTIME PEKAN INI (SENIN - MINGGU DARI SELURUH SUMBER DATA)
    function getWeeklyActivityStats() {
        const history = getHistory();
        const works = getWorks();
        const ideas = getIdeas();

        const now = getWIBDate ? getWIBDate() : new Date();
        const currentDayOfWeek = (now.getDay() + 6) % 7; // 0 = Senin, ..., 6 = Minggu
        
        const monday = new Date(now);
        monday.setDate(now.getDate() - currentDayOfWeek);
        monday.setHours(0, 0, 0, 0);

        const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
        const dayCounts = [0, 0, 0, 0, 0, 0, 0];
        const dayDates = [];

        for (let i = 0; i < 7; i++) {
            const d = new Date(monday);
            d.setDate(monday.getDate() + i);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const dayNum = String(d.getDate()).padStart(2, '0');
            dayDates.push(`${y}-${m}-${dayNum}`);
        }

        // 1. Aktivitas dari history log
        if (Array.isArray(history)) {
            history.forEach(item => {
                let itemDate = item.isoDate;
                if (!itemDate && item.timestamp) {
                    const d = new Date(item.timestamp);
                    itemDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                }
                if (itemDate) {
                    const idx = dayDates.indexOf(itemDate);
                    if (idx !== -1) {
                        dayCounts[idx]++;
                    }
                }
            });
        }

        // 2. Aktivitas dari naskah karya yang dibuat / diperbarui
        if (Array.isArray(works)) {
            works.forEach(w => {
                const dateSource = w.updatedAt || w.createdAt;
                if (dateSource) {
                    const d = new Date(dateSource);
                    const y = d.getFullYear();
                    const m = String(d.getMonth() + 1).padStart(2, '0');
                    const dayNum = String(d.getDate()).padStart(2, '0');
                    const dateStr = `${y}-${m}-${dayNum}`;
                    const idx = dayDates.indexOf(dateStr);
                    if (idx !== -1) {
                        dayCounts[idx]++;
                    }
                }
            });
        }

        // 3. Aktivitas dari ide kreasi yang diarsipkan
        if (Array.isArray(ideas)) {
            ideas.forEach(idItem => {
                const dateSource = idItem.createdAt;
                if (dateSource) {
                    const d = new Date(dateSource);
                    const y = d.getFullYear();
                    const m = String(d.getMonth() + 1).padStart(2, '0');
                    const dayNum = String(d.getDate()).padStart(2, '0');
                    const dateStr = `${y}-${m}-${dayNum}`;
                    const idx = dayDates.indexOf(dateStr);
                    if (idx !== -1) {
                        dayCounts[idx]++;
                    }
                }
            });
        }

        // 4. Aktivitas dari game latihan, modul bacaan, tantangan harian, & kunjungan
        const gameKeys = ['kuis_pintar', 'tebak_kata', 'susun_kata', 'teka_teki', 'tebak_sastra', 'sambung_cerita', 'perbaiki_kalimat', 'tantangan_cepat', 'tulis_aku'];
        const userObj = getUser();
        const visitDates = Array.isArray(userObj.visitDates) ? userObj.visitDates : [];

        dayDates.forEach((dateStr, idx) => {
            if (visitDates.includes(dateStr) && dayCounts[idx] === 0) {
                dayCounts[idx] += 1;
            }
            gameKeys.forEach(gk => {
                try {
                    if (localStorage.getItem(`cendekia_result_${gk}_${dateStr}`) || localStorage.getItem(`cendekia_game_result_${gk}_${dateStr}`)) {
                        dayCounts[idx]++;
                    }
                } catch(e) {}
            });
            try {
                if (localStorage.getItem('cendekia_read_today_' + dateStr)) {
                    dayCounts[idx]++;
                }
            } catch(e) {}
            try {
                const compl = localStorage.getItem('cendekia_completed_challenges_' + dateStr);
                if (compl) {
                    const parsed = JSON.parse(compl);
                    dayCounts[idx] += Object.keys(parsed).length;
                }
            } catch (e) {}
        });

        const totalActivities = dayCounts.reduce((a, b) => a + b, 0);
        const maxDayCount = Math.max(...dayCounts, 1);
        let activeDaysCount = 0;
        dayCounts.forEach((c, i) => {
            if (i <= currentDayOfWeek && c > 0) activeDaysCount++;
        });

        // Konsistensi pekan berjalan:
        // Sepekan adalah 7 hari penuh (Senin s.d. Minggu).
        // Selama pekan masih berjalan (belum melewati Minggu malam / 00:00 WIB pergantian pekan),
        // konsistensi dihitung terhadap total 7 hari dan berstatus "Sedang Berjalan",
        // sehingga konsistensi tidak langsung diklaim 100% di awal/tengah pekan.
        const consistencyRate = Math.round((activeDaysCount / 7) * 100);
        const isWeekEnded = currentDayOfWeek === 6 && (now.getHours() === 23 && now.getMinutes() >= 59);
        const statusText = isWeekEnded ? 'Pekan Selesai' : 'Sedang Berjalan';

        const resultDays = days.map((label, idx) => {
            const count = dayCounts[idx];
            const isToday = idx === currentDayOfWeek;
            const isFuture = idx > currentDayOfWeek;
            let heightPercent = 0;
            if (count > 0) {
                heightPercent = Math.min(100, Math.max(25, Math.round((count / maxDayCount) * 100)));
            }
            return {
                label,
                dateStr: dayDates[idx],
                count,
                heightPercent,
                isToday,
                isFuture,
                hasActivity: count > 0
            };
        });

        return {
            days: resultDays,
            totalActivities,
            activeDays: activeDaysCount,
            consistency: consistencyRate,
            isWeekEnded: isWeekEnded,
            statusText: statusText,
            currentDayIdx: currentDayOfWeek,
            isTodayActive: dayCounts[currentDayOfWeek] > 0
        };
    }

    // WIDGET KALENDER KEAKTIFAN PEKAN INI (REALTIME)
    function renderWeeklyCalendarWidget(containerOrId) {
        const el = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
        if (!el) return;

        const stats = getWeeklyActivityStats();

        let cellsHtml = '';
        stats.days.forEach(d => {
            let cellClass = 'cal-day-cell';
            let iconText = '-';

            if (d.isToday) {
                if (d.hasActivity) {
                    cellClass += ' active-streak today-burning';
                    iconText = '🔥';
                } else {
                    cellClass += ' today-waiting';
                    iconText = 'Hari Ini';
                }
            } else if (d.hasActivity) {
                cellClass += ' active-streak';
                iconText = '✓';
            } else if (d.isFuture) {
                cellClass += ' future-day';
                iconText = '-';
            }

            cellsHtml += `
                <div class="${cellClass}" title="${d.label} (${d.dateStr}): ${d.count} Aktivitas">
                    <span style="font-size:0.62rem; display:block; opacity:0.85; margin-bottom:2px;">${d.label}</span>
                    <span style="font-size:0.75rem; font-weight:800;">${iconText}</span>
                </div>
            `;
        });

        const flameColor = stats.isTodayActive ? '#ea580c' : '#94a3b8';
        const flameTitle = stats.isTodayActive ? 'Api Keaktifan Menyala' : 'Belum Ada Keaktifan Hari Ini';
        const flameIconHtml = `<span style="display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;" title="${flameTitle}"><i data-lucide="flame" style="width:15px; height:15px; color:${flameColor};"></i></span>`;

        el.innerHTML = `
            <div class="cal-widget-inner">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
                    <strong style="font-size:0.8rem; color:var(--primary); display:flex; align-items:center; gap:5px; white-space:nowrap;">
                        <i data-lucide="calendar" style="width:14px; height:14px; color:var(--accent-dark);"></i> Kalender Keaktifan Pekan Ini
                    </strong>
                    ${flameIconHtml}
                </div>
                <div class="cal-week-row">
                    ${cellsHtml}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:0.68rem; color:var(--text-muted); margin-top:8px; white-space:nowrap;">
                    <span>${stats.activeDays}/7 Hari Aktif Pekan Ini</span>
                    <span>Konsistensi: <b style="color:var(--primary);">${stats.consistency}%</b></span>
                </div>
            </div>
        `;

        if (window.lucide) lucide.createIcons();
    }

    // 5. TANTANGAN HARIAN SISTEM REALTIME (TERHUBUNG KE AKTIVITAS NYATA)
    function getDailyChallenges() {
        const todayKey = getTodayDateKeyWIB ? getTodayDateKeyWIB() : new Date().toISOString().split('T')[0];
        const history = getHistory();
        const works = getWorks();

        let completedMap = {};
        try {
            completedMap = JSON.parse(localStorage.getItem('cendekia_completed_challenges_' + todayKey) || '{}');
        } catch(e) {}

        // 1. Cek Kuis Pintar
        const kuisRes = ['santai', 'tantangan', 'acak'].some(m => !!getGameResult('kuis_pintar', m));
        const isQuizDone = !!kuisRes || !!completedMap['tc_quiz'] || !!completedMap['tc_2'];

        // 2. Cek Baca Modul
        let isReadDone = !!completedMap['tc_read'] || !!completedMap['tc_1'];
        if (!isReadDone) {
            try {
                if (localStorage.getItem('cendekia_read_today_' + todayKey)) {
                    isReadDone = true;
                } else {
                    isReadDone = history.some(h => (h.isoDate === todayKey || (h.timestamp && new Date(h.timestamp).toISOString().split('T')[0] === todayKey)) && (h.type === 'read' || (h.title && h.title.toLowerCase().includes('membaca'))));
                }
            } catch(e) {}
        }

        // 3. Cek Game Kata & Sastra
        const tebakRes = getGameResult('tebak_kata');
        const susunRes = getGameResult('susun_kata');
        const tekaRes = getGameResult('teka_teki');
        const sastraRes = getGameResult('tebak_sastra');
        const sambungRes = getGameResult('sambung_cerita');
        const kalimatRes = getGameResult('perbaiki_kalimat');
        const cepatRes = getGameResult('tantangan_cepat');
        const isGameDone = ['santai', 'tantangan', 'acak'].some(m => !!(getGameResult('tebak_kata', m) || getGameResult('susun_kata', m) || getGameResult('teka_teki', m) || getGameResult('tebak_sastra', m) || getGameResult('sambung_cerita', m) || getGameResult('perbaiki_kalimat', m) || getGameResult('tantangan_cepat', m))) || !!completedMap['tc_game'] || !!completedMap['tc_3'];

        // 4. Cek Naskah Tulisan
        let isWriteDone = !!completedMap['tc_write'] || !!completedMap['tc_4'];
        if (!isWriteDone) {
            try {
                isWriteDone = works.some(w => {
                    const ds = w.updatedAt || w.createdAt;
                    return ds && ds.startsWith(todayKey);
                });
            } catch(e) {}
        }

        return [
            {
                id: 'tc_quiz',
                badge: 'Kuis Harian',
                icon: 'brain',
                title: 'Kuis Pintar Kaidah EYD V',
                desc: 'Selesaikan 15 butir soal pilihan ganda literasi & kata baku.',
                rewardXp: 25,
                link: `${PORTAL_PREFIX}/permainan/kuis-pintar.html`,
                actionText: 'Mulai Kuis',
                completed: isQuizDone,
                progressText: isQuizDone ? (kuisRes ? `Skor: ${kuisRes.score}/100 ✓` : 'Selesai ✓') : '15 Soal Menanti'
            },
            {
                id: 'tc_read',
                badge: 'Literasi Modul',
                icon: 'book-open',
                title: 'Jelajahi 1 Modul Pembelajaran',
                desc: IS_MEM_5K
                    ? 'Baca tuntas materi Pengetahuan Umum, Inti, atau Khusus.'
                    : 'Baca tuntas materi Pengetahuan Umum atau Pengetahuan Inti.',
                rewardXp: 15,
                link: `${PORTAL_PREFIX}/belajar.html`,
                actionText: 'Baca Modul',
                completed: isReadDone,
                progressText: isReadDone ? 'Selesai Dibaca ✓' : 'Belum Dibaca'
            },
            {
                id: 'tc_game',
                badge: 'Arena Kata',
                icon: 'gamepad-2',
                title: 'Asah Kosakata di Arena Permainan',
                desc: 'Pecahkan minimal 1 sesi permainan asah literasi hari ini.',
                rewardXp: 20,
                link: `${PORTAL_PREFIX}/bermain.html`,
                actionText: 'Mainkan Game',
                completed: isGameDone,
                progressText: isGameDone ? 'Game Ditaklukkan ✓' : 'Belum Dimainkan'
            },
            {
                id: 'tc_write',
                badge: 'Ruang Menulis',
                icon: 'pen-tool',
                title: 'Goreskan Draf Tulisan Baru',
                desc: 'Tulis ide puisi, cerpen, atau catatan gagasan di Ruang Menulis.',
                rewardXp: 20,
                link: `${PORTAL_PREFIX}/berkarya/ruang-menulis.html`,
                actionText: 'Mulai Menulis',
                completed: isWriteDone,
                progressText: isWriteDone ? 'Karya Tersimpan ✓' : 'Belum Menulis'
            }
        ];
    }

    function completeChallenge(id) {
        const todayKey = getTodayDateKeyWIB ? getTodayDateKeyWIB() : new Date().toISOString().split('T')[0];
        try {
            let completedMap = JSON.parse(localStorage.getItem('cendekia_completed_challenges_' + todayKey) || '{}');
            if (!completedMap[id]) {
                completedMap[id] = { completedAt: new Date().toISOString() };
                localStorage.setItem('cendekia_completed_challenges_' + todayKey, JSON.stringify(completedMap));
                
                const list = getDailyChallenges();
                const ch = list.find(c => c.id === id || (id === 'tc_2' && c.id === 'tc_quiz') || (id === 'tc_3' && c.id === 'tc_game') || (id === 'tc_1' && c.id === 'tc_read') || (id === 'tc_4' && c.id === 'tc_write'));
                const xpBonus = ch ? ch.rewardXp : 20;
                addXP(xpBonus, `Tantangan Selesai (${ch ? ch.title : id})`);
                try {
                    if (window.CendekiaNotifikasi && typeof window.CendekiaNotifikasi.notifPemerolehan === 'function') {
                        window.CendekiaNotifikasi.notifPemerolehan({
                            tipe: 'tantangan',
                            nama: ch ? ch.title : 'Tantangan Harian',
                            xp: xpBonus
                        });
                    }
                } catch (_) {}
                return true;
            }
        } catch (e) {}
        return false;
    }

    // 6. KARYA & IDE REPOSITORY (JALUR KHUSUS DATABASE: cendekia_karya_publik - 100% KARYA DARI STUDIO BERKARYA)
    const FIRESTORE_PUBLIC_KARYA_COLL = 'cendekia_karya_publik';
    const FIRESTORE_API_KEY = 'AIzaSyDpUWUIzPXIZN6rrNtsIqcL6VfOE2RLVl0';
    const FIRESTORE_PROJECT_ID = 'mading-cf676';

    let _cachedPublicStories = null;
    let _fetchingDbStories = false;

    // Helper konversi objek JS ke format Firestore REST API
    function jsObjectToFirestoreFields(obj) {
        const fields = {};
        for (const [key, val] of Object.entries(obj)) {
            if (val === undefined || val === null) continue;
            if (typeof val === 'string') {
                fields[key] = { stringValue: val };
            } else if (typeof val === 'number') {
                fields[key] = Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
            } else if (typeof val === 'boolean') {
                fields[key] = { booleanValue: val };
            } else if (Array.isArray(val)) {
                fields[key] = {
                    arrayValue: {
                        values: val.map(item => {
                            if (typeof item === 'object') {
                                return { mapValue: { fields: jsObjectToFirestoreFields(item) } };
                            }
                            return { stringValue: String(item) };
                        })
                    }
                };
            } else if (typeof val === 'object') {
                fields[key] = { mapValue: { fields: jsObjectToFirestoreFields(val) } };
            }
        }
        return fields;
    }

    // Helper konversi Firestore REST fields ke objek JS normal
    function firestoreFieldsToJsObject(fields) {
        if (!fields) return {};
        const obj = {};
        for (const [key, val] of Object.entries(fields)) {
            if (val.stringValue !== undefined) obj[key] = val.stringValue;
            else if (val.integerValue !== undefined) obj[key] = parseInt(val.integerValue, 10);
            else if (val.doubleValue !== undefined) obj[key] = parseFloat(val.doubleValue);
            else if (val.booleanValue !== undefined) obj[key] = val.booleanValue;
            else if (val.arrayValue !== undefined) {
                obj[key] = (val.arrayValue.values || []).map(v => {
                    if (v.mapValue) return firestoreFieldsToJsObject(v.mapValue.fields);
                    return v.stringValue || v.integerValue || v;
                });
            } else if (val.mapValue !== undefined) {
                obj[key] = firestoreFieldsToJsObject(val.mapValue.fields);
            }
        }
        return obj;
    }

    // Mengambil karya yang KHUSUS dipublikasikan dari halaman Berkarya siswa di database
    async function fetchPublicStoriesFromDatabase() {
        if (_fetchingDbStories) return _cachedPublicStories || getPublicStories();
        _fetchingDbStories = true;

        const dbStories = [];

        try {
            const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/${FIRESTORE_PUBLIC_KARYA_COLL}?key=${FIRESTORE_API_KEY}`;
            const res = await fetch(url);
            const data = await res.json();
            if (data && data.documents && Array.isArray(data.documents)) {
                data.documents.forEach(d => {
                    const id = d.name.split('/').pop();
                    const parsed = firestoreFieldsToJsObject(d.fields);
                    if (parsed && (parsed.title || parsed.body)) {
                        dbStories.push({
                            ...parsed,
                            id: parsed.id || id
                        });
                    }
                });
            }
        } catch (e) {
            console.warn('[Cendekia Central] Gagal membaca koleksi cendekia_karya_publik:', e);
        }

        // Urutkan berdasarkan tanggal terbit terbaru
        dbStories.sort((a, b) => new Date(b.publishedAt || b.updatedAt || 0) - new Date(a.publishedAt || a.updatedAt || 0));

        // Sinkronkan juga jika ada karya lokal berstatus PUBLISHED yang belum ter-sync ke server
        try {
            const myWorks = getWorks();
            myWorks.filter(w => w.status === 'PUBLISHED').forEach(w => {
                const exists = dbStories.some(s => s.id === w.id);
                if (!exists) {
                    dbStories.unshift(w);
                    savePublicStoryToFirestore(w).catch(() => {});
                }
            });
        } catch (e) {}

        _cachedPublicStories = dbStories;
        try {
            localStorage.setItem(STORAGE_KEY_PUBLIC_STORIES, JSON.stringify(dbStories));
        } catch (e) {}
        _fetchingDbStories = false;

        try {
            window.dispatchEvent(new CustomEvent('cendekia:stories_updated', { detail: { count: dbStories.length } }));
        } catch (e) {}

        return dbStories;
    }

    function getPublicStories() {
        if (_cachedPublicStories && _cachedPublicStories.length > 0) {
            return _cachedPublicStories;
        }
        try {
            const raw = localStorage.getItem(STORAGE_KEY_PUBLIC_STORIES);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    _cachedPublicStories = parsed;
                    fetchPublicStoriesFromDatabase().catch(() => {});
                    return parsed;
                }
            }
        } catch (e) {}
        fetchPublicStoriesFromDatabase().catch(() => {});
        return _cachedPublicStories || [];
    }

    // Simpan karya terbitan langsung ke database Firestore jalur khusus
    async function savePublicStoryToFirestore(story) {
        try {
            if (!story || !story.id) return false;
            const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/${FIRESTORE_PUBLIC_KARYA_COLL}/${story.id}?key=${FIRESTORE_API_KEY}`;
            const fields = jsObjectToFirestoreFields({
                ...story,
                status: 'PUBLISHED',
                updatedAt: new Date().toISOString()
            });
            const res = await fetch(url, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fields })
            });
            return res.ok;
        } catch (e) {
            console.warn('[Cendekia Central] Gagal simpan ke Firestore cendekia_karya_publik:', e);
            return false;
        }
    }

    // Hapus karya dari database Firestore jalur khusus
    async function deletePublicStoryFromFirestore(storyId) {
        try {
            if (!storyId) return false;
            const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/${FIRESTORE_PUBLIC_KARYA_COLL}/${storyId}?key=${FIRESTORE_API_KEY}`;
            const res = await fetch(url, { method: 'DELETE' });
            return res.ok;
        } catch (e) {
            console.warn('[Cendekia Central] Gagal hapus dari Firestore cendekia_karya_publik:', e);
            return false;
        }
    }

    function savePublicStory(story) {
        try {
            let stories = getPublicStories();
            const idx = stories.findIndex(s => s.id === story.id);
            if (idx >= 0) {
                stories[idx] = { 
                    ...stories[idx], 
                    ...story, 
                    likes: stories[idx].likes || story.likes || 0,
                    reads: stories[idx].reads || story.reads || 0,
                    comments: stories[idx].comments || story.comments || [],
                    updatedAt: new Date().toISOString() 
                };
            } else {
                stories.unshift({
                    ...story,
                    likes: story.likes || 0,
                    reads: story.reads || 0,
                    comments: story.comments || [],
                    publishedAt: story.publishedAt || new Date().toISOString()
                });
            }
            _cachedPublicStories = stories;
            localStorage.setItem(STORAGE_KEY_PUBLIC_STORIES, JSON.stringify(stories));
            // Simpan langsung ke database Firestore jalur khusus
            savePublicStoryToFirestore(story).catch(() => {});
            return true;
        } catch (e) {
            return false;
        }
    }

    function removePublicStory(storyId) {
        try {
            let stories = getPublicStories();
            stories = stories.filter(s => s.id !== storyId);
            _cachedPublicStories = stories;
            localStorage.setItem(STORAGE_KEY_PUBLIC_STORIES, JSON.stringify(stories));
            // Hapus dari Firestore jalur khusus
            deletePublicStoryFromFirestore(storyId).catch(() => {});
            return true;
        } catch (e) {
            return false;
        }
    }

    function likeStory(storyId) {
        try {
            let stories = getPublicStories();
            const target = stories.find(s => s.id === storyId);
            if (target) {
                target.likes = (target.likes || 0) + 1;
                _cachedPublicStories = stories;
                localStorage.setItem(STORAGE_KEY_PUBLIC_STORIES, JSON.stringify(stories));
                savePublicStoryToFirestore(target).catch(() => {});
                return target.likes;
            }
        } catch (e) {}
        return 0;
    }

    function incrementStoryViews(storyId) {
        try {
            let stories = getPublicStories();
            const target = stories.find(s => s.id === storyId);
            if (target) {
                target.reads = (target.reads || 0) + 1;
                _cachedPublicStories = stories;
                localStorage.setItem(STORAGE_KEY_PUBLIC_STORIES, JSON.stringify(stories));
                savePublicStoryToFirestore(target).catch(() => {});
                return target.reads;
            }
        } catch (e) {}
        return 0;
    }

    function addStoryComment(storyId, commentText, authorName) {
        try {
            if (!storyId || !commentText || !commentText.trim()) return null;
            const user = getUser();
            const author = (authorName && authorName.trim()) ? authorName.trim() : (user.name || 'Pembaca Cendekia');
            const newComment = {
                id: 'comm_' + Date.now(),
                author: author,
                authorTier: user.tier || (IS_MEM_5K ? 'Member 5K' : 'Member Free'),
                text: commentText.trim(),
                createdAt: new Date().toISOString()
            };

            let stories = getPublicStories();
            const sIdx = stories.findIndex(s => s.id === storyId);
            if (sIdx >= 0) {
                if (!Array.isArray(stories[sIdx].comments)) stories[sIdx].comments = [];
                stories[sIdx].comments.unshift(newComment);
                _cachedPublicStories = stories;
                localStorage.setItem(STORAGE_KEY_PUBLIC_STORIES, JSON.stringify(stories));
                savePublicStoryToFirestore(stories[sIdx]).catch(() => {});
            }

            let works = getWorks();
            const wIdx = works.findIndex(w => w.id === storyId);
            if (wIdx >= 0) {
                if (!Array.isArray(works[wIdx].comments)) works[wIdx].comments = [];
                works[wIdx].comments.unshift(newComment);
                localStorage.setItem(STORAGE_KEY_WORKS, JSON.stringify(works));
            }

            logActivity('comment', 'Memberikan ulasan pada karya publik', 5);
            addXP(5, 'Apresiasi & Komentar Karya');
            return newComment;
        } catch (e) {
            console.error('Error adding comment:', e);
            return null;
        }
    }

    function analyzeWritingAi(text) {
        if (!text || !text.trim()) {
            return {
                totalWords: 0,
                totalParagraphs: 0,
                points: [],
                message: 'Tuliskan isi naskah terlebih dahulu sebelum melakukan analisis asisten AI.',
                isClean: true
            };
        }

        const paragraphs = text.split(/\n+/).map(p => p.trim()).filter(Boolean);
        const totalWords = text.trim().split(/\s+/).length;
        const points = [];

        const TYPO_MAP = {
            'merubah': 'mengubah',
            'analisa': 'analisis',
            'praktek': 'praktik',
            'faham': 'paham',
            'fikir': 'pikir',
            'fikiran': 'pikiran',
            'antri': 'antre',
            'antrian': 'antrean',
            'apotik': 'apotek',
            'ijin': 'izin',
            'nasehat': 'nasihat',
            'resiko': 'risiko',
            'jaman': 'zaman',
            'aktifitas': 'aktivitas',
            'kridit': 'kredit',
            'kwalitas': 'kualitas',
            'kwitansi': 'kuitansi',
            'sekedar': 'sekadar',
            'silahkan': 'silakan',
            'cidera': 'cedera',
            'himbau': 'imbau',
            'himbauan': 'imbauan',
            'hutang': 'utang',
            'nafas': 'napas',
            'teoritis': 'teoretis',
            'hirarki': 'hierarki',
            'karir': 'karier',
            'kongkrit': 'konkret',
            'obyek': 'objek',
            'subyek': 'subjek',
            'projek': 'proyek',
            'efektip': 'efektif',
            'kreatip': 'kreatif',
            'positip': 'positif',
            'negatip': 'negatif',
            'propinsi': 'provinsi',
            'nampak': 'tampak',
            'sopir': 'sopir',
            'supir': 'sopir',
            'capek': 'capai / lelah',
            'bosen': 'bosan',
            'kawatir': 'khawatir',
            'kuatir': 'khawatir',
            'rapot': 'rapor',
            'trilyun': 'triliun',
            'milyar': 'miliar',
            'jendral': 'jenderal'
        };

        const PLEONASM_MAP = [
            { regex: /\bagar\s+supaya\b/gi, msg: "Frasa 'agar supaya' mubazir; cukup gunakan salah satu ('agar' atau 'supaya')." },
            { regex: /\blalu\s+kemudian\b/gi, msg: "Frasa 'lalu kemudian' repetitif; cukup gunakan salah satu ('lalu' atau 'kemudian')." },
            { regex: /\bsangat\s+([a-zA-Z]+)\s+sekali\b/gi, msg: "Penggunaan 'sangat ... sekali' berlebihan; cukup gunakan salah satu ('sangat' atau 'sekali')." },
            { regex: /\bnamun\s+tetapi\b/gi, msg: "Frasa 'namun tetapi' bertentangan ganda; pilih salah satu ('namun' atau 'tetapi')." },
            { regex: /\badalah\s+merupakan\b/gi, msg: "Frasa 'adalah merupakan' mubazir; cukup pilih salah satu ('adalah' atau 'merupakan')." }
        ];

        paragraphs.forEach((pText, pIdx) => {
            const pNum = pIdx + 1;

            // 1. Cek Typo / Kata Tidak Baku
            const wordsInP = pText.split(/[\s,.;:!?"'()\[\]{}+/\\-]+/).filter(Boolean);
            const foundTyposInP = new Set();
            wordsInP.forEach(w => {
                const lowerW = w.toLowerCase();
                if (TYPO_MAP[lowerW] && !foundTyposInP.has(lowerW)) {
                    foundTyposInP.add(lowerW);
                    points.push({
                        type: 'typo',
                        paragraph: pNum,
                        badge: 'Salah Ketik / Ejaan KBBI',
                        title: `Paragraf ${pNum}`,
                        desc: `Ditemukan kata tidak baku <b>"${w}"</b>. Disarankan ganti menjadi <b>"${TYPO_MAP[lowerW]}"</b>.`
                    });
                }
            });

            // 2. Cek Pleonasme / Frasa Mubazir
            PLEONASM_MAP.forEach(item => {
                if (item.regex.test(pText)) {
                    points.push({
                        type: 'logic',
                        paragraph: pNum,
                        badge: 'Frasa Mubazir',
                        title: `Paragraf ${pNum}`,
                        desc: item.msg
                    });
                }
            });

            // 3. Cek Kelogisan & Kalimat Berbelit (> 28 kata)
            const rawSentences = pText.split(/(?<=[.!?])\s+/).filter(Boolean);
            rawSentences.forEach((sText, sIdx) => {
                const sNum = sIdx + 1;
                const sWordCount = sText.trim().split(/\s+/).length;
                if (sWordCount >= 28) {
                    points.push({
                        type: 'logic',
                        paragraph: pNum,
                        sentence: sNum,
                        badge: 'Kalimat Berbelit / Alur Logika',
                        title: `Paragraf ${pNum}, Kalimat ${sNum}`,
                        desc: `Kalimat ini terlalu panjang (${sWordCount} kata). Pertimbangkan untuk memecahnya menjadi 2 kalimat agar hubungan antar gagasan lebih masuk akal dan mudah dicerna.`
                    });
                }
            });

            // 4. Cek tanda baca penutup paragraf
            const lastChar = pText.slice(-1);
            if (!['.', '!', '?', '"', "'", '”'].includes(lastChar)) {
                points.push({
                    type: 'flow',
                    paragraph: pNum,
                    badge: 'Tanda Baca Akhir',
                    title: `Paragraf ${pNum}`,
                    desc: `Paragraf ini belum memiliki tanda baca penutup (. ! ?). Berikan tanda baca akhir agar kalimat tuntas.`
                });
            }
        });

        return {
            totalWords,
            totalParagraphs: paragraphs.length,
            points,
            isClean: points.length === 0
        };
    }

    function getWorks() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY_WORKS) || '[]');
        } catch (e) {
            return [];
        }
    }

    function getWork(id) {
        const works = getWorks();
        return works.find(w => w.id === id) || null;
    }

    function saveWork(work) {
        try {
            let works = getWorks();
            const user = getUser();
            
            // Format struktur bab jika belum ada
            if (!work.chapters || !Array.isArray(work.chapters) || work.chapters.length === 0) {
                work.chapters = [{
                    id: 'ch_' + Date.now(),
                    title: work.chapterTitle || 'Bagian 1',
                    content: work.body || '',
                    words: (work.body || '').trim() ? (work.body || '').trim().split(/\s+/).length : 0
                }];
            }
            
            // Hitung total kata dan sinkronisasi body
            let totalWords = 0;
            work.chapters.forEach(ch => {
                const words = (ch.content || '').trim() ? (ch.content || '').trim().split(/\s+/).length : 0;
                ch.words = words;
                totalWords += words;
            });
            work.words = totalWords;
            work.body = work.chapters.map(c => `[${c.title}]\n${c.content}`).join('\n\n');

            // Metadata identitas penulis
            work.author = work.author || user.name || 'Siswa Cendekia';
            work.authorTier = user.tier || (IS_MEM_5K ? 'Member 5K' : 'Member Free');
            work.status = work.status || 'DRAFT'; // 'DRAFT' atau 'PUBLISHED'

            const existingIndex = works.findIndex(w => w.id === work.id);
            if (existingIndex >= 0) {
                works[existingIndex] = { ...works[existingIndex], ...work, updatedAt: new Date().toISOString() };
                work = works[existingIndex];
            } else {
                work.id = work.id || 'work_' + Date.now();
                work.createdAt = new Date().toISOString();
                work.updatedAt = work.createdAt;
                works.unshift(work);
            }
            localStorage.setItem(STORAGE_KEY_WORKS, JSON.stringify(works));

            // Sinkronisasi otomatis ke Komunitas Publik (Feed Wattpad)
            if (work.status === 'PUBLISHED') {
                savePublicStory(work);
            } else {
                removePublicStory(work.id);
            }
            
            user.stats.worksCreated = works.length;
            saveUser(user);
            return work;
        } catch (e) {
            console.error('Error in saveWork:', e);
            return null;
        }
    }

    function deleteWork(id) {
        try {
            let works = getWorks();
            works = works.filter(w => w.id !== id);
            localStorage.setItem(STORAGE_KEY_WORKS, JSON.stringify(works));
            removePublicStory(id);
            const user = getUser();
            user.stats.worksCreated = works.length;
            saveUser(user);
            return true;
        } catch (e) {
            return false;
        }
    }

    function getAiWritingSuggestions(genre = 'cerpen', type = 'idea', currentText = '') {
        const suggestions = {
            cerpen: {
                idea: [
                    "Buka dengan kontras tak biasa: 'Di kota yang melarang orang menangis, Danu menyembunyikan botol air mata ibunya di celah dinding.'",
                    "Aroma kenangan: 'Aroma kopi gosong selalu mengingatkan Sarah pada stasiun tua yang ditinggalkan sepuluh tahun silam.'",
                    "Konflik waktu: 'Pukul 06.59 setiap pagi, jam di alun-alun selalu berdentang tujuh puluh kali, pertanda ada yang hilang.'"
                ],
                plot: [
                    "Hadirkan pihak ketiga atau insiden tak terduga yang mematahkan rencana awal tokoh.",
                    "Munculkan dilema moral: tokoh harus memilih antara menyelamatkan janjinya atau harga dirinya.",
                    "Buat waktu semakin mendesak: ada tenggat yang tidak bisa ditunda yang memaksa tokoh bertindak ekstrem."
                ],
                diction: [
                    "Ganti 'langitnya gelap' menjadi 'langit menumpahkan pekat arang tanpa sebutir pun bintang.'",
                    "Ganti 'dia merasa sedih' menjadi 'ada getar ngilu yang merambat perlahan di rongga dadanya.'",
                    "Ganti 'langkahnya cepat' menjadi 'derap kakinya menyapu debu jalanan laksana terburu waktu.'"
                ],
                review: [
                    "Karakterisasi tokoh utama sudah cukup kuat, tetapi motif tindakannya di awal cerita perlu ditegaskan lagi.",
                    "Tempo narasi di bagian tengah terasa agak terburu-buru, berikan ruang untuk dialog batin tokoh.",
                    "Pilihan diksi sudah kaya majas, pertahankan kealamian percakapan antar tokoh."
                ]
            },
            puisi: {
                idea: [
                    "Bait pembuka: 'Di pelataran senja yang kian mendingin / kuseka rindu yang terperangkap pada kaca jendela.'",
                    "Bait kontemplatif: 'Laut tak pernah berjanji akan tenang / namun perahu tetap berlayar mencari riak.'",
                    "Metafora sunyi: 'Malam adalah perpustakaan tanpa lentera / tempat doa-doa hening dibaca tanpa suara.'"
                ],
                plot: [
                    "Bawa bait kedua ke transisi kontras: dari suasana luar ke ruang batin yang paling sunyi.",
                    "Gunakan enjambemen (pemotongan baris) yang mengejutkan untuk memperkuat ritme puitik.",
                    "Tutup dengan penegasan makna atau pertanyaan filosofis yang menggantung manis."
                ],
                diction: [
                    "Perkaya rima akhir dengan akhiran vokal serasi (a-b-a-b atau a-a-b-b).",
                    "Gunakan citraan rabaan: 'dingin yang menusuk sumsum' atau 'kehangatan yang luruh perlahan'.",
                    "Hadirkan personifikasi alam: 'angin yang letih', 'senja yang tersedu', 'batu karang yang bertasbih'."
                ],
                review: [
                    "Irama bait mengalir harmonis. Eksplorasi diksi arkaik atau kata bermakna konotatif sudah tepat.",
                    "Perhatikan keselarasan tema agar tidak melompat terlalu drastis antar bait.",
                    "Daya sugestif puisi ini sangat tinggi dan memantik perenungan."
                ]
            },
            novel: {
                idea: [
                    "Prolog dramatis: 'Sebelum lonceng menara runtuh, ada tiga rahasia yang terkubur di bawah tanah kastil tua ini.'",
                    "Bab 1 World-building: 'Di lembah kabut utara, angin bertiup membawa serpihan abu dari kota yang hilang.'",
                    "Dinamika Tokoh: 'Raka tahu ia tidak boleh mempercayai siapa pun, bahkan bayangannya sendiri saat matahari tegak.'"
                ],
                plot: [
                    "Rancang cliffhanger di akhir bab agar pembaca Wattpad tidak sabar menekan tombol bab selanjutnya.",
                    "Kembangkan sub-plot yang saling bertaut dengan misteri utama cerita.",
                    "Bangun ticking clock (tekanan batas waktu) yang membuat tensi bab terus merayap naik."
                ],
                diction: [
                    "Deskripsikan suasana dengan multi-indera (suara derau kayu, hawa pengap, remang cahaya obor).",
                    "Pertajam dialog: gunakan sub-teks di mana tokoh mengatakan satu hal tapi bermaksud lain.",
                    "Gunakan variasi kalimat pendek untuk adegan aksi dan kalimat mengalun untuk refleksi."
                ],
                review: [
                    "Struktur bab sudah siap terbit ala webnovel/Wattpad. Pembagian babak memudahkan pembaca di ponsel.",
                    "Pastikan perkembangan watak (character arc) tokoh terasa organik sepanjang bab.",
                    "Konflik antar karakter memiliki potensi besar untuk dieksplorasi lebih dalam."
                ]
            },
            artikel: {
                idea: [
                    "Hook Tesis: 'Di tengah gempuran konten instan, kemampuan menulis panjang justru menjadi kekuatan langka.'",
                    "Pertanyaan retoris: 'Apakah teknologi membunuh imajinasi manusia, ataukah kita yang belum siap berkolaborasi?'",
                    "Fakta pemantik: 'Lebih dari 70% siswa mengaku lebih bebas mengekspresikan diri lewat tulisan daring daripada lisan.'"
                ],
                plot: [
                    "Susun struktur piramida terbalik: Hook -> Fakta Utama -> Analisis Mendalam -> Solusi Konkret.",
                    "Berikan contoh kasus nyata yang dekat dengan kehidupan sehari-hari pembaca muda.",
                    "Sertakan ajakan reflektif (call-to-action) di paragraf penutup."
                ],
                diction: [
                    "Gunakan konjungsi antarkalimat yang lugas: 'Namun demikian', 'Kendati demikian', 'Dengan kata lain'.",
                    "Hindari kalimat berbelit-belit (pleonasme) agar argumen tajam dan berbobot.",
                    "Gunakan kosakata ilmiah populer yang komunikatif dan tidak kaku."
                ],
                review: [
                    "Argumen yang dibangun runtut dan logis. Sudut pandang yang disajikan sangat relevan.",
                    "Paragraf pengantar berhasil memikat rasa ingin tahu pembaca sejak kalimat pertama.",
                    "Kesimpulan berhasil merangkum inti esai dengan impresif."
                ]
            },
            drama: {
                idea: [
                    "Setting Awal: [Panggung remang. Hanya ada satu kursi goyang tua dan sebuah telepon kabel yang terus berdering.]",
                    "Konflik Pembuka: [Danu masuk dengan napas memburu, mengunci pintu ganda dari dalam.]",
                    "Dialog Tegang: 'Jika kau membuka surat itu sekarang, tak ada lagi jalan untuk kita berbalik!'"
                ],
                plot: [
                    "Tingkatkan ketegangan melalui ritme dialog yang semakin cepat (stichomythia).",
                    "Gunakan didaskalia (petunjuk lakon) yang memandu emosi gerak tubuh pemeran secara presisi.",
                    "Tutup babak dengan peristiwa tak terduga yang membalikkan posisi kekuasaan antar tokoh."
                ],
                diction: [
                    "Pastikan nada bicara mencerminkan latar belakang sosial dan usia masing-masing karakter.",
                    "Selipkan jeda / keheningan bermakna [hening sejenak] untuk memberi bobot dramatik.",
                    "Gunakan metafora lisan yang mengena saat puncak konfrontasi."
                ],
                review: [
                    "Format naskah lakon sudah memenuhi kaidah teater dengan didaskalia yang jelas.",
                    "Dinamika emosi dalam dialog terasa hidup dan natural untuk dipentaskan.",
                    "Potensi visual panggung sangat kuat."
                ]
            }
        };

        const g = suggestions[genre] || suggestions.cerpen;
        const list = g[type] || g.idea;
        return list;
    }

    function getIdeas() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY_IDEAS) || '[]');
        } catch (e) {
            return [];
        }
    }

    function saveIdea(idea) {
        try {
            let ideas = getIdeas();
            idea.id = idea.id || 'idea_' + Date.now();
            idea.createdAt = new Date().toISOString();
            ideas.unshift(idea);
            localStorage.setItem(STORAGE_KEY_IDEAS, JSON.stringify(ideas));

            const user = getUser();
            user.stats.ideasArchived = ideas.length;
            saveUser(user);
            addXP(10, 'Menyimpan Ide Kreatif');
            return idea;
        } catch (e) {
            return null;
        }
    }

    // 7. SISTEM TRANSAKSI & UPGRADE KEANGGOTAAN MEMBER (TANPA DAFTAR ULANG)
    function getTransactions() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY_TRANSACTIONS) || '[]');
        } catch (e) {
            return [];
        }
    }

    async function recordTransaction(tx) {
        try {
            let txs = getTransactions();
            const newTx = {
                id: tx.id || tx.invoiceNo || 'tx_' + Date.now(),
                invoiceNo: tx.invoiceNo || ('INV-UPG-' + Date.now().toString(36).toUpperCase()),
                packageId: tx.packageId || '5k',
                packageName: tx.packageName || 'Member 5K',
                amount: tx.amount || 5000,
                basePrice: tx.basePrice || 5000,
                uniqueCode: tx.uniqueCode || 0,
                status: tx.status || 'LUNAS',
                paymentMethod: tx.paymentMethod || 'QRIS Digital Otomatis',
                date: tx.date || new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }),
                timestamp: new Date().toISOString(),
                userName: tx.userName || '',
                userEmail: tx.userEmail || ''
            };
            txs = Array.isArray(txs) ? txs.filter(x => (x.invoiceNo || x.orderId) !== newTx.invoiceNo) : [];
            txs.unshift(newTx);
            localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(txs.slice(0, 60)));

            // Simpan ke Firestore transactions jika bridge aktif
            try {
                const fb = await getFirebaseBridge();
                if (fb && fb.db) {
                    const uid = fb.auth?.currentUser?.uid || 'guest';
                    await fb.setDoc(fb.doc(fb.db, "transactions", newTx.invoiceNo), {
                        ...newTx,
                        uid: uid,
                        createdAt: new Date().toISOString()
                    }, { merge: true });
                }
            } catch (err) {
                console.warn('[Cendekia Central] Sync transaction firestore warning:', err);
            }

            return newTx;
        } catch (e) {
            console.error('[Cendekia Central] Gagal menyimpan transaksi:', e);
            return null;
        }
    }

    function getMembershipInfo(userObj) {
        const u = userObj || getUser();
        const pkg = String(u.packageId || '').toLowerCase();
        const tier = String(u.tier || '').toLowerCase();
        const is5k = pkg === '5k' || pkg === 'mem-5k' || tier.includes('5k');
        const isPro = pkg === '10k' || pkg === '15k' || pkg === '20k' || pkg === 'pro' || pkg === 'mem-pro'
            || tier.includes('10k') || tier.includes('15k') || tier.includes('20k') || tier.includes('pro');
        const isPaid = is5k || isPro;

        let expiresAtMs = null;
        let isExpired = false;
        let daysRemaining = 0;
        let formattedExpiry = '-';

        if (u.membershipExpiresAt) {
            const parsedMs = new Date(u.membershipExpiresAt).getTime();
            if (!isNaN(parsedMs)) {
                expiresAtMs = parsedMs;
                const nowMs = Date.now();
                isExpired = nowMs >= parsedMs;

                // Hitung sisa hari berbasis tanggal kalender WIB (setiap 00.00 WIB berkurang 1 hari)
                const todayKey = getTodayDateKeyWIB();
                const expDate = new Date(parsedMs);
                const expWib = new Date(expDate.getTime() + (7 * 3600000));
                const expKey = expWib.toISOString().split('T')[0];

                const todayUtc = parseYMDToUTC(todayKey);
                const expUtc = parseYMDToUTC(expKey);
                const calDaysDiff = Math.round((expUtc - todayUtc) / 86400000);

                daysRemaining = isExpired ? 0 : Math.max(0, calDaysDiff);
                formattedExpiry = new Date(parsedMs).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric'
                });
            }
        }

        return {
            isPaid,
            is5k,
            isPro,
            isExpired,
            expiresAtMs,
            daysRemaining,
            formattedExpiry,
            durationDays: MEMBERSHIP_DURATION_DAYS
        };
    }

    async function upgradeUserTier(tierName, packageId = '5k') {
        const user = getUser();
        const now = Date.now();
        const durationMs = MEMBERSHIP_DURATION_DAYS * 24 * 60 * 60 * 1000; // 40 Hari Penuh

        // Jika sudah aktif & masih ada sisa masa aktif, perpanjang +40 hari dari tanggal berakhir sebelumnya
        let baseStartMs = now;
        if (user.membershipExpiresAt) {
            const prevExp = new Date(user.membershipExpiresAt).getTime();
            if (!isNaN(prevExp) && prevExp > now) {
                baseStartMs = prevExp;
            }
        }
        const startedIso = user.membershipStartedAt && baseStartMs > now
            ? user.membershipStartedAt
            : new Date(now).toISOString();
        const expiresIso = new Date(baseStartMs + durationMs).toISOString();

        user.tier = tierName;
        user.role = 'siswa';
        user.status = 'registered';
        user.packageId = packageId;
        user.packageName = tierName;
        user.membershipStartedAt = startedIso;
        user.membershipExpiresAt = expiresIso;
        user.membershipDurationDays = MEMBERSHIP_DURATION_DAYS;
        user.membershipStatus = 'active';
        saveUser(user, true);

        // Update di session legacy juga
        try {
            const legacy = JSON.parse(localStorage.getItem('cendekia_user') || '{}');
            legacy.tier = tierName;
            legacy.role = 'siswa';
            legacy.status = 'registered';
            legacy.packageId = packageId;
            legacy.packageName = tierName;
            legacy.membershipStartedAt = startedIso;
            legacy.membershipExpiresAt = expiresIso;
            legacy.membershipDurationDays = MEMBERSHIP_DURATION_DAYS;
            legacy.membershipStatus = 'active';
            localStorage.setItem('cendekia_user', JSON.stringify(legacy));
            localStorage.setItem('user_status', 'registered');
            localStorage.setItem('user_package', packageId);
        } catch (e) {}

        // Sync ke Firestore users/{uid} dengan merge: true agar selalu tersimpan utuh
        try {
            const fb = await getFirebaseBridge();
            if (fb && fb.auth && fb.auth.currentUser) {
                await fb.setDoc(fb.doc(fb.db, "users", fb.auth.currentUser.uid), {
                    tier: tierName,
                    role: 'siswa',
                    status: 'registered',
                    packageId: packageId,
                    packageName: tierName,
                    membershipStartedAt: startedIso,
                    membershipExpiresAt: expiresIso,
                    membershipDurationDays: MEMBERSHIP_DURATION_DAYS,
                    membershipStatus: 'active',
                    updatedAt: new Date().toISOString()
                }, { merge: true });
            }
        } catch (err) {
            console.warn('[Cendekia Central] Update tier Firestore warning:', err);
        }

        updateDOMStats();
        return user;
    }

    // Downgrade manual ke Member Free (masa aktif & kuota Member 5K hangus permanen)
    async function downgradeToFree() {
        const user = getUser();
        const prevPkg = user.packageId || '5k';
        const nowIso = new Date().toISOString();

        const patch = {
            tier: 'Member Free',
            packageId: 'free',
            packageName: 'Member Free',
            membershipStartedAt: null,
            membershipExpiresAt: null,
            membershipDurationDays: 0,
            membershipStatus: 'downgraded',
            downgradedFrom: prevPkg,
            downgradedAt: nowIso,
            curationQuota: 0,
            updatedAt: nowIso
        };

        Object.assign(user, patch);
        saveUser(user, true);

        try {
            const legacy = JSON.parse(localStorage.getItem('cendekia_user') || '{}');
            Object.assign(legacy, patch);
            localStorage.setItem('cendekia_user', JSON.stringify(legacy));
            localStorage.setItem('user_package', 'free');
        } catch (e) {}

        try {
            const fb = await getFirebaseBridge();
            if (fb && fb.auth && fb.auth.currentUser) {
                await fb.setDoc(fb.doc(fb.db, "users", fb.auth.currentUser.uid), patch, { merge: true });
            }
        } catch (err) {
            console.warn('[Cendekia Central] Downgrade Firestore warning:', err);
        }

        logActivity('Downgrade ke Member Free (Kuota paket sebelumnya hangus)', 'arrow-down-circle', 'info');
        return user;
    }

    // 8. TELAAH KURASI SISTEM CENDEKIA (SISTEM CERDAS BERKARYA TANPA KATA TERLARANG)
    function analyzeWritingSystem(text, category = 'cerpen') {
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        const characters = text.length;
        const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0).length;
        const avgSentenceLength = sentences > 0 ? Math.round(words / sentences) : 0;

        // Algoritma Evaluasi Struktur Tulisan
        let clarityScore = 80;
        let flowScore = 85;
        let creativityScore = 88;
        const suggestions = [];

        if (words < 50) {
            suggestions.push('Kembangkan detail suasana dan indra pembaca (aroma, bunyi, dan pencahayaan) untuk memperkuat imersi naskah.');
            clarityScore -= 10;
        } else if (words >= 300) {
            clarityScore = Math.min(95, clarityScore + 10);
            suggestions.push('Variasi panjang kalimat sudah sangat menarik. Pertahankan ritme antara kalimat pendek bertenaga dan kalimat deskriptif.');
        }

        if (avgSentenceLength > 22) {
            suggestions.push('Beberapa kalimat cukup panjang. Pertimbangkan memecah menjadi dua kalimat agar pesan tersampaikan lebih renyah.');
            flowScore -= 8;
        } else {
            suggestions.push('Aliran dan ritme kalimat terbaca mengalir dengan tempo yang nyaman.');
        }

        suggestions.push('Pemilihan diksi memiliki nuansa puitis yang baik. Sisipkan analogi metaforis untuk mempertegas konflik utama.');

        return {
            words,
            characters,
            sentences,
            avgSentenceLength,
            scores: {
                clarity: clarityScore,
                flow: flowScore,
                creativity: creativityScore,
                overall: Math.round((clarityScore + flowScore + creativityScore) / 3)
            },
            recommendations: suggestions,
            quotaRemaining: 5,
            analyzedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        };
    }

    // 8. ROUTE RESOLVER KELAS & DASHBOARD
    function getClassDashboardUrl() {
        const user = getUser();
        const sem = parseInt(user.semester) || 1;
        return sem >= 3 ? '/dashboard/inkubasi.html' : '/dashboard/index.html';
    }

    // 9. NAVBAR RENDERER (UNIFORM STICKY BOTTOM NAV - OTOMATIS SESUAI PORTAL FREE / 5K)
    function renderBottomNav(activePage = 'beranda') {
        const navHtml = `
            <nav class="bottom-nav">
                <a href="${PORTAL_PREFIX}/index.html" class="nav-item ${activePage === 'beranda' ? 'active' : ''}">
                    <i data-lucide="home"></i>
                    <span>Beranda</span>
                </a>
                <a href="${PORTAL_PREFIX}/belajar.html" class="nav-item ${activePage === 'belajar' ? 'active' : ''}">
                    <i data-lucide="book-open-check"></i>
                    <span>Belajar</span>
                </a>
                <a href="${PORTAL_PREFIX}/bermain.html" class="nav-item ${activePage === 'bermain' ? 'active' : ''}">
                    <i data-lucide="gamepad-2"></i>
                    <span>Bermain</span>
                </a>
                <a href="${PORTAL_PREFIX}/berkarya.html" class="nav-item ${activePage === 'berkarya' ? 'active' : ''}">
                    <i data-lucide="pen-tool"></i>
                    <span>Berkarya</span>
                </a>
                <a href="${PORTAL_PREFIX}/dashboard-kelas.html" class="nav-item ${activePage === 'kelas' ? 'active' : ''}">
                    <i data-lucide="school"></i>
                    <span>Kelas</span>
                </a>
                <a href="${PORTAL_PREFIX}/profil.html" class="nav-item ${activePage === 'profil' ? 'active' : ''}">
                    <i data-lucide="user-round"></i>
                    <span>Profil</span>
                </a>
            </nav>
        `;

        const existingNav = document.querySelector('.bottom-nav');
        if (existingNav) {
            existingNav.outerHTML = navHtml;
        } else {
            const wrapper = document.querySelector('.mobile-app-wrapper') || document.body;
            wrapper.insertAdjacentHTML('beforeend', navHtml);
        }
        if (window.lucide) lucide.createIcons();
    }

    // 9B. ASISTEN AI AKSABOT / MENTOR AI (TERPUSAT DI /api/central)
    async function askAksaBotAI(message, history = []) {
        const user = getUser();
        // 1. Prioritas utama: Action 'aksabot' di /api/central
        try {
            const res = await fetch('/api/central', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'aksabot',
                    message,
                    userName: user.name || 'Siswa Cendekia',
                    history: Array.isArray(history) ? history.slice(-8) : []
                })
            });
            const data = await res.json().catch(() => null);
            if (data && data.reply && !data.error) {
                return { success: true, reply: data.reply, source: 'aksabot', model: data.model || 'AksaBot' };
            }
        } catch (err) {
            console.warn('[AksaBot] fallback ke mentor-consultation:', err);
        }

        // 2. Fallback: Endpoint Mentor AI Literasi (/api/central)
        try {
            const res = await fetch('/api/central', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'mentor-consultation',
                    payload: {
                        message,
                        history: Array.isArray(history) ? history.slice(-8) : [],
                        topic: 'literasi',
                        userName: user.name || 'Siswa Cendekia'
                    }
                })
            });
            const data = await res.json().catch(() => null);
            if (data && data.reply) {
                return { success: true, reply: data.reply, source: 'mentor-ai' };
            }
        } catch (err2) {
            console.error('[Mentor AI Error]', err2);
        }

        return {
            success: false,
            reply: 'Mohon maaf, koneksi ke server AksaBot sedang sibuk. Silakan coba kirim pertanyaanmu kembali dalam beberapa detik ya! 🙏'
        };
    }

    const askMentorAI = askAksaBotAI;

    // 10. UPDATE DOM STATS BINDINGS (TERMASUK VISUAL API STREAK BERTINGKAT)
    function updateDOMStats() {
        const user = getUser();
        
        // Name & Greeting
        const nameEls = document.querySelectorAll('[data-bind="userName"]');
        nameEls.forEach(el => el.textContent = user.name || 'Siswa Cendekia');

        // Level & Title
        const levelEls = document.querySelectorAll('[data-bind="userLevel"]');
        levelEls.forEach(el => el.textContent = user.level);

        const levelTitleEls = document.querySelectorAll('[data-bind="userLevelTitle"]');
        levelTitleEls.forEach(el => el.textContent = user.levelTitle);

        // XP & Max XP
        const xpEls = document.querySelectorAll('[data-bind="userXp"]');
        xpEls.forEach(el => el.textContent = user.xp);

        const currentLvlConfig = LEVELS.find(l => l.level === user.level) || LEVELS[0];
        
        const maxXpEls = document.querySelectorAll('[data-bind="userMaxXp"]');
        maxXpEls.forEach(el => el.textContent = currentLvlConfig.maxXp);

        // Progress bar percentage
        const progressEls = document.querySelectorAll('[data-bind="xpProgressPercent"]');
        const xpInCurrentLevel = user.xp - currentLvlConfig.minXp;
        const totalXpInLevel = currentLvlConfig.maxXp - currentLvlConfig.minXp;
        const percent = Math.min(100, Math.max(0, Math.round((xpInCurrentLevel / totalXpInLevel) * 100)));
        progressEls.forEach(el => {
            el.style.width = percent + '%';
        });

        // Streak + Dinamika Tingkatan Api
        const streakEls = document.querySelectorAll('[data-bind="userStreak"]');
        streakEls.forEach(el => el.textContent = user.streak || 1);

        const flameInfo = getStreakFlameInfo(user.streak || 1, user.streakStatus || 'active');
        const streakPills = document.querySelectorAll('.hero-streak-pill');
        streakPills.forEach(pill => {
            pill.style.background = flameInfo.bgStyle;
            pill.style.borderColor = flameInfo.borderStyle;
            pill.style.boxShadow = flameInfo.glowStyle;
            pill.style.color = flameInfo.textColor;
            pill.style.cursor = 'pointer';
            pill.title = `${flameInfo.tierName} (${user.streak || 1} Hari) — Ketuk untuk melihat detail tingkatan api`;

            const flameIcon = pill.querySelector('svg, [data-lucide="flame"]');
            if (flameIcon) flameIcon.style.color = flameInfo.flameColor;

            if (!pill.dataset.streakModalBound) {
                pill.dataset.streakModalBound = '1';
                pill.addEventListener('click', () => showStreakInfoModal());
            }
        });

        // Photo / Avatar
        const photoEls = document.querySelectorAll('[data-bind="userPhoto"]');
        photoEls.forEach(img => {
            const avatarUrl = user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name || 'Siswa')}&background=003366&color=fff&size=200`;
            img.src = avatarUrl;
            img.style.display = 'block';
            img.onerror = function() {
                this.onerror = null;
                this.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name || 'Siswa')}&background=003366&color=fff&size=200`;
            };
            if (img.parentElement) {
                const icon = img.parentElement.querySelector('.default-avatar-icon');
                if (icon) icon.style.display = 'none';
            }
        });
    }

    // Sinkronisasi Sesi Firebase, Cloud Memory (Ingatan), Auto-Expiry 40 Hari, & Kunci Portal Member 5K
    async function syncWithFirebaseUser() {
        try {
            const fb = await getFirebaseBridge();
            if (!fb || !fb.auth) return;

            const authModule = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js");
            authModule.onAuthStateChanged(fb.auth, async (authUser) => {
                if (authUser) {
                    if (isAdminAccountEmail(authUser.email)) {
                        redirectAdminToAdminPortal(authUser, null);
                        return;
                    }
                    let updated = false;
                    let currentUser = getUser();
                    const prevUid = currentUser.uid;
                    const isDifferentAccount = prevUid && !prevUid.startsWith('guest_') && prevUid !== authUser.uid;

                    if (isDifferentAccount) {
                        // Reset memori lokal dari akun berbeda agar tidak tercampur
                        currentUser = { ...defaultUser, uid: authUser.uid, email: authUser.email || '' };
                        try {
                            localStorage.removeItem(STORAGE_KEY_HISTORY);
                            localStorage.removeItem(STORAGE_KEY_WORKS);
                            localStorage.removeItem(STORAGE_KEY_IDEAS);
                        } catch (e) {}
                        updated = true;
                    } else if (currentUser.uid !== authUser.uid) {
                        currentUser.uid = authUser.uid;
                        updated = true;
                    }

                    if (authUser.email && currentUser.email !== authUser.email) {
                        currentUser.email = authUser.email;
                        updated = true;
                    }
                    if (authUser.photoURL && (!currentUser.photoURL || currentUser.photoURL !== authUser.photoURL)) {
                        currentUser.photoURL = authUser.photoURL;
                        updated = true;
                    }
                    if (authUser.displayName && (!currentUser.name || currentUser.name === 'Siswa Cendekia')) {
                        currentUser.name = authUser.displayName;
                        updated = true;
                    }

                    // 1. Baca dokumen utama users/{uid}
                    try {
                        const snap = await fb.getDoc(fb.doc(fb.db, "users", authUser.uid));
                        if (snap.exists()) {
                            const d = snap.data();
                            if (String(d.role || '').toLowerCase() === 'admin' || isAdminAccountEmail(d.email || authUser.email)) {
                                redirectAdminToAdminPortal(authUser, d);
                                return;
                            }
                            if (String(d.role || '').toLowerCase() === 'pengajar') {
                                window.location.replace('/pengajar/index.html');
                                return;
                            }
                            const newPhoto = d.photoURL || d.photo || d.foto || d.profilePic || d.avatar;
                            if (newPhoto && (!currentUser.photoURL || currentUser.photoURL !== newPhoto)) {
                                currentUser.photoURL = newPhoto;
                                currentUser.photo = newPhoto;
                                updated = true;
                            }
                            if (d.name && (!currentUser.name || currentUser.name === 'Siswa Cendekia' || currentUser.name !== d.name)) {
                                currentUser.name = d.name;
                                updated = true;
                            }
                            if (d.noHp && !currentUser.noHp) { currentUser.noHp = d.noHp; updated = true; }
                            if (d.alamat && !currentUser.alamat) { currentUser.alamat = d.alamat; updated = true; }
                            if (d.tanggalLahir && !currentUser.tanggalLahir) { currentUser.tanggalLahir = d.tanggalLahir; updated = true; }
                            if (d.bioSingkat && !currentUser.bioSingkat) { currentUser.bioSingkat = d.bioSingkat; updated = true; }
                            if (d.ips !== undefined) { currentUser.ips = d.ips; updated = true; }
                            if (d.semester) { currentUser.semester = parseInt(d.semester) || currentUser.semester; updated = true; }
                            if (d.level !== undefined && d.level !== null) {
                                const cloudLvl = parseInt(d.level);
                                if (!isNaN(cloudLvl) && cloudLvl > 0) {
                                    currentUser.level = Math.max(currentUser.level || 1, cloudLvl);
                                    currentUser.levelTitle = d.levelTitle || formatLevelSemesterTitle(currentUser.level, currentUser.semester);
                                    if (currentUser.level > 1 && currentUser.level <= LEVELS.length) {
                                        const minXp = LEVELS[currentUser.level - 1].minXp;
                                        if ((currentUser.xp || 0) < minXp) currentUser.xp = minXp;
                                    }
                                    updated = true;
                                }
                            }

                            // Sinkronkan XP & Statistik dari Cloud (Ingatan lintas perangkat & sesi)
                            if (typeof d.xp === 'number' && (isDifferentAccount || d.xp > (currentUser.xp || 0))) {
                                currentUser.xp = d.xp;
                                updated = true;
                            }
                            if (Array.isArray(d.badges) && d.badges.length > (currentUser.badges?.length || 0)) {
                                currentUser.badges = Array.from(new Set([...(currentUser.badges || []), ...d.badges]));
                                updated = true;
                            }
                            if (d.stats && typeof d.stats === 'object') {
                                currentUser.stats = {
                                    quizCompleted: Math.max(currentUser.stats?.quizCompleted || 0, d.stats.quizCompleted || 0),
                                    gamesCompleted: Math.max(currentUser.stats?.gamesCompleted || 0, d.stats.gamesCompleted || 0),
                                    materialsLearned: Math.max(currentUser.stats?.materialsLearned || 0, d.stats.materialsLearned || 0),
                                    worksCreated: Math.max(currentUser.stats?.worksCreated || 0, d.stats.worksCreated || 0),
                                    ideasArchived: Math.max(currentUser.stats?.ideasArchived || 0, d.stats.ideasArchived || 0)
                                };
                                updated = true;
                            }

                            // Sinkronkan Streak & Riwayat Kunjungan dari Cloud
                            const cloudLastVisit = d.lastVisitDate || d.lastActiveDate;
                            if (cloudLastVisit) {
                                const cloudVisitList = Array.isArray(d.visitDates) ? d.visitDates : [];
                                currentUser.visitDates = Array.from(new Set([...(currentUser.visitDates || []), ...cloudVisitList])).sort().slice(-60);
                                // Ambil streak & lastVisitDate cloud lalu evaluasi terhadap hari ini
                                if (typeof d.streak === 'number' && (isDifferentAccount || !currentUser.lastVisitDate || cloudLastVisit >= currentUser.lastVisitDate)) {
                                    currentUser.streak = d.streak;
                                    currentUser.lastVisitDate = cloudLastVisit;
                                    currentUser.lastActiveDate = cloudLastVisit;
                                    currentUser.streakStatus = d.streakStatus || 'active';
                                    updated = true;
                                }
                            }

                            // Sinkronkan Membership (Tier, PackageId, Masa Aktif 40 Hari) dari Firestore (Authoritative)
                            const cloudPkg = String(d.packageId || '').toLowerCase();
                            const cloudTier = String(d.tier || '').toLowerCase();
                            const isCloud5k = cloudPkg === '5k' || cloudPkg === 'mem-5k' || cloudTier.includes('5k');
                            const isCloudPro = cloudPkg === '10k' || cloudPkg === '15k' || cloudPkg === '20k' || cloudPkg === 'pro' || cloudPkg === 'mem-pro'
                                || cloudTier.includes('10k') || cloudTier.includes('15k') || cloudTier.includes('pro');

                            if (isCloud5k || isCloudPro) {
                                let expIso = d.membershipExpiresAt || null;
                                let startIso = d.membershipStartedAt || null;

                                if (!expIso) {
                                    // Akun Member 5K/Pro lama yang belum punya expiry -> tetapkan 40 hari dari sekarang
                                    startIso = new Date().toISOString();
                                    expIso = new Date(Date.now() + (MEMBERSHIP_DURATION_DAYS * 86400000)).toISOString();
                                    fb.setDoc(fb.doc(fb.db, "users", authUser.uid), {
                                        membershipStartedAt: startIso,
                                        membershipExpiresAt: expIso,
                                        membershipDurationDays: MEMBERSHIP_DURATION_DAYS,
                                        membershipStatus: 'active'
                                    }, { merge: true }).catch(() => {});
                                }

                                const expMs = new Date(expIso).getTime();
                                if (!isNaN(expMs) && Date.now() > expMs) {
                                    // MASA AKTIF 40 HARI SUDAH HABIS -> AUTO-DOWNGRADE KE MEMBER FREE
                                    const expPatch = {
                                        tier: 'Member Free',
                                        packageId: 'free',
                                        packageName: 'Member Free',
                                        membershipExpiresAt: null,
                                        membershipStatus: 'expired',
                                        lastAutoDowngradeAt: new Date().toISOString()
                                    };
                                    Object.assign(currentUser, expPatch);
                                    updated = true;
                                    await fb.setDoc(fb.doc(fb.db, "users", authUser.uid), expPatch, { merge: true }).catch(() => {});

                                    if (IS_MEM_5K) {
                                        saveUser(currentUser, true);
                                        alert('Masa aktif Member 5K Anda (40 hari) telah berakhir. Akun Anda otomatis beralih ke Member Free. Anda dapat memperpanjang kapan saja di menu Profil.');
                                        window.location.replace('/mem-free/index.html');
                                        return;
                                    }
                                } else {
                                    currentUser.tier = isCloud5k ? 'Member 5K' : (d.tier || d.packageName || 'Member Pro');
                                    currentUser.packageId = isCloud5k ? '5k' : (d.packageId || '15k');
                                    currentUser.packageName = d.packageName || currentUser.tier;
                                    currentUser.membershipStartedAt = startIso;
                                    currentUser.membershipExpiresAt = expIso;
                                    currentUser.membershipStatus = 'active';
                                    updated = true;

                                    // PORTAL LOCK GUARD: Member 5K aktif terkunci di /mem-5k/ (tidak boleh nyasar ke /mem-free/)
                                    const pathNow = window.location.pathname || '';
                                    if (isCloud5k && pathNow.startsWith('/mem-free') && !pathNow.includes('langganan')) {
                                        saveUser(currentUser, true);
                                        window.location.replace('/mem-5k/index.html');
                                        return;
                                    }
                                }
                            } else {
                                // Akun Member Free (atau sudah di-downgrade)
                                currentUser.tier = 'Member Free';
                                currentUser.packageId = 'free';
                                currentUser.packageName = 'Member Free';
                                currentUser.membershipExpiresAt = null;
                                currentUser.membershipStartedAt = null;
                                updated = true;

                                // PORTAL LOCK GUARD: Member Free tidak boleh masuk portal /mem-5k/
                                if (IS_MEM_5K) {
                                    saveUser(currentUser, true);
                                    window.location.replace('/mem-free/index.html');
                                    return;
                                }
                            }
                        }
                    } catch (e) {
                        console.warn('[Cendekia Central] Sync firestore doc warn:', e);
                    }

                    // 2. Pulihkan Cloud Memory (history, works, ideas, tantangan & hasil game hari ini)
                    try {
                        const memSnap = await fb.getDoc(fb.doc(fb.db, "mem_user_memory", authUser.uid));
                        if (memSnap.exists()) {
                            const m = memSnap.data();
                            const todayKey = getTodayDateKeyWIB();

                            if (Array.isArray(m.history) && m.history.length > 0) {
                                const localHist = getHistory();
                                const mapH = new Map();
                                [...m.history, ...localHist].forEach(h => { if (h && h.id) mapH.set(h.id, h); });
                                const mergedH = Array.from(mapH.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, 40);
                                localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(mergedH));
                            }
                            if (Array.isArray(m.works) && m.works.length > 0) {
                                const localWorks = getWorks();
                                const mapW = new Map();
                                [...m.works, ...localWorks].forEach(w => { if (w && w.id) mapW.set(w.id, w); });
                                localStorage.setItem(STORAGE_KEY_WORKS, JSON.stringify(Array.from(mapW.values())));
                            }
                            if (Array.isArray(m.ideas) && m.ideas.length > 0) {
                                const localIdeas = getIdeas();
                                const mapI = new Map();
                                [...m.ideas, ...localIdeas].forEach(i => { if (i && i.id) mapI.set(i.id, i); });
                                localStorage.setItem(STORAGE_KEY_IDEAS, JSON.stringify(Array.from(mapI.values())));
                            }
                            if (m.bankServedMap && typeof m.bankServedMap === 'object') {
                                Object.keys(m.bankServedMap).forEach(compositeKey => {
                                    const arr = m.bankServedMap[compositeKey];
                                    if (!Array.isArray(arr) || arr.length === 0) return;
                                    const itemMode = compositeKey.endsWith('_tantangan') ? 'tantangan' : (compositeKey.endsWith('_acak') ? 'acak' : 'santai');
                                    const gKey = compositeKey.replace(/_(santai|tantangan|acak)$/, '');
                                    markQuestionsServed(gKey, arr, itemMode);
                                });
                            }
                            if (m.todayDateKey === todayKey) {
                                if (m.completedChallengesToday && typeof m.completedChallengesToday === 'object') {
                                    const curC = JSON.parse(localStorage.getItem('cendekia_completed_challenges_' + todayKey) || '{}');
                                    localStorage.setItem('cendekia_completed_challenges_' + todayKey, JSON.stringify({ ...m.completedChallengesToday, ...curC }));
                                }
                                if (m.readToday && !localStorage.getItem('cendekia_read_today_' + todayKey)) {
                                    localStorage.setItem('cendekia_read_today_' + todayKey, JSON.stringify(m.readToday));
                                }
                                if (m.gameResultsToday && typeof m.gameResultsToday === 'object') {
                                    Object.keys(m.gameResultsToday).forEach(compositeKey => {
                                        const item = m.gameResultsToday[compositeKey];
                                        if (!item) return;
                                        const itemMode = item.mode || (compositeKey.includes('_tantangan') ? 'tantangan' : (compositeKey.includes('_acak') ? 'acak' : 'santai'));
                                        const gameKey = item.gameKey || compositeKey.replace(/_(santai|tantangan|acak)$/, '');
                                        const rKey = getResultStorageKey(gameKey, itemMode);
                                        if (!localStorage.getItem(rKey)) {
                                            localStorage.setItem(rKey, JSON.stringify(item));
                                        }
                                    });
                                }
                            }
                        }
                    } catch (memErr) {
                        console.warn('[Cendekia Central] Restore cloud memory warn:', memErr);
                    }

                    // Evaluasi ulang streak berbasis cloud data terbaru
                    checkStreak(currentUser);
                    saveUser(currentUser, true);
                    updateDOMStats();
                    scheduleCloudMemorySync();

                    if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('cendekia:synced', { detail: currentUser }));
                    }
                }
            });
        } catch (err) {
            console.warn('[Cendekia Central] Auth listener warn:', err);
        }
    }

    // 11. FIREBASE BRIDGE, BAHAN AJAR, & GENERATOR SOAL 24 JAM
    let _fbCache = null;
    async function getFirebaseBridge() {
        if (_fbCache) return _fbCache;
        try {
            const fbConfig = await import('/js/firebase-config.js');
            const firestore = await import('https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js');
            _fbCache = {
                db: fbConfig.db,
                auth: fbConfig.auth,
                storage: fbConfig.storage,
                ...firestore
            };
            return _fbCache;
        } catch (err) {
            console.warn('[Cendekia Central] Gagal inisialisasi Firebase Bridge:', err);
            return null;
        }
    }

    // Helper format cerdas materi kurikulum: Mengubah Markdown / poin-poin menjadi elemen HTML modern yang rapi dan terstruktur
    function renderFormattedMaterial(rawContent) {
        if (!rawContent || typeof rawContent !== 'string') return '';

        const lines = rawContent.trim().split(/\r?\n/);
        let html = '<div class="mat-structured-wrapper">';
        let inList = false;
        let listType = ''; // 'bullet' or 'number'

        const closeListIfNeeded = () => {
            if (inList) {
                html += `</div>`; // tutup list container
                inList = false;
                listType = '';
            }
        };

        const formatInline = (text) => {
            if (!text) return '';
            return text
                // Bold: **text** atau __text__
                .replace(/\*\*(.*?)\*\*/g, '<strong class="mat-term-highlight">$1</strong>')
                .replace(/__(.*?)__/g, '<strong class="mat-term-highlight">$1</strong>')
                // Italic: *text* atau _text_
                .replace(/(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)/g, '<em class="mat-term-italic">$1</em>')
                .replace(/(?<!_)_(?!_)(.*?)(?<!_)_(?!_)/g, '<em class="mat-term-italic">$1</em>')
                // Inline code / keyword: `text`
                .replace(/`([^`]+)`/g, '<code class="mat-code-tag">$1</code>');
        };

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();

            if (!line) {
                closeListIfNeeded();
                continue;
            }

            // 1. Heading H3 / H2 / H4
            if (/^#{1,4}\s+/.test(line)) {
                closeListIfNeeded();
                const headingText = formatInline(line.replace(/^#{1,4}\s+/, ''));
                html += `
                    <div class="mat-section-header">
                        <div class="mat-section-icon"><i data-lucide="bookmark" style="width:14px; height:14px;"></i></div>
                        <h3 class="mat-heading-text">${headingText}</h3>
                    </div>
                `;
                continue;
            }

            // 2. Callout / Catatan Kritis (> atau Tips: atau Catatan:)
            if (/^>\s+/.test(line) || /^(Catatan|Tips|Penting|Perhatian)\s*:\s*/i.test(line)) {
                closeListIfNeeded();
                let cleanCallout = line.replace(/^>\s+/, '');
                html += `
                    <div class="mat-callout-card">
                        <div class="mat-callout-icon"><i data-lucide="sparkles" style="width:16px; height:16px;"></i></div>
                        <div class="mat-callout-body">${formatInline(cleanCallout)}</div>
                    </div>
                `;
                continue;
            }

            // 3. Bullet points (- atau * atau •)
            if (/^[-*•]\s+/.test(line)) {
                if (!inList || listType !== 'bullet') {
                    closeListIfNeeded();
                    inList = true;
                    listType = 'bullet';
                    html += `<div class="mat-list-container mat-bullet-group">`;
                }
                const bulletText = formatInline(line.replace(/^[-*•]\s+/, ''));
                html += `
                    <div class="mat-bullet-item">
                        <span class="mat-bullet-dot"><i data-lucide="check" style="width:11px; height:11px;"></i></span>
                        <div class="mat-point-text">${bulletText}</div>
                    </div>
                `;
                continue;
            }

            // 4. Numbered list (1. , 2. , dst)
            if (/^\d+\.\s+/.test(line)) {
                if (!inList || listType !== 'number') {
                    closeListIfNeeded();
                    inList = true;
                    listType = 'number';
                    html += `<div class="mat-list-container mat-number-group">`;
                }
                const numMatch = line.match(/^(\d+)\.\s+/);
                const num = numMatch ? numMatch[1] : '•';
                const numText = formatInline(line.replace(/^\d+\.\s+/, ''));
                html += `
                    <div class="mat-number-item">
                        <span class="mat-number-badge">${num}</span>
                        <div class="mat-point-text">${numText}</div>
                    </div>
                `;
                continue;
            }

            // 5. Paragraf biasa
            closeListIfNeeded();
            html += `<p class="mat-paragraph">${formatInline(line)}</p>`;
        }

        closeListIfNeeded();
        html += '</div>';

        // Trigger Lucide icon parsing if available
        setTimeout(() => {
            if (window.lucide && typeof window.lucide.createIcons === 'function') {
                window.lucide.createIcons();
            }
        }, 50);

        return html;
    }

    function normalizeCategoryKey(rawCat, docId = '') {
        const val = String(rawCat || docId || '').toLowerCase();
        if (val.includes('umum')) return 'pengetahuan-umum';
        if (val.includes('inti')) return 'pengetahuan-inti';
        if (val.includes('khusus')) return 'pengetahuan-khusus';
        if (val.includes('mendalam')) return 'pengetahuan-mendalam';
        return val || 'pengetahuan-umum';
    }

    // Cache memori & local storage agar bahan ajar termuat cepat seketika (milidetik)
    let _materialsMemCache = null;
    let _materialsCacheTime = 0;
    const MATERIALS_CACHE_TTL = 3 * 60 * 1000; // 3 menit cache lokal

    // Ambil seluruh bahan ajar yang sudah diunggah oleh admin (mendukung multi-materi per kategori)
    async function getAllMaterials(forceRefresh = false) {
        const now = Date.now();
        // 1. Cek memory cache (0ms)
        if (!forceRefresh && _materialsMemCache && (now - _materialsCacheTime < MATERIALS_CACHE_TTL)) {
            return _materialsMemCache;
        }

        // 2. Cek localStorage cache (0ms)
        if (!forceRefresh) {
            try {
                const stored = localStorage.getItem('cendekia_materials_cache_v2');
                if (stored) {
                    const parsed = JSON.parse(stored);
                    if (parsed && Array.isArray(parsed.list) && parsed.list.length > 0 && (now - (parsed.time || 0) < MATERIALS_CACHE_TTL)) {
                        _materialsMemCache = parsed.list;
                        _materialsCacheTime = parsed.time || now;
                        return parsed.list;
                    }
                }
            } catch (e) {}
        }

        try {
            const fb = await getFirebaseBridge();
            if (!fb) return _materialsMemCache || [];
            const q = await fb.getDocs(fb.collection(fb.db, "mem_free_materials"));
            const list = [];
            q.forEach(d => {
                const data = d.data();
                if (data && data.content && data.content.trim().length > 0) {
                    const normCat = normalizeCategoryKey(data.category, d.id);
                    list.push({
                        ...data,
                        id: d.id,
                        docId: d.id,
                        category: normCat
                    });
                }
            });
            // Urutkan deterministik berdasarkan createdAt / id agar index rolling stabil untuk semua siswa
            list.sort((a, b) => {
                const ta = new Date(a.createdAt || a.updatedAt || 0).getTime();
                const tb = new Date(b.createdAt || b.updatedAt || 0).getTime();
                if (ta !== tb) return ta - tb;
                return String(a.id).localeCompare(String(b.id));
            });

            _materialsMemCache = list;
            _materialsCacheTime = now;
            try {
                localStorage.setItem('cendekia_materials_cache_v2', JSON.stringify({ time: now, list }));
            } catch (e) {}

            return list;
        } catch (err) {
            console.error('[Cendekia Central] Gagal membaca daftar bahan ajar:', err);
            return _materialsMemCache || [];
        }
    }

    // Ambil seluruh daftar materi dalam satu kategori tertentu
    async function getMaterialsByCategory(categoryId) {
        const normTarget = normalizeCategoryKey(categoryId);
        const all = await getAllMaterials();
        return all.filter(m => m.category === normTarget);
    }

    // Ambil materi spesifik (jika ?id= diberikan) ATAU rolling otomatis harian per-siswa dari bank kategori
    async function getMaterialByCategory(categoryId, specificDocId = null) {
        try {
            const fb = await getFirebaseBridge();
            if (!fb) return null;

            // 1. Jika ada permintaan docId spesifik (misal klik dari Rekomendasi Modul)
            if (specificDocId) {
                try {
                    const directSnap = await fb.getDoc(fb.doc(fb.db, "mem_free_materials", specificDocId));
                    if (directSnap.exists()) {
                        const dt = directSnap.data();
                        if (dt && dt.content && dt.content.trim().length > 0) {
                            const normCat = normalizeCategoryKey(dt.category, directSnap.id);
                            const catAll = await getMaterialsByCategory(normCat);
                            const pos = catAll.findIndex(x => x.id === directSnap.id);
                            return {
                                ...dt,
                                id: directSnap.id,
                                docId: directSnap.id,
                                category: normCat,
                                _rollingMeta: {
                                    index: pos >= 0 ? pos + 1 : 1,
                                    total: Math.max(1, catAll.length),
                                    dateKey: getTodayDateKeyWIB(),
                                    isDirectPick: true
                                }
                            };
                        }
                    }
                } catch (e) {}
            }

            // 2. Ambil seluruh materi pada kategori tersebut untuk di-rolling harian per-siswa
            const catList = await getMaterialsByCategory(categoryId);
            if (!catList || catList.length === 0) {
                // Fallback cek dokumen legacy persis sesuai categoryId
                const legacySnap = await fb.getDoc(fb.doc(fb.db, "mem_free_materials", categoryId));
                if (legacySnap.exists()) {
                    return {
                        ...legacySnap.data(),
                        id: legacySnap.id,
                        docId: legacySnap.id,
                        category: normalizeCategoryKey(legacySnap.data().category, legacySnap.id),
                        _rollingMeta: { index: 1, total: 1, dateKey: getTodayDateKeyWIB() }
                    };
                }
                return null;
            }

            if (catList.length === 1) {
                return {
                    ...catList[0],
                    _rollingMeta: { index: 1, total: 1, dateKey: getTodayDateKeyWIB() }
                };
            }

            // 3. Rolling deterministik: berbeda antar-siswa & berganti otomatis setiap hari (00:00 WIB)
            const user = getUser();
            const userSeedStr = `${user.uid || user.email || 'guest'}_${normalizeCategoryKey(categoryId)}`;
            let userHash = 0;
            for (let i = 0; i < userSeedStr.length; i++) {
                userHash = ((userHash << 5) - userHash) + userSeedStr.charCodeAt(i);
                userHash |= 0;
            }
            const wibNow = getWIBDate();
            const daysSinceEpoch = Math.floor(Date.UTC(wibNow.getFullYear(), wibNow.getMonth(), wibNow.getDate()) / 86400000);
            const rollingIdx = (Math.abs(userHash) + daysSinceEpoch) % catList.length;

            return {
                ...catList[rollingIdx],
                _rollingMeta: {
                    index: rollingIdx + 1,
                    total: catList.length,
                    dateKey: getTodayDateKeyWIB(),
                    isRolling: true
                }
            };
        } catch (err) {
            console.error('[Cendekia Central] Gagal membaca materi:', err);
            return null;
        }
    }

    // Simpan / tambahkan bahan ajar materi baru ke Firestore (tanpa menimpa yang lama jika docId baru)
    async function saveMaterial(categoryId, materialData, existingDocId = null) {
        const fb = await getFirebaseBridge();
        if (!fb) throw new Error("Koneksi database tidak tersedia.");
        const normCat = normalizeCategoryKey(categoryId);
        const docId = existingDocId || `${normCat}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const docRef = fb.doc(fb.db, "mem_free_materials", docId);
        const nowIso = new Date().toISOString();
        await fb.setDoc(docRef, {
            id: docId,
            category: normCat,
            title: materialData.title || '',
            summary: materialData.summary || '',
            content: materialData.content || '',
            examples: materialData.examples || '',
            charCount: (materialData.content || '').length,
            createdAt: materialData.createdAt || nowIso,
            updatedAt: nowIso,
            updatedBy: fb.auth.currentUser?.email || 'admin'
        });
        return docId;
    }

    // Hapus materi spesifik dari Firestore berdasarkan docId
    async function deleteMaterial(docId) {
        const fb = await getFirebaseBridge();
        if (!fb) throw new Error("Koneksi database tidak tersedia.");
        await fb.deleteDoc(fb.doc(fb.db, "mem_free_materials", docId));
        return true;
    }

    // ========================================================
    // SIKLUS WAKTU INDONESIA BARAT (WIB) & RESET JAM 00:00 WIB
    // ========================================================
    function getWIBDate() {
        const now = new Date();
        const utcTime = now.getTime() + (now.getTimezoneOffset() * 60000);
        return new Date(utcTime + (7 * 3600000));
    }

    function getTodayDateKeyWIB() {
        const wib = getWIBDate();
        const yyyy = wib.getFullYear();
        const mm = String(wib.getMonth() + 1).padStart(2, '0');
        const dd = String(wib.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    function getNextMidnightWIBTimestamp() {
        const wib = getWIBDate();
        const nextMidnightWib = new Date(wib);
        nextMidnightWib.setDate(nextMidnightWib.getDate() + 1);
        nextMidnightWib.setHours(0, 0, 0, 0);

        const diffMs = nextMidnightWib.getTime() - wib.getTime();
        return Date.now() + diffMs;
    }

    function formatCountdownToMidnightWIB() {
        const wib = getWIBDate();
        const nextMidnightWib = new Date(wib);
        nextMidnightWib.setDate(nextMidnightWib.getDate() + 1);
        nextMidnightWib.setHours(0, 0, 0, 0);

        const diffMs = Math.max(0, nextMidnightWib.getTime() - wib.getTime());
        const hrs = Math.floor(diffMs / 3600000);
        const mins = Math.floor((diffMs % 3600000) / 60000);
        const secs = Math.floor((diffMs % 60000) / 1000);
        return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    
    // ========================================================
    // BANK SOAL TERPUSAT, ANTI-REPETISI 7 HARI & SELEKSI MODE
    // ========================================================
    const DEFAULT_BANK_KUIS_PINTAR = [
    {
        "id": "kp_s_1",
        "difficulty": "santai",
        "question": "Manakah penulisan kata baku yang tepat menurut Pedoman Umum Ejaan Bahasa Indonesia (EYD V)?",
        "options": [
            "Antri",
            "Antre",
            "Antree",
            "Ngangtri"
        ],
        "correctIndex": 1,
        "explanation": "Bentuk baku menurut KBBI dan EYD V adalah 'antre', bukan 'antri'. Kata turunannya adalah 'mengantre'."
    },
    {
        "id": "kp_s_2",
        "difficulty": "santai",
        "question": "Penulisan kata depan 'di' yang menunjukkan keterangan tempat yang benar adalah...",
        "options": [
            "di rumah",
            "dirumah",
            "di-rumah",
            "dirumahkan"
        ],
        "correctIndex": 0,
        "explanation": "Kata depan 'di' yang menyatakan arah atau lokasi tempat ditulis terpisah dari kata yang mengikutinya ('di rumah')."
    },
    {
        "id": "kp_s_3",
        "difficulty": "santai",
        "question": "Manakah kalimat berikut yang menggunakan huruf kapital secara tepat?",
        "options": [
            "Ibu membeli jeruk bali di pasar tradisional.",
            "Ibu membeli jeruk Bali di pasar tradisional.",
            "Ibu membeli Jeruk bali di pasar Tradisional.",
            "Ibu membeli Jeruk Bali Di Pasar Tradisional."
        ],
        "correctIndex": 0,
        "explanation": "Nama jenis tanaman atau buah tidak ditulis dengan huruf kapital meskipun menggunakan nama geografi ('jeruk bali', 'kunci inggris', 'pisang ambon')."
    },
    {
        "id": "kp_s_4",
        "difficulty": "santai",
        "question": "Bentuk kata serapan yang baku di bawah ini adalah...",
        "options": [
            "Praktek",
            "Praktik",
            "Praktekan",
            "Praktikan"
        ],
        "correctIndex": 1,
        "explanation": "Bentuk baku serapan dari bahasa Belanda 'praktijk' adalah 'praktik' (menggunakan fonem 'i'). Kata turunannya adalah 'praktikum'."
    },
    {
        "id": "kp_s_5",
        "difficulty": "santai",
        "question": "Unsur intrinsik karya sastra yang merupakan ide pokok atau gagasan sentral yang menjiwai seluruh cerita disebut...",
        "options": [
            "Amanat",
            "Latar",
            "Tema",
            "Sudut Pandang"
        ],
        "correctIndex": 2,
        "explanation": "Tema adalah gagasan pokok atau landasan konseptual utama yang melandasi jalannya suatu cerita sastra."
    },
    {
        "id": "kp_s_6",
        "difficulty": "santai",
        "question": "Manakah pasangan kata baku dan tidak baku berikut yang paling tepat?",
        "options": [
            "Izin (baku) - Ijin (tidak baku)",
            "Nasehat (baku) - Nasihat (tidak baku)",
            "Jaman (baku) - Zaman (tidak baku)",
            "Faham (baku) - Paham (tidak baku)"
        ],
        "correctIndex": 0,
        "explanation": "Bentuk baku adalah 'izin' dengan fonem 'z', sedangkan 'ijin' merupakan bentuk tidak baku."
    },
    {
        "id": "kp_s_7",
        "difficulty": "santai",
        "question": "Gaya bahasa yang membandingkan benda mati seolah-olah memiliki sifat dan perilaku seperti manusia disebut...",
        "options": [
            "Metafora",
            "Personifikasi",
            "Hiperbola",
            "Litotes"
        ],
        "correctIndex": 1,
        "explanation": "Personifikasi adalah majas yang memberikan sifat-sifat insani kepada benda mati atau gagasan abstrak (contoh: 'angin berbisik lembut')."
    },
    {
        "id": "kp_s_8",
        "difficulty": "santai",
        "question": "Penulisan gabungan kata yang sudah padu senyawa dan harus ditulis serangkai adalah...",
        "options": [
            "tanda tangan",
            "tanggung jawab",
            "olahraga",
            "terima kasih"
        ],
        "correctIndex": 2,
        "explanation": "'Olahraga' ditulis serangkai karena sudah dianggap senyawa padu, sedangkan 'tanda tangan', 'tanggung jawab', dan 'terima kasih' ditulis terpisah."
    },
    {
        "id": "kp_s_9",
        "difficulty": "santai",
        "question": "Manakah penggunaan tanda koma (,) yang benar dalam kalimat majemuk bertingkat?",
        "options": [
            "Karena hujan lebat, jalanan protokol menjadi macet parah.",
            "Jalanan protokol menjadi macet parah, karena hujan lebat.",
            "Karena hujan lebat jalanan protokol, menjadi macet parah.",
            "Jalanan protokol, menjadi macet parah karena hujan lebat."
        ],
        "correctIndex": 0,
        "explanation": "Jika anak kalimat mendahului induk kalimat, tanda koma wajib diletakkan di antara anak kalimat dan induk kalimat."
    },
    {
        "id": "kp_s_10",
        "difficulty": "santai",
        "question": "Pilihan kata yang tepat dan selaras dalam penggunaannya untuk mengungkapkan gagasan dalam karya tulis disebut...",
        "options": [
            "Sintaksis",
            "Diksi",
            "Morfologi",
            "Fonologi"
        ],
        "correctIndex": 1,
        "explanation": "Diksi adalah ketepatan pemilihan dan penggunaan kata oleh penulis untuk menyatakan gagasan dan memberikan efek estetis tertentu."
    },
    {
        "id": "kp_s_11",
        "difficulty": "santai",
        "question": "Bentuk kata ulang berikut yang bermakna 'saling' adalah...",
        "options": [
            "Rumah-rumah",
            "Tarik-menarik",
            "Kemerah-merahan",
            "Pohon-pohonan"
        ],
        "correctIndex": 1,
        "explanation": "'Tarik-menarik' adalah bentuk perulangan kata berimbuhan yang bermakna resiprokal atau saling melakukan pekerjaan."
    },
    {
        "id": "kp_s_12",
        "difficulty": "santai",
        "question": "Manakah penulisan gelar akademik yang sesuai dengan kaidah EYD V?",
        "options": [
            "Dr. Budi Santoso, S.Pd.",
            "Dr Budi Santoso S.Pd",
            "Dr. Budi Santoso, SPd",
            "Dr. Budi Santoso S.Pd."
        ],
        "correctIndex": 0,
        "explanation": "Gelar akademik di belakang nama dipisahkan tanda koma dan tiap singkatan kata diakhiri tanda titik ('S.Pd.')."
    },
    {
        "id": "kp_s_13",
        "difficulty": "santai",
        "question": "Kata penghubung antarparagraf yang tepat untuk menunjukkan hubungan pertentangan adalah...",
        "options": [
            "Selain itu",
            "Oleh karena itu",
            "Namun demikian",
            "Sebagai kesimpulan"
        ],
        "correctIndex": 2,
        "explanation": "'Namun demikian' atau 'Meskipun demikian' digunakan sebagai konjungsi antarkalimat/antarparagraf yang menyatakan pertentangan."
    },
    {
        "id": "kp_s_14",
        "difficulty": "santai",
        "question": "Pesan moral atau ajaran kebaikan yang ingin disampaikan pengarang kepada pembaca dalam karya fiksi disebut...",
        "options": [
            "Amanat",
            "Sudut pandang",
            "Konflik",
            "Klimaks"
        ],
        "correctIndex": 0,
        "explanation": "Amanat adalah pesan moral atau nilai keteladanan yang disampaikan pengarang melalui jalan cerita."
    },
    {
        "id": "kp_s_15",
        "difficulty": "santai",
        "question": "Penulisan partikel '-pun' yang tepat berikut ini adalah...",
        "options": [
            "Meskipun hari hujan, dia tetap datang.",
            "Meski pun hari hujan, dia tetap datang.",
            "Walau pun hari hujan, dia tetap datang.",
            "Kapan pun dia datang, saya selalu ada."
        ],
        "correctIndex": 0,
        "explanation": "Partikel 'pun' pada kata penghubung yang lazim ditulis serangkai seperti 'meskipun', 'walaupun', 'bagaimanapun', 'sungguhpun'."
    },
    {
        "id": "kp_t_1",
        "difficulty": "tantangan",
        "question": "Perhatikan kalimat: 'Meskipun pembangunan gedung perpustakaan itu terhambat, tetapi anggaran renovasi tetap dialokasikan secara penuh.' Kesalahan utama pada kalimat majemuk bertingkat di atas adalah...",
        "options": [
            "Penggunaan konjungsi ganda yang menyebabkan kalimat tidak memiliki induk kalimat mandiri.",
            "Penulisan kata 'perpustakaan' yang seharusnya diawali huruf kapital.",
            "Penggunaan tanda koma sebelum kata 'tetapi' yang seharusnya dihilangkan.",
            "Pemilihan kata 'dialokasikan' yang tidak sesuai dengan kaidah pembentukan kata kerja pasif."
        ],
        "correctIndex": 0,
        "explanation": "Konjungsi subordinatif konsesif 'meskipun' tidak boleh disandingkan dengan konjungsi koordinatif 'tetapi' dalam satu kalimat karena membuat kalimat kehilangan induk kalimat (kehilangan klausul bebas)."
    },
    {
        "id": "kp_t_2",
        "difficulty": "tantangan",
        "question": "Kalimat di bawah ini yang memenuhi prinsip keparalelan bentuk (kesejajaran gramatikal) dalam kalimat efektif adalah...",
        "options": [
            "Kegiatan literasi di sekolah meliputi membaca buku, pembuatan resensi naskah, dan berdiskusi kelompok.",
            "Kegiatan literasi di sekolah meliputi membaca buku, membuat resensi naskah, dan mendiskusikan gagasan kelompok.",
            "Kegiatan literasi di sekolah meliputi pembacaan buku, membuat resensi naskah, dan berdiskusi kelompok.",
            "Kegiatan literasi di sekolah meliputi dibacanya buku, pembuatan resensi naskah, dan mendiskusikan gagasan."
        ],
        "correctIndex": 1,
        "explanation": "Keparalelan mensyaratkan bentuk verba yang setara: 'membaca', 'membuat', dan 'mendiskusikan' (semuanya verba aktif transitif berprefiks me-)."
    },
    {
        "id": "kp_t_3",
        "difficulty": "tantangan",
        "question": "Manakah kalimat yang bebas dari unsur kemubaziran kata (pleonasme)?",
        "options": [
            "Semua para siswa berkumpul di aula utama sekolah.",
            "Peserta seminar diminta untuk maju ke depan panggung.",
            "Kita harus saling tolong-menolong dalam kebajikan.",
            "Para cendekiawan berkumpul di aula utama perpustakaan."
        ],
        "correctIndex": 3,
        "explanation": "Kalimat 'Para cendekiawan berkumpul...' hemat dan cermat. Opsi lain mengandung pleonasme: 'semua para', 'maju ke depan', dan 'saling tolong-menolong'."
    },
    {
        "id": "kp_t_4",
        "difficulty": "tantangan",
        "question": "Perhatikan kalimat: 'Karena sering terlambat mengumpulkan naskah antologi, redaktur majalah sastra itu menegurnya secara lisan.' Subjek pada anak kalimat di atas adalah...",
        "options": [
            "Redaktur majalah sastra",
            "Naskah antologi",
            "Bersifat implisit mengacu pada pihak yang ditegur (dia)",
            "Terlambat mengumpulkan"
        ],
        "correctIndex": 2,
        "explanation": "Anak kalimat 'Karena sering terlambat mengumpulkan naskah antologi' mengalami pelesapan subjek yang secara anaforis merujuk kepada pronomina persona orang ketiga yang menjadi objek teguran."
    },
    {
        "id": "kp_t_5",
        "difficulty": "tantangan",
        "question": "Majas yang memperlihatkan pertentangan nyata antara dua hal yang tampak mustahil atau bertolak belakang namun sesungguhnya mengandung kebenaran mendalam disebut...",
        "options": [
            "Oksimoron",
            "Paradoks",
            "Antitesis",
            "Sinekdoke"
        ],
        "correctIndex": 1,
        "explanation": "Paradoks adalah majas yang memuat pertentangan semu antara fakta yang tampak kontradiktif dengan kebenaran hakiki (contoh: 'Ia merasa kesepian di tengah hiruk-pikuk pesta kota metropolitan')."
    },
    {
        "id": "kp_t_6",
        "difficulty": "tantangan",
        "question": "Manakah penulisan kata berimbuhan gabungan (konfiks) pada kata dasar majemuk yang tepat?",
        "options": [
            "Menandatangani, pertanggungjawaban, mengkambinghitamkan",
            "Menanda tangani, pertanggung jawaban, mengkambing hitamkan",
            "Menandatangani, pertanggung jawaban, mengambinghitamkan",
            "Menandatangani, pertanggungjawaban, mengambinghitamkan"
        ],
        "correctIndex": 3,
        "explanation": "Jika gabungan kata mendapat awalan dan akhiran sekaligus (konfiks), penulisannya diserangkai: 'menandatangani', 'pertanggungjawaban', dan fonem /k/ pada 'kambing' luluh menjadi 'mengambinghitamkan'."
    },
    {
        "id": "kp_t_7",
        "difficulty": "tantangan",
        "question": "Penggunaan tanda titik koma (;) yang tepat menurut kaidah EYD V adalah...",
        "options": [
            "Ibu membeli apel; jeruk; dan anggur di pasar swalayan.",
            "Hari sudah malam; anak-anak masih asyik menyelesaikan cerpennya.",
            "Dia sangat rajin membaca buku; sehingga nilainya selalu memuaskan.",
            "Meskipun sudah larut malam; dia belum tidur."
        ],
        "correctIndex": 1,
        "explanation": "Tanda titik koma dapat dipakai sebagai pengganti kata penghubung untuk memisahkan kalimat setara di dalam kalimat majemuk."
    },
    {
        "id": "kp_t_8",
        "difficulty": "tantangan",
        "question": "Kalimat di bawah ini yang memiliki struktur sintaksis yang rancu (kontaminasi) adalah...",
        "options": [
            "Dalam buku ini membahas problematika pendidikan pedesaan.",
            "Buku ini membahas problematika pendidikan pedesaan.",
            "Di dalam buku ini dibahas problematika pendidikan pedesaan.",
            "Penulis membahas problematika pendidikan pedesaan di dalam buku ini."
        ],
        "correctIndex": 0,
        "explanation": "Kalimat 'Dalam buku ini membahas...' kehilangan subjek karena predikat transitif 'membahas' didahului frasa preposisional 'dalam buku ini'."
    },
    {
        "id": "kp_t_9",
        "difficulty": "tantangan",
        "question": "Penyerapan istilah asing yang mengadaptasi ejaan dan lafal Indonesia secara tepat terdapat pada kata...",
        "options": [
            "Standarisasi",
            "Kwalitas",
            "Fasilitir",
            "Standarisasi",
            "Standardisasi"
        ],
        "correctIndex": 4,
        "explanation": "Bentuk baku serapan dari 'standardization' adalah 'standardisasi' (bukan standarisasi), karena imbuhan -isasi diserap dari -ization pada kata dasar standard."
    },
    {
        "id": "kp_t_10",
        "difficulty": "tantangan",
        "question": "Perhatikan teks cerpen: 'Matanya menatap jendela yang basah oleh rinai gerimis. Dalam benaknya, ingatan tentang masa kecil di tepi Sungai Musi mendadak meluap.' Sudut pandang yang digunakan oleh pengarang adalah...",
        "options": [
            "Orang pertama pelaku utama",
            "Orang pertama pelaku sampingan",
            "Orang ketiga serbatahu (omniscien)",
            "Orang ketiga pengamat terbatas"
        ],
        "correctIndex": 2,
        "explanation": "Pengarang menggunakan kata ganti orang ketiga ('matanya', 'benaknya') dan mengetahui isi pikiran serta gejolak batin tokoh secara bebas (sudut pandang serbatahu)."
    },
    {
        "id": "kp_t_11",
        "difficulty": "tantangan",
        "question": "Penulisan bilangan dan lambang angka yang benar sesuai kaidah EYD V adalah...",
        "options": [
            "15 orang peserta seminar sastra berhasil mendapatkan piagam kehormatan.",
            "Sebanyak 15 orang peserta seminar sastra berhasil mendapatkan piagam kehormatan.",
            "Sebanyak lima belas peserta seminar sastra berhasil mendapatkan piagam kehormatan.",
            "Peserta seminar sastra yang hadir berjumlah 15 orang."
        ],
        "correctIndex": 1,
        "explanation": "Bilangan pada awal kalimat tidak boleh ditulis dengan lambang angka. Jika awal kalimat harus memuat angka besar, susunan kalimat diubah atau didahului kata keterangan (misal: 'Sebanyak 15 orang...')."
    },
    {
        "id": "kp_t_12",
        "difficulty": "tantangan",
        "question": "Manakah frasa berikut yang tergolong idiom (ungkapan kiasan)?",
        "options": [
            "Meja hijau",
            "Buku tebal",
            "Rumah megah",
            "Kertas putih"
        ],
        "correctIndex": 0,
        "explanation": "'Meja hijau' merupakan ungkapan idiomatis yang bermakna pengadilan, bukan meja yang dicat warna hijau secara harfiah."
    },
    {
        "id": "kp_t_13",
        "difficulty": "tantangan",
        "question": "Bentuk penulisan kata ulang gabungan dengan kata berimbuhan berikut yang paling tepat adalah...",
        "options": [
            "Surat-surat kabar",
            "Surat kabar-surat kabar",
            "Surat kabar-kabar",
            "Surat kabar-kabaran"
        ],
        "correctIndex": 0,
        "explanation": "Bentuk jamak dari kata majemuk diulang pada unsur pertamanya: 'surat-surat kabar', 'kereta-kereta api', 'meja-meja tulis'."
    },
    {
        "id": "kp_t_14",
        "difficulty": "tantangan",
        "question": "Perbedaan mendasar antara kalimat fakta dan kalimat opini dalam artikel adalah...",
        "options": [
            "Fakta bersifat subjektif dan memuat saran, opini bersifat objektif dan memuat data.",
            "Fakta memuat data terverifikasi dan kenyataan empiris, opini memuat pendapat, tafsiran, atau penilaian pribadi.",
            "Fakta selalu menggunakan kata kerja aktif, sedangkan opini selalu menggunakan kata kerja pasif.",
            "Fakta hanya terdapat di paragraf pembuka, sedangkan opini selalu di paragraf penutup."
        ],
        "correctIndex": 1,
        "explanation": "Fakta berlandaskan kenyataan objektif dan data yang dapat dibuktikan kebenarannya, sedangkan opini berisi sikap, pandangan, atau interpretasi subjektif penulis."
    },
    {
        "id": "kp_t_15",
        "difficulty": "tantangan",
        "question": "Ciri utama dari struktur teks argumentasi yang kokoh adalah...",
        "options": [
            "Mengutamakan keindahan rima dan bait puisi.",
            "Menyajikan tesis, argumen logis yang ditopang fakta/data valid, serta simpulan penegasan.",
            "Menyusun urutan dialog antar-tokoh fiktif dari awal sampai akhir.",
            "Menghadirkan kejutan di akhir cerita tanpa penjelasan logis."
        ],
        "correctIndex": 1,
        "explanation": "Teks argumentasi dibangun atas pernyataan sikap (tesis), rangkaian alasan logis berbasis pembuktian data faktual (argumen), dan penegasan kembali (kesimpulan)."
    }
];

    const DEFAULT_BANK_TEBAK_KATA = [
    {
        "id": "tk_s_1",
        "difficulty": "santai",
        "word": "LITERASI",
        "clue": "Kemampuan membaca, menulis, dan mengolah informasi secara kritis dalam kehidupan sehari-hari."
    },
    {
        "id": "tk_s_2",
        "difficulty": "santai",
        "word": "PUSTAKA",
        "clue": "Kitab atau buku tempat tersimpannya khazanah ilmu pengetahuan dan karya sastra."
    },
    {
        "id": "tk_s_3",
        "difficulty": "santai",
        "word": "AKSARA",
        "clue": "Sistem lambang atau grafem yang digunakan manusia untuk menuliskan bahasa dan ujaran."
    },
    {
        "id": "tk_s_4",
        "difficulty": "santai",
        "word": "NARASI",
        "clue": "Teks atau wacana yang menceritakan rangkaian peristiwa berdasarkan urutan waktu (kronologis)."
    },
    {
        "id": "tk_s_5",
        "difficulty": "santai",
        "word": "KALIMAT",
        "clue": "Satuan bahasa terkecil yang mengungkapkan pikiran utuh secara gramatikal dan intonasi."
    },
    {
        "id": "tk_s_6",
        "difficulty": "santai",
        "word": "METAFORA",
        "clue": "Majas kiasan perbandingan langsung tanpa kata pembanding (seperti, laksana, bagai)."
    },
    {
        "id": "tk_s_7",
        "difficulty": "santai",
        "word": "DIKSI",
        "clue": "Pilihan kata yang tepat dan selaras untuk mewakili gagasan atau nuansa emosi tertentu."
    },
    {
        "id": "tk_s_8",
        "difficulty": "santai",
        "word": "PUISI",
        "clue": "Bentuk karya sastra yang terikat oleh rima, matra, irama, bait, dan kepadatan makna."
    },
    {
        "id": "tk_s_9",
        "difficulty": "santai",
        "word": "CERPEN",
        "clue": "Cerita fiksi berbentuk prosa naratif pendek yang fokus pada satu peristiwa sentral tokoh."
    },
    {
        "id": "tk_s_10",
        "difficulty": "santai",
        "word": "SINONIM",
        "clue": "Bentuk bahasa yang maknanya mirip atau sama dengan bentuk bahasa yang lain."
    },
    {
        "id": "tk_s_11",
        "difficulty": "santai",
        "word": "ANTONIM",
        "clue": "Bentuk bahasa yang maknanya berlawanan atau berkebalikan dari bentuk bahasa lain."
    },
    {
        "id": "tk_s_12",
        "difficulty": "santai",
        "word": "PARAGRAF",
        "clue": "Bagian bab karangan yang memuat satu ide pokok dan beberapa kalimat pengembang."
    },
    {
        "id": "tk_s_13",
        "difficulty": "santai",
        "word": "RANGKUMAN",
        "clue": "Hasil menyarikan intisari atau pokok-pokok penting dari suatu wacana bacaan."
    },
    {
        "id": "tk_s_14",
        "difficulty": "santai",
        "word": "RINGKASAN",
        "clue": "Penyajian singkat karangan asli dengan mempertahankan urutan isi dan sudut pandang."
    },
    {
        "id": "tk_s_15",
        "difficulty": "santai",
        "word": "PROSA",
        "clue": "Karangan bebas yang tidak terikat oleh rima, bait, atau jumlah suku kata."
    },
    {
        "id": "tk_t_1",
        "difficulty": "tantangan",
        "word": "ARKAIS",
        "clue": "Kata atau ungkapan yang berhubungan dengan masa lampau dan tidak lazim digunakan lagi saat ini."
    },
    {
        "id": "tk_t_2",
        "difficulty": "tantangan",
        "word": "PARADOKS",
        "clue": "Pernyataan yang seolah-olah bertentangan dengan akal sehat namun mengandung kebenaran hakiki."
    },
    {
        "id": "tk_t_3",
        "difficulty": "tantangan",
        "word": "HIPERBOLA",
        "clue": "Gaya bahasa yang melebih-lebihkan suatu kenyataan hingga melampaui batas kewajaran."
    },
    {
        "id": "tk_t_4",
        "difficulty": "tantangan",
        "word": "EUFEMISME",
        "clue": "Penggunaan ungkapan yang lebih halus dan sopan untuk menggantikan kata yang dianggap kasar atau tabu."
    },
    {
        "id": "tk_t_5",
        "difficulty": "tantangan",
        "word": "ANALOGI",
        "clue": "Persamaan atau persesuaian antara dua benda atau hal yang berlainan untuk memperjelas konsep."
    },
    {
        "id": "tk_t_6",
        "difficulty": "tantangan",
        "word": "HOMONIM",
        "clue": "Kata yang sama lafal dan ejaannya, tetapi berbeda maknanya karena tidak seakar kata."
    },
    {
        "id": "tk_t_7",
        "difficulty": "tantangan",
        "word": "AMBIGUITAS",
        "clue": "Sifat atau keadaan yang bermakna ganda, kabur, atau menimbulkan lebih dari satu penafsiran."
    },
    {
        "id": "tk_t_8",
        "difficulty": "tantangan",
        "word": "PERSUASIF",
        "clue": "Sifat komunikasi yang bertujuan membujuk atau meyakinkan pembaca agar menyetujui pendapat penulis."
    },
    {
        "id": "tk_t_9",
        "difficulty": "tantangan",
        "word": "ELABORASI",
        "clue": "Penggarapan suatu gagasan secara tekun, mendalam, dan terperinci hingga tuntas."
    },
    {
        "id": "tk_t_10",
        "difficulty": "tantangan",
        "word": "REDUNDANSI",
        "clue": "Kelebihan pemakaian unsur bahasa yang tidak menambah kejelasan makna (kemubaziran)."
    },
    {
        "id": "tk_t_11",
        "difficulty": "tantangan",
        "word": "DEKONSTRUKSI",
        "clue": "Metode analisis sastra yang membongkar stabilitas makna teks untuk menguak kontradiksi tersembunyi."
    },
    {
        "id": "tk_t_12",
        "difficulty": "tantangan",
        "word": "EKSEGESIS",
        "clue": "Penjelasan kritis atau interpretasi mendalam terhadap teks sastra atau naskah kuno."
    },
    {
        "id": "tk_t_13",
        "difficulty": "tantangan",
        "word": "ONOMATOPE",
        "clue": "Penamaan benda atau perbuatan berdasarkan tiruan bunyi yang dihasilkannya (seperti desir, gemerisik)."
    },
    {
        "id": "tk_t_14",
        "difficulty": "tantangan",
        "word": "SOLILOKUI",
        "clue": "Monolog tokoh berbicara sendiri pada lakon sandiwara untuk mengungkapkan isi batin kepada penonton."
    },
    {
        "id": "tk_t_15",
        "difficulty": "tantangan",
        "word": "KATARSIS",
        "clue": "Pelepasan emosi, kelegaan batin, atau pemurnian jiwa yang dialami pembaca usai menyaksikan klimaks tragedi."
    }
];

    const DEFAULT_BANK_SUSUN_KATA = [
    {
        "id": "sk_s_1",
        "difficulty": "santai",
        "word": "BAHASA",
        "clue": "Sistem lambang bunyi arbitrer yang digunakan masyarakat untuk berinteraksi dan berkomunikasi."
    },
    {
        "id": "sk_s_2",
        "difficulty": "santai",
        "word": "SASTRA",
        "clue": "Karya tulisan yang memiliki nilai estetika, keindahan bahasa, dan kedalaman makna budi pekerti."
    },
    {
        "id": "sk_s_3",
        "difficulty": "santai",
        "word": "NOVEL",
        "clue": "Karangan prosa panjang yang mengandung rangkaian cerita kehidupan seseorang dengan orang di sekelilingnya."
    },
    {
        "id": "sk_s_4",
        "difficulty": "santai",
        "word": "TEMA",
        "clue": "Gagasan dasar atau ide sentral yang menopang keseluruhan cerita sastra."
    },
    {
        "id": "sk_s_5",
        "difficulty": "santai",
        "word": "ALUR",
        "clue": "Rangkaian jalinan peristiwa yang disusun berdasarkan hukum sebab-akibat (kausalitas)."
    },
    {
        "id": "sk_s_6",
        "difficulty": "santai",
        "word": "TOKOH",
        "clue": "Individu rekaan yang mengalami peristiwa atau berperilaku dalam berbagai babak cerita."
    },
    {
        "id": "sk_s_7",
        "difficulty": "santai",
        "word": "MAJAS",
        "clue": "Pemanfaatan kekayaan bahasa untuk memperoleh efek estetis dan memikat hati pembaca."
    },
    {
        "id": "sk_s_8",
        "difficulty": "santai",
        "word": "RIMBA",
        "clue": "Hutan lebat luas yang kerap menjadi latar petualangan kisah fiksi."
    },
    {
        "id": "sk_s_9",
        "difficulty": "santai",
        "word": "CITRA",
        "clue": "Gambaran angan indrawi yang dibangkitkan oleh rangkaian kata puitis dalam puisi."
    },
    {
        "id": "sk_s_10",
        "difficulty": "santai",
        "word": "RIMA",
        "clue": "Pengulangan bunyi yang berselang, baik di dalam larik maupun pada akhir larik sajak."
    },
    {
        "id": "sk_s_11",
        "difficulty": "santai",
        "word": "KALBU",
        "clue": "Pangkal perasaan batin atau hati nurani yang peka terhadap nilai estetis dan kebenaran."
    },
    {
        "id": "sk_s_12",
        "difficulty": "santai",
        "word": "KARYA",
        "clue": "Hasil ciptaan atau buah gagasan yang memiliki nilai estetika dan budi pekerti."
    },
    {
        "id": "sk_s_13",
        "difficulty": "santai",
        "word": "NASKAH",
        "clue": "Karangan atau draf tulisan yang disusun untuk diterbitkan atau dipentaskan di panggung."
    },
    {
        "id": "sk_s_14",
        "difficulty": "santai",
        "word": "DONGENG",
        "clue": "Cerita rakyat khayalan yang penuh keajaiban dan sarat akan pesan budi pekerti."
    },
    {
        "id": "sk_s_15",
        "difficulty": "santai",
        "word": "BABAK",
        "clue": "Bagian besar dalam lakon drama atau sandiwara yang menandai pergeseran peristiwa."
    },
    {
        "id": "sk_t_1",
        "difficulty": "tantangan",
        "word": "PROTAGONIS",
        "clue": "Tokoh utama dalam karya sastra yang menjadi pusat perhatian dan pembawa nilai positif."
    },
    {
        "id": "sk_t_2",
        "difficulty": "tantangan",
        "word": "INTRINSIK",
        "clue": "Unsur-unsur pembangun struktur karya sastra yang bersumber dari dalam naskah itu sendiri."
    },
    {
        "id": "sk_t_3",
        "difficulty": "tantangan",
        "word": "EKSTRINSIK",
        "clue": "Unsur di luar karya sastra seperti latar belakang pengarang dan nilai sosial budaya pengarang."
    },
    {
        "id": "sk_t_4",
        "difficulty": "tantangan",
        "word": "PANTUN",
        "clue": "Puisi lama Melayu yang tiap baitnya terdiri atas empat baris berima a-b-a-b (sampiran dan isi)."
    },
    {
        "id": "sk_t_5",
        "difficulty": "tantangan",
        "word": "SYAIR",
        "clue": "Puisi lama yang berasal dari tradisi Arab-Persia dengan pola rima akhir sama rata a-a-a-a."
    },
    {
        "id": "sk_t_6",
        "difficulty": "tantangan",
        "word": "SONETA",
        "clue": "Bentuk puisi empat belas baris yang terdiri atas dua quatrain dan dua terzina."
    },
    {
        "id": "sk_t_7",
        "difficulty": "tantangan",
        "word": "ALUSI",
        "clue": "Gaya bahasa kiasan yang menunjuk secara tidak langsung pada tokoh, peristiwa, atau mitos terkenal."
    },
    {
        "id": "sk_t_8",
        "difficulty": "tantangan",
        "word": "PLEONASME",
        "clue": "Pemakaian kata yang berlebih-lebihan yang sebenarnya tidak diperlukan dalam kalimat."
    },
    {
        "id": "sk_t_9",
        "difficulty": "tantangan",
        "word": "AFORISME",
        "clue": "Ungkapan ringkas padat yang menyatakan kebenaran umum atau prinsip moral kehidupan."
    },
    {
        "id": "sk_t_10",
        "difficulty": "tantangan",
        "word": "EKSPRESI",
        "clue": "Pengungkapan atau proses menyatakan perasaan, batin, dan gagasan melalui karya seni."
    },
    {
        "id": "sk_t_11",
        "difficulty": "tantangan",
        "word": "ANAKRONISME",
        "clue": "Ketidaksesuaian latar waktu, benda, atau peristiwa dengan era sejarah yang sedang dikisahkan."
    },
    {
        "id": "sk_t_12",
        "difficulty": "tantangan",
        "word": "POLISINDETON",
        "clue": "Gaya bahasa yang mempergunakan konjungsi secara berulang-ulang untuk memperlambat tempo narasi."
    },
    {
        "id": "sk_t_13",
        "difficulty": "tantangan",
        "word": "ALEGORI",
        "clue": "Cerita kiasan metaforis yang maknanya melambangkan ajaran moral atau kebenaran filosofis."
    },
    {
        "id": "sk_t_14",
        "difficulty": "tantangan",
        "word": "RETORIKA",
        "clue": "Keterampilan bertutur kata secara persuasif, logis, dan memikat daya pikat pendengar."
    },
    {
        "id": "sk_t_15",
        "difficulty": "tantangan",
        "word": "ASINDETON",
        "clue": "Gaya bahasa yang meniadakan kata penghubung antarunsur kalimat yang setara untuk mempercepat ritme."
    }
];

    const DEFAULT_BANK_TEKA_TEKI = [
    {
        "id": "tt_s_1",
        "difficulty": "santai",
        "prompt": "Aku memiliki lembaran putih tak bersuara, tetapi jika kau buka, aku berbicara tentang seribu cerita dan ilmu dunia. Siapakah aku?",
        "answer": "BUKU",
        "hint": "Benda berlembar-lembar kertas dijilid",
        "explanation": "Buku adalah kumpulan kertas berisi tulisan atau gambar yang menyimpan ilmu dan cerita."
    },
    {
        "id": "tt_s_2",
        "difficulty": "santai",
        "prompt": "Aku selalu berdiri di awal kalimat, memimpin rekan-rekanku dengan tubuh yang lebih tegak dan besar daripada huruf lainnya. Siapakah aku?",
        "answer": "KAPITAL",
        "hint": "Jenis huruf besar di awal kalimat",
        "explanation": "Huruf kapital digunakan sebagai huruf pertama pada awal kalimat menurut kaidah EYD V."
    },
    {
        "id": "tt_s_3",
        "difficulty": "santai",
        "prompt": "Bentukku bundar kecil tak kasat kata jika diucapkan, tetapi di akhir kalimat berita akulah yang menghentikan pembicaraan. Siapakah aku?",
        "answer": "TITIK",
        "hint": "Tanda baca pengakhir kalimat deklaratif",
        "explanation": "Tanda titik (.) dipakai pada akhir kalimat pernyataan atau deklaratif."
    },
    {
        "id": "tt_s_4",
        "difficulty": "santai",
        "prompt": "Aku hanya sebuah garis lengkung berkait ke bawah, tetapi berkatku pembaca dapat menarik napas sejenak sebelum kalimat selesai. Siapakah aku?",
        "answer": "KOMA",
        "hint": "Tanda jeda antarklausa",
        "explanation": "Tanda koma (,) berfungsi memberikan jeda pendek di antara unsur-unsur kalimat."
    },
    {
        "id": "tt_s_5",
        "difficulty": "santai",
        "prompt": "Aku diciptakan dari kata-kata yang singkat padat, penuh rima dan irama merdu yang menyentuh relung sanubari. Siapakah aku?",
        "answer": "SAJAK",
        "hint": "Persamaan bunyi atau sinonim puisi",
        "explanation": "Sajak adalah karya sastra berirama dan berima yang memadatkan curahan rasa."
    },
    {
        "id": "tt_s_6",
        "difficulty": "santai",
        "prompt": "Aku bertugas mengantar jalannya cerita, mulai dari orientasi, komplikasi, hingga resolusi akhir. Siapakah aku?",
        "answer": "ALUR",
        "hint": "Jalan rangkaian peristiwa cerita",
        "explanation": "Alur atau plot adalah rangkaian peristiwa yang membentuk suatu kesatuan cerita utuh."
    },
    {
        "id": "tt_s_7",
        "difficulty": "santai",
        "prompt": "Di dalam kamus aku bertahta sebagai tolok ukur kebenaran ejaan resmi bangsa. Kata apakah yang mengikutiku?",
        "answer": "BAKU",
        "hint": "Lawan dari kata tidak baku",
        "explanation": "Kata baku adalah ragam bahasa resmi yang sesuai dengan pedoman ejaan dan KBBI."
    },
    {
        "id": "tt_s_8",
        "difficulty": "santai",
        "prompt": "Aku adalah watak yang berdiri melawan tokoh utama, sering kali menebar konflik dan ketegangan naskah. Siapakah aku?",
        "answer": "ANTAGONIS",
        "hint": "Tokoh penentang tokoh utama",
        "explanation": "Antagonis adalah tokoh dalam karya sastra yang menjadi penentang protagonis."
    },
    {
        "id": "tt_s_9",
        "difficulty": "santai",
        "prompt": "Aku selalu mendahului nama tempat atau arah tujuan, tetapi jangan sambungkan tubuhku dengan kata setelahku. Siapakah aku?",
        "answer": "PREPOSISI",
        "hint": "Istilah tata bahasa untuk kata depan",
        "explanation": "Preposisi (seperti 'di', 'ke', 'dari') ditulis terpisah dari kata yang mengikutinya."
    },
    {
        "id": "tt_s_10",
        "difficulty": "santai",
        "prompt": "Aku terbit setiap hari atau pekanan, memuat berita terkini yang dicetak di atas lembaran kertas koran besar. Siapakah aku?",
        "answer": "KORAN",
        "hint": "Surat kabar harian",
        "explanation": "Koran atau surat kabar adalah media cetak berkala yang memuat warta berita."
    },
    {
        "id": "tt_s_11",
        "difficulty": "santai",
        "prompt": "Aku adalah tanda baca tegak lurus dengan titik di bawahnya, berseru memerintah atau meluapkan rasa kagum yang membara. Siapakah aku?",
        "answer": "SERU",
        "hint": "Tanda baca perintah atau kekaguman",
        "explanation": "Tanda seru (!) digunakan untuk mengakhiri kalimat seruan, perintah, atau luapan emosi."
    },
    {
        "id": "tt_s_12",
        "difficulty": "santai",
        "prompt": "Aku adalah buku tempat mengumpulkan coretan gagasan, bait puisi, dan sketsa cerita yang kau bawa ke mana pun kau melangkah. Siapakah aku?",
        "answer": "CATATAN",
        "hint": "Buku jurnal harian",
        "explanation": "Buku catatan adalah tempat menghimpun gagasan dan draf tulisan."
    },
    {
        "id": "tt_s_13",
        "difficulty": "santai",
        "prompt": "Bila dua kata bertemu membentuk arti baru yang berbeda dari asalnya, ilmu bahasa menyebutku sebagai kata...",
        "answer": "MAJEMUK",
        "hint": "Kata bentukan dari dua morfem bebas",
        "explanation": "Kata majemuk adalah gabungan dua kata dasar yang membentuk makna baru (contoh: rumah sakit, kacamata)."
    },
    {
        "id": "tt_s_14",
        "difficulty": "santai",
        "prompt": "Aku mengisahkan riwayat hidup seorang tokoh hebat yang ditulis oleh orang lain dari masa kecil hingga kesuksesannya. Siapakah aku?",
        "answer": "BIOGRAFI",
        "hint": "Riwayat hidup tokoh oleh orang lain",
        "explanation": "Biografi adalah karya tulis yang menceritakan riwayat hidup seseorang yang disusun oleh penulis lain."
    },
    {
        "id": "tt_s_15",
        "difficulty": "santai",
        "prompt": "Di dalam kalimat aku adalah pelaku yang melakukan tindakan atau berada dalam keadaan tertentu. Unsur apakah aku?",
        "answer": "SUBJEK",
        "hint": "Unsur inti kalimat selain predikat",
        "explanation": "Subjek adalah unsur pokok kalimat yang menjadi pokok pembicaraan atau pelaku tindakan."
    },
    {
        "id": "tt_t_1",
        "difficulty": "tantangan",
        "prompt": "Aku adalah puncak ketegangan tertinggi dalam drama atau novel, di mana nasib para tokoh dipertaruhkan sebelum lerai. Siapakah aku?",
        "answer": "KLIMAKS",
        "hint": "Titik puncak konflik cerita",
        "explanation": "Klimaks adalah titik balik atau momen paling intens dan menegangkan dalam perkembangan alur cerita."
    },
    {
        "id": "tt_t_2",
        "difficulty": "tantangan",
        "prompt": "Aku menyandingkan dua kata yang berlawanan arti secara berdampingan untuk menimbulkan kesan kontras yang tajam (seperti 'manis-getir'). Siapakah aku?",
        "answer": "OKSIMORON",
        "hint": "Gaya bahasa kontras berjejer",
        "explanation": "Oksimoron adalah majas yang menempatkan dua istilah berlawanan berdampingan untuk menciptakan kontras dramatis."
    },
    {
        "id": "tt_t_3",
        "difficulty": "tantangan",
        "prompt": "Aku berupa tulisan ulasan kritis mengenai kelebihan dan kelemahan suatu buku baru agar pembaca mengetahuinya. Siapakah aku?",
        "answer": "RESENSI",
        "hint": "Timbangan buku atau ulasan karya",
        "explanation": "Resensi adalah ulasan atau penilaian kritis terhadap kualitas suatu karya tulis atau buku."
    },
    {
        "id": "tt_t_4",
        "difficulty": "tantangan",
        "prompt": "Aku menyebutkan sebagian kecil untuk mewakili keseluruhan, atau menyebutkan seluruhnya untuk menggambarkan yang sedikit. Majas apakah aku?",
        "answer": "SINEKDOKE",
        "hint": "Majas pars pro toto dan totem pro parte",
        "explanation": "Sinekdoke adalah majas penyebutan sebagian untuk seluruhnya (pars pro toto) atau seluruhnya untuk sebagian (totem pro parte)."
    },
    {
        "id": "tt_t_5",
        "difficulty": "tantangan",
        "prompt": "Aku berbicara seolah-olah merendahkan diri, mengecilkan kenyataan agar tidak terkesan sombong di hadapan orang lain. Majas apakah aku?",
        "answer": "LITOTES",
        "hint": "Majas merendahkan diri secara santun",
        "explanation": "Litotes adalah majas yang menggunakan ungkapan penurunan kualitas atau merendahkan kenyataan untuk menjaga kesantunan."
    },
    {
        "id": "tt_t_6",
        "difficulty": "tantangan",
        "prompt": "Aku adalah himpunan kata-kata pilihan dari berbagai pengarang yang dibukukan menjadi satu jilid indah bernama...",
        "answer": "ANTOLOGI",
        "hint": "Bunga rampai karya sastra",
        "explanation": "Antologi (bunga rampai) adalah buku kumpulan karya sastra pilihan dari satu atau beberapa penulis."
    },
    {
        "id": "tt_t_7",
        "difficulty": "tantangan",
        "prompt": "Di balik karya fiksi, aku bersembunyi di balik nama samaran pengarang agar identitas asliku tetap rahasia. Apakah istilahku?",
        "answer": "PSEUDONIM",
        "hint": "Nama pena fiktif penulis",
        "explanation": "Pseudonim adalah nama samaran yang dipakai pengarang untuk menyamarkan identitas aslinya."
    },
    {
        "id": "tt_t_8",
        "difficulty": "tantangan",
        "prompt": "Aku adalah bagian babak pembuka dalam naskah drama yang bertugas memperkenalkan latar dan situasi awal tokoh. Siapakah aku?",
        "answer": "PROLOG",
        "hint": "Pengantar awal lakon drama",
        "explanation": "Prolog adalah pengantar naratif di awal naskah lakon atau sandiwara sastra."
    },
    {
        "id": "tt_t_9",
        "difficulty": "tantangan",
        "prompt": "Sebaliknya, akulah yang menutup pertunjukan panggung, menyampaikan simpulan pesan moral kepada para penonton. Siapakah aku?",
        "answer": "EPILOG",
        "hint": "Kata penutup lakon cerita",
        "explanation": "Epilog adalah bagian penutup naskah sastra yang memuat amanat akhir atau nasib para tokoh."
    },
    {
        "id": "tt_t_10",
        "difficulty": "tantangan",
        "prompt": "Aku adalah kumpulan kamus istilah khusus mengenai makna kata-kata sulit yang dicantumkan pada bagian akhir buku ilmiah. Siapakah aku?",
        "answer": "GLOSARIUM",
        "hint": "Daftar istilah dan artinya di belakang buku",
        "explanation": "Glosarium adalah daftar alfabetis kata-kata sulit atau istilah khusus beserta definisinya."
    },
    {
        "id": "tt_t_11",
        "difficulty": "tantangan",
        "prompt": "Aku adalah pengulangan konsonan bunyi yang sama secara beruntun pada satu larik sajak untuk menghasilkan efek musikalitas merdu. Gaya apakah aku?",
        "answer": "ALITERASI",
        "hint": "Purwakanti bunyi konsonan",
        "explanation": "Aliterasi adalah majas penegasan berupa perulangan bunyi konsonan yang sama pada kata-kata yang berurutan."
    },
    {
        "id": "tt_t_12",
        "difficulty": "tantangan",
        "prompt": "Sebaliknya, akulah yang mengulang bunyi vokal merdu di tengah baris sajak agar terdengar selaras di telinga pendengar. Gaya apakah aku?",
        "answer": "ASONANSI",
        "hint": "Perulangan bunyi vokal",
        "explanation": "Asonansi adalah majas berupa pengulangan bunyi vokal yang sama dalam deretan kata puisi."
    },
    {
        "id": "tt_t_13",
        "difficulty": "tantangan",
        "prompt": "Aku adalah bagian naskah lakon yang memuat percakapan antara dua tokoh atau lebih di atas panggung sandiwara. Istilahku adalah...",
        "answer": "DIALOG",
        "hint": "Percakapan antartokoh",
        "explanation": "Dialog adalah percakapan timbal balik antar-tokoh dalam karya drama atau narasi sastra."
    },
    {
        "id": "tt_t_14",
        "difficulty": "tantangan",
        "prompt": "Aku adalah ragam bahasa kiasan yang mengganti nama benda dengan nama jenama, atribut, atau ciri khas yang sangat lekat dengannya. Majas apakah aku?",
        "answer": "METONIMIA",
        "hint": "Majas bertaut jenama/atribut",
        "explanation": "Metonimia adalah majas yang menggunakan nama ciri atau label dagang suatu barang untuk menyebut barang itu sendiri."
    },
    {
        "id": "tt_t_15",
        "difficulty": "tantangan",
        "prompt": "Aku berupa ucapan atau tulisan persembahan di halaman depan buku sebagai tanda penghormatan pengarang kepada orang tercinta. Istilahku adalah...",
        "answer": "DEDIKASI",
        "hint": "Halaman persembahan buku",
        "explanation": "Dedikasi adalah lembar persembahan atau tanda penghormatan tulus pengarang dalam penerbitan karyanya."
    }
];

    const DEFAULT_BANK_TEBAK_SASTRA = [
        { id: "ts_s_1", difficulty: "santai", quote: "Aku ingin mencintaimu dengan sederhana: dengan kata yang tak sempat diucapkan kayu kepada api yang menjadikannya abu.", question: "Siapakah penyair legendaris penulis puisi 'Aku Ingin' di atas?", options: ["Sapardi Djoko Damono", "Chairil Anwar", "W.S. Rendra", "Goenawan Mohamad"], answer: 0, exp: "Puisi 'Aku Ingin' (1989) adalah mahakarya Sapardi Djoko Damono yang terkenal akan kesederhanaan diksi dan kedalaman metaforanya." },
        { id: "ts_s_2", difficulty: "santai", quote: "Kalau sampai waktuku, 'ku mau tak seorang 'kan merayu, tidak juga kau. Tak perlu sedu sedan itu. Aku ini binatang jalang...", question: "Kutipan puisi penuh semangat kebebasan berjudul 'Aku' tersebut merupakan karya...", options: ["Amir Hamzah", "Chairil Anwar", "Taufik Ismail", "Sutardji Calzoum Bachri"], answer: 1, exp: "Puisi 'Aku' (1943) adalah karya monumental Chairil Anwar, pelopor Angkatan '45 dalam sastra Indonesia." },
        { id: "ts_s_3", difficulty: "santai", quote: "Angin malam berbisik lirih di antara dedaunan cemara, menyampaikan salam dingin dari puncak bukit.", question: "Majas apakah yang dominan digunakan pada kutipan prosa di atas?", options: ["Hiperbola", "Personifikasi", "Ironi", "Litotes"], answer: 1, exp: "Personifikasi memberikan sifat insani ('berbisik', 'menyampaikan salam') kepada benda mati ('angin malam')." },
        { id: "ts_s_4", difficulty: "santai", quote: "Tuhan, kami telah terlalu banyak berdosa, namun pintu ampunan-Mu tetap terbuka bagai samudra tak bertepi.", question: "Gaya bahasa perbandingan yang menggunakan kata 'bagai' disebut majas...", options: ["Simile (Asosiasi)", "Metafora", "Metonimia", "Paradoks"], answer: 0, exp: "Simile membandingkan dua hal secara eksplisit menggunakan kata penghubung seperti 'bagai', 'laksana', 'bak', atau 'seperti'." },
        { id: "ts_s_5", difficulty: "santai", quote: "Ia bekerja membanting tulang dari fajar menyingsing hingga senja tenggelam demi pendidikan adik-adiknya.", question: "Ungkapan 'membanting tulang' dalam kalimat sastra tersebut bermakna...", options: ["Bekerja keras sekuat tenaga", "Berolahraga di pagi hari", "Beristirahat setelah lelah", "Menyerah pada keadaan"], answer: 0, exp: "Idiom 'membanting tulang' bermakna bekerja sangat keras untuk memenuhi kebutuhan hidup." },
        { id: "ts_s_6", difficulty: "santai", quote: "Laskar Pelangi menceritakan perjuangan sepuluh anak Belitung mempertahankan sekolah Muhammadiyah yang nyaris roboh.", question: "Siapakah novelis penulis 'Laskar Pelangi' yang mengangkat kisah pendidikan di Belitung?", options: ["Andrea Hirata", "Tere Liye", "Habiburrahman El Shirazy", "Ahmad Fuadi"], answer: 0, exp: "Andrea Hirata menulis tetralogi Laskar Pelangi (2005) yang terinspirasi dari masa kecilnya di Pulau Belitung." },
        { id: "ts_s_7", difficulty: "santai", quote: "Pena adalah pedang yang tak melukai raga, melainkan membelah gelapnya kebodohan sepanjang zaman.", question: "Perbandingan langsung 'Pena adalah pedang' tanpa kata pembanding merupakan majas...", options: ["Metafora", "Sinekdoke", "Eufemisme", "Aliterasi"], answer: 0, exp: "Metafora membandingkan dua objek secara langsung tanpa kata penghubung seperti 'bagai' atau 'seperti'." },
        { id: "ts_s_8", difficulty: "santai", quote: "Suaranya menggelegar membelah langit dan mengguncang seluruh penjuru negeri.", question: "Majas yang melebih-lebihkan kenyataan untuk efek dramatis pada kalimat di atas adalah...", options: ["Litotes", "Hiperbola", "Sarkasme", "Oksimoron"], answer: 1, exp: "Hiperbola adalah majas yang menyatakan sesuatu secara berlebih-lebihan melampaui batas kewajaran." },
        { id: "ts_s_9", difficulty: "santai", quote: "Terimalah pemberian kecil ini, sekadar pelepas dahaga di perjalanan panjangmu.", question: "Sikap merendahkan diri dengan mengecilkan nilai pemberian dalam sastra disebut majas...", options: ["Hiperbola", "Litotes", "Pleonasme", "Antitesis"], answer: 1, exp: "Litotes digunakan untuk merendahkan diri dengan mengungkapkan sesuatu yang lebih kecil dari keadaan sebenarnya." },
        { id: "ts_s_10", difficulty: "santai", quote: "Burung pun bernyanyi menyambut mentari pagi yang tersenyum ramah di ufuk timur.", question: "Citraan (imaji) utama yang dibangun oleh kalimat 'Burung pun bernyanyi' adalah...", options: ["Citraan pendengaran (auditif)", "Citraan pencecapan", "Citraan penciuman", "Citraan perabaan"], answer: 0, exp: "Citraan auditif mengajak pembaca seolah-olah mendengar bunyi atau suara dalam karya sastra." },
        { id: "ts_t_1", difficulty: "tantangan", quote: "Seseorang harus adil sejak dalam pikiran, apalagi dalam perbuatan.", question: "Kalimat filosofis terkenal ini berasal dari roman sejarah 'Bumi Manusia' karya...", options: ["Pramoedya Ananta Toer", "Mochtar Lubis", "Y.B. Mangunwijaya", "Nh. Dini"], answer: 0, exp: "Kutipan ini diucapkan Jean Marais kepada Minke dalam novel 'Bumi Manusia' karya Pramoedya Ananta Toer." },
        { id: "ts_t_2", difficulty: "tantangan", quote: "Kesepian yang ramai menghantui setiap sudut kota metropolitan di tengah gemerlap lampu neon.", question: "Penggabungan dua kata berlawanan makna secara berdampingan ('kesepian yang ramai') disebut majas...", options: ["Oksimoron", "Klimaks", "Anafora", "Alusi"], answer: 0, exp: "Oksimoron menempatkan dua unsur yang bertentangan secara langsung dalam satu frasa untuk efek makna mendalam." },
        { id: "ts_t_3", difficulty: "tantangan", quote: "Dari Sabang sampai Merauke, bendera berkibar megah; setiap pasang mata menatap penuh harap.", question: "Penggunaan frasa 'setiap pasang mata' untuk mewakili manusia secara keseluruhan merupakan majas...", options: ["Sinekdoke Pars Pro Toto", "Sinekdoke Totem Pro Parte", "Metonimia", "Antonomasia"], answer: 0, exp: "Pars pro toto menyebut sebagian ('sepasang mata') untuk menyatakan keseluruhan (seluruh manusia)." },
        { id: "ts_t_4", difficulty: "tantangan", quote: "Bukan beta bijak berperi, pandai menggubah madahan syair; bukan beta budak negeri, musti menurut undangan mair.", question: "Gaya perulangan kata di awal baris secara berturut-turut ('Bukan beta...') disebut majas...", options: ["Anafora", "Epifora", "Tautologi", "Asindeton"], answer: 0, exp: "Anafora adalah repetisi kata atau frasa yang sama pada awal larik atau kalimat berurutan." },
        { id: "ts_t_5", difficulty: "tantangan", quote: "Dalam novel 'Sitti Nurbaya', konflik utama berpusat pada pertentangan adat kawin paksa dengan semangat modernitas.", question: "Siapakah pengarang roman klasik Angkatan Balai Pustaka 'Sitti Nurbaya' (1922)?", options: ["Marah Rusli", "Abdul Muis", "Sutan Takdir Alisjahbana", "Merari Siregar"], answer: 0, exp: "Marah Rusli adalah penulis roman 'Sitti Nurbaya: Kasih Tak Sampai' yang terbit pada tahun 1922." },
        { id: "ts_t_6", difficulty: "tantangan", quote: "Ia duduk termangu di beranda senja, membiarkan kenangan lama mengetuk pelan pintu batinnya yang mulai berkarat.", question: "Sudut pandang (point of view) yang digunakan narator dalam penggalan cerita di atas adalah...", options: ["Orang ketiga serbatahu", "Orang pertama pelaku utama", "Orang pertama sampingan", "Orang kedua instruktif"], answer: 0, exp: "Penggunaan pronomina 'ia' dan pengetahuan narator atas kondisi batin tokoh menandakan sudut pandang orang ketiga serbatahu." },
        { id: "ts_t_7", difficulty: "tantangan", quote: "Puisi mantra yang membebaskan kata dari beban makna kamus demi energi bunyi dipelopori oleh penulis kumpulan 'O Amuk Kapak'.", question: "Siapakah penyair yang dikenal sebagai Presiden Penyair Indonesia lewat karya tersebut?", options: ["Sutardji Calzoum Bachri", "Joko Pinurbo", "Rendra", "Subagio Sastrowardoyo"], answer: 0, exp: "Sutardji Calzoum Bachri memperkenalkan kredo puisi mantra dalam kumpulan 'O, Amuk, Kapak'." },
        { id: "ts_t_8", difficulty: "tantangan", quote: "Rapi sekali tulisanmu hari ini, sampai-sampai butuh mikroskop dan penerjemah kuno untuk membacanya.", question: "Sindiran halus dengan menyatakan kebalikan dari maksud sebenarnya disebut majas...", options: ["Ironi", "Eufemisme", "Sinekdoke", "Inversi"], answer: 0, exp: "Ironi adalah gaya bahasa sindiran yang menyatakan hal bertolak belakang dengan kenyataan yang dimaksud." },
        { id: "ts_t_9", difficulty: "tantangan", quote: "Negeri ini bukan milik segelintir penguasa; negeri ini lahir dari keringat petani, peluh nelayan, dan doa ibu di beranda sunyi.", question: "Struktur sejajar 'keringat petani, peluh nelayan, dan doa ibu' menggunakan teknik retorika...", options: ["Paralelisme", "Elipsis", "Kiasmus", "Aposiopesis"], answer: 0, exp: "Paralelisme menyejajarkan bentuk gramatikal frasa yang setara untuk memperkuat ritme dan penekanan makna." },
        { id: "ts_t_10", difficulty: "tantangan", quote: "Peristiwa berputar kembali ke masa lima belas tahun silam ketika hujan deras meruntuhkan jembatan desa.", question: "Teknik pengaluran cerita yang bergerak mundur mengenang peristiwa masa lampau disebut...", options: ["Alur sorot balik (flashback)", "Alur progresif (maju)", "Foreshadowing", "Klimaks"], answer: 0, exp: "Alur sorot balik (regresif/flashback) membawa pembaca menelusuri kejadian masa lalu untuk menjelaskan konflik masa kini." }
    ];

    const DEFAULT_BANK_PERBAIKI_KALIMAT = [
        { id: "pk_s_1", difficulty: "santai", err: "Para siswa-siswa diharapkan segera berkumpul di lapangan upacara.", options: ["Para siswa diharapkan segera berkumpul di lapangan upacara.", "Para siswa-siswa harap segera kumpul di lapangan upacara.", "Semua para siswa diharapkan berkumpul dilapangan upacara.", "Siswa-siswa sekalian di harapkan berkumpul di lapangan."], correct: 0, exp: "Kata 'para' sudah menyatakan jamak, sehingga tidak perlu mengulang 'siswa-siswa' agar kalimat efektif dan tidak pleonastis." },
        { id: "pk_s_2", difficulty: "santai", err: "Dimana kamu meletakkan buku catatan literasi kemarin?", options: ["Di mana kamu meletakkan buku catatan literasi kemarin?", "Dimana kamu meletakan buku catatan literasi kemarin?", "Di mana kamu meletakan buku catatan literasi kemarin?", "Dimanakah kamu meletakkan buku catatan literasi kemarin?"], correct: 0, exp: "Kata depan 'di' yang menunjukkan tempat ('di mana') harus dipisah, dan bentuk baku dari dasar 'letak' + me-kan adalah 'meletakkan'." },
        { id: "pk_s_3", difficulty: "santai", err: "Saya membeli obat di apotik dekat rumah sakit.", options: ["Saya membeli obat di apotek dekat rumah sakit.", "Saya membeli obat diapootek dekat rumah sakit.", "Saya membeli obat di apotik dekat rumahsakit.", "Saya beli obat di apotik dekat rumah sakit."], correct: 0, exp: "Bentuk baku dalam KBBI adalah 'apotek' (bukan 'apotik'), dan kata depan 'di' harus ditulis terpisah." },
        { id: "pk_s_4", difficulty: "santai", err: "Walaupun hujan deras, tetapi ia tetap berangkat ke perpustakaan.", options: ["Walaupun hujan deras, ia tetap berangkat ke perpustakaan.", "Walaupun hujan deras, namun ia tetap berangkat ke perpustakaan.", "Meskipun hujan deras tetapi ia tetap berangkat ke perpustakaan.", "Walaupun hujan deras, melainkan ia tetap berangkat."], correct: 0, exp: "Konjungsi intrakalimat 'walaupun' tidak boleh dipasangkan ganda dengan 'tetapi' atau 'namun' dalam satu kalimat." },
        { id: "pk_s_5", difficulty: "santai", err: "Rapat redaksi majalah sekolah itu di laksanakan pada hari jumat.", options: ["Rapat redaksi majalah sekolah itu dilaksanakan pada hari Jumat.", "Rapat redaksi majalah sekolah itu di laksanakan pada hari Jumat.", "Rapat redaksi majalah sekolah itu dilaksanakan pada Hari jumat.", "Rapat redaksi majalah sekolah itu di laksanakan pada Hari Jumat."], correct: 0, exp: "Imbuhan pasif 'di-' ditulis serangkai ('dilaksanakan') dan nama hari diawali huruf kapital ('Jumat')." },
        { id: "pk_s_6", difficulty: "santai", err: "Kegiatan literasi ini bertujuan agar supaya siswa gemar membaca.", options: ["Kegiatan literasi ini bertujuan agar siswa gemar membaca.", "Kegiatan literasi ini bertujuan untuk supaya siswa gemar membaca.", "Kegiatan literasi ini tujuannya agar supaya siswa gemar membaca.", "Kegiatan literasi ini bertujuan demi agar siswa gemar membaca."], correct: 0, exp: "Hindari penggunaan konjungsi bersinonim secara bersamaan ('agar supaya'); pilih salah satu ('agar' atau 'supaya')." },
        { id: "pk_s_7", difficulty: "santai", err: "Dia sangat amat rajin menulis cerpen setiap malam minggu.", options: ["Dia sangat rajin menulis cerpen setiap malam Minggu.", "Dia sangat amat rajin menulis cerpen setiap malam Minggu.", "Dia amat sangat rajin menulis cerpen setiap malam minggu.", "Dia sangat rajin sekali menulis cerpen tiap malam minggu."], correct: 0, exp: "Penggunaan 'sangat amat' bersifat berlebihan (mubazir); cukup 'sangat rajin', dan nama hari 'Minggu' berkapital." },
        { id: "pk_s_8", difficulty: "santai", err: "Presiden menghadiri peresmian pameran buku nasional di bandung.", options: ["Presiden menghadiri peresmian pameran buku nasional di Bandung.", "presiden menghadiri peresmian pameran buku nasional di Bandung.", "Presiden menghadiri peresmian pameran buku Nasional di bandung.", "Presiden mengahdiri peresmian pameran buku nasional di Bandung."], correct: 0, exp: "Nama unsur geografi/kota ('Bandung') wajib diawali huruf kapital sesuai kaidah EYD V." },
        { id: "pk_s_9", difficulty: "santai", err: "Kami mengucapkan terimakasih atas partisipasi seluruh peserta.", options: ["Kami mengucapkan terima kasih atas partisipasi seluruh peserta.", "Kami mengucapkan terimakasih atas partisifasi seluruh peserta.", "Kami mengucap terima kasih atas partisipasi semua seluruh peserta.", "Kami mengucapkan terima-kasih atas partisipasi seluruh peserta."], correct: 0, exp: "Gabungan kata 'terima kasih' tanpa imbuhan awalan-akhiran wajib ditulis terpisah." },
        { id: "pk_s_10", difficulty: "santai", err: "Ia pergi ke toko buku, membeli novel, kamus dan pena.", options: ["Ia pergi ke toko buku, membeli novel, kamus, dan pena.", "Ia pergi ketoko buku, membeli novel, kamus, dan pena.", "Ia pergi ke toko buku membeli novel kamus dan pena.", "Ia pergi ke toko buku; membeli novel, kamus dan pena."], correct: 0, exp: "Pada perincian tiga unsur atau lebih, tanda koma wajib diletakkan sebelum kata penghubung 'dan' (koma serial EYD V)." },
        { id: "pk_t_1", difficulty: "tantangan", err: "Dalam rapat tersebut membahas tentang strategi peningkatan minat baca.", options: ["Rapat tersebut membahas strategi peningkatan minat baca.", "Dalam rapat tersebut membahas strategi peningkatan minat baca.", "Di dalam rapat tersebut membicarakan tentang strategi minat baca.", "Rapat tersebut membahas tentang strategi peningkatan minat baca."], correct: 0, exp: "Kalimat tanpa subjek karena preposisi 'dalam' di awal, serta kata kerja transitif 'membahas' langsung diikuti objek tanpa 'tentang'." },
        { id: "pk_t_2", difficulty: "tantangan", err: "Ia berhasil merubah konsep naskah itu menjadi lebih sistimatis.", options: ["Ia berhasil mengubah konsep naskah itu menjadi lebih sistematis.", "Ia berhasil merubah konsep naskah itu menjadi lebih sistematis.", "Ia berhasil mengubah konsep naskah itu menjadi lebih sistimatis.", "Ia berhasil mengubahkan konsep naskah itu menjadi sistematis."], correct: 0, exp: "Kata dasar 'ubah' + me- menjadi 'mengubah' (bukan 'merubah'), dan bentuk baku adalah 'sistematis'." },
        { id: "pk_t_3", difficulty: "tantangan", err: "Naskah yang mana telah dikirimkan kemarin sudah dikoreksi oleh kurator.", options: ["Naskah yang telah dikirimkan kemarin sudah dikoreksi oleh kurator.", "Naskah dimana telah dikirimkan kemarin sudah dikoreksi kurator.", "Naskah yang mana telah di kirim kemarin sudah dikoreksi kurator.", "Naskah yang telah dikirimkan kemarin sudah di koreksi oleh kurator."], correct: 0, exp: "Kata tanya 'yang mana' bukan konjungsi baku dalam bahasa Indonesia; cukup gunakan 'yang'." },
        { id: "pk_t_4", difficulty: "tantangan", err: "Atas perhatiannya Bapak dan Ibu sekalian, kami haturkan terima kasih.", options: ["Atas perhatian Bapak dan Ibu, kami mengucapkan terima kasih.", "Atas perhatiannya Bapak/Ibu sekalian, kami ucapkan terimakasih.", "Atas perhatiannya daripada Bapak dan Ibu, kami terima kasih.", "Atas perhatian Bapak dan Ibu sekalian, kami haturkan terimakasih."], correct: 0, exp: "Akhiran '-nya' pada 'perhatiannya' rancu bila diikuti langsung 'Bapak dan Ibu'. Gunakan sapaan langsung yang ringkas dan baku." },
        { id: "pk_t_5", difficulty: "tantangan", err: "Analisis data itu dilakukan secara kwalitatif dan komprehensip.", options: ["Analisis data itu dilakukan secara kualitatif dan komprehensif.", "Analisa data itu dilakukan secara kualitatif dan komprehensif.", "Analisis data itu dilakukan secara kwalitatif dan komprehensif.", "Analisa data itu dilakukan secara kualitatif dan komprehensip."], correct: 0, exp: "Kata baku KBBI adalah 'analisis', 'kualitatif', dan 'komprehensif'." },
        { id: "pk_t_6", difficulty: "tantangan", err: "Walaupun ia sibuk bekerja namun ia selalu menyempatkan membaca buku.", options: ["Walaupun sibuk bekerja, ia selalu menyempatkan diri membaca buku.", "Walaupun ia sibuk bekerja tetapi ia selalu menyempatkan membaca buku.", "Meskipun ia sibuk bekerja namun ia selalu menyempatkan membaca buku.", "Walau sibuk bekerja, namun ia selalu menyempatkan membaca buku."], correct: 0, exp: "Konjungsi 'walaupun' cukup diikuti tanda koma di akhir anak kalimat tanpa menambahkan 'namun' atau 'tetapi'." },
        { id: "pk_t_7", difficulty: "tantangan", err: "Buku itu saya sudah baca sampai halaman terakhir sejak kemarin sore.", options: ["Buku itu sudah saya baca sampai halaman terakhir sejak kemarin sore.", "Buku itu saya telah baca sampai halaman terakhir sejak kemarin sore.", "Buku itu sudah dibaca oleh saya sampai halaman terakhir kemarin sore.", "Buku itu saya sudah membaca sampai halaman terakhir sejak kemarin sore."], correct: 0, exp: "Dalam konstruksi pasif persona pertama, aspek 'sudah' diletakkan sebelum pronomina pelaku: 'sudah saya baca'." },
        { id: "pk_t_8", difficulty: "tantangan", err: "Para peserta lomba diwajibkan untuk mensubmit naskah sebelum jam 23.59.", options: ["Peserta lomba diwajibkan mengirimkan naskah sebelum pukul 23.59.", "Para peserta lomba diwajibkan untuk mensubmit naskah sebelum pukul 23.59.", "Peserta lomba di wajibkan mengirim naskah sebelum jam 23.59.", "Para peserta lomba wajib mensubmit naskah sebelum jam 23.59."], correct: 0, exp: "Gunakan padanan Indonesia baku ('mengirimkan') bukan 'mensubmit', serta gunakan 'pukul' (bukan 'jam') untuk menunjukkan titik waktu." },
        { id: "pk_t_9", difficulty: "tantangan", err: "Rumah penulis senior itu terletak diantara dua sungai yang jernih.", options: ["Rumah penulis senior itu terletak di antara dua sungai yang jernih.", "Rumah penulis senior itu terletak diantara dua sungai yang jernih.", "Rumah penulis senior itu di letakkan di antara dua sungai jernih.", "Rumah penulis senior itu ter letak di antara dua sungai yang jernih."], correct: 0, exp: "Preposisi 'di antara' ditulis terpisah karena menunjukkan posisi tempat." },
        { id: "pk_t_10", difficulty: "tantangan", err: "Karena keterbatasan waktu, maka diskusi sastra terpaksa diakhiri.", options: ["Karena keterbatasan waktu, diskusi sastra terpaksa diakhiri.", "Dikarenakan keterbatasan waktu, maka diskusi sastra terpaksa diakhiri.", "Sebab karena keterbatasan waktu, diskusi sastra terpaksa diakhiri.", "Karena keterbatasan waktu maka daripada itu diskusi diakhiri."], correct: 0, exp: "Hindari penggunaan konjungsi ganda 'karena ... maka ...' dalam satu kalimat majemuk bertingkat." }
    ];

    const DEFAULT_BANK_TANTANGAN_CEPAT = [
        { id: "tc_s_1", difficulty: "santai", word: "ANTRE", isBaku: true, bakuForm: "antre", exp: "Baku menurut KBBI (bukan 'antri')." },
        { id: "tc_s_2", difficulty: "santai", word: "APOTIK", isBaku: false, bakuForm: "apotek", exp: "Tidak baku; bentuk bakunya adalah 'apotek'." },
        { id: "tc_s_3", difficulty: "santai", word: "AKTIVITAS", isBaku: true, bakuForm: "aktivitas", exp: "Baku menurut KBBI (bukan 'aktifitas')." },
        { id: "tc_s_4", difficulty: "santai", word: "ANALISA", isBaku: false, bakuForm: "analisis", exp: "Tidak baku; bentuk bakunya adalah 'analisis'." },
        { id: "tc_s_5", difficulty: "santai", word: "ATLET", isBaku: true, bakuForm: "atlet", exp: "Baku menurut KBBI (bukan 'atlit')." },
        { id: "tc_s_6", difficulty: "santai", word: "IJASAH", isBaku: false, bakuForm: "ijazah", exp: "Tidak baku; bentuk bakunya adalah 'ijazah'." },
        { id: "tc_s_7", difficulty: "santai", word: "JADWAL", isBaku: true, bakuForm: "jadwal", exp: "Baku menurut KBBI (bukan 'jadual')." },
        { id: "tc_s_8", difficulty: "santai", word: "KARIR", isBaku: false, bakuForm: "karier", exp: "Tidak baku; bentuk bakunya adalah 'karier'." },
        { id: "tc_s_9", difficulty: "santai", word: "KREATIVITAS", isBaku: true, bakuForm: "kreativitas", exp: "Baku menurut KBBI (bukan 'kreatifitas')." },
        { id: "tc_s_10", difficulty: "santai", word: "KWITANSI", isBaku: false, bakuForm: "kuitansi", exp: "Tidak baku; bentuk bakunya adalah 'kuitansi'." },
        { id: "tc_s_11", difficulty: "santai", word: "NASIHAT", isBaku: true, bakuForm: "nasihat", exp: "Baku menurut KBBI (bukan 'nasehat')." },
        { id: "tc_s_12", difficulty: "santai", word: "PRAKTEK", isBaku: false, bakuForm: "praktik", exp: "Tidak baku; bentuk bakunya adalah 'praktik'." },
        { id: "tc_s_13", difficulty: "santai", word: "RISIKO", isBaku: true, bakuForm: "risiko", exp: "Baku menurut KBBI (bukan 'resiko')." },
        { id: "tc_s_14", difficulty: "santai", word: "SEKEDAR", isBaku: false, bakuForm: "sekadar", exp: "Tidak baku; bentuk bakunya adalah 'sekadar'." },
        { id: "tc_s_15", difficulty: "santai", word: "TEKNIK", isBaku: true, bakuForm: "teknik", exp: "Baku menurut KBBI (bukan 'tehnik')." },
        { id: "tc_t_1", difficulty: "tantangan", word: "ABJAD", isBaku: true, bakuForm: "abjad", exp: "Baku menurut KBBI (bukan 'abjat')." },
        { id: "tc_t_2", difficulty: "tantangan", word: "ADZAN", isBaku: false, bakuForm: "azan", exp: "Tidak baku; bentuk bakunya dalam KBBI adalah 'azan'." },
        { id: "tc_t_3", difficulty: "tantangan", word: "AUTHENTIC", isBaku: false, bakuForm: "autentik", exp: "Tidak baku dalam bahasa Indonesia; padanan bakunya adalah 'autentik'." },
        { id: "tc_t_4", difficulty: "tantangan", word: "CENDERA MATA", isBaku: true, bakuForm: "cendera mata", exp: "Baku menurut KBBI (ditulis terpisah 'cendera mata', bukan 'cinderamata')." },
        { id: "tc_t_5", difficulty: "tantangan", word: "DIAGNOSA", isBaku: false, bakuForm: "diagnosis", exp: "Tidak baku; bentuk bakunya adalah 'diagnosis'." },
        { id: "tc_t_6", difficulty: "tantangan", word: "EKOSISTEM", isBaku: true, bakuForm: "ekosistem", exp: "Baku menurut KBBI (bukan 'ekosistim')." },
        { id: "tc_t_7", difficulty: "tantangan", word: "FONDASI", isBaku: true, bakuForm: "fondasi", exp: "Baku menurut KBBI (bukan 'pondasi')." },
        { id: "tc_t_8", difficulty: "tantangan", word: "HAKEKAT", isBaku: false, bakuForm: "hakikat", exp: "Tidak baku; bentuk bakunya adalah 'hakikat'." },
        { id: "tc_t_9", difficulty: "tantangan", word: "HIERARKI", isBaku: true, bakuForm: "hierarki", exp: "Baku menurut KBBI (bukan 'hirarki')." },
        { id: "tc_t_10", difficulty: "tantangan", word: "HIPOTESA", isBaku: false, bakuForm: "hipotesis", exp: "Tidak baku; bentuk bakunya adalah 'hipotesis'." },
        { id: "tc_t_11", difficulty: "tantangan", word: "KAIDAH", isBaku: true, bakuForm: "kaidah", exp: "Baku menurut KBBI (bukan 'kaedah')." },
        { id: "tc_t_12", difficulty: "tantangan", word: "KOMODITI", isBaku: false, bakuForm: "komoditas", exp: "Tidak baku; bentuk bakunya adalah 'komoditas'." },
        { id: "tc_t_13", difficulty: "tantangan", word: "MATERAI", isBaku: false, bakuForm: "meterai", exp: "Tidak baku; bentuk bakunya adalah 'meterai'." },
        { id: "tc_t_14", difficulty: "tantangan", word: "OTENTIK", isBaku: false, bakuForm: "autentik", exp: "Tidak baku; bentuk bakunya adalah 'autentik'." },
        { id: "tc_t_15", difficulty: "tantangan", word: "SINTESIS", isBaku: true, bakuForm: "sintesis", exp: "Baku menurut KBBI (bukan 'sintesa')." }
    ];

    const DEFAULT_BANK_SAMBUNG_CERITA = [
        { id: "sc_s_1", difficulty: "santai", opener: "Di sudut paling sunyi perpustakaan tua itu, aku menemukan sebuah buku bersampul kulit cokelat tanpa nama pengarang. Ketika halamannya kubuka, tinta emas di dalamnya mulai bergerak membentuk namaku sendiri...", guide: "Lanjutkan cerita dengan suasana misterius dan sisipkan minimal satu majas personifikasi." },
        { id: "sc_s_2", difficulty: "santai", opener: "Hujan turun tak henti-henti sejak fajar. Di halte kayu dekat persimpangan desa, seorang kakek menyerahkan sebuah surat tersegel lilin biru kepadaku sebelum ia menghilang di balik kabut...", guide: "Bangun rasa ingin tahu pembaca tentang isi surat dan alasan kakek itu memilih tokoh utama." },
        { id: "sc_s_3", difficulty: "santai", opener: "Jam dinding di ruang baca berdentang tiga belas kali. Seketika itu pula, suara gemericik ombak terdengar jelas dari balik pintu lemari buku...", guide: "Gambarkan transisi dunia nyata ke dunia imajinasi menggunakan citraan visual dan pendengaran." },
        { id: "sc_t_1", difficulty: "tantangan", opener: "Kota ini melarang warganya menyimpan kenangan lebih dari sepuluh tahun. Namun malam ini, aku menyembunyikan sebuah buku harian kakekku di bawah papan lantai kayu...", guide: "Kembangkan konflik batin tokoh utama dan hadirkan dialog singkat yang menegangkan." },
        { id: "sc_t_2", difficulty: "tantangan", opener: "Semua orang mengira mercusuar di ujung karang itu sudah kosong puluhan tahun, hingga cahaya lampu minyaknya menyala kembali tepat di malam gerhana bulan...", guide: "Tulis lanjutan paragraf dengan tempo dramatis, diksi puitis, dan akhiri dengan cliffhanger." },
        { id: "sc_t_3", difficulty: "tantangan", opener: "Di pasar malam yang hanya muncul setahun sekali, seorang penjual menawarkan botol-botol kaca berisi suara tawa masa kecil yang telah lama hilang...", guide: "Eksplorasi tema nostalgia dengan gaya bahasa metafora dan akhir yang menyentuh hati." }
    ];

    const BANK_CYCLE_LIMIT = IS_MEM_5K ? 1000 : 500;
    const _remoteBankLoadedAt = {};
    const _bankReplenishInFlight = {};
    let _seedBankPromise = null;

    function sanitizeLiteraryText(val) {
        if (typeof val !== 'string') return val;
        return val.replace(/\bin\s+medias?\s+stres\b/gi, (m) => (m === m.toUpperCase() ? 'IN MEDIAS RES' : 'in medias res'));
    }

    function getQuestionSignature(item) {
        if (!item || typeof item !== 'object') return '';
        const raw = item.question || item.q || item.err || item.word || item.prompt || item.riddle || item.opener || item.quote || '';
        return String(raw).toLowerCase().replace(/\s+/g, ' ').trim();
    }

    function sanitizeQuestionItem(gameKey, rawItem) {
        if (!rawItem || typeof rawItem !== 'object') return null;
        const item = { ...rawItem };
        const textFields = ['q', 'question', 'clue', 'hint', 'hintTrigger', 'exp', 'desc', 'explanation', 'err', 'word', 'answer', 'riddle', 'quote', 'prompt', 'opener', 'guide', 'kutipanMateri', 'bakuForm', 'materialTitle'];
        textFields.forEach((f) => {
            if (typeof item[f] === 'string') item[f] = sanitizeLiteraryText(item[f]);
        });
        if (Array.isArray(item.options)) {
            item.options = item.options.map(sanitizeLiteraryText);
        }
        if (Array.isArray(item.acceptedVariants)) {
            item.acceptedVariants = item.acceptedVariants.map(v => sanitizeLiteraryText(String(v).toUpperCase().trim()));
        }
        if (item.word) item.word = String(item.word).toUpperCase().trim();
        if (typeof item.answer === 'string' && (gameKey === 'teka_teki' || gameKey === 'tebak_kata' || gameKey === 'susun_kata')) {
            item.answer = item.answer.toUpperCase().trim();
        }
        if (gameKey === 'teka_teki') {
            if (!item.prompt && item.riddle) item.prompt = item.riddle;
            if (!item.riddle && item.prompt) item.riddle = item.prompt;
        }
        if (gameKey === 'tebak_kata') {
            const variants = Array.isArray(item.acceptedVariants) ? item.acceptedVariants.slice() : [];
            if (item.word && !variants.includes(item.word)) variants.unshift(item.word);
            if (item.word === 'IN MEDIAS RES' && !variants.includes('IN MEDIA RES')) variants.push('IN MEDIA RES');
            item.acceptedVariants = Array.from(new Set(variants.filter(Boolean)));
            if (!item.hintTrigger && item.word) {
                const lettersOnly = item.word.replace(/[^A-Z]/g, '');
                item.hintTrigger = `Diawali huruf "${item.word.charAt(0)}" (${lettersOnly.length} huruf)`;
            }
        }
        if (!item.kutipanMateri) {
            if (item.exp || item.explanation || item.desc) {
                item.kutipanMateri = `Rujukan Kaidah Bahan Ajar: "${item.exp || item.explanation || item.desc}"`;
            } else if (item.clue || item.hint) {
                item.kutipanMateri = `Rujukan Kosakata KBBI & Materi: "${item.clue || item.hint}"`;
            } else {
                item.kutipanMateri = `Rujukan Kurikulum Literasi Cendekia Aksara.`;
            }
        }
        return item;
    }

    function isValidQuestionForGame(gameKey, item) {
        if (!item || typeof item !== 'object') return false;
        if (gameKey === 'kuis_pintar') {
            const hasQ = typeof (item.q || item.question) === 'string' && (item.q || item.question).trim().length >= 6;
            const hasOpts = Array.isArray(item.options) && item.options.length >= 2;
            const ansIdx = typeof item.answer === 'number' ? item.answer : item.correct;
            return hasQ && hasOpts && typeof ansIdx === 'number' && ansIdx >= 0 && ansIdx < item.options.length;
        }
        if (gameKey === 'tebak_kata') {
            return typeof item.word === 'string' && item.word.replace(/[^A-Z]/g, '').length >= 3 && typeof (item.clue || item.hint) === 'string';
        }
        if (gameKey === 'perbaiki_kalimat') {
            return typeof item.err === 'string' && item.err.trim().length >= 6 && Array.isArray(item.options) && item.options.length >= 2;
        }
        if (gameKey === 'susun_kata') {
            return typeof item.word === 'string' && /^[A-Z]{3,}$/.test(item.word.replace(/\s+/g, '')) && typeof (item.clue || item.hint) === 'string';
        }
        if (gameKey === 'teka_teki') {
            return typeof (item.prompt || item.riddle) === 'string' && typeof (item.answer || item.word) === 'string';
        }
        if (gameKey === 'tebak_sastra') {
            return typeof item.question === 'string' && Array.isArray(item.options) && item.options.length >= 2;
        }
        if (gameKey === 'sambung_cerita') {
            return typeof item.opener === 'string' && item.opener.trim().length >= 15;
        }
        if (gameKey === 'tantangan_cepat') {
            return typeof item.word === 'string' && typeof item.isBaku === 'boolean';
        }
        return true;
    }

    function ensureSeedBankLoaded() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
        if (window.CENDEKIA_BANK_SEED) return Promise.resolve(true);
        if (_seedBankPromise) return _seedBankPromise;
        _seedBankPromise = new Promise((resolve) => {
            const existing = document.querySelector('script[data-cendekia-seed="1"]');
            if (existing) {
                setTimeout(() => resolve(!!window.CENDEKIA_BANK_SEED), 600);
                return;
            }
            const timer = setTimeout(() => resolve(!!window.CENDEKIA_BANK_SEED), 1800);
            const s = document.createElement('script');
            s.src = '/js/bank-soal-seed.js';
            s.async = true;
            s.dataset.cendekiaSeed = '1';
            s.onload = () => { clearTimeout(timer); resolve(!!window.CENDEKIA_BANK_SEED); };
            s.onerror = () => { clearTimeout(timer); resolve(false); };
            (document.head || document.documentElement).appendChild(s);
        });
        return _seedBankPromise;
    }

    function getDynamicPerbaikiCount() {
        const min = 15;
        const max = 25;
        if (!IS_MEM_5K) return 10;
        const storageKey = 'cendekia_pk_last_count_5k';
        let prev = 0;
        try { prev = parseInt(localStorage.getItem(storageKey) || '0', 10) || 0; } catch (e) {}
        let chosen = min + Math.floor(Math.random() * (max - min + 1));
        if (chosen === prev) {
            chosen = min + ((chosen - min + 1 + Math.floor(Math.random() * 5)) % (max - min + 1));
        }
        try { localStorage.setItem(storageKey, String(chosen)); } catch (e) {}
        return chosen;
    }

    function getQuestionBank(gameKey) {
        let defaults = [];
        if (gameKey === 'kuis_pintar') defaults = DEFAULT_BANK_KUIS_PINTAR;
        else if (gameKey === 'tebak_kata') defaults = DEFAULT_BANK_TEBAK_KATA;
        else if (gameKey === 'susun_kata') defaults = DEFAULT_BANK_SUSUN_KATA;
        else if (gameKey === 'teka_teki') defaults = DEFAULT_BANK_TEKA_TEKI;
        else if (gameKey === 'tebak_sastra') defaults = DEFAULT_BANK_TEBAK_SASTRA;
        else if (gameKey === 'perbaiki_kalimat') defaults = DEFAULT_BANK_PERBAIKI_KALIMAT;
        else if (gameKey === 'tantangan_cepat') defaults = DEFAULT_BANK_TANTANGAN_CEPAT;
        else if (gameKey === 'sambung_cerita') defaults = DEFAULT_BANK_SAMBUNG_CERITA;

        const seedList = (typeof window !== 'undefined' && window.CENDEKIA_BANK_SEED && Array.isArray(window.CENDEKIA_BANK_SEED[gameKey]))
            ? window.CENDEKIA_BANK_SEED[gameKey]
            : [];

        let stored = [];
        try {
            const raw = localStorage.getItem('cendekia_qbank_' + gameKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) stored = parsed;
            }
        } catch (e) {}

        const combined = [...stored, ...seedList, ...defaults];
        const deduped = [];
        const seenIds = new Set();
        const seenSigs = new Set();

        for (let i = 0; i < combined.length; i++) {
            const clean = sanitizeQuestionItem(gameKey, combined[i]);
            if (!clean || !isValidQuestionForGame(gameKey, clean)) continue;
            const id = String(clean.id || `q_${gameKey}_${i}`);
            clean.id = id;
            const sig = getQuestionSignature(clean);
            if (seenIds.has(id) || (sig && seenSigs.has(sig))) continue;
            seenIds.add(id);
            if (sig) seenSigs.add(sig);
            deduped.push(clean);
            if (deduped.length >= BANK_CYCLE_LIMIT + 100) break;
        }

        try {
            if (deduped.length !== stored.length) {
                localStorage.setItem('cendekia_qbank_' + gameKey, JSON.stringify(deduped));
            }
        } catch (e) {}
        return deduped;
    }

    function addToQuestionBank(gameKey, items) {
        if (!Array.isArray(items) || items.length === 0) return 0;
        try {
            const current = getQuestionBank(gameKey);
            const seenIds = new Set(current.map(c => c.id));
            const seenSigs = new Set(current.map(getQuestionSignature).filter(Boolean));
            let addedCount = 0;

            items.forEach((rawItem, idx) => {
                const clean = sanitizeQuestionItem(gameKey, rawItem);
                if (!clean || !isValidQuestionForGame(gameKey, clean)) return;
                const sig = getQuestionSignature(clean);
                const id = clean.id || `ai_${gameKey}_${Date.now().toString(36)}_${idx}`;
                if (seenIds.has(id) || (sig && seenSigs.has(sig))) return;
                clean.id = id;
                clean.difficulty = (clean.difficulty === 'santai' || clean.difficulty === 'tantangan') ? clean.difficulty : (idx % 2 === 0 ? 'santai' : 'tantangan');
                seenIds.add(id);
                if (sig) seenSigs.add(sig);
                current.unshift(clean);
                addedCount++;
            });

            if (addedCount > 0) {
                const trimmed = current.slice(0, BANK_CYCLE_LIMIT + 100);
                localStorage.setItem('cendekia_qbank_' + gameKey, JSON.stringify(trimmed));
            }
            return addedCount;
        } catch (e) {
            console.warn('[Cendekia Central] Gagal menambahkan soal ke Bank Soal:', e);
            return 0;
        }
    }

    async function loadRemoteQuestionBank(gameKey, forceRefresh = false) {
        const now = Date.now();
        if (!forceRefresh && _remoteBankLoadedAt[gameKey] && (now - _remoteBankLoadedAt[gameKey] < 10 * 60 * 1000)) {
            return getQuestionBank(gameKey);
        }
        try {
            const fb = await getFirebaseBridge();
            if (fb && fb.db) {
                const qRef = fb.query(
                    fb.collection(fb.db, 'bank_soal_batches'),
                    fb.where('gameKey', '==', gameKey),
                    fb.limit(35)
                );
                const snap = await fb.getDocs(qRef);
                const collected = [];
                snap.forEach((d) => {
                    const data = d.data() || {};
                    if (Array.isArray(data.items)) {
                        data.items.forEach(it => collected.push(it));
                    }
                });
                if (collected.length > 0) {
                    addToQuestionBank(gameKey, collected);
                }
                _remoteBankLoadedAt[gameKey] = now;
            }
        } catch (e) {
            console.warn('[Cendekia Central] Load bank_soal_batches warn:', e?.message || e);
        }
        return getQuestionBank(gameKey);
    }

    function normalizeGameMode(mode) {
        if (!mode && typeof window !== 'undefined' && window.location) {
            const p = new URLSearchParams(window.location.search);
            mode = p.get('mode') || localStorage.getItem('cendekia_active_game_mode');
        }
        mode = String(mode || 'santai').toLowerCase().trim();
        if (mode !== 'tantangan' && mode !== 'acak') mode = 'santai';
        return mode;
    }

    function getServedQuestionHistory(gameKey, mode = 'santai') {
        const m = normalizeGameMode(mode);
        try {
            const raw = localStorage.getItem('cendekia_served_' + gameKey + '_' + m);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    function markQuestionsServed(gameKey, questionIds, mode = 'santai') {
        if (!Array.isArray(questionIds) || questionIds.length === 0) return;
        const m = normalizeGameMode(mode);
        try {
            const history = getServedQuestionHistory(gameKey, m);
            const now = Date.now();
            questionIds.forEach((id, idx) => {
                if (id) history[id] = now + idx;
            });
            // Pertahankan jendela siklus non-repetitif sesuai tier (500 Free / 1000 5K)
            const entries = Object.entries(history);
            if (entries.length > BANK_CYCLE_LIMIT) {
                entries.sort((a, b) => (a[1] || 0) - (b[1] || 0));
                const trimmedObj = {};
                entries.slice(entries.length - BANK_CYCLE_LIMIT).forEach(([k, v]) => {
                    trimmedObj[k] = v;
                });
                localStorage.setItem('cendekia_served_' + gameKey + '_' + m, JSON.stringify(trimmedObj));
            } else {
                localStorage.setItem('cendekia_served_' + gameKey + '_' + m, JSON.stringify(history));
            }
        } catch (e) {}
    }

    function getQuestionSelectionStats(gameKey, mode = 'santai') {
        const m = normalizeGameMode(mode);
        const bank = getQuestionBank(gameKey);
        const history = getServedQuestionHistory(gameKey, m);
        const total = bank.length;
        let served = 0;
        bank.forEach((q) => {
            if (history[q.id]) served++;
        });
        return {
            total,
            served,
            unserved: Math.max(0, total - served),
            cycleLimit: BANK_CYCLE_LIMIT,
            mode: m
        };
    }

    async function maybeReplenishBankFromMaterials(gameKey, materialsList = null) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
        if (_bankReplenishInFlight[gameKey]) return 0;

        const tsKey = 'cendekia_autogen_ts_' + gameKey;
        try {
            const lastTs = parseInt(localStorage.getItem(tsKey) || '0', 10) || 0;
            if (Date.now() - lastTs < 8 * 60 * 1000) return 0;
        } catch (e) {}

        _bankReplenishInFlight[gameKey] = true;
        try {
            const materials = Array.isArray(materialsList) && materialsList.length > 0
                ? materialsList
                : await getAllMaterials().catch(() => []);
            if (!Array.isArray(materials) || materials.length === 0) return 0;

            const existingBank = getQuestionBank(gameKey);
            const batchIndex = Math.floor(existingBank.length / 15) + (Date.now() % 7);
            const excludeSamples = existingBank
                .slice(0, 35)
                .map(q => (q.question || q.q || q.err || q.word || q.prompt || q.opener || '').slice(0, 90))
                .filter(Boolean);

            localStorage.setItem(tsKey, String(Date.now()));

            const res = await fetch('/api/central', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'generate-bank-batch',
                    materials: materials.slice(0, 8),
                    gameKey,
                    batchIndex,
                    count: gameKey === 'sambung_cerita' ? 6 : 20,
                    excludeSamples,
                    tier: IS_MEM_5K ? '5k' : 'free'
                })
            });
            if (!res.ok) return 0;
            const data = await res.json().catch(() => ({}));
            const items = Array.isArray(data.items) ? data.items : [];
            if (items.length === 0) return 0;

            const added = addToQuestionBank(gameKey, items);
            try {
                const fb = await getFirebaseBridge();
                if (fb && fb.db) {
                    const batchId = `${gameKey}_auto_${Date.now().toString(36)}`;
                    await fb.setDoc(fb.doc(fb.db, 'bank_soal_batches', batchId), {
                        gameKey,
                        dateKey: getTodayDateKeyWIB(),
                        materialTitle: data.materialTitle || 'Kurikulum Literasi',
                        count: items.length,
                        items,
                        tier: IS_MEM_5K ? '5k' : 'free',
                        createdAt: Date.now()
                    });
                }
            } catch (fsErr) {
                console.warn('[Cendekia Central] Auto batch Firestore save warn:', fsErr?.message || fsErr);
            }
            return added;
        } catch (e) {
            return 0;
        } finally {
            _bankReplenishInFlight[gameKey] = false;
        }
    }

    function selectQuestionsFromBank(gameKey, count, mode = 'santai') {
        const bank = getQuestionBank(gameKey);
        if (!bank || bank.length === 0) return [];

        const normalizedMode = normalizeGameMode(mode);

        // 1. Filter berbasis mode permainan tanpa kehilangan pool cadangan
        let primaryPool = [];
        if (normalizedMode === 'santai') {
            const santaiOnly = bank.filter(q => q.difficulty === 'santai');
            primaryPool = santaiOnly.length >= count ? santaiOnly : bank.slice();
        } else if (normalizedMode === 'tantangan') {
            const tantanganOnly = bank.filter(q => q.difficulty === 'tantangan');
            primaryPool = tantanganOnly.length >= count ? tantanganOnly : bank.slice();
        } else {
            primaryPool = bank.slice();
        }

        // 2. Pelacakan Ketat "BELUM" vs "SUDAH" (Siklus 1:500 Free / 1:1000 5K)
        const servedHistory = getServedQuestionHistory(gameKey, normalizedMode);
        const belum = [];
        const sudah = [];

        primaryPool.forEach(q => {
            const servedTime = servedHistory[q.id];
            if (!servedTime) {
                belum.push(q);
            } else {
                sudah.push({ q, servedTime });
            }
        });

        // Acak soal "BELUM" agar bervariasi tiap putaran
        for (let i = belum.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [belum[i], belum[j]] = [belum[j], belum[i]];
        }

        let selected = belum.slice(0, count);

        // 3. Jika soal "BELUM" di mode ini < target, cari dulu soal "BELUM" dari seluruh bank
        if (selected.length < count && primaryPool.length < bank.length) {
            const selectedIds = new Set(selected.map(s => s.id));
            const extraBelum = bank.filter(q => !selectedIds.has(q.id) && !servedHistory[q.id]);
            for (let i = extraBelum.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [extraBelum[i], extraBelum[j]] = [extraBelum[j], extraBelum[i]];
            }
            selected = selected.concat(extraBelum.slice(0, count - selected.length));
        }

        // 4. Jika seluruh siklus sudah terpakai, ambil yang paling lama muncul ("sudah" terlama)
        if (selected.length < count) {
            sudah.sort((a, b) => (a.servedTime || 0) - (b.servedTime || 0));
            const selectedIds = new Set(selected.map(s => s.id));
            for (let i = 0; i < sudah.length && selected.length < count; i++) {
                if (!selectedIds.has(sudah[i].q.id)) {
                    selected.push(sudah[i].q);
                    selectedIds.add(sudah[i].q.id);
                }
            }
        }

        // Acak urutan akhir agar santai/tantangan pada mode acak tetap tercampur alami
        for (let i = selected.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [selected[i], selected[j]] = [selected[j], selected[i]];
        }

        // 5. Tandai status "SUDAH" dan sinkronkan ke cloud memory
        markQuestionsServed(gameKey, selected.map(q => q.id), normalizedMode);
        scheduleCloudMemorySync();

        return selected;
    }

    // Menghitung akumulasi XP aktual yang didapatkan user hari ini
    function getTodayEarnedXP() {
        const todayKey = getTodayDateKeyWIB();
        const history = getHistory();
        let total = 0;

        if (Array.isArray(history)) {
            history.forEach(item => {
                const itemDate = item.isoDate || (item.timestamp ? new Date(item.timestamp).toISOString().split('T')[0] : '');
                if (itemDate === todayKey) {
                    if (typeof item.value === 'number' && (item.type === 'xp' || item.type === 'award' || item.icon === 'award')) {
                        total += item.value;
                    } else if (typeof item.title === 'string') {
                        const match = item.title.match(/\+(\d+)\s*XP/i);
                        if (match) {
                            total += parseInt(match[1]);
                        }
                    }
                }
            });
        }

        // Akumulasi dari game result hari ini jika ada (seluruh 8 arena & 3 mode)
        const gameKeys = ['kuis_pintar', 'tebak_kata', 'susun_kata', 'teka_teki', 'tebak_sastra', 'sambung_cerita', 'perbaiki_kalimat', 'tantangan_cepat', 'tulis_aku'];
        let gameResultsTotal = 0;
        const modes = ['santai', 'tantangan', 'acak'];
        gameKeys.forEach(gk => {
            modes.forEach(m => {
                const res = getGameResult(gk, m);
                if (res && typeof res.xpEarned === 'number' && res.xpEarned > 0) {
                    gameResultsTotal += res.xpEarned;
                }
            });
        });

        return Math.max(total, gameResultsTotal);
    }

    // Mendeteksi draft game yang belum tuntas per mode
    function getUnfinishedGames(modeFilter = null) {
        const activeMode = normalizeGameMode(modeFilter);
        const list = [
            { key: 'kuis_pintar', title: 'Kuis Pintar', link: `${PORTAL_PREFIX}/permainan/kuis-pintar.html`, total: 15, icon: 'brain', color: '#7c3aed', bg: '#ede9fe' },
            { key: 'tebak_kata', title: 'Tebak Kata', link: `${PORTAL_PREFIX}/permainan/tebak-kata.html`, total: 10, icon: 'text-search', color: '#0284c7', bg: '#e0f2fe' },
            { key: 'susun_kata', title: 'Susun Kata', link: `${PORTAL_PREFIX}/permainan/susun-kata.html`, total: 10, icon: 'combine', color: '#059669', bg: '#d1fae5' },
            { key: 'teka_teki', title: 'Teka-Teki Aksara', link: `${PORTAL_PREFIX}/permainan/teka-teki.html`, total: 10, icon: 'puzzle', color: '#b45309', bg: '#fef3c7' }
        ];

        if (IS_MEM_5K || (typeof IS_MEM_10K !== 'undefined' && IS_MEM_10K)) {
            list.push(
                { key: 'tebak_sastra', title: 'Tebak Sastra', link: `${PORTAL_PREFIX}/permainan/tebak-sastra.html`, total: 10, icon: 'book-open', color: '#059669', bg: '#dcfce7' },
                { key: 'sambung_cerita', title: 'Sambung Cerita', link: `${PORTAL_PREFIX}/permainan/sambung-cerita.html`, total: 3, icon: 'book-text', color: '#2563eb', bg: '#dbeafe' },
                { key: 'perbaiki_kalimat', title: 'Perbaiki Kalimat', link: `${PORTAL_PREFIX}/permainan/perbaiki-kalimat.html`, total: IS_MEM_5K ? 20 : 10, icon: 'spell-check', color: '#e11d48', bg: '#ffe4e6' },
                { key: 'tantangan_cepat', title: 'Tantangan Cepat', link: `${PORTAL_PREFIX}/permainan/tantangan-cepat.html`, total: 10, icon: 'timer', color: '#ea580c', bg: '#ffedd5' },
                { key: 'tulis_aku', title: 'Tulis Aku (Si Beruang)', link: `${PORTAL_PREFIX}/permainan/tulis-aku.html`, total: 8, icon: 'feather', color: '#b45309', bg: '#fef3c7' }
            );
        }

        const unfinished = [];

        list.forEach(g => {
            if (isGameCompletedToday(g.key, activeMode)) return;

            const draft = getGameDraft(g.key, activeMode);
            if (!draft) return;

            let answered = 0;
            if (g.key === 'kuis_pintar') {
                answered = Object.keys(draft.answers || {}).length;
            } else if (draft.currentIndex !== undefined) {
                answered = draft.currentIndex;
            } else if (draft.pIndex !== undefined) {
                answered = draft.pIndex;
            } else if (draft.rIndex !== undefined) {
                answered = draft.rIndex;
            }

            const effectiveTotal = (draft && Array.isArray(draft.questions) && draft.questions.length > 0)
                ? draft.questions.length
                : g.total;

            // Jika permainan sedang berjalan dan belum tuntas
            if (answered > 0 && answered < effectiveTotal) {
                unfinished.push({
                    ...g,
                    total: effectiveTotal,
                    answeredCount: answered,
                    remainingCount: effectiveTotal - answered,
                    mode: activeMode,
                    savedAt: draft.savedAt
                });
            }
        });

        return unfinished;
    }

    // Notifikasi XP Melayang Naik & Memudar (Tanpa Background Hitam / Modal Nyangkut)
    function showFloatingXP(amount, bonusLabel = '') {
        try {
            const toast = document.createElement('div');
            toast.className = 'floating-xp-toast' + (bonusLabel ? ' bonus' : '');
            toast.innerHTML = `+${amount} XP${bonusLabel ? ' <b>' + bonusLabel + '</b>' : ''}`;
            document.body.appendChild(toast);
            setTimeout(() => {
                if (toast && toast.parentElement) toast.remove();
            }, 1900);
        } catch (e) {}
    }

    // Balon Motivasi Melayang Naik & Memudar Otomatis
    function showEncouragementToast(message = 'Semangat, sebentar lagi! ✨') {
        try {
            const toast = document.createElement('div');
            toast.className = 'floating-encouragement-toast';
            toast.innerHTML = `<i data-lucide="sparkles" style="width:14px; height:14px; color:#f59e0b; flex-shrink:0;"></i> <span>${message}</span>`;
            document.body.appendChild(toast);
            if (window.lucide) lucide.createIcons();
            setTimeout(() => {
                if (toast && toast.parentElement) toast.remove();
            }, 2400);
        } catch (e) {}
    }

    // ========================================================
    // AUTOSAVE DRAFT & PERSISTENSI HASIL KUIS/GAME (PER-MODE)
    // ========================================================
    function getDraftStorageKey(gameKey, mode) {
        const m = normalizeGameMode(mode);
        return `cendekia_draft_${gameKey}_${m}_${getTodayDateKeyWIB()}`;
    }

    function getResultStorageKey(gameKey, mode) {
        const m = normalizeGameMode(mode);
        return `cendekia_result_${gameKey}_${m}_${getTodayDateKeyWIB()}`;
    }

    function saveGameDraft(gameKey, draftData, mode) {
        try {
            const m = normalizeGameMode(mode || draftData?.mode);
            const key = getDraftStorageKey(gameKey, m);
            localStorage.setItem(key, JSON.stringify({
                ...draftData,
                mode: m,
                savedAt: Date.now(),
                dateKey: getTodayDateKeyWIB()
            }));
            return true;
        } catch (e) {
            console.warn('[Cendekia Central] Gagal menyimpan draft game:', e);
            return false;
        }
    }

    function getGameDraft(gameKey, mode) {
        try {
            const m = normalizeGameMode(mode);
            const key = getDraftStorageKey(gameKey, m);
            const raw = localStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed.dateKey === getTodayDateKeyWIB()) {
                    return parsed;
                }
                localStorage.removeItem(key);
            }
            if (m === 'santai') {
                const legacyKey = `cendekia_draft_${gameKey}_${getTodayDateKeyWIB()}`;
                const legacyRaw = localStorage.getItem(legacyKey);
                if (legacyRaw) {
                    const p = JSON.parse(legacyRaw);
                    if (p.dateKey === getTodayDateKeyWIB()) return p;
                }
            }
            return null;
        } catch (e) {
            return null;
        }
    }

    function clearGameDraft(gameKey, mode) {
        try {
            const m = normalizeGameMode(mode);
            localStorage.removeItem(getDraftStorageKey(gameKey, m));
            if (m === 'santai') {
                localStorage.removeItem(`cendekia_draft_${gameKey}_${getTodayDateKeyWIB()}`);
            }
        } catch (e) {}
    }

    async function saveGameResult(gameKey, resultData, mode) {
        const m = normalizeGameMode(mode || resultData?.mode);
        const todayKey = getTodayDateKeyWIB();
        const payload = {
            ...resultData,
            gameKey,
            mode: m,
            dateKey: todayKey,
            completedAt: new Date().toISOString(),
            expiresAt: getNextMidnightWIBTimestamp()
        };

        // 1. Simpan di localStorage scoped mode
        try {
            localStorage.setItem(getResultStorageKey(gameKey, m), JSON.stringify(payload));
            clearGameDraft(gameKey, m);
        } catch (e) {}

        // 2. Simpan di Firestore jika user terotentikasi
        try {
            const fb = await getFirebaseBridge();
            if (fb && fb.auth.currentUser) {
                const uid = fb.auth.currentUser.uid;
                await fb.setDoc(fb.doc(fb.db, "users", uid, "game_history", `${gameKey}_${m}_${todayKey}`), payload);
            }
        } catch (err) {
            console.warn('[Cendekia Central] Gagal menyimpan riwayat kuis ke cloud:', err);
        }

        // 3. Update statistik user (Kuis Selesai vs Game Selesai)
        const user = getUser();
        if (!user.stats) user.stats = { quizCompleted: 0, gamesCompleted: 0, materialsLearned: 0, worksCreated: 0, ideasArchived: 0 };
        if (gameKey === 'kuis_pintar') {
            user.stats.quizCompleted = (user.stats.quizCompleted || 0) + 1;
        } else {
            user.stats.gamesCompleted = (user.stats.gamesCompleted || 0) + 1;
        }
        saveUser(user);

        // 4. Catat aktivitas global dengan label mode & sinkronkan memori cloud
        const modeLabel = m.charAt(0).toUpperCase() + m.slice(1);
        const gameTitle = gameKey === 'kuis_pintar' ? 'Kuis Pintar' : gameKey.replace(/_/g, ' ');
        logActivity(`Menyelesaikan ${gameTitle} [Mode ${modeLabel}] (Skor: ${resultData.score || 0})`, gameKey === 'kuis_pintar' ? 'brain' : 'gamepad-2', gameKey === 'kuis_pintar' ? 'quiz' : 'game', resultData.xpEarned || 0);
        scheduleCloudMemorySync();

        // 5. Trigger Notifikasi Skor Bermain Otomatis
        try {
            if (window.CendekiaNotifikasi && typeof window.CendekiaNotifikasi.notifSkorBermain === 'function') {
                const finalScore = resultData.score !== undefined ? resultData.score : 100;
                const finalXP = resultData.xpEarned || resultData.earnedXP || 25;
                window.CendekiaNotifikasi.notifSkorBermain(modeLabel, finalScore, finalXP);
            }
        } catch (_) {}

        return payload;
    }

    function getGameResult(gameKey, mode) {
        try {
            const m = normalizeGameMode(mode);
            const key = getResultStorageKey(gameKey, m);
            const raw = localStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed.dateKey === getTodayDateKeyWIB()) {
                    return parsed;
                }
                return null;
            }
            if (m === 'santai') {
                const legacyKey = `cendekia_result_${gameKey}_${getTodayDateKeyWIB()}`;
                const legacyRaw = localStorage.getItem(legacyKey);
                if (legacyRaw) {
                    const p = JSON.parse(legacyRaw);
                    if (p.dateKey === getTodayDateKeyWIB() && (!p.mode || p.mode === 'santai')) return p;
                }
            }
            return null;
        } catch (e) {
            return null;
        }
    }

    function isGameCompletedToday(gameKey, mode) {
        return getGameResult(gameKey, mode) !== null;
    }

    // ========================================================
    // GENERATOR LAPORAN EVALUASI & HASIL BELAJAR (PDFMAKE)
    // ========================================================
    function downloadEvaluationPDF(evalData, userProfile) {
        const executePdf = () => {
            if (!window.pdfMake) {
                alert("Pustaka PDFMake belum siap. Harap tunggu beberapa detik.");
                return;
            }

            const studentName = userProfile?.name || evalData.studentName || 'Peserta Cendekia';
            const studentTier = userProfile?.tier || 'Member 5K';
            const reportTitle = evalData.title || 'Laporan Evaluasi Pembelajaran & Kartu Nilai';
            const rawMode = String(evalData.mode || 'santai').trim();
            const modeLabel = rawMode.charAt(0).toUpperCase() + rawMode.slice(1);
            const dateStr = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
            const timeStr = getWIBDate().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
            const questions = Array.isArray(evalData.questions) ? evalData.questions : [];
            const totalCount = evalData.totalCount || questions.length || 0;
            const correctCount = typeof evalData.correctCount === 'number'
                ? evalData.correctCount
                : questions.filter(q => q && q.isCorrect).length;
            const wrongCount = Math.max(0, totalCount - correctCount);
            const score = Math.round(evalData.score || 0);
            const xpEarned = evalData.xpEarned || (correctCount * 10);

            let gradeText = "SANGAT BAIK (MAHIR LITERASI)";
            let gradeColor = "#059669";
            if (score < 50) {
                gradeText = "PERLU BIMBINGAN & EVALUASI";
                gradeColor = "#dc2626";
            } else if (score < 70) {
                gradeText = "CUKUP (PERLU PEMANTAPAN KAIDAH)";
                gradeColor = "#d97706";
            } else if (score < 85) {
                gradeText = "BAIK (KOMPETENSI TERCAPAI)";
                gradeColor = "#0284c7";
            }

            // Susun tiap butir soal dengan format editorial rapi tanpa kotak-kotak tabel
            const questionBlocks = [];
            questions.forEach((q, idx) => {
                if (!q) return;
                const qNum = idx + 1;
                const isCreative = Boolean(q.isCreative || /^Skor AI Kurator|^Skor Estetika/i.test(String(q.correctText || '')));
                const isCorrect = Boolean(q.isCorrect);
                const selectedText = String(q.selectedText || (Array.isArray(q.options) && q.selectedIdx !== undefined ? q.options[q.selectedIdx] : '') || '(Tidak dijawab)');
                const correctText = String(q.correctText || (Array.isArray(q.options) && q.correctIdx !== undefined ? q.options[q.correctIdx] : '') || '-');
                const rawExp = String(q.exp || q.explanation || q.desc || '').trim();
                const rawCite = String(q.kutipanMateri || q.citation || '').trim();
                const cleanQText = String(q.q || q.question || q.prompt || 'Butir Soal');

                let explanationText = rawExp;
                if (!explanationText) {
                    explanationText = isCreative
                        ? 'Karya telah ditelaah langsung oleh Kurator AI berdasarkan kesesuaian alur, diksi, dan EYD V.'
                        : `Jawaban yang tepat sesuai kaidah KBBI V & EYD V adalah "${correctText}".`;
                }

                const statusText = isCreative ? 'DINILAI KURATOR AI' : (isCorrect ? 'BENAR ✓' : 'SALAH ✗');
                const statusColor = isCreative ? '#9d174d' : (isCorrect ? '#059669' : '#dc2626');
                const accentBarColor = isCreative ? '#db2777' : (isCorrect ? '#10b981' : '#ef4444');

                const detailStack = [];
                if (isCreative) {
                    detailStack.push({
                        text: [
                            { text: 'Karya / Lanjutan Anda: ', bold: true, color: '#334155' },
                            { text: `"${selectedText}"`, color: '#1e293b' }
                        ],
                        fontSize: 9,
                        margin: [0, 0, 0, 3]
                    });
                    detailStack.push({
                        text: [
                            { text: 'Penilaian: ', bold: true, color: '#9d174d' },
                            { text: correctText, bold: true, color: '#003366' }
                        ],
                        fontSize: 9,
                        margin: [0, 0, 0, 4]
                    });
                } else {
                    const answerRichText = [
                        { text: 'Jawaban Anda: ', bold: true, color: '#334155' },
                        { text: selectedText, bold: true, color: isCorrect ? '#065f46' : '#dc2626' }
                    ];
                    if (!isCorrect || (correctText && correctText !== '-' && correctText.toUpperCase() !== selectedText.toUpperCase())) {
                        answerRichText.push({ text: '   •   Kunci Jawaban: ', bold: true, color: '#334155' });
                        answerRichText.push({ text: correctText, bold: true, color: '#059669' });
                    }
                    detailStack.push({
                        text: answerRichText,
                        fontSize: 9,
                        margin: [0, 0, 0, 4]
                    });
                }

                // Pembahasan ditempatkan tepat di bawah setiap soal & jawaban
                detailStack.push({
                    text: [
                        { text: 'Pembahasan: ', bold: true, color: '#003366' },
                        { text: explanationText, color: '#334155' }
                    ],
                    fontSize: 8.5,
                    lineHeight: 1.35,
                    margin: [0, 0, 0, rawCite && !explanationText.includes(rawCite) ? 3 : 0]
                });

                if (rawCite && !explanationText.includes(rawCite)) {
                    detailStack.push({
                        text: [
                            { text: 'Rujukan Materi: ', bold: true, color: '#64748b' },
                            { text: rawCite, italics: true, color: '#64748b' }
                        ],
                        fontSize: 8,
                        lineHeight: 1.3
                    });
                }

                questionBlocks.push({
                    unbreakable: true,
                    margin: [0, 4, 0, 8],
                    stack: [
                        {
                            columns: [
                                {
                                    width: '*',
                                    text: `${qNum}. ${cleanQText}`,
                                    fontSize: 9.5,
                                    bold: true,
                                    color: '#0f172a',
                                    lineHeight: 1.3
                                },
                                {
                                    width: 'auto',
                                    text: statusText,
                                    fontSize: 8.5,
                                    bold: true,
                                    color: statusColor,
                                    alignment: 'right',
                                    margin: [10, 1, 0, 0]
                                }
                            ],
                            margin: [0, 0, 0, 5]
                        },
                        {
                            margin: [4, 0, 0, 6],
                            table: {
                                widths: ['*'],
                                body: [[{ stack: detailStack }]]
                            },
                            layout: {
                                hLineWidth: () => 0,
                                vLineWidth: (i) => (i === 0 ? 2.5 : 0),
                                vLineColor: () => accentBarColor,
                                paddingLeft: () => 10,
                                paddingRight: () => 2,
                                paddingTop: () => 2,
                                paddingBottom: () => 2
                            }
                        },
                        {
                            canvas: [
                                { type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 0.6, lineColor: '#e2e8f0' }
                            ]
                        }
                    ]
                });
            });

            const docDefinition = {
                pageSize: 'A4',
                pageMargins: [36, 40, 36, 42],
                header: function(currentPage, pageCount) {
                    return {
                        margin: [36, 16, 36, 0],
                        columns: [
                            { text: 'Cendekia Aksara Edukasi • Laporan Evaluasi Member 5K', fontSize: 7.5, color: '#94a3b8' },
                            { text: `Halaman ${currentPage} dari ${pageCount}`, alignment: 'right', fontSize: 7.5, color: '#94a3b8' }
                        ]
                    };
                },
                content: [
                    // 1. HEADER EDITORIAL BERSIH (TANPA KOTAK TABEL)
                    {
                        canvas: [
                            { type: 'rect', x: 0, y: 0, w: 523, h: 3, color: '#003366' },
                            { type: 'rect', x: 0, y: 3, w: 140, h: 1.5, color: '#d4af37' }
                        ],
                        margin: [0, 0, 0, 10]
                    },
                    {
                        columns: [
                            {
                                width: '*',
                                stack: [
                                    { text: 'PT CENDEKIA AKSARA EDUKASI', fontSize: 8.5, bold: true, color: '#b45309', letterSpacing: 0.5 },
                                    { text: reportTitle.toUpperCase(), fontSize: 13.5, bold: true, color: '#003366', margin: [0, 2, 0, 2] },
                                    { text: 'Rekapitulasi Jawaban Benar/Salah serta Pembahasan Setiap Soal & Kaidah', fontSize: 8.5, color: '#64748b' }
                                ]
                            },
                            {
                                width: 'auto',
                                alignment: 'right',
                                stack: [
                                    { text: `Mode: ${modeLabel}`, fontSize: 8.5, bold: true, color: '#0284c7' },
                                    { text: dateStr, fontSize: 8, color: '#475569', margin: [0, 2, 0, 0] },
                                    { text: timeStr, fontSize: 8, color: '#64748b' }
                                ]
                            }
                        ],
                        margin: [0, 0, 0, 10]
                    },
                    {
                        canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 1, lineColor: '#cbd5e1' }],
                        margin: [0, 0, 0, 10]
                    },

                    // 2. IDENTITAS PESERTA (RINGKAS & BERSIH TANPA GARIS KOTAK)
                    {
                        columns: [
                            {
                                width: '*',
                                text: [
                                    { text: 'Nama Peserta: ', fontSize: 9, color: '#64748b' },
                                    { text: studentName, fontSize: 9.5, bold: true, color: '#003366' }
                                ]
                            },
                            {
                                width: 'auto',
                                text: [
                                    { text: 'Keanggotaan: ', fontSize: 9, color: '#64748b' },
                                    { text: studentTier, fontSize: 9, bold: true, color: '#0284c7' },
                                    { text: `   •   No. Ref: CA-${Date.now().toString().slice(-6)}`, fontSize: 8.5, color: '#64748b' }
                                ]
                            }
                        ],
                        margin: [0, 0, 0, 12]
                    },

                    // 3. RINGKASAN NILAI MODERN (TANPA GRID TABEL BERGARIS)
                    {
                        table: {
                            widths: ['25%', '25%', '25%', '25%'],
                            body: [
                                [
                                    {
                                        fillColor: '#f8fafc',
                                        margin: [6, 8, 6, 8],
                                        alignment: 'center',
                                        stack: [
                                            { text: 'SKOR AKHIR', fontSize: 7.5, bold: true, color: '#64748b' },
                                            { text: `${score} / 100`, fontSize: 16, bold: true, color: '#003366', margin: [0, 2, 0, 0] }
                                        ]
                                    },
                                    {
                                        fillColor: '#ecfdf5',
                                        margin: [6, 8, 6, 8],
                                        alignment: 'center',
                                        stack: [
                                            { text: 'BENAR', fontSize: 7.5, bold: true, color: '#047857' },
                                            { text: `${correctCount} Soal`, fontSize: 14, bold: true, color: '#059669', margin: [0, 2, 0, 0] }
                                        ]
                                    },
                                    {
                                        fillColor: '#fef2f2',
                                        margin: [6, 8, 6, 8],
                                        alignment: 'center',
                                        stack: [
                                            { text: 'SALAH', fontSize: 7.5, bold: true, color: '#b91c1c' },
                                            { text: `${wrongCount} Soal`, fontSize: 14, bold: true, color: '#dc2626', margin: [0, 2, 0, 0] }
                                        ]
                                    },
                                    {
                                        fillColor: '#f5f3ff',
                                        margin: [6, 8, 6, 8],
                                        alignment: 'center',
                                        stack: [
                                            { text: 'POIN XP', fontSize: 7.5, bold: true, color: '#6d28d9' },
                                            { text: `+${xpEarned} XP`, fontSize: 14, bold: true, color: '#7c3aed', margin: [0, 2, 0, 0] }
                                        ]
                                    }
                                ]
                            ]
                        },
                        layout: 'noBorders',
                        margin: [0, 0, 0, 8]
                    },
                    {
                        text: [
                            { text: 'PREDIKAT CAPAIAN: ', bold: true, fontSize: 8.5, color: '#475569' },
                            { text: gradeText, bold: true, fontSize: 9, color: gradeColor }
                        ],
                        alignment: 'center',
                        margin: [0, 2, 0, 14]
                    },
                    {
                        canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 1, lineColor: '#003366' }],
                        margin: [0, 0, 0, 12]
                    },

                    // 4. JUDUL BAGIAN PEMBAHASAN
                    {
                        text: 'RINCIAN JAWABAN & PEMBAHASAN SETIAP SOAL',
                        fontSize: 10.5,
                        bold: true,
                        color: '#003366',
                        margin: [0, 0, 0, 3]
                    },
                    {
                        text: 'Setiap butir di bawah menampilkan status benar/salah, jawaban Anda dibandingkan kunci resmi, serta pembahasan kaidah lengkap di bawahnya.',
                        fontSize: 8,
                        color: '#64748b',
                        margin: [0, 0, 0, 10]
                    },

                    // 5. BLOK BUTIR-BUTIR SOAL
                    ...questionBlocks,

                    // 6. CATATAN KAKI & TANDA TANGAN RESMI
                    {
                        margin: [0, 16, 0, 0],
                        columns: [
                            {
                                width: '60%',
                                stack: [
                                    { text: 'Catatan Evaluasi:', fontSize: 8, bold: true, color: '#475569' },
                                    { text: '1. Hasil evaluasi ini berlaku sah sebagai rekap capaian belajar harian siswa.', fontSize: 7.5, color: '#64748b' },
                                    { text: '2. Kuis latihan berikutnya akan dibuka kembali secara otomatis setiap hari pada pukul 00:00 WIB.', fontSize: 7.5, color: '#64748b' },
                                    { text: '3. Seluruh butir soal disusun berbasis kurikulum bahan ajar terverifikasi.', fontSize: 7.5, color: '#64748b' }
                                ]
                            },
                            {
                                width: '40%',
                                alignment: 'center',
                                stack: [
                                    { text: 'Verifikasi Sistem Akademik,', fontSize: 8, color: '#475569' },
                                    { text: 'Cendekia Aksara AI Learning', fontSize: 8, bold: true, color: '#003366', margin: [0, 2, 0, 20] },
                                    { text: 'TIM KURIKULUM CENDEKIA', fontSize: 8, bold: true, decoration: 'underline', color: '#003366' },
                                    { text: 'Sistem Terverifikasi Otomatis', fontSize: 7, color: '#94a3b8' }
                                ]
                            }
                        ]
                    }
                ],
                defaultStyle: {
                    font: 'Roboto',
                    lineHeight: 1.2
                }
            };

            const slugTitle = String(evalData.title || 'Evaluasi-Bermain-Cendekia')
                .replace(/Laporan Evaluasi Pembelajaran\s*-\s*/i, '')
                .replace(/[^a-zA-Z0-9]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 40) || 'Evaluasi-Cendekia';
            const fileName = `${slugTitle}-${getTodayDateKeyWIB()}-${studentName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
            window.pdfMake.createPdf(docDefinition).download(fileName);
        };

        if (window.pdfMake) {
            executePdf();
        } else {
            const script1 = document.createElement('script');
            script1.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/pdfmake.min.js';
            script1.onload = () => {
                const script2 = document.createElement('script');
                script2.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/vfs_fonts.js';
                script2.onload = () => {
                    executePdf();
                };
                document.head.appendChild(script2);
            };
            document.head.appendChild(script1);
        }
    }

    // Ambil pool soal harian aktif (berlaku s.d. jam 00:00 WIB - pemuatan milidetik)
    async function getDailyPool() {
        const now = Date.now();
        const todayKey = getTodayDateKeyWIB();

        // 1. Prioritaskan cache lokal terlebih dahulu (0ms - loading instan milidetik)
        try {
            const localRaw = localStorage.getItem(STORAGE_KEY_DAILY_POOL);
            if (localRaw) {
                const parsed = JSON.parse(localRaw);
                if (parsed.expiresAt && now < parsed.expiresAt && parsed.dateKey === todayKey && parsed.questions) {
                    return { active: true, data: parsed };
                }
            }
        } catch (e) {}

        // 2. Ambil dari Firestore jika cache lokal belum ada atau kadaluarsa
        try {
            const fb = await getFirebaseBridge();
            if (fb) {
                const snap = await fb.getDoc(fb.doc(fb.db, "mem_free_daily_pool", "active_pool"));
                if (snap.exists()) {
                    const data = snap.data();
                    if (data.expiresAt && now < data.expiresAt && data.dateKey === todayKey && data.questions) {
                        try {
                            localStorage.setItem(STORAGE_KEY_DAILY_POOL, JSON.stringify(data));
                        } catch (e) {}
                        return { active: true, data };
                    }
                }
            }
        } catch (err) {
            console.warn('[Cendekia Central] Gagal membaca pool Firestore, beralih ke cache lokal:', err);
        }

        return { active: false, data: null };
    }

    // Hapus / Reset pool soal aktif
    async function resetDailyPool() {
        try {
            localStorage.removeItem(STORAGE_KEY_DAILY_POOL);
            const fb = await getFirebaseBridge();
            if (fb) {
                await fb.deleteDoc(fb.doc(fb.db, "mem_free_daily_pool", "active_pool"));
            }
            return true;
        } catch (err) {
            console.error('[Cendekia Central] Gagal mereset pool harian:', err);
            return false;
        }
    }

    // Generate pool soal harian baru dari materi via backend API Groq (Reset 00:00 WIB)
        // Generate pool soal harian baru dari materi via backend API Groq (Reset 00:00 WIB)
    async function generateDailyPoolFromMaterials(materials) {
        let primaryId = null;
        if (Array.isArray(materials)) {
            const p = materials.find(m => m.isPrimaryActive);
            if (p) primaryId = p.id || p.docId;
        }

        const res = await fetch('/api/central', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'generate-mem-free-daily',
                materials: materials,
                activeMaterialId: primaryId,
                dateKey: getTodayDateKeyWIB()
            })
        });

        if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || `HTTP ${res.status}: Gagal memproses paket soal.`);
        }

        const resData = await res.json();
        if (!resData.questions) {
            throw new Error('Format hasil generate soal tidak valid.');
        }

        const now = Date.now();
        const expiresAt = getNextMidnightWIBTimestamp(); // Tepat jam 00:00 WIB
        const poolDoc = {
            generatedAt: now,
            expiresAt: expiresAt,
            dateKey: getTodayDateKeyWIB(),
            questions: resData.questions,
            materialsCount: Array.isArray(materials) ? materials.length : 1,
            activeMaterialTitle: resData.activeMaterialTitle || 'Kurikulum Literasi',
            modelUsed: resData.modelUsed || 'AI Engine',
            status: 'active'
        };

        // Simpan ke Firestore untuk dibagikan ke seluruh member (User 2, 3, dst langsung memuat instan)
        try {
            const fb = await getFirebaseBridge();
            if (fb && fb.db) {
                await fb.setDoc(fb.doc(fb.db, "mem_free_daily_pool", "active_pool"), poolDoc);
            }
        } catch (e) {
            console.warn('[Cendekia Central] Gagal menyimpan pool ke Firestore:', e);
        }

        // Simpan ke localStorage & offline backup bank soal
        try {
            localStorage.setItem(STORAGE_KEY_DAILY_POOL, JSON.stringify(poolDoc));
            localStorage.setItem('cendekia_offline_bank_soal_backup', JSON.stringify({
                dateKey: getTodayDateKeyWIB(),
                expiresAt: expiresAt,
                questions: resData.questions
            }));
        } catch (e) {}

        return poolDoc;
    }

    // Helper sinkronisasi latihan harian untuk game/kuis (Pra-generasi Bank Soal 1:500/1:1000 + Anti-Repetisi Ketat)
    async function ensureDailyGame(gameKey, options = {}) {
        const { onLoading, onNoMaterials, onReady } = options;
        if (onLoading) onLoading("Memeriksa kesiapan latihan harian & bank soal...");

        const urlParams = typeof window !== 'undefined' && window.location ? new URLSearchParams(window.location.search) : new URLSearchParams();
        const activeMode = normalizeGameMode(options.mode || urlParams.get('mode') || localStorage.getItem('cendekia_active_game_mode') || 'santai');
        const targetCount = gameKey === 'kuis_pintar'
            ? 15
            : (gameKey === 'sambung_cerita'
                ? 3
                : (gameKey === 'perbaiki_kalimat' && IS_MEM_5K ? getDynamicPerbaikiCount() : 10));

        try {
            // 1. Pastikan bank soal dasar/seed siap
            await ensureSeedBankLoaded();

            // 2. Cek apakah ada draft hari ini untuk mode game ini (Resume Draft Pengerjaan)
            const draft = getGameDraft(gameKey, activeMode);
            if (draft && Array.isArray(draft.questions) && draft.questions.length > 0) {
                const cleanDraftQs = draft.questions
                    .map(q => sanitizeQuestionItem(gameKey, q))
                    .filter(q => isValidQuestionForGame(gameKey, q));
                if (cleanDraftQs.length > 0) {
                    if (onReady) onReady(cleanDraftQs, { mode: activeMode, isDraft: true, draftData: draft });
                    return;
                }
            }

            const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

            // 3. Sinkronkan Bank Soal bersama dari Firestore (hasil cron / batch admin) + Pool Harian
            if (isOnline) {
                await Promise.allSettled([
                    loadRemoteQuestionBank(gameKey),
                    (async () => {
                        const poolRes = await getDailyPool();
                        if (poolRes.active && poolRes.data && poolRes.data.questions) {
                            const poolQuestions = poolRes.data.questions[gameKey];
                            if (Array.isArray(poolQuestions) && poolQuestions.length > 0) {
                                addToQuestionBank(gameKey, poolQuestions);
                            }
                        }
                        return poolRes;
                    })()
                ]);
            }

            const poolRes = await getDailyPool();
            const statsBefore = getQuestionSelectionStats(gameKey, activeMode);

            // 4. Jika Bank Soal belum mencukupi & belum ada pool hari ini -> rakit dari materi Admin terlebih dahulu
            if (isOnline && statsBefore.unserved < targetCount && !poolRes.active) {
                if (onLoading) onLoading("Mengecek bahan ajar kurikulum untuk memperbarui Bank Soal...");
                let materials = [];
                try {
                    materials = await getAllMaterials();
                } catch (matErr) {
                    console.warn('[Cendekia Central] Gagal membaca materi:', matErr);
                }

                if (materials && materials.length > 0) {
                    const primaryMat = materials.find(m => m.isPrimaryActive) || materials[0];
                    const matTitle = primaryMat?.title || 'Kurikulum Literasi';
                    if (onLoading) {
                        onLoading(`Menyiapkan variasi Bank Soal baru dari materi "${matTitle}"...`);
                    }
                    try {
                        const newPool = await generateDailyPoolFromMaterials(materials);
                        const poolGameData = newPool.questions && newPool.questions[gameKey];
                        if (poolGameData && Array.isArray(poolGameData) && poolGameData.length > 0) {
                            addToQuestionBank(gameKey, poolGameData);
                        }
                    } catch (genErr) {
                        console.warn('[Cendekia Central] AI generate harian terkendala, memakai Bank Soal cadangan:', genErr);
                    }
                }
            }

            // 5. Seleksi soal non-repetitif ("belum" diprioritaskan di atas "sudah", jendela 500/1000)
            const selected = selectQuestionsFromBank(gameKey, targetCount, activeMode);
            if (selected && selected.length > 0) {
                // Tambah stok secara diam-diam di latar belakang jika stok belum tersaji mulai menipis
                const afterStats = getQuestionSelectionStats(gameKey, activeMode);
                if (isOnline && (afterStats.unserved < Math.max(targetCount * 2, 25) || afterStats.total < BANK_CYCLE_LIMIT)) {
                    setTimeout(() => { maybeReplenishBankFromMaterials(gameKey).catch(() => {}); }, 400);
                }
                if (onReady) {
                    onReady(selected, {
                        mode: activeMode,
                        source: poolRes.active ? 'daily_pool_bank' : (isOnline ? 'bank_soal' : 'offline_bank'),
                        poolMeta: poolRes.data || null,
                        bankStats: afterStats,
                        isOffline: !isOnline
                    });
                }
                return;
            }

            if (onNoMaterials) {
                onNoMaterials("Bahan ajar materi belum diunggah oleh Admin di sistem. Soal latihan harian belum dapat disiapkan.");
            }
        } catch (err) {
            console.error('[Cendekia Central] Error ensureDailyGame:', err);
            const fallbackSelected = selectQuestionsFromBank(gameKey, targetCount, activeMode || 'santai');
            if (fallbackSelected && fallbackSelected.length > 0 && onReady) {
                onReady(fallbackSelected, { mode: activeMode || 'santai', source: 'default_bank' });
            } else if (onNoMaterials) {
                onNoMaterials("Terjadi kendala saat memuat latihan harian: " + err.message);
            }
        }
    }

function formatTimeRemaining(ms) {
        if (ms <= 0) return 'Kadaluarsa';
        const totalSecs = Math.floor(ms / 1000);
        const hours = Math.floor(totalSecs / 3600);
        const mins = Math.floor((totalSecs % 3600) / 60);
        const secs = totalSecs % 60;
        return `${hours}j ${mins}m ${secs}d`;
    }

    // Ambil data peringkat pengguna asli (Leaderboard nyata tanpa dummy)
    async function getLeaderboardUsers() {
        const currentUser = getUser();
        const usersList = [];

        try {
            const fb = await getFirebaseBridge();
            if (fb && fb.db) {
                const snap = await fb.getDocs(fb.collection(fb.db, "users"));
                snap.forEach(d => {
                    const data = d.data();
                    const xp = typeof data.xp === 'number' ? data.xp : (parseInt(data.xp) || 0);
                    // Masukkan hanya user asli yang memiliki nama dan terdaftar di database
                    if (data.name || data.email || xp > 0) {
                        let lvl = 1;
                        for (let i = LEVELS.length - 1; i >= 0; i--) {
                            if (xp >= LEVELS[i].minXp) {
                                lvl = LEVELS[i].level;
                                break;
                            }
                        }
                        const semNum = data.semester ? (parseInt(String(data.semester).replace(/\D/g, '')) || 1) : Math.min(10, Math.ceil(lvl / 10));
                        usersList.push({
                            uid: d.id,
                            name: data.name || 'Siswa Cendekia',
                            username: data.username || '',
                            photoURL: data.photoURL || '',
                            level: lvl,
                            semesterNum: semNum,
                            levelTitle: formatLevelSemesterTitle(lvl, semNum),
                            semester: `Semester ${semNum}`,
                            xp: xp,
                            isCurrentUser: (fb.auth?.currentUser && d.id === fb.auth.currentUser.uid) || (data.email && data.email === currentUser.email)
                        });
                    }
                });
            }
        } catch (err) {
            console.warn('[Cendekia Central] Gagal membaca koleksi users dari Firestore:', err);
        }

        // Pastikan pengguna saat ini masuk ke daftar jika belum ada
        const alreadyInList = usersList.some(u => u.isCurrentUser || (currentUser.email && u.email === currentUser.email));
        if (!alreadyInList) {
            const myLvl = currentUser.level || 1;
            const mySemNum = currentUser.semester ? (parseInt(String(currentUser.semester).replace(/\D/g, '')) || 1) : Math.min(10, Math.ceil(myLvl / 10));
            usersList.push({
                uid: currentUser.uid || 'me',
                name: currentUser.name || 'Siswa Cendekia',
                username: currentUser.username || '',
                photoURL: currentUser.photoURL || '',
                level: myLvl,
                semesterNum: mySemNum,
                levelTitle: formatLevelSemesterTitle(myLvl, mySemNum),
                semester: `Semester ${mySemNum}`,
                xp: currentUser.xp || 0,
                isCurrentUser: true
            });
        }

        // Urutkan berdasarkan XP tertinggi ke terendah
        usersList.sort((a, b) => b.xp - a.xp);

        // Beri nomor peringkat asli
        usersList.forEach((u, idx) => {
            u.rank = idx + 1;
        });

        // Simpan cache leaderboard agar dapat diakses seketika dalam hitungan milidetik
        try {
            localStorage.setItem('cendekia_cached_leaderboard', JSON.stringify({
                timestamp: Date.now(),
                users: usersList
            }));
        } catch(e) {}

        return usersList;
    }

    // Ambil cache leaderboard instan (kecepatan milidetik tanpa menunggu jaringan)
    function getCachedLeaderboard() {
        try {
            const raw = localStorage.getItem('cendekia_cached_leaderboard');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed.users) && parsed.users.length > 0) {
                    return parsed.users;
                }
            }
        } catch(e) {}
        return null;
    }

    // 12. INIT ENGINE
    function init() {
        getUser();
        updateDOMStats();
        if (window.lucide) {
            lucide.createIcons();
        }
        syncWithFirebaseUser();

        // Aktifkan notifikasi.js secara otomatis di seluruh halaman member
        if (!window.CendekiaNotifikasi && typeof document !== 'undefined') {
            const notifScript = document.createElement('script');
            notifScript.src = '/js/notifikasi.js';
            notifScript.defer = true;
            document.head.appendChild(notifScript);
        } else if (window.CendekiaNotifikasi && typeof window.CendekiaNotifikasi.syncUser === 'function') {
            window.CendekiaNotifikasi.syncUser(getUser());
        }
    }

    return {
        getUser,
        saveUser,
        addXP,
        logActivity,
        getHistory,
        getWeeklyActivityStats,
        renderWeeklyCalendarWidget,
        getDailyChallenges,
        completeChallenge,
        getWorks,
        getWork,
        saveWork,
        deleteWork,
        getPublicStories,
        fetchPublicStoriesFromDatabase,
        savePublicStory,
        removePublicStory,
        likeStory,
        incrementStoryViews,
        addStoryComment,
        analyzeWritingAi,
        likeStory,
        getAiWritingSuggestions,
        getIdeas,
        saveIdea,
        analyzeWritingSystem,
        getClassDashboardUrl,
        renderBottomNav,
        updateDOMStats,
        getFirebaseBridge,
        renderFormattedMaterial,
        getMaterialByCategory,
        getMaterialsByCategory,
        normalizeCategoryKey,
        getAllMaterials,
        saveMaterial,
        deleteMaterial,
        getDailyPool,
        resetDailyPool,
        generateDailyPoolFromMaterials,
        ensureDailyGame,
        formatTimeRemaining,
        getWIBDate,
        getTodayDateKeyWIB,
        getNextMidnightWIBTimestamp,
        formatCountdownToMidnightWIB,
        saveGameDraft,
        getGameDraft,
        clearGameDraft,
        saveGameResult,
        getGameResult,
        isGameCompletedToday,
        downloadEvaluationPDF,
        getLeaderboardUsers,
        getCachedLeaderboard,
        formatLevelSemesterTitle,
        recordMaterialRead,
        recordGameCompleted,
        recordQuizCompleted,
        getUserStats,
        normalizeGameMode,
        checkAndAwardBadges,
        showBadgeUnlockedModal,
        getTransactions,
        recordTransaction,
        upgradeUserTier,
        downgradeToFree,
        getMembershipInfo,
        getStreakFlameInfo,
        showStreakInfoModal,
        syncMemoryToFirestore,
        askAksaBotAI,
        askMentorAI,
        getQuestionBank,
        addToQuestionBank,
        loadRemoteQuestionBank,
        getQuestionSelectionStats,
        maybeReplenishBankFromMaterials,
        ensureSeedBankLoaded,
        getServedQuestionHistory,
        markQuestionsServed,
        selectQuestionsFromBank,
        getDynamicPerbaikiCount,
        BANK_CYCLE_LIMIT,
        getTodayEarnedXP,
        getUnfinishedGames,
        showFloatingXP,
        showEncouragementToast,
        init,
        IS_MEM_5K,
        PORTAL_PREFIX,
        MEMBERSHIP_DURATION_DAYS,
        BADGE_CATALOG,
        LEVELS
    };
})();

// Pastikan tersedia di objek window
if (typeof window !== 'undefined') {
    window.CendekiaApp = CendekiaApp;
}

// Jalankan otomatis saat DOM siap
document.addEventListener('DOMContentLoaded', () => {
    CendekiaApp.init();
});

// PROTEKSI PATEN: CEGAH PENYALINAN TEKS DI SELURUH HALAMAN
if (typeof window !== 'undefined') {
    document.addEventListener('copy', (e) => {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;
        e.preventDefault();
        if (e.clipboardData) e.clipboardData.setData('text/plain', '');
    });
    document.addEventListener('cut', (e) => {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;
        e.preventDefault();
    });
    document.addEventListener('selectstart', (e) => {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
    });
}
