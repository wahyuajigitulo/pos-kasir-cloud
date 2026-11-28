const DB_LIST_KEY = 'pos_database_list';
const ACTIVE_DB_KEY = 'pos_active_database';

let db = null;
let isImportingDb = false;

function triggerAutoSyncIfReady(reason) {
    if (isImportingDb) return;
    if (typeof scheduleAutoSyncDrive === 'function') {
        scheduleAutoSyncDrive(reason);
    }
}

function getLocalDbList() {
    return JSON.parse(localStorage.getItem(DB_LIST_KEY) || '["toko_utama"]');
}

function getActiveDbName() {
    return localStorage.getItem(ACTIVE_DB_KEY) || 'toko_utama';
}

function switchDatabase(dbName) {
    if (db) {
        db.close();
    }

    const list = getLocalDbList();
    if (!list.includes(dbName)) {
        list.push(dbName);
        localStorage.setItem(DB_LIST_KEY, JSON.stringify(list));
    }

    localStorage.setItem(ACTIVE_DB_KEY, dbName);

    db = new Dexie(dbName);
    db.version(1).stores({
        products: '++id, barcode, name, price, stock',
        transactions: '++id, invoiceNo, totalAmount, createdAt'
    });
    db.version(2).stores({
        products: '++id, barcode, name, price, costPrice, stock',
        transactions: '++id, invoiceNo, totalAmount, totalProfit, createdAt',
        purchases: '++id, productId, productName, qty, buyPrice, supplier, createdAt'
    });
    db.version(3).stores({
        products: '++id, barcode, name, price, costPrice, stock',
        transactions: '++id, invoiceNo, totalAmount, totalProfit, createdAt',
        purchases: '++id, productId, productName, qty, buyPrice, supplier, createdAt',
        expenses: '++id, category, description, amount, createdAt'
    });
	
	['products', 'transactions', 'purchases', 'expenses'].forEach(tableName => {
        db[tableName].hook('creating', () => triggerAutoSyncIfReady(`${tableName}_create`));
        db[tableName].hook('updating', () => triggerAutoSyncIfReady(`${tableName}_update`));
        db[tableName].hook('deleting', () => triggerAutoSyncIfReady(`${tableName}_delete`));
    });

    return db;
}

function getStoreProfileKey() {
    return `pos_store_profile_${getActiveDbName()}`;
}

function getStoreProfile() {
    const saved = localStorage.getItem(getStoreProfileKey());
    if (saved) {
        try {
            return JSON.parse(saved);
        } catch (e) {}
    }
    return {
        name: getActiveDbName().replace(/_/g, ' ').toUpperCase(),
        address: '',
        contact: ''
    };
}

function saveStoreProfile(profile) {
    localStorage.setItem(getStoreProfileKey(), JSON.stringify({
        name: (profile.name || '').trim() || getActiveDbName().replace(/_/g, ' ').toUpperCase(),
        address: (profile.address || '').trim(),
        contact: (profile.contact || '').trim()
    }));
	triggerAutoSyncIfReady('settings');
}

// --- DIREKTORI PELANGGAN ---
function getCustomersKey() {
    return `pos_saved_customers_${getActiveDbName()}`;
}

function getSavedCustomers() {
    try {
        return JSON.parse(localStorage.getItem(getCustomersKey()) || '[]');
    } catch (e) {
        return [];
    }
}

function saveCustomerToDirectory(name, note = '') {
    const cleanName = (name || '').trim();
    if (!cleanName) return;

    const cleanNote = (note || '').trim();
    const list = getSavedCustomers();
    const idx = list.findIndex(c => c.name.toLowerCase() === cleanName.toLowerCase());

    if (idx !== -1) {
        list[idx].name = cleanName;
        if (cleanNote) list[idx].note = cleanNote;
    } else {
        list.push({ name: cleanName, note: cleanNote });
    }

    list.sort((a, b) => a.name.localeCompare(b.name));
    localStorage.setItem(getCustomersKey(), JSON.stringify(list));
	triggerAutoSyncIfReady('settings');
}

function deleteCustomerFromDirectory(index) {
    const list = getSavedCustomers();
    if (index >= 0 && index < list.length) {
        list.splice(index, 1);
        localStorage.setItem(getCustomersKey(), JSON.stringify(list));
    }
	triggerAutoSyncIfReady('settings');
}

// --- MULTI-AKUN QRIS STATIS ---
function getQrisKey() {
    return `pos_saved_qris_${getActiveDbName()}`;
}

function getSavedQrisList() {
    try {
        return JSON.parse(localStorage.getItem(getQrisKey()) || '[]');
    } catch (e) {
        return [];
    }
}

function saveQrisAccount(label, payload) {
    const cleanLabel = (label || '').trim();
    const cleanPayload = (payload || '').trim();
    if (!cleanLabel || !cleanPayload) return;

    const list = getSavedQrisList();
    list.push({
        id: 'qris_' + Date.now(),
        label: cleanLabel,
        payload: cleanPayload
    });
    localStorage.setItem(getQrisKey(), JSON.stringify(list));
	triggerAutoSyncIfReady('settings');
}

function deleteQrisAccount(id) {
    const list = getSavedQrisList().filter(q => q.id !== id);
    localStorage.setItem(getQrisKey(), JSON.stringify(list));
	triggerAutoSyncIfReady('settings');
}

// --- MULTI-REKENING BANK TRANSFER ---
function getBanksKey() {
    return `pos_saved_banks_${getActiveDbName()}`;
}

function getSavedBankList() {
    try {
        return JSON.parse(localStorage.getItem(getBanksKey()) || '[]');
    } catch (e) {
        return [];
    }
}

function saveBankAccount(bankName, accountNumber, accountHolder) {
    const cleanBank = (bankName || '').trim().toUpperCase();
    const cleanNum = (accountNumber || '').trim();
    const cleanHolder = (accountHolder || '').trim();
    if (!cleanBank || !cleanNum) return;

    const list = getSavedBankList();
    list.push({
        id: 'bank_' + Date.now(),
        bankName: cleanBank,
        accountNumber: cleanNum,
        accountHolder: cleanHolder
    });
    localStorage.setItem(getBanksKey(), JSON.stringify(list));
	triggerAutoSyncIfReady('settings');
}

function deleteBankAccount(id) {
    const list = getSavedBankList().filter(b => b.id !== id);
    localStorage.setItem(getBanksKey(), JSON.stringify(list));
	triggerAutoSyncIfReady('settings');
}

// --- EXPORT & IMPORT JSON ---
async function exportActiveDatabaseToJson() {
    const products = await db.products.toArray();
    const transactions = await db.transactions.toArray();
    const purchases = await db.purchases.toArray();
    const expenses = await db.expenses.toArray();

    return JSON.stringify({
        dbName: getActiveDbName(),
        storeProfile: getStoreProfile(),
        savedCustomers: getSavedCustomers(),
        savedQrisList: getSavedQrisList(),
        savedBankList: getSavedBankList(),
        exportedAt: Date.now(),
        products,
        transactions,
        purchases,
        expenses
    });
}

async function importJsonToDatabase(targetDbName, jsonString) {
    isImportingDb = true;
    try {
        const parsed = JSON.parse(jsonString);
        const targetDb = switchDatabase(targetDbName);

        if (parsed.storeProfile) {
            saveStoreProfile(parsed.storeProfile);
        }
        if (Array.isArray(parsed.savedCustomers)) {
            localStorage.setItem(getCustomersKey(), JSON.stringify(parsed.savedCustomers));
        }
        if (Array.isArray(parsed.savedQrisList)) {
            localStorage.setItem(getQrisKey(), JSON.stringify(parsed.savedQrisList));
        }
        if (Array.isArray(parsed.savedBankList)) {
            localStorage.setItem(getBanksKey(), JSON.stringify(parsed.savedBankList));
        }

        await targetDb.transaction('rw', targetDb.products, targetDb.transactions, targetDb.purchases, targetDb.expenses, async () => {
            await targetDb.products.clear();
            await targetDb.transactions.clear();
            await targetDb.purchases.clear();
            await targetDb.expenses.clear();

            if (parsed.products?.length) await targetDb.products.bulkAdd(parsed.products);
            if (parsed.transactions?.length) await targetDb.transactions.bulkAdd(parsed.transactions);
            if (parsed.purchases?.length) await targetDb.purchases.bulkAdd(parsed.purchases);
            if (parsed.expenses?.length) await targetDb.expenses.bulkAdd(parsed.expenses);
        });

        return targetDb;
    } finally {
        isImportingDb = false;
    }
}

switchDatabase(getActiveDbName());