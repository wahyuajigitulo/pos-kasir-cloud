var WEB_CLIENT_ID = '780965749433-to2b0mrgntj18j06sihlh52a4bs25gbv.apps.googleusercontent.com';
var ANDROID_CLIENT_ID = '780965749433-jkqnn09884h1tlloshemeg4p2oasbfn4.apps.googleusercontent.com';

var SCOPES = 'https://www.googleapis.com/auth/drive.file';
var AUTO_SYNC_ENABLED_KEY = 'pos_drive_autosync_enabled';
var AUTO_SYNC_LAST_AT_KEY = 'pos_drive_autosync_last_at';

var DRIVE_SESSION_KEY = 'pos_drive_session_v1';
var DRIVE_WAS_CONNECTED_KEY = 'pos_drive_was_connected';

var accessToken = null;
var tokenClient = null;
var onDriveConnectedCallback = null;
var autoSyncTimer = null;
var isAutoSyncRunning = false;

function simpanSesiDrive(token, meta = {}) {
    accessToken = token;
    const expiresAt = Date.now() + (55 * 60 * 1000); // 55 menit aman
    const sesiLama = bacaSesiDrive() || {};
    const sesiBaru = {
        accessToken: token,
        expiresAt: expiresAt,
        email: meta.email || sesiLama.email || '',
        mode: meta.mode || sesiLama.mode || 'web'
    };
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify(sesiBaru));
    localStorage.setItem(DRIVE_WAS_CONNECTED_KEY, 'true');
    return sesiBaru;
}

function bacaSesiDrive() {
    try {
        const raw = localStorage.getItem(DRIVE_SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function hapusSesiDrive() {
    accessToken = null;
    localStorage.removeItem(DRIVE_SESSION_KEY);
    localStorage.removeItem(DRIVE_WAS_CONNECTED_KEY);
}

function isAutoSyncEnabled() {
    return localStorage.getItem(AUTO_SYNC_ENABLED_KEY) === 'true';
}

function setAutoSyncEnabled(enabled) {
    localStorage.setItem(AUTO_SYNC_ENABLED_KEY, enabled ? 'true' : 'false');
}

function getNativeDriveAuthPlugin() {
    if (window.Capacitor && window.Capacitor.isNativePlatform()) {
        return window.Capacitor.Plugins?.GoogleDriveAuth || null;
    }
    return null;
}

async function silentReconnectGoogleDrive() {
    if (localStorage.getItem(DRIVE_WAS_CONNECTED_KEY) !== 'true') return false;

    const sesi = bacaSesiDrive();
    // 1. Jika token di localStorage masih valid, langsung pakai tanpa request ulang
    if (sesi && sesi.accessToken && Date.now() < (sesi.expiresAt - 60000)) {
        accessToken = sesi.accessToken;
        if (onDriveConnectedCallback) {
            onDriveConnectedCallback({ mode: sesi.mode || 'web', email: sesi.email || '' });
        }
        return true;
    }

    // 2. Jika token sudah lewat 55 menit, perpanjang otomatis di latar belakang
    const nativeAuth = getNativeDriveAuthPlugin();
    if (nativeAuth) {
        try {
            const res = await nativeAuth.signInNative({
                webClientId: WEB_CLIENT_ID,
                forceChoose: false
            });
            if (res && res.accessToken) {
                const info = simpanSesiDrive(res.accessToken, { mode: 'native', email: res.email || '' });
                if (onDriveConnectedCallback) onDriveConnectedCallback(info);
                return true;
            }
        } catch (e) {
            return false;
        }
    } else if (tokenClient) {
        try {
            tokenClient.requestAccessToken({ prompt: '' });
            return true;
        } catch (e) {
            return false;
        }
    }
    return false;
}

function initGoogleAuth(onSuccessCallback) {
    onDriveConnectedCallback = onSuccessCallback || null;

    if (typeof google !== 'undefined' && google.accounts && !WEB_CLIENT_ID.startsWith('ISI_')) {
        tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: WEB_CLIENT_ID,
            scope: SCOPES,
            callback: (tokenResponse) => {
                if (tokenResponse && tokenResponse.access_token) {
                    const info = simpanSesiDrive(tokenResponse.access_token, { mode: 'web' });
                    if (onDriveConnectedCallback) {
                        onDriveConnectedCallback(info);
                    }
                }
            }
        });
    }

    // Pulihkan sesi login secara otomatis saat aplikasi / tab browser dibuka
    setTimeout(() => {
        silentReconnectGoogleDrive();
    }, 400);
}

async function loginGoogleDrive(forceChoose = false) {
    const nativeAuth = getNativeDriveAuthPlugin();

    if (nativeAuth) {
        try {
            const res = await nativeAuth.signInNative({
                webClientId: WEB_CLIENT_ID,
                forceChoose
            });
            if (res && res.accessToken) {
                const info = simpanSesiDrive(res.accessToken, { mode: 'native', email: res.email || '' });
                if (onDriveConnectedCallback) {
                    onDriveConnectedCallback(info);
                }
                return;
            }
        } catch (err) {
            const msg = String(err?.message || err || '');
            if (msg.includes('PLAY_SERVICES_UNAVAILABLE')) {
                return loginGoogleDriveBrowser();
            }
            alert('Gagal login Google Native: ' + msg);
            return;
        }
    }

    if (!tokenClient) {
        alert('Layanan Google Sign-In belum siap atau dibuka dari file://. Pastikan membuka lewat HTTPS / GitHub Pages.');
        return;
    }
    tokenClient.requestAccessToken({ prompt: forceChoose ? 'select_account consent' : 'consent' });
}

async function loginGoogleDriveBrowser() {
    const nativeAuth = getNativeDriveAuthPlugin();
    if (!nativeAuth) {
        return loginGoogleDrive(true);
    }

    try {
        const res = await nativeAuth.signInBrowser({
            androidClientId: ANDROID_CLIENT_ID
        });
        if (res && res.accessToken) {
            const info = simpanSesiDrive(res.accessToken, { mode: 'browser' });
            if (onDriveConnectedCallback) {
                onDriveConnectedCallback(info);
            }
        }
    } catch (err) {
        alert('Gagal login via Browser: ' + (err?.message || err));
    }
}

function gantiAkunGoogleDrive() {
    hapusSesiDrive();
    loginGoogleDrive(true);
}

async function logoutGoogleDrive() {
    if (autoSyncTimer) clearTimeout(autoSyncTimer);

    const tokenLama = accessToken;
    hapusSesiDrive();
	setAutoSyncEnabled(false);

    if (tokenLama && typeof google !== 'undefined' && google.accounts?.oauth2) {
        try { google.accounts.oauth2.revoke(tokenLama); } catch (e) {}
    }

    const nativeAuth = getNativeDriveAuthPlugin();
    if (nativeAuth && typeof nativeAuth.signOut === 'function') {
        try { await nativeAuth.signOut(); } catch (e) {}
    }

    if (typeof onDriveDisconnectedUI === 'function') {
        onDriveDisconnectedUI();
    }
}

async function pastikanTokenValid() {
    const sesi = bacaSesiDrive();
    if (sesi && sesi.accessToken && Date.now() < (sesi.expiresAt - 60000)) {
        accessToken = sesi.accessToken;
        return accessToken;
    }
    if (localStorage.getItem(DRIVE_WAS_CONNECTED_KEY) === 'true') {
        await silentReconnectGoogleDrive();
        await new Promise(r => setTimeout(r, 800));
    }
    return accessToken;
}

async function uploadDatabaseToDrive() {
	if (localStorage.getItem(DRIVE_WAS_CONNECTED_KEY) !== 'true') {
        return null; 
    }
	
    await pastikanTokenValid();
    if (!accessToken) throw new Error('Belum login Google Drive');

    const dbName = getActiveDbName();
    const fileName = `${dbName}.json`;
    const jsonContent = await exportActiveDatabaseToJson();

    const query = encodeURIComponent(`name = '${fileName}' and trashed = false`);
    const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`, {
        headers: { Authorization: `Bearer ${accessToken}` }
    });

    if (searchRes.status === 401) {
        accessToken = null;
        throw new Error('Sesi login Google kedaluwarsa. Silakan hubungkan ulang akun Google.');
    }

    const searchData = await searchRes.json();
    const existingFile = searchData.files?.[0];

    const metadata = { name: fileName, mimeType: 'application/json' };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([jsonContent], { type: 'application/json' }));

    const url = existingFile
        ? `https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=multipart`
        : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

    const method = existingFile ? 'PATCH' : 'POST';

    const uploadRes = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form
    });

    if (!uploadRes.ok) {
        throw new Error('Gagal mengunggah ke Drive (HTTP ' + uploadRes.status + ')');
    }

    const now = Date.now();
    localStorage.setItem(AUTO_SYNC_LAST_AT_KEY, String(now));
    return await uploadRes.json();
}

function scheduleAutoSyncDrive(alasan = '') {
    if (!isAutoSyncEnabled()) return;

    if (!accessToken && localStorage.getItem(DRIVE_WAS_CONNECTED_KEY) !== 'true') {
        if (typeof updateAutoSyncStatusUI === 'function') {
            updateAutoSyncStatusUI('Aktif • Hubungkan akun Google untuk mulai sinkron');
        }
        return;
    }

    if (!navigator.onLine) {
        if (typeof updateAutoSyncStatusUI === 'function') {
            updateAutoSyncStatusUI('Aktif • Menunggu koneksi internet...');
        }
        return;
    }

    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    if (typeof updateAutoSyncStatusUI === 'function') {
        updateAutoSyncStatusUI('Menjadwalkan sinkronisasi (5 dtk)...');
    }

    autoSyncTimer = setTimeout(async () => {
        if (isAutoSyncRunning || !isAutoSyncEnabled() || !navigator.onLine) return;
        isAutoSyncRunning = true;
        if (typeof updateAutoSyncStatusUI === 'function') {
            updateAutoSyncStatusUI('Menyinkronkan ke Google Drive...');
        }
        try {
            await uploadDatabaseToDrive();
            const jam = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            if (typeof updateAutoSyncStatusUI === 'function') {
                updateAutoSyncStatusUI(`Tersinkronisasi otomatis pukul ${jam}`);
            }
        } catch (err) {
            if (typeof updateAutoSyncStatusUI === 'function') {
                updateAutoSyncStatusUI('Gagal auto-sync: ' + err.message);
            }
        } finally {
            isAutoSyncRunning = false;
        }
    }, 5000);
}

window.addEventListener('online', () => {
    if (isAutoSyncEnabled() && (accessToken || localStorage.getItem(DRIVE_WAS_CONNECTED_KEY) === 'true')) {
        scheduleAutoSyncDrive('online_reconnect');
    }
});

async function listDriveDatabases() {
    await pastikanTokenValid();
    if (!accessToken) throw new Error('Belum login Google Drive');

    const query = encodeURIComponent("name contains '.json' and trashed = false");
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)`, {
        headers: { Authorization: `Bearer ${accessToken}` }
    });
    const data = await res.json();
    return data.files || [];
}

async function downloadAndSwitchDriveDb(fileId, fileName) {
    await pastikanTokenValid();
    if (!accessToken) throw new Error('Belum login Google Drive');

    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: { Authorization: `Bearer ${accessToken}` }
    });
    const jsonText = await res.text();
    const cleanDbName = fileName.replace(/\.json$/i, '');

    await importJsonToDatabase(cleanDbName, jsonText);
}