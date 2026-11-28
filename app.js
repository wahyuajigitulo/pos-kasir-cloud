let cart = [];
let selectedLabelIds = new Set();
let rencanaKulakanList = [];
let notaTerakhirCheckout = null;
let buktiBayarKasbonTerakhir = null;
let riwayatBatchKasbonMap = new Map();
let tampilkanSemuaKasir = false;
let batasTampilStok = 20;
let stateBayarKasbonAktif = null;
let riwayatKulakanMap = new Map();

const formatRupiah = (angka) => 'Rp ' + Number(angka || 0).toLocaleString('id-ID');

function getLabelMetodeBayar(metode) {
    const map = {
        tunai: 'Tunai',
        qris: 'QRIS',
        transfer: 'Transfer Bank',
        campur: 'Bayar Campur',
        kasbon: 'Kas Bon'
    };
    return map[metode] || 'Tunai';
}

function setTextSafe(id, text) {
    const el = document.getElementById(id);
    if (el) el.innerText = text;
}

function toTimestampMs(val) {
    if (typeof val === 'number' && !isNaN(val)) return val;
    if (!val) return 0;
    const asNum = Number(val);
    if (!isNaN(asNum) && asNum > 0) return asNum;
    const parsed = Date.parse(String(val));
    return isNaN(parsed) ? 0 : parsed;
}

// --- INISIALISASI APLIKASI ---
window.onload = () => {
    const today = new Date().toLocaleDateString('en-CA');
    const thisMonth = today.slice(0, 7);

    const periodeSelect = document.getElementById('filter-periode');
    if (periodeSelect) {
        if (!periodeSelect.querySelector('option[value="semua"]')) {
            const optSemua = document.createElement('option');
            optSemua.value = 'semua';
            optSemua.textContent = 'Semua Waktu';
            periodeSelect.appendChild(optSemua);
        }
        periodeSelect.value = 'harian';
    }

    const dateInput = document.getElementById('filter-tanggal');
    const monthInput = document.getElementById('filter-bulan');
    const startInput = document.getElementById('filter-tgl-mulai');
    const endInput = document.getElementById('filter-tgl-akhir');

    if (dateInput) dateInput.value = today;
    if (monthInput) monthInput.value = thisMonth;
    if (startInput) startInput.value = today;
    if (endInput) endInput.value = today;

    ubahModePeriode(false);
    cekStatusPrinter();
    refreshAllUI();

    initAutoSyncUI();

    if (typeof initGoogleAuth === 'function') {
        initGoogleAuth((info) => {
            const labelAkun = info?.email ? ` (${info.email})` : (info?.mode ? ` [${info.mode.toUpperCase()}]` : '');
            setTextSafe('drive-status', `Status: Terhubung ke Google Drive${labelAkun}`);

            const loginBox = document.getElementById('drive-login-box');
            const btnUpload = document.getElementById('btn-upload-drive');
            const btnRefresh = document.getElementById('btn-refresh-drive');
            const btnSwitch = document.getElementById('btn-switch-drive');
			const btnLogout = document.getElementById('btn-logout-drive'); if (btnLogout) btnLogout.style.display = 'block';

            if (loginBox) loginBox.style.display = 'none';
            if (btnUpload) btnUpload.style.display = 'block';
            if (btnRefresh) btnRefresh.style.display = 'block';
            if (btnSwitch) btnSwitch.style.display = 'block';

            loadDriveDbList();
            if (typeof isAutoSyncEnabled === 'function' && isAutoSyncEnabled()) {
                scheduleAutoSyncDrive('login_connected');
            }
        });
    }
};

function onDriveDisconnectedUI() {
    setTextSafe('drive-status', 'Status: Belum terhubung ke Google Drive');

    const loginBox = document.getElementById('drive-login-box');
    const btnUpload = document.getElementById('btn-upload-drive');
    const btnRefresh = document.getElementById('btn-refresh-drive');
    const btnSwitch = document.getElementById('btn-switch-drive');
    const btnLogout = document.getElementById('btn-logout-drive');
    const driveList = document.getElementById('drive-db-list');

    if (loginBox) loginBox.style.display = 'block';
    if (btnUpload) btnUpload.style.display = 'none';
    if (btnRefresh) btnRefresh.style.display = 'none';
    if (btnSwitch) btnSwitch.style.display = 'none';
    if (btnLogout) btnLogout.style.display = 'none';
    if (driveList) driveList.innerHTML = '';

    initAutoSyncUI();
}

async function refreshAllUI() {
    const profil = getStoreProfile();
    setTextSafe('active-db-badge', profil.name);

    const nameEl = document.getElementById('setting-store-name');
    const addrEl = document.getElementById('setting-store-address');
    const contactEl = document.getElementById('setting-store-contact');
    if (nameEl) nameEl.value = profil.name;
    if (addrEl) addrEl.value = profil.address || '';
    if (contactEl) contactEl.value = profil.contact || '';

    cart = [];
    selectedLabelIds.clear();
    batalEditProduk();
    renderCart();

    await renderKasirProducts();
    await renderStokList();
    await renderDropdownKulakan();
    await renderRiwayatKulakan();
    renderRencanaKulakanUI();
    renderDropdownPelanggan();
    renderQrisAccountUI();
    renderBankAccountUI();
    await renderKasbonList();
    await renderRiwayatTransaksi();
    renderLocalDbList();
}

async function simpanPengaturanToko() {
    const name = document.getElementById('setting-store-name').value.trim();
    const address = document.getElementById('setting-store-address').value.trim();
    const contact = document.getElementById('setting-store-contact').value.trim();

    if (!name) return alert('Nama toko wajib diisi!');

    saveStoreProfile({ name, address, contact });
    setTextSafe('active-db-badge', name);
    alert('Identitas toko berhasil disimpan!');
}

function switchTab(tabName, btnElement) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('nav button').forEach(el => el.classList.remove('active'));
    const targetTab = document.getElementById(`tab-${tabName}`);
    if (targetTab) targetTab.classList.add('active');
    if (btnElement) btnElement.classList.add('active');

    const floatingBar = document.getElementById('floating-cart-bar');
    if (floatingBar) {
        floatingBar.style.display = (tabName === 'kasir' && cart.length > 0) ? 'flex' : 'none';
    }
}

// --- MULTI-REKENING BANK TRANSFER ---
function tambahRekeningBank() {
    const bankName = document.getElementById('bank-name-input').value.trim();
    const accountNumber = document.getElementById('bank-number-input').value.trim();
    const accountHolder = document.getElementById('bank-holder-input').value.trim();

    if (!bankName || !accountNumber) {
        return alert('Nama Bank dan Nomor Rekening wajib diisi!');
    }

    saveBankAccount(bankName, accountNumber, accountHolder);
    document.getElementById('bank-name-input').value = '';
    document.getElementById('bank-number-input').value = '';
    document.getElementById('bank-holder-input').value = '';
    renderBankAccountUI();
    alert(`Rekening ${bankName.toUpperCase()} berhasil disimpan!`);
}

function hapusRekeningBank(id) {
    if (!confirm('Hapus rekening bank ini?')) return;
    deleteBankAccount(id);
    renderBankAccountUI();
}

function salinNomorRekening(nomor) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(nomor)
            .then(() => alert(`Nomor rekening ${nomor} berhasil disalin!`))
            .catch(() => alert(`Nomor Rekening: ${nomor}`));
    } else {
        alert(`Nomor Rekening: ${nomor}`);
    }
}

function buatHtmlKartuRekening(bankList) {
    if (!bankList || bankList.length === 0) {
        return '<p class="text-muted" style="margin:0;">Belum ada rekening bank diatur di tab Cloud & DB.</p>';
    }
    return bankList.map(b => `
        <div style="display:flex; justify-content:space-between; align-items:center; background:white; padding:8px 10px; border-radius:6px; border:1px solid #e0f2fe; margin-bottom:6px;">
            <div>
                <strong style="color:#0f172a; font-size:13px;">${b.bankName} • ${b.accountNumber}</strong>
                ${b.accountHolder ? `<div class="text-muted">a.n. ${b.accountHolder}</div>` : ''}
            </div>
            <button type="button" class="btn btn-outline btn-sm" style="border-color:#0284c7; color:#0284c7;" onclick="salinNomorRekening('${b.accountNumber}')">
                Salin
            </button>
        </div>
    `).join('');
}

function renderBankAccountUI() {
    const list = getSavedBankList();

    const dbContainer = document.getElementById('saved-bank-list');
    if (dbContainer) {
        if (list.length === 0) {
            dbContainer.innerHTML = '<p class="text-muted">Belum ada rekening bank tersimpan.</p>';
        } else {
            dbContainer.innerHTML = list.map(b => `
                <div class="row">
                    <div>
                        <strong>${b.bankName} - ${b.accountNumber}</strong><br>
                        <span class="text-muted">${b.accountHolder ? 'a.n. ' + b.accountHolder : 'Tanpa nama pemilik'}</span>
                    </div>
                    <button class="btn btn-outline btn-sm" style="color:#dc2626; border-color:#fecaca;" onclick="hapusRekeningBank('${b.id}')">Hapus</button>
                </div>
            `).join('');
        }
    }

    const htmlKartu = buatHtmlKartuRekening(list);
    const kasirBankBox = document.getElementById('kasir-bank-cards');
    const kasbonBankBox = document.getElementById('kasbon-bank-cards');
    if (kasirBankBox) kasirBankBox.innerHTML = htmlKartu;
    if (kasbonBankBox) kasbonBankBox.innerHTML = htmlKartu;
}

// --- GENERATOR QRIS DINAMIS EMVCo (CRC16-CCITT) & EXPORT GAMBAR ---
function hitungCRC16QRIS(str) {
    let crc = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
        crc ^= str.charCodeAt(i) << 8;
        for (let j = 0; j < 8; j++) {
            if ((crc & 0x8000) !== 0) {
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
            } else {
                crc = (crc << 1) & 0xFFFF;
            }
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

function ubahQrisStatisKeDinamis(staticPayload, nominalRp) {
    if (!staticPayload) return '';
    const amount = Math.round(Number(nominalRp || 0));
    if (amount <= 0) return staticPayload;

    let raw = staticPayload.trim().replace(/^000201010211/, '000201010212');

    const idxCrc = raw.lastIndexOf('6304');
    if (idxCrc !== -1 && idxCrc >= raw.length - 8) {
        raw = raw.substring(0, idxCrc);
    }

    let pos = 0;
    const tags = [];
    while (pos + 4 <= raw.length) {
        const tag = raw.substring(pos, pos + 2);
        const len = parseInt(raw.substring(pos + 2, pos + 4), 10);
        if (isNaN(len) || pos + 4 + len > raw.length) {
            const amountStr = String(amount);
            const tag54 = '54' + String(amountStr.length).padStart(2, '0') + amountStr;
            const withCrcPrefix = raw + tag54 + '6304';
            return withCrcPrefix + hitungCRC16QRIS(withCrcPrefix);
        }
        const val = raw.substring(pos + 4, pos + 4 + len);
        if (tag !== '54') {
            tags.push({ tag, len: raw.substring(pos + 2, pos + 4), val });
        }
        pos += 4 + len;
    }

    const amountStr = String(amount);
    const tag54Obj = {
        tag: '54',
        len: String(amountStr.length).padStart(2, '0'),
        val: amountStr
    };

    const idx58 = tags.findIndex(t => t.tag === '58');
    if (idx58 !== -1) {
        tags.splice(idx58, 0, tag54Obj);
    } else {
        tags.push(tag54Obj);
    }

    const bodyBaru = tags.map(t => `${t.tag}${t.len}${t.val}`).join('') + '6304';
    return bodyBaru + hitungCRC16QRIS(bodyBaru);
}

function getAkunQrisById(selectedQrisId) {
    const list = getSavedQrisList();
    if (list.length === 0) return null;
    return list.find(q => q.id === selectedQrisId) || list[0];
}

function gambarQrKeElemen(containerEl, nominalRp, selectedQrisId) {
    if (!containerEl) return null;

    const akun = getAkunQrisById(selectedQrisId);
    if (!akun) {
        containerEl.innerHTML = '<span class="text-muted" style="padding:10px;">Silakan daftarkan QRIS dulu di tab Cloud & DB</span>';
        return null;
    }

    if (nominalRp <= 0) {
        containerEl.innerHTML = '<span class="text-muted" style="padding:10px;">Masukkan nominal lebih dari Rp 0</span>';
        return akun;
    }

    const dynamicPayload = ubahQrisStatisKeDinamis(akun.payload, nominalRp);
    containerEl.innerHTML = '';

    if (typeof QRCode !== 'undefined') {
        new QRCode(containerEl, {
            text: dynamicPayload,
            width: 195,
            height: 195,
            colorDark: '#0f172a',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M
        });
    } else {
        containerEl.innerHTML = '<span class="text-muted">Library QR Code belum siap</span>';
    }
    return akun;
}

async function kirimAtauUnduhCanvasPNG(canvas, fileName, shareTitle, shareText) {
    const dataUrl = canvas.toDataURL('image/png');

    if (window.Capacitor && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins?.Filesystem && window.Capacitor.Plugins?.Share) {
        const { Filesystem, Share } = window.Capacitor.Plugins;
        const base64Data = dataUrl.split(',')[1];
        const saved = await Filesystem.writeFile({
            path: fileName,
            data: base64Data,
            directory: 'CACHE'
        });
        await Share.share({
            title: shareTitle,
            text: shareText,
            url: saved.uri
        });
        return;
    }

    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const file = new File([blob], fileName, { type: 'image/png' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
            title: shareTitle,
            files: [file]
        });
    } else {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = fileName;
        link.click();
    }
}

async function exportKartuQrisSebagaiGambar({ qrContainerId, selectedQrisId, nominalRp, customerName = '' }) {
    const container = document.getElementById(qrContainerId);
    const qrSourceCanvas = container?.querySelector('canvas');
    const qrSourceImg = container?.querySelector('img');

    if (!qrSourceCanvas && (!qrSourceImg || !qrSourceImg.src)) {
        return alert('QR Code belum tampil! Pastikan akun QRIS sudah diatur dan nominal lebih dari Rp 0.');
    }

    const profil = getStoreProfile();
    const akun = getAkunQrisById(selectedQrisId);
    const namaAkun = akun ? akun.label : 'QRIS Toko';

    const cardWidth = 440;
    const cardHeight = customerName ? 530 : 495;
    const canvas = document.createElement('canvas');
    canvas.width = cardWidth;
    canvas.height = cardHeight;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cardWidth, cardHeight);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, cardWidth, 84);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(profil.name.toUpperCase(), cardWidth / 2, 38);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText(`PEMBAYARAN QRIS • ${namaAkun}`, cardWidth / 2, 64);

    const qrSize = 250;
    const qrX = (cardWidth - qrSize) / 2;
    const qrY = 108;

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(qrX - 12, qrY - 12, qrSize + 24, qrSize + 24);

    ctx.imageSmoothingEnabled = false;
    if (qrSourceCanvas) {
        ctx.drawImage(qrSourceCanvas, qrX, qrY, qrSize, qrSize);
    } else {
        ctx.drawImage(qrSourceImg, qrX, qrY, qrSize, qrSize);
    }

    let currentY = qrY + qrSize + 44;
    if (customerName) {
        ctx.fillStyle = '#475569';
        ctx.font = '15px sans-serif';
        ctx.fillText(`Pelanggan: ${customerName}`, cardWidth / 2, currentY);
        currentY += 32;
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '13px sans-serif';
    ctx.fillText('TOTAL PEMBAYARAN', cardWidth / 2, currentY);

    currentY += 34;
    ctx.fillStyle = '#2563eb';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(formatRupiah(nominalRp), cardWidth / 2, currentY);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px sans-serif';
    ctx.fillText('Scan QR di atas melalui aplikasi M-Banking / E-Wallet', cardWidth / 2, cardHeight - 20);

    await kirimAtauUnduhCanvasPNG(
        canvas,
        `QRIS_${Math.round(nominalRp)}_${Date.now()}.png`,
        `QRIS ${formatRupiah(nominalRp)}`,
        `Pembayaran QRIS ${profil.name} sebesar ${formatRupiah(nominalRp)}`
    );
}

async function bagikanKartuQrisKasir() {
    const metode = document.getElementById('payment-method')?.value;
    const { totalAkhir } = hitungRincianKeranjang();
    const nonCashSplit = Number(document.getElementById('split-noncash-input')?.value || 0);
    const nominalQris = metode === 'campur' ? nonCashSplit : totalAkhir;
    const selectedId = document.getElementById('select-active-qris')?.value;

    try {
        await exportKartuQrisSebagaiGambar({
            qrContainerId: 'qris-qr-canvas',
            selectedQrisId: selectedId,
            nominalRp: nominalQris
        });
    } catch (err) {
        alert('Gagal membagikan gambar QRIS: ' + err.message);
    }
}

async function bagikanKartuQrisKasbon() {
    if (!stateBayarKasbonAktif) return;
    const nominal = Number(document.getElementById('kasbon-pay-amount')?.value || 0);
    const selectedId = document.getElementById('select-kasbon-qris')?.value;

    try {
        await exportKartuQrisSebagaiGambar({
            qrContainerId: 'kasbon-qr-canvas',
            selectedQrisId: selectedId,
            nominalRp: nominal,
            customerName: stateBayarKasbonAktif.customerName
        });
    } catch (err) {
        alert('Gagal membagikan gambar QRIS: ' + err.message);
    }
}

function tambahAkunQris() {
    const label = document.getElementById('qris-account-label').value.trim();
    const payload = document.getElementById('qris-raw-payload').value.trim();

    if (!label || !payload) {
        return alert('Nama Akun QRIS dan Kode Data QRIS wajib diisi!');
    }
    if (!payload.startsWith('000201')) {
        return alert('Kode QRIS tidak valid! Pastikan kode berawalan 000201.');
    }

    saveQrisAccount(label, payload);
    document.getElementById('qris-account-label').value = '';
    document.getElementById('qris-raw-payload').value = '';
    renderQrisAccountUI();
    alert(`Akun "${label}" berhasil disimpan!`);
}

function hapusAkunQris(id) {
    if (!confirm('Hapus akun QRIS ini?')) return;
    deleteQrisAccount(id);
    renderQrisAccountUI();
}

function renderQrisAccountUI() {
    const list = getSavedQrisList();

    const listContainer = document.getElementById('saved-qris-list');
    if (listContainer) {
        if (list.length === 0) {
            listContainer.innerHTML = '<p class="text-muted">Belum ada QRIS tersimpan.</p>';
        } else {
            listContainer.innerHTML = list.map((q, idx) => `
                <div class="row">
                    <div>
                        <strong>${q.label}</strong> ${idx === 0 ? '<span class="badge" style="font-size:10px;">Utama</span>' : ''}<br>
                        <span class="text-muted">${q.payload.substring(0, 26)}...</span>
                    </div>
                    <button class="btn btn-outline btn-sm" style="color:#dc2626; border-color:#fecaca;" onclick="hapusAkunQris('${q.id}')">Hapus</button>
                </div>
            `).join('');
        }
    }

    const optionsHtml = list.length === 0
        ? '<option value="">-- Belum ada QRIS diatur di Cloud & DB --</option>'
        : list.map(q => `<option value="${q.id}">${q.label}</option>`).join('');

    const selectKasir = document.getElementById('select-active-qris');
    const selectKasbon = document.getElementById('select-kasbon-qris');
    if (selectKasir) selectKasir.innerHTML = optionsHtml;
    if (selectKasbon) selectKasbon.innerHTML = optionsHtml;
}

function renderDynamicQrisCode() {
    const metode = document.getElementById('payment-method')?.value;
    const splitNonCashType = document.getElementById('split-noncash-type')?.value || 'qris';
    const qrisBox = document.getElementById('qris-dynamic-box');
    const qrCanvasBox = document.getElementById('qris-qr-canvas');

    if (!qrisBox || !qrCanvasBox) return;

    const { totalAkhir } = hitungRincianKeranjang();
    const nonCashSplit = Number(document.getElementById('split-noncash-input')?.value || 0);
    const nominalQris = metode === 'campur' ? nonCashSplit : totalAkhir;

    const harusTampil = (metode === 'qris') || (metode === 'campur' && splitNonCashType === 'qris' && nominalQris > 0);
    qrisBox.style.display = harusTampil ? 'block' : 'none';
    if (!harusTampil) return;

    const selectedId = document.getElementById('select-active-qris')?.value;
    const akun = gambarQrKeElemen(qrCanvasBox, nominalQris, selectedId);
    setTextSafe('qris-nominal-info', akun ? `${akun.label} • ${formatRupiah(nominalQris)}` : formatRupiah(nominalQris));
}

// --- FITUR KASIR, DISKON & KERANJANG ---
function toggleSemuaProdukKasir() {
    tampilkanSemuaKasir = !tampilkanSemuaKasir;
    renderKasirProducts();
}

async function toggleFavoritProduk(id) {
    const prod = await db.products.get(id);
    if (!prod) return;
    await db.products.update(id, { isFavorite: !prod.isFavorite });
    await renderKasirProducts();
    await renderStokList(false);
}

async function renderKasirProducts() {
    const keyword = (document.getElementById('search-produk')?.value || '').toLowerCase().trim();
    const products = await db.products.toArray();
    const btnToggle = document.getElementById('btn-toggle-all-kasir');

    let daftarTampil = [];

    if (keyword) {
        daftarTampil = products.filter(p =>
            p.name.toLowerCase().includes(keyword) || (p.barcode && p.barcode.toLowerCase().includes(keyword))
        );
        setTextSafe('judul-pilih-produk', `Hasil Pencarian (${daftarTampil.length})`);
        if (btnToggle) btnToggle.style.display = 'none';
    } else if (tampilkanSemuaKasir) {
        daftarTampil = products;
        setTextSafe('judul-pilih-produk', `Semua Produk (${products.length})`);
        if (btnToggle) {
            btnToggle.style.display = products.length > 6 ? 'inline-block' : 'none';
            btnToggle.innerText = 'Ringkas (6)';
        }
    } else {
        const favorit = products.filter(p => p.isFavorite);
        const lainnya = products.filter(p => !p.isFavorite);
        daftarTampil = [...favorit, ...lainnya].slice(0, 6);

        setTextSafe('judul-pilih-produk', 'Produk Pilihan');
        if (btnToggle) {
            btnToggle.style.display = products.length > 6 ? 'inline-block' : 'none';
            btnToggle.innerText = `Lihat Semua (${products.length})`;
        }
    }

    const container = document.getElementById('kasir-product-list');
    if (!container) return;
    if (daftarTampil.length === 0) {
        container.innerHTML = '<p class="text-muted">Produk tidak ditemukan.</p>';
        return;
    }

    container.innerHTML = daftarTampil.map(p => `
        <div class="item-produk" onclick="addToCart(${p.id})">
            <strong style="display:block; margin-bottom:4px;">
                ${p.isFavorite ? '<span style="color:#eab308;">★</span> ' : ''}${p.name}
            </strong>
            <div style="color:#2563eb; font-weight:600; font-size:13px;">${formatRupiah(p.price)}</div>
            <div class="text-muted">Stok: ${p.stock}</div>
        </div>
    `).join('');
}

async function cekEnterCariBarcode(event) {
    if (event.key === 'Enter') {
        event.preventDefault();
        const inputEl = document.getElementById('search-produk');
        const kode = inputEl.value.trim();
        if (!kode) return;

        const produk = await db.products.where('barcode').equals(kode).first();
        if (produk) {
            bunyiBeepSukses();
            await addToCart(produk.id);
            inputEl.value = '';
            await renderKasirProducts();
        }
    }
}

async function tambahKeKeranjangByBarcode(kodeBarcode) {
    const produk = await db.products.where('barcode').equals(kodeBarcode).first();

    if (!produk) {
        const tambahBaru = confirm(
            `Barang dengan barcode "${kodeBarcode}" belum terdaftar.\n\nIngin mendaftarkannya sekarang?`
        );
        if (tambahBaru) {
            const tabStokBtn = document.querySelectorAll('nav button')[1];
            switchTab('stok', tabStokBtn);
            batalEditProduk();
            document.getElementById('prod-barcode').value = kodeBarcode;
            document.getElementById('prod-name').focus();
        }
        return;
    }

    await addToCart(produk.id);
}

async function addToCart(productId) {
    const product = await db.products.get(productId);
    if (!product || product.stock <= 0) {
        alert('Stok barang habis!');
        return;
    }

    const existing = cart.find(item => item.id === productId);
    if (existing) {
        if (existing.qty + 1 > product.stock) {
            alert('Jumlah melebihi stok tersedia!');
            return;
        }
        existing.qty += 1;
        existing.maxStock = product.stock;
    } else {
        cart.push({
            id: product.id,
            name: product.name,
            price: product.price,
            qty: 1,
            maxStock: product.stock
        });
    }
    renderCart();
}

async function ubahQtyKeranjang(index, delta) {
    const item = cart[index];
    if (!item) return;

    const prod = await db.products.get(item.id);
    const stokMaks = prod ? Number(prod.stock) : Number(item.maxStock || 9999);
    const qtyBaru = item.qty + delta;

    if (qtyBaru <= 0) {
        removeFromCart(index);
        return;
    }
    if (qtyBaru > stokMaks) {
        alert(`Stok "${item.name}" hanya tersedia ${stokMaks}!`);
        return;
    }

    item.qty = qtyBaru;
    item.maxStock = stokMaks;
    renderCart();
}

async function setQtyKeranjangManual(index, rawValue) {
    const item = cart[index];
    if (!item) return;

    if (rawValue === '') return;

    const qtyInput = Math.floor(Number(rawValue));
    if (isNaN(qtyInput) || qtyInput <= 0) {
        removeFromCart(index);
        return;
    }

    const prod = await db.products.get(item.id);
    const stokMaks = prod ? Number(prod.stock) : Number(item.maxStock || 9999);

    if (qtyInput > stokMaks) {
        alert(`Stok "${item.name}" hanya tersedia ${stokMaks}!`);
        item.qty = stokMaks;
    } else {
        item.qty = qtyInput;
    }
    item.maxStock = stokMaks;
    renderCart();
}

function hitungRincianKeranjang() {
    const subtotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const tipeDiskon = document.getElementById('discount-type')?.value || 'nominal';
    const inputDiskon = Number(document.getElementById('discount-value')?.value || 0);

    let nilaiDiskon = 0;
    if (inputDiskon > 0 && subtotal > 0) {
        if (tipeDiskon === 'percent') {
            const persenAman = Math.min(inputDiskon, 100);
            nilaiDiskon = Math.round((subtotal * persenAman) / 100);
        } else {
            nilaiDiskon = Math.min(inputDiskon, subtotal);
        }
    }

    const totalAkhir = Math.max(0, subtotal - nilaiDiskon);
    return { subtotal, nilaiDiskon, totalAkhir };
}

function renderCart() {
    const container = document.getElementById('cart-list');
    const floatingBar = document.getElementById('floating-cart-bar');
    const tabKasirAktif = document.getElementById('tab-kasir')?.classList.contains('active');

    if (cart.length === 0) {
        if (container) container.innerHTML = '<p class="text-muted">Belum ada barang dipilih.</p>';
        setTextSafe('cart-subtotal', 'Rp 0');
        setTextSafe('cart-total', 'Rp 0');
        if (floatingBar) floatingBar.style.display = 'none';
        hitungKembalian();
        renderDynamicQrisCode();
        return;
    }

    if (container) {
        container.innerHTML = cart.map((item, idx) => {
            const itemSubtotal = item.price * item.qty;
            return `
                <div class="row" style="gap:8px; align-items:center;">
                    <div style="flex:1; min-width:0;">
                        <strong style="display:block;">${item.name}</strong>
                        <span class="text-muted">${formatRupiah(item.price)} / pcs</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:4px;">
                        <button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px; font-weight:700;" onclick="ubahQtyKeranjang(${idx}, -1)">-</button>
                        <input type="number" min="1" value="${item.qty}"
                            onchange="setQtyKeranjangManual(${idx}, this.value)"
                            style="width:52px; margin:0; padding:4px; text-align:center; font-weight:700; font-size:13px;">
                        <button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px; font-weight:700;" onclick="ubahQtyKeranjang(${idx}, 1)">+</button>
                    </div>
                    <div style="text-align:right; min-width:78px;">
                        <strong style="display:block; font-size:13px;">${formatRupiah(itemSubtotal)}</strong>
                        <button type="button" class="btn btn-outline btn-sm" style="padding:2px 6px; font-size:11px; color:#dc2626; border-color:#fecaca; margin-top:2px;" onclick="removeFromCart(${idx})">Hapus</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    const { subtotal, nilaiDiskon, totalAkhir } = hitungRincianKeranjang();
    setTextSafe('cart-subtotal', nilaiDiskon > 0
        ? `${formatRupiah(subtotal)} (-${formatRupiah(nilaiDiskon)})`
        : formatRupiah(subtotal));
    setTextSafe('cart-total', formatRupiah(totalAkhir));

    const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
    if (floatingBar) {
        setTextSafe('floating-cart-count', `${totalQty} Item di Keranjang`);
        setTextSafe('floating-cart-total', formatRupiah(totalAkhir));
        floatingBar.style.display = tabKasirAktif ? 'flex' : 'none';
    }

    const metode = document.getElementById('payment-method')?.value;
    if (metode === 'qris' || metode === 'transfer') {
        const cashEl = document.getElementById('cash-input');
        if (cashEl) cashEl.value = totalAkhir;
    }

    hitungKembalian();
    renderDynamicQrisCode();
}

function scrollToKeranjang() {
    const cardKeranjang = document.getElementById('card-keranjang');
    if (cardKeranjang) {
        cardKeranjang.scrollIntoView({ behavior: 'smooth' });
    }
}

function removeFromCart(index) {
    cart.splice(index, 1);
    renderCart();
}

function renderDropdownPelanggan() {
    const select = document.getElementById('select-saved-customer');
    if (!select) return;

    const list = getSavedCustomers();
    select.innerHTML = '<option value="">-- Pilih Pelanggan Tersimpan / Ketik Baru --</option>' +
        list.map((c, idx) => `<option value="${idx}">${c.name}${c.note ? ' (' + c.note + ')' : ''}</option>`).join('');
}

function pilihPelangganTersimpan() {
    const select = document.getElementById('select-saved-customer');
    const idx = select.value;
    if (idx === '') {
        document.getElementById('customer-name').value = '';
        document.getElementById('customer-note').value = '';
        return;
    }

    const list = getSavedCustomers();
    const pelanggan = list[Number(idx)];
    if (pelanggan) {
        document.getElementById('customer-name').value = pelanggan.name;
        document.getElementById('customer-note').value = pelanggan.note || '';
    }
}

function hapusPelangganTerpilih() {
    const select = document.getElementById('select-saved-customer');
    if (!select || select.value === '') {
        return alert('Pilih dulu nama pelanggan pada daftar untuk dihapus!');
    }
    const idx = Number(select.value);
    const list = getSavedCustomers();
    const nama = list[idx]?.name || 'pelanggan ini';

    if (!confirm(`Hapus "${nama}" dari daftar pelanggan tersimpan?`)) return;

    deleteCustomerFromDirectory(idx);
    document.getElementById('customer-name').value = '';
    document.getElementById('customer-note').value = '';
    renderDropdownPelanggan();
}

// --- AMBIL KONTAK HP NATIVE (CAPACITOR CONTACTS) & FALLBACK MANUAL ---
let daftarKontakHPCache = [];
let statePemilihKontakAktif = null;

function bersihkanNomorTeleponKontak(rawTel) {
    if (!rawTel) return '';
    let cleaned = String(rawTel).replace(/[\s\-().]/g, '');
    if (cleaned.startsWith('+62')) {
        cleaned = '0' + cleaned.slice(3);
    } else if (cleaned.startsWith('62') && cleaned.length >= 10) {
        cleaned = '0' + cleaned.slice(2);
    }
    return cleaned;
}

async function muatDaftarKontakNative() {
    const ContactsPlugin = window.Capacitor?.Plugins?.Contacts;
    if (!ContactsPlugin) return null;

    let perm = await ContactsPlugin.checkPermissions();
    if (perm.contacts !== 'granted') {
        perm = await ContactsPlugin.requestPermissions();
    }
    if (perm.contacts !== 'granted') {
        throw new Error('Izin akses kontak ditolak. Aktifkan izin Kontak di Pengaturan HP.');
    }

    const result = await ContactsPlugin.getContacts({
        projection: {
            name: true,
            phones: true
        }
    });

    const list = [];
    for (const c of (result.contacts || [])) {
        const nama = (c.name?.display || [c.name?.given, c.name?.family].filter(Boolean).join(' ') || '').trim();
        const phones = Array.isArray(c.phones) ? c.phones : [];
        for (const p of phones) {
            const tel = bersihkanNomorTeleponKontak(p.number || '');
            if (tel) {
                list.push({
                    nama: nama || 'Tanpa Nama',
                    tel
                });
            }
        }
    }

    list.sort((a, b) => a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }));
    return list;
}

function renderListKontakModal(items) {
    const container = document.getElementById('list-kontak-hp');
    if (!container) return;

    if (!items || items.length === 0) {
        container.innerHTML = '<p class="text-muted" style="text-align:center; padding:20px 0;">Kontak bernomor telepon tidak ditemukan.</p>';
        return;
    }

    container.innerHTML = items.slice(0, 120).map(c => {
        const safeNama = c.nama.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const encNama = encodeURIComponent(c.nama);
        const encTel = encodeURIComponent(c.tel);
        return `
            <div onclick="pilihItemKontakHP('${encNama}', '${encTel}')"
                style="padding:10px 8px; border-bottom:1px solid #f1f5f9; cursor:pointer; display:flex; justify-content:space-between; align-items:center;">
                <div>
                    <strong style="font-size:14px; color:#0f172a; display:block;">${safeNama}</strong>
                    <span class="text-muted">${c.tel}</span>
                </div>
                <span style="font-size:12px; color:#2563eb; font-weight:600;">Pilih</span>
            </div>
        `;
    }).join('');
}

function filterDaftarKontakHP() {
    const q = (document.getElementById('search-kontak-hp')?.value || '').toLowerCase().trim();
    if (!q) {
        renderListKontakModal(daftarKontakHPCache);
        return;
    }
    const hasil = daftarKontakHPCache.filter(c =>
        c.nama.toLowerCase().includes(q) || c.tel.includes(q)
    );
    renderListKontakModal(hasil);
}

function tutupModalKontakHP() {
    const modal = document.getElementById('modal-pilih-kontak');
    if (modal) modal.style.display = 'none';
    statePemilihKontakAktif = null;
}

async function pilihItemKontakHP(encNama, encTel) {
    const nama = decodeURIComponent(encNama);
    const tel = decodeURIComponent(encTel);
    const state = statePemilihKontakAktif;
    tutupModalKontakHP();
    if (state && typeof state.onSelect === 'function') {
        await state.onSelect({ nama, tel });
    }
}

async function inputKontakManualDariModal() {
    const state = statePemilihKontakAktif;
    tutupModalKontakHP();
    if (!state) return;

    const manual = prompt(
        `Masukkan No. WA / Catatan untuk "${state.labelTarget || 'Pelanggan'}":`,
        state.defaultValue || ''
    );
    if (manual === null) return;

    if (typeof state.onManual === 'function') {
        await state.onManual(manual.trim());
    }
}

async function bukaPemilihKontakHP({ title, labelTarget, defaultValue, onSelect, onManual }) {
    if (window.Capacitor && window.Capacitor.isNativePlatform()) {
        try {
            const modal = document.getElementById('modal-pilih-kontak');
            const searchEl = document.getElementById('search-kontak-hp');
            const listEl = document.getElementById('list-kontak-hp');

            statePemilihKontakAktif = { labelTarget, defaultValue, onSelect, onManual };
            setTextSafe('modal-kontak-title', title || 'Pilih Kontak HP');
            if (searchEl) searchEl.value = '';
            if (listEl) listEl.innerHTML = '<p class="text-muted" style="text-align:center; padding:20px 0;">Membaca kontak HP...</p>';
            if (modal) modal.style.display = 'flex';

            if (daftarKontakHPCache.length === 0) {
                daftarKontakHPCache = await muatDaftarKontakNative() || [];
            }
            renderListKontakModal(daftarKontakHPCache);
            if (searchEl) searchEl.focus();
            return;
        } catch (err) {
            tutupModalKontakHP();
            alert('Gagal membaca kontak HP: ' + err.message);
            return;
        }
    }

    if ('contacts' in navigator && 'ContactsManager' in window) {
        try {
            const contacts = await navigator.contacts.select(['name', 'tel'], { multiple: false });
            if (!contacts || contacts.length === 0) return;
            const chosen = contacts[0];
            const nama = (chosen.name && chosen.name[0]) ? chosen.name[0].trim() : '';
            const tel = (chosen.tel && chosen.tel[0]) ? bersihkanNomorTeleponKontak(chosen.tel[0]) : '';
            if (!tel) return alert('Kontak yang dipilih tidak memiliki nomor telepon.');
            await onSelect({ nama, tel });
            return;
        } catch (err) {
            if (err.name === 'AbortError') return;
        }
    }

    const manual = prompt(
        `Masukkan No. WA / Catatan untuk "${labelTarget || 'Pelanggan'}":`,
        defaultValue || ''
    );
    if (manual !== null && typeof onManual === 'function') {
        await onManual(manual.trim());
    }
}

async function ambilKontakUntukKasbon() {
    const nameInput = document.getElementById('customer-name');
    const noteInput = document.getElementById('customer-note');

    await bukaPemilihKontakHP({
        title: 'Pilih Kontak Pelanggan',
        labelTarget: nameInput?.value.trim() || 'Pelanggan Baru',
        defaultValue: noteInput?.value.trim() || '',
        onSelect: async ({ nama, tel }) => {
            if (nameInput && !nameInput.value.trim() && nama && nama !== 'Tanpa Nama') {
                nameInput.value = nama;
            }
            if (noteInput) noteInput.value = tel;
        },
        onManual: async (nilaiManual) => {
            if (noteInput) noteInput.value = nilaiManual;
        }
    });
}

async function simpanPerubahanKontakKasbon(key, namaPelanggan, nilaiBaru) {
    saveCustomerToDirectory(namaPelanggan, nilaiBaru);

    const allTrx = await db.transactions.toArray();
    const targetInvoices = allTrx.filter(
        t => (t.customerName || '').trim().toUpperCase() === key
    );

    await db.transaction('rw', db.transactions, async () => {
        for (const inv of targetInvoices) {
            await db.transactions.update(inv.id, { customerNote: nilaiBaru });
        }
    });

    await renderKasbonList();
    alert(`Kontak untuk ${namaPelanggan} berhasil disimpan (${nilaiBaru || 'kosong'})!`);
}

async function aturKontakPelangganKasbon(encodedKey) {
    const key = decodeURIComponent(encodedKey).toUpperCase();
    const dataTagihan = await getTagihanByCustomerKey(encodedKey);
    const namaPelanggan = dataTagihan.customerName || key;
    const catatanLama = dataTagihan.customerNote || '';

    await bukaPemilihKontakHP({
        title: `Kontak: ${namaPelanggan}`,
        labelTarget: namaPelanggan,
        defaultValue: catatanLama,
        onSelect: async ({ tel }) => {
            await simpanPerubahanKontakKasbon(key, namaPelanggan, tel);
        },
        onManual: async (nilaiManual) => {
            await simpanPerubahanKontakKasbon(key, namaPelanggan, nilaiManual);
        }
    });
}

function isiUangCepat(nominal) {
    const { totalAkhir } = hitungRincianKeranjang();
    const cashInput = document.getElementById('cash-input');
    if (!cashInput) return;

    cashInput.value = nominal === 'pas' ? totalAkhir : Number(nominal);
    hitungKembalian();
}

function onInputSplitNonCash() {
    const { totalAkhir } = hitungRincianKeranjang();
    const nonCash = Number(document.getElementById('split-noncash-input')?.value || 0);
    const sisaTunai = Math.max(0, totalAkhir - nonCash);
    document.getElementById('split-cash-input').value = sisaTunai > 0 ? sisaTunai : '';
    hitungKembalian();
    renderDynamicQrisCode();
}

function toggleMetodeBayar() {
    const metode = document.getElementById('payment-method').value;
    const splitNonCashType = document.getElementById('split-noncash-type')?.value || 'qris';
    const { totalAkhir } = hitungRincianKeranjang();

    const kasbonBox = document.getElementById('kasbon-fields');
    const splitBox = document.getElementById('split-payment-fields');
    const transferBox = document.getElementById('transfer-info-box');
    const stdCashBox = document.getElementById('standard-cash-box');
    const quickCashBox = document.getElementById('quick-cash-buttons');
    const cashInput = document.getElementById('cash-input');
    const labelOutput = document.getElementById('label-kembalian-hutang');

    if (kasbonBox) kasbonBox.style.display = metode === 'kasbon' ? 'block' : 'none';
    if (splitBox) splitBox.style.display = metode === 'campur' ? 'block' : 'none';
    if (stdCashBox) stdCashBox.style.display = metode === 'campur' ? 'none' : 'block';

    const tampilTransfer = (metode === 'transfer') || (metode === 'campur' && splitNonCashType === 'transfer');
    if (transferBox) {
        transferBox.style.display = tampilTransfer ? 'block' : 'none';
        if (tampilTransfer) renderBankAccountUI();
    }

    if (quickCashBox) {
        quickCashBox.style.display = metode === 'tunai' ? 'flex' : 'none';
    }

    if (metode === 'kasbon') {
        cashInput.readOnly = false;
        cashInput.value = '';
        cashInput.placeholder = 'Uang Muka / DP (Rp - kosongkan jika 0)';
        if (labelOutput) labelOutput.innerText = 'Sisa Hutang';
    } else if (metode === 'qris' || metode === 'transfer') {
        cashInput.readOnly = true;
        cashInput.value = totalAkhir;
        if (labelOutput) labelOutput.innerText = 'Kembalian';
    } else if (metode === 'campur') {
        if (!document.getElementById('split-noncash-input').value) {
            document.getElementById('split-cash-input').value = totalAkhir > 0 ? totalAkhir : '';
        }
        if (labelOutput) labelOutput.innerText = 'Kembalian';
    } else {
        cashInput.readOnly = false;
        cashInput.value = '';
        cashInput.placeholder = 'Uang diterima (Rp)';
        if (labelOutput) labelOutput.innerText = 'Kembalian';
    }

    hitungKembalian();
    renderDynamicQrisCode();
}

function hitungKembalian() {
    const { totalAkhir } = hitungRincianKeranjang();
    const metode = document.getElementById('payment-method')?.value || 'tunai';
    const outputEl = document.getElementById('change-output');
    if (!outputEl) return;

    if (metode === 'kasbon') {
        const cash = Number(document.getElementById('cash-input').value || 0);
        const sisaHutang = Math.max(0, totalAkhir - cash);
        outputEl.style.color = '#dc2626';
        outputEl.innerText = formatRupiah(sisaHutang);
        return;
    }

    if (metode === 'campur') {
        const nonCash = Number(document.getElementById('split-noncash-input')?.value || 0);
        const cashFisik = Number(document.getElementById('split-cash-input')?.value || 0);
        const totalBayar = nonCash + cashFisik;
        const change = totalBayar - totalAkhir;

        outputEl.style.color = change >= 0 ? '#1f2937' : '#dc2626';
        outputEl.innerText = change >= 0 ? formatRupiah(change) : 'Kurang bayar';
        return;
    }

    const cash = Number(document.getElementById('cash-input').value || 0);
    const change = cash - totalAkhir;
    outputEl.style.color = change >= 0 ? '#1f2937' : '#dc2626';
    outputEl.innerText = change >= 0 ? formatRupiah(change) : 'Kurang bayar';
}

async function prosesCheckout() {
    if (cart.length === 0) return alert('Keranjang masih kosong!');

    const { subtotal, nilaiDiskon, totalAkhir } = hitungRincianKeranjang();
    const metode = document.getElementById('payment-method').value;
    const splitNonCashType = document.getElementById('split-noncash-type')?.value || 'qris';
    const customerName = document.getElementById('customer-name').value.trim();
    const customerNote = document.getElementById('customer-note').value.trim();

    let qrisAccountName = '';
    if (metode === 'qris' || (metode === 'campur' && splitNonCashType === 'qris')) {
        const selectedQrisId = document.getElementById('select-active-qris')?.value;
        const akunQris = getAkunQrisById(selectedQrisId);
        qrisAccountName = akunQris ? akunQris.label : '';
    }

    let cashPaid = 0;
    let cashAmount = 0;
    let nonCashAmount = 0;
    let change = 0;
    let remainingDebt = 0;

    if (metode === 'tunai') {
        cashPaid = Number(document.getElementById('cash-input').value || 0);
        if (cashPaid < totalAkhir) return alert('Uang pembayaran kurang!');
        change = cashPaid - totalAkhir;
        cashAmount = totalAkhir;
    } else if (metode === 'qris' || metode === 'transfer') {
        cashPaid = totalAkhir;
        nonCashAmount = totalAkhir;
        change = 0;
    } else if (metode === 'campur') {
        nonCashAmount = Number(document.getElementById('split-noncash-input').value || 0);
        const cashFisik = Number(document.getElementById('split-cash-input').value || 0);
        cashPaid = nonCashAmount + cashFisik;

        if (nonCashAmount <= 0 || cashFisik <= 0) {
            return alert('Untuk Bayar Campur, isi nominal Non-Tunai dan Tunai dengan benar!');
        }
        if (cashPaid < totalAkhir) {
            return alert('Total gabungan pembayaran masih kurang dari Total Bayar!');
        }
        change = cashPaid - totalAkhir;
        cashAmount = Math.max(0, totalAkhir - nonCashAmount);
    } else if (metode === 'kasbon') {
        if (!customerName) {
            document.getElementById('customer-name').focus();
            return alert('Nama pelanggan wajib diisi untuk transaksi Kas Bon!');
        }
        cashPaid = Number(document.getElementById('cash-input').value || 0);
        cashAmount = Math.min(cashPaid, totalAkhir);
        remainingDebt = Math.max(0, totalAkhir - cashPaid);
    }

    const paymentStatus = remainingDebt > 0 ? 'belum_lunas' : 'lunas';

    const soldItems = [];
    for (const item of cart) {
        const prod = await db.products.get(item.id);
        const modalSatuan = Number(prod?.costPrice || 0);
        const subtotalJual = item.price * item.qty;
        const subtotalModal = modalSatuan * item.qty;

        soldItems.push({
            name: item.name,
            price: item.price,
            costPrice: modalSatuan,
            qty: item.qty,
            subtotal: subtotalJual,
            profit: subtotalJual - subtotalModal
        });
    }

    const labaKotorSebelumDiskon = soldItems.reduce((sum, it) => sum + it.profit, 0);
    const totalProfit = labaKotorSebelumDiskon - nilaiDiskon;
    const waktuTransaksi = Date.now();

    const dataNotaBaru = {
        invoiceNo: 'INV-' + waktuTransaksi,
        paymentMethod: metode,
        splitNonCashType: metode === 'campur' ? splitNonCashType : '',
        qrisAccountName: qrisAccountName,
        paymentStatus: paymentStatus,
        customerName: metode === 'kasbon' ? customerName : '',
        customerNote: metode === 'kasbon' ? customerNote : '',
        subtotalAmount: subtotal,
        discountAmount: nilaiDiskon,
        totalAmount: totalAkhir,
        totalProfit: totalProfit,
        cashPaid: cashPaid,
        cashAmount: cashAmount,
        nonCashAmount: nonCashAmount,
        changeAmount: change,
        remainingDebt: remainingDebt,
        paymentHistory: (metode === 'kasbon' && cashAmount > 0)
            ? [{ amount: cashAmount, method: 'tunai', paidAt: waktuTransaksi, isDp: true }]
            : [],
        items: soldItems,
        createdAt: waktuTransaksi
    };

    if (metode === 'kasbon') {
        saveCustomerToDirectory(customerName, customerNote);
    }

    await db.transaction('rw', db.products, db.transactions, async () => {
        for (const item of cart) {
            const prod = await db.products.get(item.id);
            if (prod) {
                await db.products.update(item.id, { stock: prod.stock - item.qty });
            }
        }
        await db.transactions.add(dataNotaBaru);
    });

    document.getElementById('cash-input').value = '';
    document.getElementById('discount-value').value = '';
    document.getElementById('customer-name').value = '';
    document.getElementById('customer-note').value = '';
    document.getElementById('split-noncash-input').value = '';
    document.getElementById('split-cash-input').value = '';
    const savedCustSelect = document.getElementById('select-saved-customer');
    if (savedCustSelect) savedCustSelect.value = '';
    document.getElementById('payment-method').value = 'tunai';
    toggleMetodeBayar();

    notaTerakhirCheckout = dataNotaBaru;
    const infoEl = document.getElementById('modal-struk-info');
    if (infoEl) {
        if (metode === 'kasbon' && remainingDebt > 0) {
            infoEl.innerText = `Kas Bon (${customerName}) • Sisa: ${formatRupiah(remainingDebt)}`;
        } else if (metode === 'campur') {
            infoEl.innerText = `Bayar Campur • Non-Tunai: ${formatRupiah(nonCashAmount)} | Tunai: ${formatRupiah(cashAmount)}`;
        } else {
            infoEl.innerText = `Total: ${formatRupiah(totalAkhir)} • Kembalian: ${formatRupiah(change)}`;
        }
    }
    document.getElementById('modal-struk-selesai').style.display = 'flex';

    await refreshAllUI();
}

function tutupModalStrukSelesai() {
    document.getElementById('modal-struk-selesai').style.display = 'none';
}

async function aksiShareGambarTerakhir() {
    if (!notaTerakhirCheckout) return;
    try {
        await shareStrukSebagaiGambar(notaTerakhirCheckout);
    } catch (err) {
        alert('Gagal membagikan gambar struk: ' + err.message);
    }
}

async function aksiCetakThermalTerakhir() {
    if (!notaTerakhirCheckout) return;
    try {
        await cetakStrukTransaksi(notaTerakhirCheckout);
    } catch (err) {
        alert(err.message);
    }
}

function kirimNotaViaWATeks(trxData) {
    if (!trxData) return;

    const profil = getStoreProfile();
    const waktu = new Date(toTimestampMs(trxData.createdAt)).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    let pesan = `*${profil.name.toUpperCase()}*\n`;
    if (profil.address) pesan += `${profil.address}\n`;
    if (profil.contact) pesan += `${profil.contact}\n`;
    pesan += `----------------------------\n`;
    pesan += `No: ${trxData.invoiceNo}\n`;
    pesan += `Tgl: ${waktu}\n`;
    if (trxData.customerName) {
        pesan += `Pelanggan: ${trxData.customerName}\n`;
    }
    pesan += `----------------------------\n`;

    (trxData.items || []).forEach(it => {
        pesan += `• ${it.name}\n`;
        pesan += `  ${it.qty} x ${formatRupiah(it.price)} = *${formatRupiah(it.subtotal)}*\n`;
    });

    pesan += `----------------------------\n`;
    if (Number(trxData.discountAmount) > 0) {
        const sub = Number(trxData.subtotalAmount || (trxData.totalAmount + trxData.discountAmount));
        pesan += `Subtotal: ${formatRupiah(sub)}\n`;
        pesan += `Diskon: -${formatRupiah(trxData.discountAmount)}\n`;
    }

    const metode = trxData.paymentMethod || 'tunai';
    const infoAkunQris = trxData.qrisAccountName ? ` (${trxData.qrisAccountName})` : '';
    pesan += `*TOTAL: ${formatRupiah(trxData.totalAmount)}*\n`;
    pesan += `Metode: ${getLabelMetodeBayar(metode)}${infoAkunQris}\n`;

    if (metode === 'kasbon') {
        const sisa = Number(trxData.remainingDebt ?? 0);
        if (Number(trxData.cashPaid) > 0) {
            pesan += `DP / Bayar: ${formatRupiah(trxData.cashPaid)}\n`;
        }
        pesan += sisa > 0
            ? `*Sisa Hutang: ${formatRupiah(sisa)}*\n`
            : `Status: *LUNAS*\n`;
    } else if (metode === 'campur') {
        pesan += `Non-Tunai: ${formatRupiah(trxData.nonCashAmount || 0)}\n`;
        pesan += `Tunai: ${formatRupiah(trxData.cashAmount || 0)}\n`;
        pesan += `Kembali: ${formatRupiah(trxData.changeAmount || 0)}\n`;
    } else if (metode === 'qris' || metode === 'transfer') {
        pesan += `Status: *LUNAS*\n`;
    } else {
        pesan += `Tunai: ${formatRupiah(trxData.cashPaid ?? trxData.totalAmount)}\n`;
        pesan += `Kembali: ${formatRupiah(trxData.changeAmount || 0)}\n`;
    }

    pesan += `----------------------------\n`;
    pesan += `Terima kasih sudah berbelanja!`;

    const nomorWA = formatNomorWA(trxData.customerNote || '');
    const encodedPesan = encodeURIComponent(pesan);
    const urlWA = nomorWA
        ? `https://wa.me/${nomorWA}?text=${encodedPesan}`
        : `https://wa.me/?text=${encodedPesan}`;

    window.open(urlWA, '_blank');
}

function aksiKirimWATeksTerakhir() {
    if (!notaTerakhirCheckout) return;
    kirimNotaViaWATeks(notaTerakhirCheckout);
}

// --- FITUR STOK BARANG, EDIT & LABEL HARGA ---
async function simpanProduk() {
    const editId = document.getElementById('edit-prod-id').value;
    const barcode = document.getElementById('prod-barcode').value.trim();
    const name = document.getElementById('prod-name').value.trim();
    const costPrice = Number(document.getElementById('prod-cost').value || 0);
    const price = Number(document.getElementById('prod-price').value);
    const stock = Number(document.getElementById('prod-stock').value);

    if (!name || price <= 0) {
        alert('Nama barang dan harga jual wajib diisi!');
        return;
    }

    const allProducts = await db.products.toArray();
    const currentId = editId ? Number(editId) : null;

    if (barcode) {
        const duplikatBarcode = allProducts.find(
            p => p.id !== currentId && p.barcode && p.barcode.toLowerCase() === barcode.toLowerCase()
        );
        if (duplikatBarcode) {
            alert(`Kode barcode/serial "${barcode}" sudah terdaftar pada barang "${duplikatBarcode.name}" di daftar stok!\nGunakan menu Edit atau Kulakan jika ingin menambah stoknya.`);
            return;
        }
    }

    const duplikatNama = allProducts.find(
        p => p.id !== currentId && p.name.toLowerCase() === name.toLowerCase()
    );
    if (duplikatNama) {
        alert(`Nama barang "${duplikatNama.name}" sudah tersedia di daftar stok!\nGunakan menu Edit atau Kulakan jika ingin memperbarui harga atau stoknya.`);
        return;
    }

    if (editId) {
        await db.products.update(currentId, { barcode, name, costPrice, price, stock });
        alert('Data barang berhasil diperbarui!');
    } else {
        await db.products.add({ barcode, name, costPrice, price, stock });
        alert('Barang baru berhasil disimpan!');
    }

    batalEditProduk();
    await renderKasirProducts();
    await renderStokList(false);
    await renderDropdownKulakan();
}

async function editProduk(id) {
    const prod = await db.products.get(id);
    if (!prod) return alert('Barang tidak ditemukan!');

    document.getElementById('edit-prod-id').value = prod.id;
    document.getElementById('prod-barcode').value = prod.barcode || '';
    document.getElementById('prod-name').value = prod.name;
    document.getElementById('prod-cost').value = prod.costPrice || 0;
    document.getElementById('prod-price').value = prod.price;
    document.getElementById('prod-stock').value = prod.stock;

    setTextSafe('form-stok-title', `Edit Barang: ${prod.name}`);
    const btnSimpan = document.getElementById('btn-simpan-produk');
    if (btnSimpan) {
        btnSimpan.innerText = 'Update Barang';
        btnSimpan.classList.add('btn-success');
    }
    const btnBatal = document.getElementById('btn-batal-edit');
    if (btnBatal) btnBatal.style.display = 'block';

    document.getElementById('card-form-stok')?.scrollIntoView({ behavior: 'smooth' });
}

function batalEditProduk() {
    const idField = document.getElementById('edit-prod-id');
    if (!idField) return;

    idField.value = '';
    document.getElementById('prod-barcode').value = '';
    document.getElementById('prod-name').value = '';
    document.getElementById('prod-cost').value = '';
    document.getElementById('prod-price').value = '';
    document.getElementById('prod-stock').value = '';

    setTextSafe('form-stok-title', 'Tambah Barang Baru');
    const btnSimpan = document.getElementById('btn-simpan-produk');
    if (btnSimpan) {
        btnSimpan.innerText = 'Simpan Barang';
        btnSimpan.classList.remove('btn-success');
    }
    const btnBatal = document.getElementById('btn-batal-edit');
    if (btnBatal) btnBatal.style.display = 'none';
}

function muatLebihBanyakStok() {
    batasTampilStok += 20;
    renderStokList(false);
}

async function renderStokList(resetBatas = false) {
    if (resetBatas) {
        batasTampilStok = 20;
    }

    const keyword = (document.getElementById('search-stok')?.value || '').toLowerCase().trim();
    const filterStatus = document.getElementById('filter-status-stok')?.value || 'semua';
    const sortBy = document.getElementById('sort-stok')?.value || 'az';

    const products = await db.products.toArray();
    const filtered = products.filter(p => {
        const cocokKata = p.name.toLowerCase().includes(keyword) || (p.barcode && p.barcode.toLowerCase().includes(keyword));
        const stokAngka = Number(p.stock || 0);

        let cocokStok = true;
        if (filterStatus === 'habis') {
            cocokStok = stokAngka <= 0;
        } else if (filterStatus === 'menipis') {
            cocokStok = stokAngka > 0 && stokAngka <= 5;
        } else if (filterStatus === 'habis_menipis') {
            cocokStok = stokAngka <= 5;
        }

        return cocokKata && cocokStok;
    });

    filtered.sort((a, b) => {
        if (sortBy === 'stok_sedikit') {
            const diffStok = Number(a.stock || 0) - Number(b.stock || 0);
            if (diffStok !== 0) return diffStok;
        }
        return (a.name || '').localeCompare(b.name || '', 'id', { sensitivity: 'base' });
    });

    const container = document.getElementById('stok-list');
    if (!container) return;
    if (filtered.length === 0) {
        container.innerHTML = '<p class="text-muted">Tidak ada barang yang sesuai filter atau pencarian.</p>';
        updateTombolCetakMassal();
        return;
    }

    const tampilList = filtered.slice(0, batasTampilStok);

    let htmlList = tampilList.map(p => {
        const isHabis = Number(p.stock) <= 0;
        const isMenipis = Number(p.stock) > 0 && Number(p.stock) <= 5;
        const warnaStok = isHabis ? '#dc2626' : (isMenipis ? '#d97706' : '#16a34a');
        const labelStok = isHabis ? 'Stok: 0 (Habis)' : (isMenipis ? `Stok: ${p.stock} (Menipis)` : `Stok: ${p.stock}`);
        const isChecked = selectedLabelIds.has(p.id) ? 'checked' : '';
        const warnaBintang = p.isFavorite ? '#eab308' : '#9ca3af';

        return `
            <div style="padding:10px 0; border-bottom:1px solid #f3f4f6; display:flex; gap:10px; align-items:flex-start;">
                <input type="checkbox" class="cb-label-stok" value="${p.id}" ${isChecked}
                    onchange="toggleItemLabel(${p.id}, this.checked)"
                    style="width:18px; height:18px; margin-top:3px; cursor:pointer; flex-shrink:0;">
                <div style="flex:1; min-width:0;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                        <strong style="font-size:14px;">${p.name}</strong>
                        <span style="font-size:12px; font-weight:600; color:${warnaStok}; white-space:nowrap;">${labelStok}</span>
                    </div>
                    <div class="text-muted" style="margin:2px 0 8px 0;">
                        Jual: <strong>${formatRupiah(p.price)}</strong> | Modal: ${formatRupiah(p.costPrice || 0)}
                        ${p.barcode ? ` • [${p.barcode}]` : ''}
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button class="btn btn-outline btn-sm" style="border-color:${warnaBintang}; color:${warnaBintang};" onclick="toggleFavoritProduk(${p.id})" title="Tandai Produk Pilihan Kasir">
                            ${p.isFavorite ? '★ Favorit' : '☆ Favorit'}
                        </button>
                        <button class="btn btn-outline btn-sm" style="border-color:#0d9488; color:#0d9488;" onclick="handleCetakLabel(${p.id})">Label</button>
                        <button class="btn btn-sm" onclick="editProduk(${p.id})">Edit</button>
                        <button class="btn btn-outline btn-sm" style="color:#dc2626; border-color:#fecaca;" onclick="hapusProduk(${p.id})">Hapus</button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    if (filtered.length > batasTampilStok) {
        const sisa = filtered.length - batasTampilStok;
        htmlList += `
            <button class="btn btn-outline" style="margin-top:12px; border-color:#2563eb; color:#2563eb;" onclick="muatLebihBanyakStok()">
                Muat Lebih Banyak (Tampil ${tampilList.length} dari ${filtered.length} barang, sisa ${sisa})
            </button>
        `;
    }

    container.innerHTML = htmlList;
    updateTombolCetakMassal();
}

async function hapusProduk(id) {
    if (!confirm('Hapus barang ini dari daftar stok?')) return;
    await db.products.delete(id);
    selectedLabelIds.delete(id);
    if (Number(document.getElementById('edit-prod-id')?.value) === id) {
        batalEditProduk();
    }
    await renderKasirProducts();
    await renderStokList();
    await renderDropdownKulakan();
}

function toggleItemLabel(productId, isChecked) {
    if (isChecked) {
        selectedLabelIds.add(productId);
    } else {
        selectedLabelIds.delete(productId);
    }
    updateTombolCetakMassal();
}

function togglePilihSemuaLabel() {
    const checkboxes = document.querySelectorAll('.cb-label-stok');
    if (checkboxes.length === 0) return;

    const semuaTercentang = Array.from(checkboxes).every(cb => cb.checked);
    checkboxes.forEach(cb => {
        const id = Number(cb.value);
        cb.checked = !semuaTercentang;
        if (!semuaTercentang) {
            selectedLabelIds.add(id);
        } else {
            selectedLabelIds.delete(id);
        }
    });

    updateTombolCetakMassal();
}

function updateTombolCetakMassal() {
    setTextSafe('btn-cetak-massal', `Cetak Label Terpilih (${selectedLabelIds.size})`);
}

async function handleCetakLabel(productId) {
    try {
        const produk = await db.products.get(productId);
        if (!produk) return alert('Data barang tidak ditemukan!');
        await cetakLabelHargaRak(produk);
    } catch (err) {
        alert(err.message);
    }
}

async function handleCetakLabelMassal() {
    if (selectedLabelIds.size === 0) {
        return alert('Centang minimal satu barang terlebih dahulu!');
    }

    try {
        const semuaProduk = await db.products.toArray();
        const daftarTerpilih = semuaProduk.filter(p => selectedLabelIds.has(p.id));
        if (daftarTerpilih.length === 0) return alert('Data barang terpilih tidak ditemukan!');
        await cetakLabelHargaMassal(daftarTerpilih);
    } catch (err) {
        alert(err.message);
    }
}

// --- FITUR RENCANA KULAKAN & KALKULATOR BUDGET ---
async function ambilHargaModalTerbaik(produk, daftarRiwayatKulakan = null) {
    const modalMaster = Number(produk?.costPrice || produk?.cost || produk?.buyPrice || 0);
    if (modalMaster > 0) return modalMaster;

    const riwayat = daftarRiwayatKulakan || await db.purchases.toArray();
    const namaTarget = (produk?.name || '').trim().toLowerCase();
    const riwayatBarang = riwayat
        .filter(r => {
            const cocokId = r.productId !== undefined && r.productId !== null && Number(r.productId) === Number(produk.id);
            const cocokNama = namaTarget && (r.productName || '').trim().toLowerCase() === namaTarget;
            return (cocokId || cocokNama) && Number(r.buyPrice || 0) > 0;
        })
        .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));

    return riwayatBarang.length > 0 ? Number(riwayatBarang[0].buyPrice) : 0;
}

async function tarikOtomatisRencanaKulakan(mode) {
    const allProducts = await db.products.toArray();
    const kandidat = allProducts.filter(p => {
        const stok = Number(p.stock || 0);
        return mode === 'habis' ? stok <= 0 : stok <= 5;
    });

    if (kandidat.length === 0) {
        return alert(mode === 'habis'
            ? 'Mantap! Belum ada barang yang stoknya kosong (0).'
            : 'Mantap! Semua stok aman (lebih dari 5).');
    }

    const allPurchases = await db.purchases.toArray();
    let ditambahkan = 0;

    for (const p of kandidat) {
        const sudahAda = rencanaKulakanList.some(item => item.productId === p.id);
        if (!sudahAda) {
            const stokSekarang = Math.max(0, Number(p.stock || 0));
            const saranQty = Math.max(1, 10 - stokSekarang);
            const modalSatuan = await ambilHargaModalTerbaik(p, allPurchases);
            rencanaKulakanList.push({
                productId: p.id,
                name: p.name,
                currentStock: stokSekarang,
                qty: saranQty,
                buyPrice: modalSatuan,
                subtotal: saranQty * modalSatuan
            });
            ditambahkan++;
        }
    }

    renderRencanaKulakanUI();
    if (ditambahkan === 0) {
        alert('Semua barang kategori tersebut sudah masuk di daftar rencana kulakan.');
    }
}

async function tambahManualKeRencanaKulakan() {
    const select = document.getElementById('rencana-add-prod-id');
    const prodId = Number(select?.value || 0);
    if (!prodId) return alert('Pilih dulu barang yang mau ditambahkan ke rencana kulakan!');

    const sudahAda = rencanaKulakanList.some(item => item.productId === prodId);
    if (sudahAda) {
        select.value = '';
        return alert('Barang ini sudah ada di daftar rencana kulakan.');
    }

    const produk = await db.products.get(prodId);
    if (!produk) return alert('Barang tidak ditemukan!');

    const modalSatuan = await ambilHargaModalTerbaik(produk);
    rencanaKulakanList.push({
        productId: produk.id,
        name: produk.name,
        currentStock: Math.max(0, Number(produk.stock || 0)),
        qty: 5,
        buyPrice: modalSatuan,
        subtotal: 5 * modalSatuan
    });

    select.value = '';
    const searchRencana = document.getElementById('search-rencana-produk');
    if (searchRencana && searchRencana.value) {
        searchRencana.value = '';
        await renderDropdownKulakan(false);
    }
    renderRencanaKulakanUI();
}

function updateItemRencanaKulakan(index, field, rawVal) {
    const item = rencanaKulakanList[index];
    if (!item) return;

    const val = Math.max(0, Number(rawVal || 0));
    const unitInput = document.getElementById(`rencana-unit-${index}`);
    const subInput = document.getElementById(`rencana-sub-${index}`);

    if (field === 'qty') {
        item.qty = val;
        item.subtotal = Math.round(item.qty * item.buyPrice);
        if (subInput) subInput.value = item.subtotal > 0 ? item.subtotal : '';
    } else if (field === 'buyPrice') {
        item.buyPrice = val;
        item.subtotal = Math.round(item.qty * item.buyPrice);
        if (subInput) subInput.value = item.subtotal > 0 ? item.subtotal : '';
    } else if (field === 'subtotal') {
        item.subtotal = val;
        item.buyPrice = item.qty > 0 ? Math.round(item.subtotal / item.qty) : 0;
        if (unitInput) unitInput.value = item.buyPrice > 0 ? item.buyPrice : '';
    }

    hitungKalkulatorBudgetKulakan();
}

function hapusItemRencanaKulakan(index) {
    rencanaKulakanList.splice(index, 1);
    renderRencanaKulakanUI();
}

function kosongkanRencanaKulakan() {
    if (rencanaKulakanList.length === 0) return;
    if (!confirm('Hapus semua daftar rencana kulakan ini?')) return;
    rencanaKulakanList = [];
    const supInput = document.getElementById('rencana-supplier-input');
    if (supInput) supInput.value = '';
    renderRencanaKulakanUI();
}

function hitungKalkulatorBudgetKulakan() {
    const totalModal = rencanaKulakanList.reduce((sum, item) => sum + Number(item.subtotal || (item.qty * item.buyPrice) || 0), 0);
    const budget = Number(document.getElementById('rencana-budget-input')?.value || 0);

    setTextSafe('rencana-total-modal', formatRupiah(totalModal));

    const sisaEl = document.getElementById('rencana-sisa-budget');
    const labelSisaEl = document.getElementById('label-sisa-budget');

    if (sisaEl && labelSisaEl) {
        if (budget <= 0) {
            labelSisaEl.innerText = 'Sisa Budget';
            sisaEl.style.color = '#64748b';
            sisaEl.innerText = '-';
        } else {
            const selisih = budget - totalModal;
            if (selisih >= 0) {
                labelSisaEl.innerText = 'Sisa Budget';
                sisaEl.style.color = '#16a34a';
                sisaEl.innerText = formatRupiah(selisih);
            } else {
                labelSisaEl.innerText = 'Kurang Dana';
                sisaEl.style.color = '#dc2626';
                sisaEl.innerText = '-' + formatRupiah(Math.abs(selisih));
            }
        }
    }
}

function renderRencanaKulakanUI() {
    const container = document.getElementById('rencana-kulak-list');
    const actionBox = document.getElementById('rencana-kulak-actions');
    if (!container) return;

    if (rencanaKulakanList.length === 0) {
        container.innerHTML = '<p class="text-muted">Daftar rencana kulakan masih kosong.</p>';
        if (actionBox) actionBox.style.display = 'none';
        hitungKalkulatorBudgetKulakan();
        return;
    }

    if (actionBox) actionBox.style.display = 'grid';

    container.innerHTML = rencanaKulakanList.map((item, idx) => {
        const sub = item.subtotal !== undefined ? item.subtotal : (item.qty * item.buyPrice);
        const badgeStok = item.currentStock <= 0
            ? '<span style="color:#dc2626; font-weight:600;">Stok: 0</span>'
            : `<span style="color:#d97706; font-weight:600;">Sisa: ${item.currentStock}</span>`;

        return `
            <div style="padding:8px 10px; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:8px; background:#fff;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <div>
                        <strong style="font-size:13px;">${item.name}</strong>
                        <span class="text-muted" style="margin-left:6px;">(${badgeStok})</span>
                    </div>
                    <button type="button" class="btn btn-outline btn-sm" style="padding:2px 7px; color:#dc2626; border-color:#fecaca;" onclick="hapusItemRencanaKulakan(${idx})">X</button>
                </div>
                <div style="display:grid; grid-template-columns: 64px 1fr 1fr; gap:6px; align-items:end;">
                    <div>
                        <span class="text-muted" style="font-size:11px;">Qty</span>
                        <input type="number" min="1" value="${item.qty}" oninput="updateItemRencanaKulakan(${idx}, 'qty', this.value)" style="margin:0; padding:6px;">
                    </div>
                    <div>
                        <span class="text-muted" style="font-size:11px;">Satuan (Rp)</span>
                        <input type="number" id="rencana-unit-${idx}" min="0" value="${Number(item.buyPrice) > 0 ? item.buyPrice : ''}" placeholder="0" oninput="updateItemRencanaKulakan(${idx}, 'buyPrice', this.value)" style="margin:0; padding:6px;">
                    </div>
                    <div>
                        <span class="text-muted" style="font-size:11px;">Subtotal (Rp)</span>
                        <input type="number" id="rencana-sub-${idx}" min="0" value="${Number(sub) > 0 ? sub : ''}" placeholder="0" oninput="updateItemRencanaKulakan(${idx}, 'subtotal', this.value)" style="margin:0; padding:6px; font-weight:600; color:#2563eb;">
                    </div>
                </div>
            </div>
        `;
    }).join('');

    hitungKalkulatorBudgetKulakan();
}

function kirimDaftarRencanaKulakanWA() {
    if (rencanaKulakanList.length === 0) return;

    const profil = getStoreProfile();
    const supplier = document.getElementById('rencana-supplier-input')?.value.trim() || '';
    const tgl = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    const totalModal = rencanaKulakanList.reduce((sum, it) => sum + Number(it.subtotal || (it.qty * it.buyPrice) || 0), 0);

    let pesan = `*RENCANA KULAKAN - ${profil.name.toUpperCase()}*\n`;
    pesan += `Tanggal: ${tgl}\n`;
    if (supplier) pesan += `Supplier / Agen: ${supplier}\n`;
    pesan += `----------------------------\n`;

    rencanaKulakanList.forEach((it, idx) => {
        const sub = Number(it.subtotal || (it.qty * it.buyPrice) || 0);
        pesan += `${idx + 1}. ${it.name} — *${it.qty} pcs*`;
        if (sub > 0) {
            pesan += ` (@${formatRupiah(it.buyPrice)} = ${formatRupiah(sub)})`;
        }
        pesan += `\n`;
    });

    pesan += `----------------------------\n`;
    pesan += `*Estimasi Modal: ${formatRupiah(totalModal)}*`;

    window.open(`https://wa.me/?text=${encodeURIComponent(pesan)}`, '_blank');
}

async function shareGambarRencanaKulakan() {
    if (rencanaKulakanList.length === 0) return;

    try {
        const profil = getStoreProfile();
        const supplier = document.getElementById('rencana-supplier-input')?.value.trim() || '';
        const tgl = new Date().toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        });

        const budget = Number(document.getElementById('rencana-budget-input')?.value || 0);
        const totalModal = rencanaKulakanList.reduce((sum, it) => sum + Number(it.subtotal || (it.qty * it.buyPrice) || 0), 0);

        const cardWidth = 460;
        const headerHeight = supplier ? 108 : 92;
        const rowHeight = 40;
        const footerHeight = budget > 0 ? 132 : 96;
        const cardHeight = headerHeight + 36 + (rencanaKulakanList.length * rowHeight) + footerHeight;

        const canvas = document.createElement('canvas');
        canvas.width = cardWidth;
        canvas.height = cardHeight;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cardWidth, cardHeight);

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, cardWidth, headerHeight);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(profil.name.toUpperCase(), cardWidth / 2, 38);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '13px sans-serif';
        ctx.fillText(`DAFTAR RENCANA KULAKAN • ${tgl}`, cardWidth / 2, 64);

        if (supplier) {
            ctx.fillStyle = '#cbd5e1';
            ctx.font = '12px sans-serif';
            ctx.fillText(`Supplier / Agen: ${supplier}`, cardWidth / 2, 86);
        }

        let y = headerHeight + 28;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(`DAFTAR BELANJA (${rencanaKulakanList.length} ITEM)`, 24, y);
        y += 14;

        rencanaKulakanList.forEach((it, idx) => {
            const sub = Number(it.subtotal || (it.qty * it.buyPrice) || 0);
            y += 22;

            ctx.textAlign = 'left';
            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 13px sans-serif';
            const namaTampil = `${idx + 1}. ${it.name}`;
            const potongNama = namaTampil.length > 34 ? namaTampil.substring(0, 33) + '…' : namaTampil;
            ctx.fillText(potongNama, 24, y);

            ctx.textAlign = 'right';
            ctx.fillStyle = '#2563eb';
            ctx.font = 'bold 13px sans-serif';
            ctx.fillText(sub > 0 ? formatRupiah(sub) : '-', cardWidth - 24, y);

            y += 16;
            ctx.textAlign = 'left';
            ctx.fillStyle = '#64748b';
            ctx.font = '12px sans-serif';
            ctx.fillText(`   Qty: ${it.qty} pcs  •  Est. Satuan: ${formatRupiah(it.buyPrice)}`, 24, y);
        });

        y += 22;
        ctx.strokeStyle = '#cbd5e1';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(24, y);
        ctx.lineTo(cardWidth - 24, y);
        ctx.stroke();
        ctx.setLineDash([]);

        y += 26;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#334155';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText('ESTIMASI TOTAL MODAL', 24, y);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(formatRupiah(totalModal), cardWidth - 24, y);

        if (budget > 0) {
            const selisih = budget - totalModal;
            y += 26;
            ctx.textAlign = 'left';
            ctx.fillStyle = '#64748b';
            ctx.font = '13px sans-serif';
            ctx.fillText(`Budget: ${formatRupiah(budget)}`, 24, y);

            ctx.textAlign = 'right';
            ctx.fillStyle = selisih >= 0 ? '#16a34a' : '#dc2626';
            ctx.font = 'bold 13px sans-serif';
            ctx.fillText(
                selisih >= 0 ? `Sisa: ${formatRupiah(selisih)}` : `Kurang: -${formatRupiah(Math.abs(selisih))}`,
                cardWidth - 24,
                y
            );
        }

        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px sans-serif';
        ctx.fillText('Dicatat via POS Kasir Cloud', cardWidth / 2, cardHeight - 14);

        const tglFile = new Date().toLocaleDateString('en-CA');
        await kirimAtauUnduhCanvasPNG(
            canvas,
            `Rencana_Kulakan_${tglFile}_${Date.now()}.png`,
            'Daftar Rencana Kulakan',
            `Daftar Rencana Kulakan ${profil.name} (${rencanaKulakanList.length} item)`
        );
    } catch (err) {
        alert('Gagal membagikan gambar rencana kulakan: ' + err.message);
    }
}

async function eksekusiSemuaRencanaKeStok() {
    const validItems = rencanaKulakanList.filter(it => Number(it.qty) > 0);
    if (validItems.length === 0) {
        return alert('Pastikan jumlah Qty beli minimal 1!');
    }

    const totalModal = validItems.reduce((sum, it) => sum + Number(it.subtotal || (it.qty * it.buyPrice) || 0), 0);
    const inputSupplier = document.getElementById('rencana-supplier-input')?.value.trim() || '';
    const supplier = inputSupplier || '-';

    const konfirmasi = confirm(
        `Masukkan ${validItems.length} barang ini ke stok masuk sekarang?\n` +
        `Supplier / Agen: ${supplier}\n` +
        `Total Estimasi Modal: ${formatRupiah(totalModal)}\n\n` +
        `Harga satuan baru akan langsung memperbarui harga modal di daftar stok.`
    );
    if (!konfirmasi) return;

    const waktu = Date.now();
    const batchId = 'NOTA-KUL-' + waktu;

    await db.transaction('rw', db.products, db.purchases, async () => {
        for (const item of validItems) {
            const produk = await db.products.get(item.productId);
            if (!produk) continue;

            const qty = Number(item.qty);
            const hargaSatuanBaru = Number(item.buyPrice || 0);
            const stokLama = Number(produk.stock || 0);
            const modalLama = Number(produk.costPrice || 0);
            const modalBaru = hargaSatuanBaru > 0 ? hargaSatuanBaru : modalLama;

            await db.products.update(produk.id, {
                stock: stokLama + qty,
                costPrice: modalBaru
            });

            await db.purchases.add({
                batchId,
                source: 'rencana',
                productId: produk.id,
                productName: produk.name,
                qty,
                buyPrice: modalBaru,
                supplier,
                createdAt: waktu
            });
        }
    });

    rencanaKulakanList = [];
    const supEl = document.getElementById('rencana-supplier-input');
    if (supEl) supEl.value = '';
    alert('Semua barang rencana kulakan berhasil ditambahkan ke stok & harga modal diperbarui!');
    await refreshAllUI();
}

// --- FITUR KULAKAN / STOK MASUK & INDIKATOR PERUBAHAN MODAL ---
async function renderDropdownKulakan(autoSelectIfFiltered = false) {
    const products = await db.products.toArray();
    products.sort((a, b) => {
        const diffStok = Number(a.stock || 0) - Number(b.stock || 0);
        if (diffStok !== 0) return diffStok;
        return (a.name || '').localeCompare(b.name || '', 'id', { sensitivity: 'base' });
    });
    const select = document.getElementById('kulak-product-id');
    const selectRencana = document.getElementById('rencana-add-prod-id');

    if (selectRencana) {
        const keywordRencana = (document.getElementById('search-rencana-produk')?.value || '').toLowerCase().trim();
        const filteredRencana = keywordRencana
            ? products.filter(p =>
                p.name.toLowerCase().includes(keywordRencana) ||
                (p.barcode && p.barcode.toLowerCase().includes(keywordRencana))
              )
            : products;

        if (filteredRencana.length === 0) {
            selectRencana.innerHTML = '<option value="">-- Barang tidak ditemukan --</option>';
        } else {
            const headerRencana = keywordRencana
                ? `<option value="">-- Ditemukan ${filteredRencana.length} barang --</option>`
                : '<option value="">-- Tambah Barang Manual ke Daftar --</option>';

            selectRencana.innerHTML = headerRencana +
                filteredRencana.map(p => `<option value="${p.id}">${p.name} (Stok: ${p.stock})</option>`).join('');

            if (autoSelectIfFiltered && keywordRencana) {
                const exactRencana = filteredRencana.find(p =>
                    (p.barcode && p.barcode.toLowerCase() === keywordRencana) ||
                    p.name.toLowerCase() === keywordRencana
                );
                if (exactRencana || filteredRencana.length === 1) {
                    selectRencana.value = String((exactRencana || filteredRencana[0]).id);
                }
            }
        }
    }

    if (!select) return;

    const keyword = (document.getElementById('search-kulak-produk')?.value || '').toLowerCase().trim();
    const filtered = keyword
        ? products.filter(p =>
            p.name.toLowerCase().includes(keyword) ||
            (p.barcode && p.barcode.toLowerCase().includes(keyword))
          )
        : products;

    if (filtered.length === 0) {
        select.innerHTML = '<option value="">-- Barang tidak ditemukan --</option>';
        const buyPriceEl = document.getElementById('kulak-buy-price');
        if (buyPriceEl) buyPriceEl.value = '';
        cekIndikatorPerubahanModalKulakan();
        return;
    }

    const headerOption = keyword
        ? `<option value="">-- Ditemukan ${filtered.length} barang --</option>`
        : '<option value="">-- Pilih Barang yang Dikulak --</option>';

    select.innerHTML = headerOption +
        filtered.map(p => `<option value="${p.id}" data-cost="${p.costPrice || 0}" data-price="${p.price || 0}">${p.name} (Stok: ${p.stock})</option>`).join('');

    if (autoSelectIfFiltered && keyword) {
        const exactMatch = filtered.find(p =>
            (p.barcode && p.barcode.toLowerCase() === keyword) ||
            p.name.toLowerCase() === keyword
        );
        if (exactMatch || filtered.length === 1) {
            const target = exactMatch || filtered[0];
            select.value = String(target.id);
            isiHargaModalDefault();
        }
    }
    cekIndikatorPerubahanModalKulakan();
}

function isiHargaModalDefault() {
    const select = document.getElementById('kulak-product-id');
    const selectedOpt = select.options[select.selectedIndex];
    const defaultCost = Number(selectedOpt?.getAttribute('data-cost') || 0);
    document.getElementById('kulak-buy-price').value = defaultCost > 0 ? defaultCost : '';
    cekIndikatorPerubahanModalKulakan();
}

function cekIndikatorPerubahanModalKulakan() {
    const box = document.getElementById('kulak-price-indicator');
    const select = document.getElementById('kulak-product-id');
    const inputModalBaru = Number(document.getElementById('kulak-buy-price')?.value || 0);

    if (!box || !select || !select.value || inputModalBaru <= 0) {
        if (box) box.style.display = 'none';
        return;
    }

    const selectedOpt = select.options[select.selectedIndex];
    const productId = Number(select.value);
    const modalLama = Number(selectedOpt?.getAttribute('data-cost') || 0);
    const hargaJualLama = Number(selectedOpt?.getAttribute('data-price') || 0);

    if (modalLama <= 0) {
        const saranJual = Math.ceil((inputModalBaru * 1.15) / 100) * 100;
        box.style.display = 'block';
        box.style.background = '#f0f9ff';
        box.style.border = '1px solid #bae6fd';
        box.style.color = '#0369a1';
        box.innerHTML = `
            <div><strong>Info Modal Awal:</strong> Barang ini belum punya catatan modal sebelumnya.</div>
            <div style="margin-top:4px;">Harga Jual Saat Ini: <strong>${formatRupiah(hargaJualLama)}</strong></div>
            ${hargaJualLama <= inputModalBaru ? `<div style="margin-top:4px; color:#dc2626; font-weight:600;">Peringatan: Harga jual saat ini lebih rendah/sama dengan modal! Saran jual: ${formatRupiah(saranJual)}</div>` : ''}
        `;
        return;
    }

    const selisih = inputModalBaru - modalLama;
    const persenPerubahan = Math.round((Math.abs(selisih) / modalLama) * 100);
    const rasioJualLama = hargaJualLama > modalLama ? (hargaJualLama / modalLama) : 1.15;
    const saranHargaJual = Math.ceil((inputModalBaru * rasioJualLama) / 100) * 100;
    const marginSekarang = hargaJualLama - inputModalBaru;

    box.style.display = 'block';

    if (selisih > 0) {
        box.style.background = '#fef2f2';
        box.style.border = '1px solid #fecaca';
        box.style.color = '#991b1b';
        box.innerHTML = `
            <div><strong>▲ Harga Modal Naik +${formatRupiah(selisih)} (+${persenPerubahan}%)</strong></div>
            <div style="margin-top:2px;">Modal Lama: ${formatRupiah(modalLama)} → Baru: <strong>${formatRupiah(inputModalBaru)}</strong></div>
            <div style="margin-top:2px;">Harga Jual Sekarang: <strong>${formatRupiah(hargaJualLama)}</strong> (Untung tersisa: ${formatRupiah(marginSekarang)})</div>
            ${saranHargaJual > hargaJualLama ? `
                <div style="margin-top:6px; padding-top:6px; border-top:1px dashed #fca5a5; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <span>Saran Jual Baru: <strong>${formatRupiah(saranHargaJual)}</strong></span>
                    <button type="button" class="btn btn-sm" style="background:#dc2626; white-space:nowrap;" onclick="terapkanSaranHargaJual(${productId}, ${saranHargaJual})">
                        Update Harga Jual
                    </button>
                </div>
            ` : ''}
        `;
    } else if (selisih < 0) {
        box.style.background = '#f0fdf4';
        box.style.border = '1px solid #bbf7d0';
        box.style.color = '#166534';
        box.innerHTML = `
            <div><strong>▼ Harga Modal Turun -${formatRupiah(Math.abs(selisih))} (-${persenPerubahan}%)</strong></div>
            <div style="margin-top:2px;">Modal Lama: ${formatRupiah(modalLama)} → Baru: <strong>${formatRupiah(inputModalBaru)}</strong></div>
            <div style="margin-top:2px;">Untung per item naik menjadi <strong>${formatRupiah(marginSekarang)}</strong> (Harga Jual: ${formatRupiah(hargaJualLama)}).</div>
        `;
    } else {
        box.style.background = '#f8fafc';
        box.style.border = '1px solid #e2e8f0';
        box.style.color = '#334155';
        box.innerHTML = `
            <div><strong>• Harga Modal Tetap (${formatRupiah(inputModalBaru)})</strong></div>
            <div style="margin-top:2px;">Harga Jual: ${formatRupiah(hargaJualLama)} • Laba per item: <strong>${formatRupiah(marginSekarang)}</strong></div>
        `;
    }
}

async function terapkanSaranHargaJual(productId, hargaJualBaru) {
    const prod = await db.products.get(productId);
    if (!prod) return;

    await db.products.update(productId, { price: hargaJualBaru });

    const select = document.getElementById('kulak-product-id');
    const selectedOpt = select?.options[select.selectedIndex];
    if (selectedOpt) {
        selectedOpt.setAttribute('data-price', String(hargaJualBaru));
    }

    cekIndikatorPerubahanModalKulakan();
    await renderKasirProducts();
    await renderStokList(false);
    alert(`Harga jual "${prod.name}" berhasil diperbarui menjadi ${formatRupiah(hargaJualBaru)}!`);
}

async function simpanKulakan() {
    const productId = Number(document.getElementById('kulak-product-id').value);
    const qty = Number(document.getElementById('kulak-qty').value);
    const buyPrice = Number(document.getElementById('kulak-buy-price').value);
    const supplier = document.getElementById('kulak-supplier').value.trim();

    if (!productId || qty <= 0 || buyPrice <= 0) {
        return alert('Pilih barang, isi jumlah masuk, dan harga beli satuan dengan benar!');
    }

    const produk = await db.products.get(productId);
    if (!produk) return alert('Barang tidak ditemukan!');

    const stokLama = Number(produk.stock || 0);
    const modalLama = Number(produk.costPrice || buyPrice);
    const modalBaru = stokLama > 0
        ? Math.round(((stokLama * modalLama) + (qty * buyPrice)) / (stokLama + qty))
        : buyPrice;

    await db.transaction('rw', db.products, db.purchases, async () => {
        await db.products.update(productId, {
            stock: stokLama + qty,
            costPrice: modalBaru
        });

        await db.purchases.add({
            productId,
            productName: produk.name,
            qty,
            buyPrice,
            supplier: supplier || '-',
            createdAt: Date.now()
        });
    });

    document.getElementById('search-kulak-produk').value = '';
    document.getElementById('kulak-qty').value = '';
    document.getElementById('kulak-buy-price').value = '';
    document.getElementById('kulak-supplier').value = '';
    const indicatorBox = document.getElementById('kulak-price-indicator');
    if (indicatorBox) indicatorBox.style.display = 'none';

    alert(`Stok ${produk.name} bertambah +${qty}!\nHarga modal rata-rata sekarang: ${formatRupiah(modalBaru)}`);
    await refreshAllUI();
}

function kirimWAKulakanByKey(encodedKey) {
    const key = decodeURIComponent(encodedKey);
    const data = riwayatKulakanMap.get(key);
    if (!data) return alert('Data riwayat kulakan tidak ditemukan!');

    const profil = getStoreProfile();
    const waktu = new Date(data.createdAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    let pesan = `*${profil.name.toUpperCase()}*\n`;
    pesan += `*${data.isBatch ? 'NOTA RENCANA KULAKAN' : 'CATATAN STOK MASUK'}*\n`;
    pesan += `----------------------------\n`;
    pesan += `Waktu: ${waktu}\n`;
    pesan += `Supplier: ${data.supplier || '-'}\n`;
    pesan += `----------------------------\n`;

    data.items.forEach((it, idx) => {
        const sub = Number(it.qty || 0) * Number(it.buyPrice || 0);
        pesan += `${idx + 1}. ${it.productName}\n`;
        pesan += `   +${it.qty} pcs x ${formatRupiah(it.buyPrice)} = *${formatRupiah(sub)}*\n`;
    });

    pesan += `----------------------------\n`;
    pesan += `*TOTAL MODAL: ${formatRupiah(data.totalModal)}*`;

    window.open(`https://wa.me/?text=${encodeURIComponent(pesan)}`, '_blank');
}

async function shareGambarKulakanByKey(encodedKey) {
    try {
        const key = decodeURIComponent(encodedKey);
        const data = riwayatKulakanMap.get(key);
        if (!data) return alert('Data riwayat kulakan tidak ditemukan!');
        await shareNotaKulakanSebagaiGambar(data);
    } catch (err) {
        alert('Gagal membagikan gambar nota kulakan: ' + err.message);
    }
}

async function cetakThermalKulakanByKey(encodedKey) {
    try {
        const key = decodeURIComponent(encodedKey);
        const data = riwayatKulakanMap.get(key);
        if (!data) return alert('Data riwayat kulakan tidak ditemukan!');
        await cetakNotaKulakanThermal(data);
    } catch (err) {
        alert('Gagal mencetak nota kulakan: ' + err.message);
    }
}

async function renderRiwayatKulakan() {
    const rawList = await db.purchases.toArray();
    const container = document.getElementById('riwayat-kulak-list');
    if (!container) return;

    riwayatKulakanMap.clear();

    if (rawList.length === 0) {
        container.innerHTML = '<p class="text-muted">Belum ada catatan kulakan.</p>';
        return;
    }

    rawList.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));

    const entries = [];
    const batchMap = new Map();

    for (const item of rawList) {
        if (item.batchId) {
            if (!batchMap.has(item.batchId)) {
                const group = {
                    key: item.batchId,
                    isBatch: true,
                    batchId: item.batchId,
                    supplier: item.supplier || '-',
                    createdAt: toTimestampMs(item.createdAt),
                    totalModal: 0,
                    items: []
                };
                batchMap.set(item.batchId, group);
                entries.push(group);
            }
            const group = batchMap.get(item.batchId);
            const sub = Number(item.qty || 0) * Number(item.buyPrice || 0);
            group.totalModal += sub;
            group.items.push(item);
        } else {
            const singleKey = 'SINGLE-' + (item.id || `${item.productId}_${item.createdAt}`);
            const sub = Number(item.qty || 0) * Number(item.buyPrice || 0);
            entries.push({
                key: singleKey,
                isBatch: false,
                supplier: item.supplier || '-',
                createdAt: toTimestampMs(item.createdAt),
                totalModal: sub,
                items: [item]
            });
        }
    }

    entries.forEach(entry => riwayatKulakanMap.set(entry.key, entry));

    container.innerHTML = entries.slice(0, 20).map(entry => {
        const encodedKey = encodeURIComponent(entry.key);
        const tombolAksiHtml = `
            <div style="display:flex; gap:6px; margin-top:8px;">
                <button type="button" class="btn btn-outline btn-sm" style="flex:1; background:white; border-color:#16a34a; color:#16a34a;" onclick="kirimWAKulakanByKey('${encodedKey}')">Kirim WA</button>
                <button type="button" class="btn btn-outline btn-sm" style="flex:1; background:white; border-color:#0d9488; color:#0d9488;" onclick="shareGambarKulakanByKey('${encodedKey}')">Gambar</button>
                <button type="button" class="btn btn-outline btn-sm" style="flex:1; background:white; border-color:#2563eb; color:#2563eb;" onclick="cetakThermalKulakanByKey('${encodedKey}')">Cetak</button>
            </div>
        `;

        if (entry.isBatch) {
            const waktu = new Date(entry.createdAt).toLocaleString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });

            const rincianItemsHtml = entry.items.map(it => {
                const sub = Number(it.qty || 0) * Number(it.buyPrice || 0);
                return `
                    <div style="display:flex; justify-content:space-between; font-size:12px; padding:3px 0; color:#334155;">
                        <span>• ${it.productName} (+${it.qty} @ ${formatRupiah(it.buyPrice)})</span>
                        <strong>${formatRupiah(sub)}</strong>
                    </div>
                `;
            }).join('');

            return `
                <details style="border:1px solid #bfdbfe; border-radius:8px; padding:8px 10px; margin-bottom:8px; background:#eff6ff;">
                    <summary style="cursor:pointer; display:flex; justify-content:space-between; align-items:center; font-size:13px;">
                        <div>
                            <strong style="color:#1e3a8a;">Nota Rencana Kulakan (${entry.items.length} Item)</strong>
                            <div class="text-muted" style="font-size:11px;">${waktu} • Supplier: ${entry.supplier}</div>
                        </div>
                        <strong style="color:#1d4ed8;">${formatRupiah(entry.totalModal)}</strong>
                    </summary>
                    <div style="margin-top:8px; padding-top:6px; border-top:1px dashed #93c5fd;">
                        ${rincianItemsHtml}
                        ${tombolAksiHtml}
                    </div>
                </details>
            `;
        }

        const item = entry.items[0];
        const tgl = new Date(entry.createdAt).toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit'
        });

        return `
            <div style="padding:8px 0; border-bottom:1px solid #f3f4f6; font-size:13px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <strong>${item.productName} (+${item.qty})</strong><br>
                        <span class="text-muted">${tgl} | Supplier: ${entry.supplier}</span>
                    </div>
                    <div style="text-align:right;">
                        <strong>${formatRupiah(entry.totalModal)}</strong><br>
                        <span class="text-muted">@${formatRupiah(item.buyPrice)}</span>
                    </div>
                </div>
                ${tombolAksiHtml}
            </div>
        `;
    }).join('');
}

// --- FITUR KAS BON / PIUTANG PELANGGAN ---
function formatNomorWA(teksCatatan) {
    if (!teksCatatan) return '';
    const match = teksCatatan.match(/(?:\+?62|0)8[0-9\-\s]{7,13}/);
    if (!match) return '';

    let nomorBersih = match[0].replace(/[^0-9]/g, '');
    if (nomorBersih.startsWith('0')) {
        nomorBersih = '62' + nomorBersih.slice(1);
    }
    return nomorBersih;
}

function kumpulkanRiwayatPembayaranKasbon(allTrx) {
    const batchMap = new Map();

    allTrx.forEach(trx => {
        if (!trx.customerName) return;
        const custName = trx.customerName.trim();
        const custKey = custName.toUpperCase();
        const logs = Array.isArray(trx.paymentHistory) ? trx.paymentHistory : [];

        logs.forEach(log => {
            if (log.isDp) return;
            const paidAt = toTimestampMs(log.paidAt || trx.paidAt || trx.createdAt);
            const batchKey = `${custKey}_${paidAt}`;

            if (!batchMap.has(batchKey)) {
                const savedCust = getSavedCustomers().find(c => c.name.toUpperCase() === custKey);
                batchMap.set(batchKey, {
                    batchKey,
                    customerName: custName,
                    customerNote: trx.customerNote || savedCust?.note || '',
                    paidAt,
                    method: log.method || trx.lastPaidMethod || 'tunai',
                    qrisAccountName: log.qrisAccountName || trx.lastPaidQrisName || '',
                    totalPaid: 0,
                    remainingDebtAfter: log.remainingAfterBatch !== undefined ? Number(log.remainingAfterBatch) : null,
                    isLunasBatch: false,
                    invoicesCovered: []
                });
            }

            const batch = batchMap.get(batchKey);
            if (!batch.customerNote && trx.customerNote) batch.customerNote = trx.customerNote;
            if (!batch.qrisAccountName && log.qrisAccountName) batch.qrisAccountName = log.qrisAccountName;
            if (log.remainingAfterBatch !== undefined) {
                batch.remainingDebtAfter = Number(log.remainingAfterBatch);
            }

            batch.totalPaid += Number(log.amount || 0);
            batch.invoicesCovered.push({
                invoiceNo: trx.invoiceNo,
                createdAt: toTimestampMs(trx.createdAt),
                invoiceTotal: Number(trx.totalAmount || 0),
                discountAmount: Number(trx.discountAmount || 0),
                paidForThisInvoice: Number(log.amount || 0),
                items: trx.items || [],
                itemsSummary: (trx.items || []).map(i => `${i.name} (${i.qty}x)`).join(', ')
            });
        });

        if (trx.paymentMethod === 'kasbon' && trx.paymentStatus === 'lunas' && logs.filter(l => !l.isDp).length === 0) {
            const paidAt = toTimestampMs(trx.paidAt || trx.createdAt);
            const batchKey = `${custKey}_${paidAt}`;
            if (!batchMap.has(batchKey)) {
                const savedCust = getSavedCustomers().find(c => c.name.toUpperCase() === custKey);
                batchMap.set(batchKey, {
                    batchKey,
                    customerName: custName,
                    customerNote: trx.customerNote || savedCust?.note || '',
                    paidAt,
                    method: trx.lastPaidMethod || 'tunai',
                    qrisAccountName: trx.lastPaidQrisName || '',
                    totalPaid: 0,
                    remainingDebtAfter: 0,
                    isLunasBatch: true,
                    invoicesCovered: []
                });
            }
            const batch = batchMap.get(batchKey);
            batch.totalPaid += Number(trx.totalAmount || 0);
            batch.invoicesCovered.push({
                invoiceNo: trx.invoiceNo,
                createdAt: toTimestampMs(trx.createdAt),
                invoiceTotal: Number(trx.totalAmount || 0),
                discountAmount: Number(trx.discountAmount || 0),
                paidForThisInvoice: Number(trx.totalAmount || 0),
                items: trx.items || [],
                itemsSummary: (trx.items || []).map(i => `${i.name} (${i.qty}x)`).join(', ')
            });
        }
    });

    const resultList = Array.from(batchMap.values()).map(b => {
        if (b.remainingDebtAfter === null) {
            const sisaSekarang = allTrx
                .filter(t => t.paymentStatus === 'belum_lunas' && (t.customerName || '').trim().toUpperCase() === b.customerName.toUpperCase())
                .reduce((sum, t) => sum + Number(t.remainingDebt ?? t.totalAmount), 0);
            b.remainingDebtAfter = sisaSekarang;
        }
        b.isLunasBatch = b.remainingDebtAfter === 0;
        return b;
    });

    return resultList.sort((a, b) => b.paidAt - a.paidAt);
}

async function renderKasbonList() {
    const keyword = (document.getElementById('search-kasbon')?.value || '').toLowerCase().trim();
    const allTrx = await db.transactions.toArray();
    const belumLunas = allTrx.filter(trx => trx.paymentStatus === 'belum_lunas');

    belumLunas.forEach(trx => {
        if (trx.customerName) saveCustomerToDirectory(trx.customerName, trx.customerNote);
    });
    renderDropdownPelanggan();

    const totalPiutang = belumLunas.reduce((sum, trx) => sum + Number(trx.remainingDebt ?? trx.totalAmount), 0);
    setTextSafe('total-piutang', formatRupiah(totalPiutang));

    const groupedMap = new Map();
    belumLunas.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)).forEach(trx => {
        const displayName = (trx.customerName || 'Pelanggan').trim();
        const key = displayName.toUpperCase();

        if (!groupedMap.has(key)) {
            groupedMap.set(key, {
                key,
                customerName: displayName,
                customerNote: trx.customerNote || '',
                totalDebt: 0,
                invoices: []
            });
        }

        const group = groupedMap.get(key);
        if (!group.customerNote && trx.customerNote) {
            group.customerNote = trx.customerNote;
        }
        group.totalDebt += Number(trx.remainingDebt ?? trx.totalAmount);
        group.invoices.push(trx);
    });

    const groupedList = Array.from(groupedMap.values());
    setTextSafe('jumlah-nota-bon', `${groupedList.length} Orang (${belumLunas.length} Nota)`);

    const filtered = groupedList.filter(g =>
        g.customerName.toLowerCase().includes(keyword) ||
        g.invoices.some(inv => (inv.invoiceNo || '').toLowerCase().includes(keyword))
    );

    const container = document.getElementById('kasbon-list');
    if (container) {
        if (filtered.length === 0) {
            container.innerHTML = '<p class="text-muted">Tidak ada tagihan kas bon yang belum lunas.</p>';
        } else {
            container.innerHTML = filtered.map(group => {
                const encodedKey = encodeURIComponent(group.key);

                const rincianNotaHtml = group.invoices.map((inv, idx) => {
                    const waktu = new Date(toTimestampMs(inv.createdAt)).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                    const sisaNota = Number(inv.remainingDebt ?? inv.totalAmount);
                    const totalNota = Number(inv.totalAmount || sisaNota);
                    const barisItemHtml = (inv.items || []).map(i => `
                        <div style="display:flex; justify-content:space-between; font-size:12px; color:#475569; margin-top:2px;">
                            <span>• ${i.name} (${i.qty}x)</span>
                            <span>${formatRupiah(i.subtotal)}</span>
                        </div>
                    `).join('');

                    return `
                        <div style="padding:8px; background:#f8fafc; border-radius:6px; border:1px solid #e2e8f0; margin-bottom:6px;">
                            <div style="display:flex; justify-content:space-between; font-size:12px; font-weight:700; color:#1e293b;">
                                <span>Nota #${idx + 1} (${inv.invoiceNo || '-'})</span>
                                <span style="color:#dc2626;">${formatRupiah(sisaNota)}</span>
                            </div>
                            <div class="text-muted" style="font-size:11px; margin-bottom:4px;">${waktu}</div>
                            ${barisItemHtml}
                            <div style="display:flex; justify-content:space-between; font-size:11px; color:#334155; border-top:1px dashed #cbd5e1; margin-top:4px; padding-top:4px; font-weight:600;">
                                <span>Subtotal Nota${sisaNota < totalNota ? ` (Total: ${formatRupiah(totalNota)})` : ''}</span>
                                <span>Sisa: ${formatRupiah(sisaNota)}</span>
                            </div>
                        </div>
                    `;
                }).join('');

                return `
                    <div style="border:1px solid #fecaca; border-radius:8px; padding:12px; margin-bottom:12px; background:#fff;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                            <div>
                                <strong style="font-size:16px; color:#1e293b;">${group.customerName}</strong>
                                <div class="text-muted">${group.invoices.length} Nota Gabungan</div>
                                <div style="display:flex; align-items:center; gap:6px; margin-top:2px; flex-wrap:wrap;">
                                    <span class="text-muted">${group.customerNote ? `Ket: ${group.customerNote}` : 'No. WA belum diatur'}</span>
                                    <button type="button" class="btn btn-outline btn-sm" style="padding:2px 7px; font-size:11px; border-color:#0284c7; color:#0284c7;" onclick="aturKontakPelangganKasbon('${encodedKey}')">
                                        ${group.customerNote ? 'Ubah Kontak' : '+ Kontak HP'}
                                    </button>
                                </div>
                            </div>
                            <div style="text-align:right;">
                                <span class="text-muted">Total Akumulasi</span><br>
                                <strong style="color:#dc2626; font-size:16px;">${formatRupiah(group.totalDebt)}</strong>
                            </div>
                        </div>

                        <div style="margin-bottom:10px;">
                            ${rincianNotaHtml}
                        </div>

                        <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:6px; margin-bottom:6px;">
                         <button class="btn btn-outline btn-sm" style="border-color:#16a34a; color:#16a34a;" onclick="kirimTagihanWAGrouped('${encodedKey}')">Kirim WA</button>
                         <button class="btn btn-outline btn-sm" style="border-color:#0d9488; color:#0d9488;" onclick="shareGambarTagihanGrouped('${encodedKey}')">Gambar</button>
                         <button class="btn btn-outline btn-sm" style="border-color:#2563eb; color:#2563eb;" onclick="cetakThermalTagihanGrouped('${encodedKey}')">Cetak</button>
                     </div>
                     <div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px;">
                         <button class="btn btn-outline btn-sm" onclick="bukaModalBayarKasbon('${encodedKey}', 'cicil')">Cicil Bayar</button>
                         <button class="btn btn-success btn-sm" onclick="bukaModalBayarKasbon('${encodedKey}', 'lunasi')">Lunasi Semua</button>
                     </div>
                    </div>
                `;
            }).join('');
        }
    }

    const daftarBatch = kumpulkanRiwayatPembayaranKasbon(allTrx);
    riwayatBatchKasbonMap.clear();
    daftarBatch.forEach(b => riwayatBatchKasbonMap.set(b.batchKey, b));

    const countLunasEl = document.getElementById('jumlah-bon-lunas');
    if (countLunasEl) countLunasEl.innerText = `${daftarBatch.length}`;

    let lunasContainer = document.getElementById('kasbon-lunas-list')
        || document.getElementById('riwayat-kasbon-list')
        || document.getElementById('kasbon-history-list')
        || document.getElementById('kasbon-paid-list');

    if (!lunasContainer && countLunasEl) {
        const parentWrapper = countLunasEl.closest('details') || countLunasEl.closest('.card');
        if (parentWrapper) {
            if (parentWrapper.tagName === 'DETAILS') parentWrapper.open = true;
            lunasContainer = parentWrapper.querySelector('div[id]');
            if (!lunasContainer) {
                lunasContainer = document.createElement('div');
                lunasContainer.id = 'kasbon-lunas-list';
                lunasContainer.style.marginTop = '10px';
                parentWrapper.appendChild(lunasContainer);
            }
        }
    }

    if (lunasContainer) {
        const detailsParent = lunasContainer.closest('details');
        if (detailsParent && daftarBatch.length > 0) {
            detailsParent.open = true;
        }
        lunasContainer.style.display = 'block';

        const filteredBatch = daftarBatch.filter(b =>
            b.customerName.toLowerCase().includes(keyword) ||
            b.invoicesCovered.some(inv => (inv.invoiceNo || '').toLowerCase().includes(keyword))
        );

        if (filteredBatch.length === 0) {
            lunasContainer.innerHTML = '<p class="text-muted">Belum ada riwayat cicilan atau pelunasan kas bon.</p>';
        } else {
            lunasContainer.innerHTML = filteredBatch.slice(0, 30).map(batch => {
                const encodedBatchKey = encodeURIComponent(batch.batchKey);
                const tglBayar = new Date(toTimestampMs(batch.paidAt)).toLocaleString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                });
                const infoQris = batch.qrisAccountName ? ` (${batch.qrisAccountName})` : '';
                const metodeLabel = `${getLabelMetodeBayar(batch.method)}${infoQris}`;

                const badgeHtml = batch.isLunasBatch
                    ? `<span style="background:#16a34a; color:white; font-size:10px; padding:2px 6px; border-radius:4px; margin-left:4px;">LUNAS</span>`
                    : `<span style="background:#2563eb; color:white; font-size:10px; padding:2px 6px; border-radius:4px; margin-left:4px;">CICILAN</span>`;

                const cardBg = batch.isLunasBatch ? '#f0fdf4' : '#eff6ff';
                const cardBorder = batch.isLunasBatch ? '#bbf7d0' : '#bfdbfe';

                const detailNotaHtml = batch.invoicesCovered.map((inv, idx) => {
                    const tglNota = new Date(toTimestampMs(inv.createdAt)).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
                    const subtotalItems = (inv.items || []).reduce((s, it) => s + Number(it.subtotal || 0), 0);
                    const barisItems = (inv.items && inv.items.length > 0)
                        ? inv.items.map(it => `
                            <div style="display:flex; justify-content:space-between; font-size:11px; color:#475569; padding-left:8px; margin-top:2px;">
                                <span>• ${it.name} (${it.qty}x)</span>
                                <span>${formatRupiah(it.subtotal)}</span>
                            </div>
                        `).join('')
                        : `<div style="font-size:11px; color:#475569; padding-left:8px;">• ${inv.itemsSummary || '-'}</div>`;

                    return `
                        <div style="background:rgba(255,255,255,0.85); border:1px solid #cbd5e1; border-radius:6px; padding:6px 8px; margin-top:6px;">
                            <div style="font-size:11px; font-weight:700; color:#1e293b;">
                                Nota #${idx + 1} (${inv.invoiceNo || '-'}) • ${tglNota}
                            </div>
                            ${barisItems}
                            <div style="display:flex; justify-content:space-between; font-size:11px; color:#334155; border-top:1px dashed #cbd5e1; margin-top:4px; padding-top:3px;">
                                <span>Subtotal Nota:</span>
                                <strong>${formatRupiah(inv.invoiceTotal || subtotalItems)}</strong>
                            </div>
                            <div style="display:flex; justify-content:space-between; font-size:11px; color:#15803d;">
                                <span>Dibayar Nota Ini:</span>
                                <strong>${formatRupiah(inv.paidForThisInvoice)}</strong>
                            </div>
                        </div>
                    `;
                }).join('');

                return `
                    <div style="padding:10px; border:1px solid ${cardBorder}; background:${cardBg}; border-radius:8px; margin-bottom:8px;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                            <div>
                                <strong style="color:#0f172a;">${batch.customerName}</strong>
                                ${badgeHtml}
                                <div class="text-muted">${tglBayar} • ${metodeLabel}</div>
                                <div class="text-muted">${batch.invoicesCovered.length} Nota digabung ${!batch.isLunasBatch ? `• Sisa: ${formatRupiah(batch.remainingDebtAfter)}` : ''}</div>
                            </div>
                            <strong style="color:${batch.isLunasBatch ? '#15803d' : '#1d4ed8'}; font-size:15px;">${formatRupiah(batch.totalPaid)}</strong>
                        </div>
                        <details style="margin:6px 0 8px 0;">
                            <summary style="cursor:pointer; font-size:11px; color:#334155; font-weight:600;">Rincian ${batch.invoicesCovered.length} Nota &amp; Item Dibayar</summary>
                            <div style="margin-top:4px;">${detailNotaHtml}</div>
                        </details>
                        <div style="display:flex; gap:6px;">
                         <button class="btn btn-outline btn-sm" style="flex:1; background:white; border-color:#16a34a; color:#16a34a;" onclick="kirimBuktiKasbonWAByKey('${encodedBatchKey}')">Kirim WA</button>
                         <button class="btn btn-outline btn-sm" style="flex:1; background:white; border-color:#0d9488; color:#0d9488;" onclick="shareBuktiKasbonGambarByKey('${encodedBatchKey}')">Gambar</button>
                         <button class="btn btn-outline btn-sm" style="flex:1; background:white; border-color:#2563eb; color:#2563eb;" onclick="cetakThermalBuktiKasbonByKey('${encodedBatchKey}')">Cetak</button>
						</div>
                    </div>
                `;
            }).join('');
        }
    }
}

async function getTagihanByCustomerKey(encodedKey) {
    const key = decodeURIComponent(encodedKey).toUpperCase();
    const allTrx = await db.transactions.toArray();
    const invoices = allTrx
        .filter(trx => trx.paymentStatus === 'belum_lunas' && (trx.customerName || '').trim().toUpperCase() === key)
        .sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt));

    const customerName = invoices[0]?.customerName || key;
    const saved = getSavedCustomers().find(c => c.name.toUpperCase() === key);
    const customerNote = invoices.find(inv => inv.customerNote)?.customerNote || saved?.note || '';
    const totalDebt = invoices.reduce((sum, inv) => sum + Number(inv.remainingDebt ?? inv.totalAmount), 0);

    return { customerName, customerNote, invoices, totalDebt };
}

async function kirimTagihanWAGrouped(encodedKey) {
    const { customerName, customerNote, invoices, totalDebt } = await getTagihanByCustomerKey(encodedKey);
    if (invoices.length === 0) return alert('Tagihan tidak ditemukan!');

    const profil = getStoreProfile();
    const namaToko = profil.name.toUpperCase();

    let pesan = `Halo *${customerName}*,\n`;
    pesan += `Berikut rincian gabungan catatan Kas Bon dari *${namaToko}*:\n\n`;

    invoices.forEach((inv, idx) => {
        const waktu = new Date(toTimestampMs(inv.createdAt)).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        const sisaNota = Number(inv.remainingDebt ?? inv.totalAmount);
        const totalNota = Number(inv.totalAmount || sisaNota);
        const daftarItem = (inv.items || [])
            .map(it => `  • ${it.name} (${it.qty}x) = ${formatRupiah(it.subtotal)}`)
            .join('\n');

        pesan += `*Nota #${idx + 1}* (${inv.invoiceNo || '-'})\n`;
        pesan += `  Tgl: ${waktu}\n`;
        pesan += `${daftarItem}\n`;
        if (sisaNota < totalNota) {
            pesan += `  Subtotal Nota: ${formatRupiah(totalNota)}\n`;
            pesan += `  Sisa Tagihan Nota: *${formatRupiah(sisaNota)}*\n\n`;
        } else {
            pesan += `  Subtotal Nota: *${formatRupiah(sisaNota)}*\n\n`;
        }
    });

    pesan += `----------------------------\n`;
    pesan += `*TOTAL TAGIHAN: ${formatRupiah(totalDebt)}*\n\n`;
    pesan += `Terima kasih.`;

    let nomorWA = formatNomorWA(customerNote);
    if (!nomorWA) {
        const inputManual = prompt(
            `Nomor WhatsApp belum tercatat untuk ${customerName}.\nMasukkan nomor WA (contoh: 08123456789) atau kosongkan untuk pilih kontak di WA:`
        );
        if (inputManual === null) return;
        nomorWA = formatNomorWA(inputManual);
        if (nomorWA) saveCustomerToDirectory(customerName, inputManual);
    }

    const encodedPesan = encodeURIComponent(pesan);
    const urlWA = nomorWA
        ? `https://wa.me/${nomorWA}?text=${encodedPesan}`
        : `https://wa.me/?text=${encodedPesan}`;

    window.open(urlWA, '_blank');
}

async function shareGambarTagihanGrouped(encodedKey) {
    try {
        const dataTagihan = await getTagihanByCustomerKey(encodedKey);
        if (!dataTagihan || dataTagihan.invoices.length === 0) {
            return alert('Tagihan tidak ditemukan!');
        }
        await shareTagihanKasbonSebagaiGambar(dataTagihan);
    } catch (err) {
        alert('Gagal membagikan gambar tagihan: ' + err.message);
    }
}

// --- BUKTI PEMBAYARAN / PELUNASAN GABUNGAN KAS BON ---
function kirimBuktiBayarKasbonWA(dataBukti) {
    if (!dataBukti) return;

    const profil = getStoreProfile();
    const waktuBayar = new Date(toTimestampMs(dataBukti.paidAt)).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    const infoQris = dataBukti.qrisAccountName ? ` (${dataBukti.qrisAccountName})` : '';
    const metodeLabel = `${getLabelMetodeBayar(dataBukti.method)}${infoQris}`;

    let pesan = `*${profil.name.toUpperCase()}*\n`;
    if (profil.address) pesan += `${profil.address}\n`;
    pesan += `----------------------------\n`;
    pesan += `*BUKTI PEMBAYARAN KAS BON*\n`;
    pesan += `Pelanggan: *${dataBukti.customerName}*\n`;
    pesan += `Waktu Bayar: ${waktuBayar}\n`;
    pesan += `Metode: ${metodeLabel}\n`;
    pesan += `----------------------------\n`;

    const daftar = dataBukti.invoicesCovered || [];
    daftar.forEach((inv, idx) => {
        const tglNota = new Date(toTimestampMs(inv.createdAt)).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        pesan += `*Nota #${idx + 1}* (${inv.invoiceNo || '-'})\n`;
        pesan += `  Tgl Nota: ${tglNota}\n`;

        if (Array.isArray(inv.items) && inv.items.length > 0) {
            inv.items.forEach(it => {
                pesan += `  • ${it.name} (${it.qty}x) = ${formatRupiah(it.subtotal)}\n`;
            });
        } else if (inv.itemsSummary) {
            pesan += `  • ${inv.itemsSummary}\n`;
        }

        const subtotalNota = Number(inv.invoiceTotal || (inv.items || []).reduce((s, it) => s + Number(it.subtotal || 0), 0));
        if (subtotalNota > 0) {
            pesan += `  Subtotal Nota: ${formatRupiah(subtotalNota)}\n`;
        }
        pesan += `  Dibayar Nota Ini: *${formatRupiah(inv.paidForThisInvoice)}*\n\n`;
    });

    pesan += `----------------------------\n`;
    pesan += `*TOTAL DIBAYAR: ${formatRupiah(dataBukti.totalPaid)}*\n`;
    if (dataBukti.isLunasBatch || dataBukti.remainingDebtAfter === 0) {
        pesan += `Status: *LUNAS (Sisa Rp 0)*\n`;
    } else {
        pesan += `*Sisa Hutang: ${formatRupiah(dataBukti.remainingDebtAfter)}*\n`;
    }
    pesan += `----------------------------\n`;
    pesan += `Terima kasih!`;

    let nomorWA = formatNomorWA(dataBukti.customerNote || '');
    if (!nomorWA) {
        const inputManual = prompt(
            `Nomor WhatsApp belum tercatat untuk ${dataBukti.customerName}.\nMasukkan nomor WA (contoh: 08123456789) atau kosongkan untuk pilih kontak di WA:`
        );
        if (inputManual === null) return;
        nomorWA = formatNomorWA(inputManual);
        if (nomorWA) saveCustomerToDirectory(dataBukti.customerName, inputManual);
    }

    const encodedPesan = encodeURIComponent(pesan);
    const urlWA = nomorWA
        ? `https://wa.me/${nomorWA}?text=${encodedPesan}`
        : `https://wa.me/?text=${encodedPesan}`;

    window.open(urlWA, '_blank');
}

async function shareBuktiBayarKasbonGambar(dataBukti) {
    if (!dataBukti) return;

    const profil = getStoreProfile();
    const waktuBayar = new Date(toTimestampMs(dataBukti.paidAt)).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    const infoQris = dataBukti.qrisAccountName ? ` (${dataBukti.qrisAccountName})` : '';
    const metodeLabel = `${getLabelMetodeBayar(dataBukti.method)}${infoQris}`;
    const isLunas = dataBukti.isLunasBatch || dataBukti.remainingDebtAfter === 0;

    const daftarNota = dataBukti.invoicesCovered || [];

    let totalBarisRincian = 0;
    daftarNota.forEach(inv => {
        const itemCount = Array.isArray(inv.items) && inv.items.length > 0
            ? inv.items.length
            : (inv.itemsSummary ? 1 : 0);
        totalBarisRincian += (4 + itemCount);
    });

    const cardWidth = 460;
    const cardHeight = Math.max(450, 365 + (totalBarisRincian * 20));
    const canvas = document.createElement('canvas');
    canvas.width = cardWidth;
    canvas.height = cardHeight;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cardWidth, cardHeight);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, cardWidth, 86);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(profil.name.toUpperCase(), cardWidth / 2, 36);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px sans-serif';
    ctx.fillText('BUKTI PEMBAYARAN KAS BON', cardWidth / 2, 62);

    let y = 114;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '13px sans-serif';
    ctx.fillText('Pelanggan', 24, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(dataBukti.customerName, cardWidth - 24, y);

    y += 23;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '13px sans-serif';
    ctx.fillText('Waktu Bayar', 24, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.fillText(waktuBayar, cardWidth - 24, y);

    y += 23;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.fillText('Metode', 24, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.fillText(metodeLabel, cardWidth - 24, y);

    y += 16;
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(cardWidth - 24, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 22;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`RINCIAN NOTA & BARANG (${daftarNota.length} NOTA)`, 24, y);
    y += 20;

    daftarNota.forEach((inv, idx) => {
        const waktuNota = new Date(toTimestampMs(inv.createdAt)).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        ctx.textAlign = 'left';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`Nota #${idx + 1} • ${inv.invoiceNo || '-'}`, 24, y);
        y += 17;

        ctx.fillStyle = '#64748b';
        ctx.font = '11px sans-serif';
        ctx.fillText(`Tanggal Nota: ${waktuNota}`, 24, y);
        y += 18;

        if (Array.isArray(inv.items) && inv.items.length > 0) {
            inv.items.forEach(it => {
                ctx.font = '12px monospace';
                ctx.fillStyle = '#334155';
                ctx.textAlign = 'left';
                const labelBarang = `• ${it.name} (${it.qty}x)`;
                const potongNama = labelBarang.length > 34 ? labelBarang.substring(0, 33) + '…' : labelBarang;
                ctx.fillText(potongNama, 30, y);

                ctx.textAlign = 'right';
                ctx.fillText(formatRupiah(it.subtotal), cardWidth - 24, y);
                y += 18;
            });
        } else if (inv.itemsSummary) {
            ctx.font = '12px monospace';
            ctx.fillStyle = '#334155';
            ctx.textAlign = 'left';
            const potongRingkasan = inv.itemsSummary.length > 42 ? inv.itemsSummary.substring(0, 41) + '…' : inv.itemsSummary;
            ctx.fillText(`• ${potongRingkasan}`, 30, y);
            y += 18;
        }

        const subtotalNota = Number(inv.invoiceTotal || (inv.items || []).reduce((s, it) => s + Number(it.subtotal || 0), 0));
        if (subtotalNota > 0) {
            ctx.font = '12px monospace';
            ctx.fillStyle = '#475569';
            ctx.textAlign = 'left';
            ctx.fillText('  Subtotal Nota:', 30, y);
            ctx.textAlign = 'right';
            ctx.fillText(formatRupiah(subtotalNota), cardWidth - 24, y);
            y += 18;
        }

        ctx.font = 'bold 12px monospace';
        ctx.fillStyle = '#15803d';
        ctx.textAlign = 'left';
        ctx.fillText('  Dibayar Nota Ini:', 30, y);
        ctx.textAlign = 'right';
        ctx.fillText(formatRupiah(inv.paidForThisInvoice), cardWidth - 24, y);
        y += 24;
    });

    y += 4;
    ctx.fillStyle = isLunas ? '#f0fdf4' : '#eff6ff';
    ctx.fillRect(24, y, cardWidth - 48, 84);

    y += 28;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('TOTAL DIBAYAR', 38, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = isLunas ? '#15803d' : '#1d4ed8';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(formatRupiah(dataBukti.totalPaid), cardWidth - 38, y);

    y += 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = '13px sans-serif';
    ctx.fillText(isLunas ? 'Status Tagihan' : 'Sisa Hutang', 38, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = isLunas ? '#16a34a' : '#dc2626';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(isLunas ? 'LUNAS (Rp 0)' : formatRupiah(dataBukti.remainingDebtAfter), cardWidth - 38, y);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px sans-serif';
    ctx.fillText('Terima kasih atas pembayarannya!', cardWidth / 2, cardHeight - 16);

    const namaFileAman = dataBukti.customerName.replace(/[^a-zA-Z0-9]/g, '_');
    await kirimAtauUnduhCanvasPNG(
        canvas,
        `Bukti_KasBon_${namaFileAman}_${dataBukti.paidAt}.png`,
        `Bukti Bayar ${dataBukti.customerName}`,
        `Bukti pembayaran Kas Bon ${dataBukti.customerName} sebesar ${formatRupiah(dataBukti.totalPaid)}`
    );
}

function kirimBuktiKasbonWAByKey(encodedBatchKey) {
    const key = decodeURIComponent(encodedBatchKey);
    const dataBukti = riwayatBatchKasbonMap.get(key);
    if (!dataBukti) return alert('Data bukti pembayaran tidak ditemukan!');
    kirimBuktiBayarKasbonWA(dataBukti);
}

async function shareBuktiKasbonGambarByKey(encodedBatchKey) {
    try {
        const key = decodeURIComponent(encodedBatchKey);
        const dataBukti = riwayatBatchKasbonMap.get(key);
        if (!dataBukti) return alert('Data bukti pembayaran tidak ditemukan!');
        await shareBuktiBayarKasbonGambar(dataBukti);
    } catch (err) {
        alert('Gagal membagikan gambar bukti pembayaran: ' + err.message);
    }
}

function tutupModalBuktiKasbon() {
    document.getElementById('modal-bukti-kasbon').style.display = 'none';
}

function aksiKirimBuktiKasbonWATerakhir() {
    if (!buktiBayarKasbonTerakhir) return;
    kirimBuktiBayarKasbonWA(buktiBayarKasbonTerakhir);
}

async function aksiShareBuktiKasbonGambarTerakhir() {
    if (!buktiBayarKasbonTerakhir) return;
    try {
        await shareBuktiBayarKasbonGambar(buktiBayarKasbonTerakhir);
    } catch (err) {
        alert('Gagal membagikan gambar bukti pembayaran: ' + err.message);
    }
}

// --- MODAL PEMBAYARAN CICIL / LUNASI KAS BON ---
async function bukaModalBayarKasbon(encodedKey, mode) {
    const dataTagihan = await getTagihanByCustomerKey(encodedKey);
    if (!dataTagihan || dataTagihan.invoices.length === 0) {
        return alert('Tagihan tidak ditemukan!');
    }

    stateBayarKasbonAktif = { encodedKey, mode, ...dataTagihan };

    setTextSafe('modal-kasbon-title', mode === 'lunasi'
        ? `Lunasi Semua: ${dataTagihan.customerName}`
        : `Cicil Bayar: ${dataTagihan.customerName}`);
    setTextSafe('modal-kasbon-subtitle',
        `Total Akumulasi Hutang (${dataTagihan.invoices.length} Nota): ${formatRupiah(dataTagihan.totalDebt)}`);

    const amountInput = document.getElementById('kasbon-pay-amount');
    amountInput.value = mode === 'lunasi' ? dataTagihan.totalDebt : '';
    amountInput.readOnly = (mode === 'lunasi');

    document.getElementById('kasbon-pay-method').value = 'tunai';
    renderQrisAccountUI();
    renderBankAccountUI();
    updateTampilanBayarKasbon();

    document.getElementById('modal-bayar-kasbon').style.display = 'flex';
    if (mode === 'cicil') amountInput.focus();
}

function tutupModalBayarKasbon() {
    document.getElementById('modal-bayar-kasbon').style.display = 'none';
    stateBayarKasbonAktif = null;
}

function updateTampilanBayarKasbon() {
    const method = document.getElementById('kasbon-pay-method').value;
    const nominal = Number(document.getElementById('kasbon-pay-amount').value || 0);
    const qrisBox = document.getElementById('kasbon-qris-box');
    const transferBox = document.getElementById('kasbon-transfer-box');

    if (qrisBox) qrisBox.style.display = method === 'qris' ? 'block' : 'none';
    if (transferBox) transferBox.style.display = method === 'transfer' ? 'block' : 'none';

    if (method === 'qris') {
        const selectedId = document.getElementById('select-kasbon-qris')?.value;
        const qrContainer = document.getElementById('kasbon-qr-canvas');
        const akun = gambarQrKeElemen(qrContainer, nominal, selectedId);
        setTextSafe('kasbon-qris-nominal', akun
            ? `${akun.label} • ${formatRupiah(nominal)}`
            : formatRupiah(nominal));
    }
}

async function prosesSimpanBayarKasbon() {
    if (!stateBayarKasbonAktif) return;

    const { customerName, customerNote, invoices, totalDebt } = stateBayarKasbonAktif;
    const nominalInput = Number(document.getElementById('kasbon-pay-amount').value || 0);
    const method = document.getElementById('kasbon-pay-method').value;

    if (nominalInput <= 0) {
        return alert('Masukkan nominal pembayaran yang valid!');
    }

    let qrisAccountName = '';
    if (method === 'qris') {
        const selectedId = document.getElementById('select-kasbon-qris')?.value;
        const akun = getAkunQrisById(selectedId);
        qrisAccountName = akun ? akun.label : '';
    }

    const totalBayarEfektif = Math.min(nominalInput, totalDebt);
    const sisaAkhir = Math.max(0, totalDebt - totalBayarEfektif);
    let sisaUangBayar = totalBayarEfektif;
    const waktuBayar = Date.now();
    const invoicesCovered = [];

    await db.transaction('rw', db.transactions, async () => {
        for (const inv of invoices) {
            if (sisaUangBayar <= 0) break;

            const hutangNota = Number(inv.remainingDebt ?? inv.totalAmount);
            const terbayarUntukNotaIni = Math.min(hutangNota, sisaUangBayar);
            const sisaNotaBaru = hutangNota - terbayarUntukNotaIni;
            const statusBaru = sisaNotaBaru === 0 ? 'lunas' : 'belum_lunas';

            const historyLama = Array.isArray(inv.paymentHistory)
                ? [...inv.paymentHistory]
                : (Number(inv.cashPaid || 0) > 0
                    ? [{ amount: Number(inv.cashPaid), method: 'tunai', paidAt: toTimestampMs(inv.createdAt), isDp: true }]
                    : []);

            historyLama.push({
                amount: terbayarUntukNotaIni,
                method: method,
                qrisAccountName: qrisAccountName,
                paidAt: waktuBayar,
                remainingAfterBatch: sisaAkhir
            });

            invoicesCovered.push({
                invoiceNo: inv.invoiceNo,
                createdAt: toTimestampMs(inv.createdAt),
                invoiceTotal: Number(inv.totalAmount || 0),
                discountAmount: Number(inv.discountAmount || 0),
                paidForThisInvoice: terbayarUntukNotaIni,
                items: inv.items || [],
                itemsSummary: (inv.items || []).map(i => `${i.name} (${i.qty}x)`).join(', ')
            });

            await db.transactions.update(inv.id, {
                cashPaid: Number(inv.cashPaid || 0) + terbayarUntukNotaIni,
                remainingDebt: sisaNotaBaru,
                paymentStatus: statusBaru,
                paymentHistory: historyLama,
                lastPaidMethod: method,
                lastPaidQrisName: qrisAccountName,
                paidAt: statusBaru === 'lunas' ? waktuBayar : inv.paidAt
            });

            sisaUangBayar -= terbayarUntukNotaIni;
        }
    });

    tutupModalBayarKasbon();

    const infoQris = qrisAccountName ? ` (${qrisAccountName})` : '';
    const labelMetode = `${getLabelMetodeBayar(method)}${infoQris}`;

    buktiBayarKasbonTerakhir = {
        customerName,
        customerNote,
        paidAt: waktuBayar,
        method,
        qrisAccountName,
        totalPaid: totalBayarEfektif,
        remainingDebtAfter: sisaAkhir,
        isLunasBatch: sisaAkhir === 0,
        invoicesCovered
    };

    setTextSafe('modal-bukti-kasbon-title', sisaAkhir === 0 ? 'Tagihan Kas Bon Lunas!' : 'Cicilan Kas Bon Tercatat!');
    const infoEl = document.getElementById('modal-bukti-kasbon-info');
    if (infoEl) {
        infoEl.innerHTML = `
            <strong>${customerName}</strong> • ${invoicesCovered.length} Nota<br>
            Dibayar: <strong>${formatRupiah(totalBayarEfektif)}</strong> (${labelMetode})<br>
            ${sisaAkhir === 0 ? '<span style="color:#16a34a; font-weight:700;">Status: LUNAS (Sisa Rp 0)</span>' : `<span style="color:#dc2626; font-weight:700;">Sisa Hutang: ${formatRupiah(sisaAkhir)}</span>`}
        `;
    }
    document.getElementById('modal-bukti-kasbon').style.display = 'flex';

    await refreshAllUI();
}

// --- FITUR RIWAYAT TRANSAKSI, PENGELUARAN & LABA BERSIH ---
function ubahModePeriode(autoRender = true) {
    const mode = document.getElementById('filter-periode')?.value || 'harian';
    const boxTgl = document.getElementById('box-filter-tanggal');
    const infoMingguan = document.getElementById('info-rentang-mingguan');
    const boxBulan = document.getElementById('box-filter-bulan');
    const boxCustom = document.getElementById('box-filter-custom');

    if (boxTgl) boxTgl.style.display = (mode === 'harian' || mode === 'mingguan') ? 'block' : 'none';
    if (infoMingguan) infoMingguan.style.display = (mode === 'mingguan') ? 'block' : 'none';
    if (boxBulan) boxBulan.style.display = (mode === 'bulanan') ? 'block' : 'none';
    if (boxCustom) boxCustom.style.display = (mode === 'custom') ? 'flex' : 'none';

    if (autoRender) renderRiwayatTransaksi();
}

function getRentangPeriodeAktif() {
    const mode = document.getElementById('filter-periode')?.value || 'harian';

    if (mode === 'semua') {
        return {
            startMs: 0,
            endMs: Number.MAX_SAFE_INTEGER,
            labelFile: 'Semua_Waktu'
        };
    }

    if (mode === 'mingguan') {
        const refDateStr = document.getElementById('filter-tanggal')?.value || new Date().toLocaleDateString('en-CA');
        const refDate = new Date(`${refDateStr}T00:00:00`);
        const dayOfWeek = refDate.getDay();
        const diffToMonday = dayOfWeek === 0 ? -6 : (1 - dayOfWeek);

        const senin = new Date(refDate);
        senin.setDate(refDate.getDate() + diffToMonday);
        senin.setHours(0, 0, 0, 0);

        const minggu = new Date(senin);
        minggu.setDate(senin.getDate() + 6);
        minggu.setHours(23, 59, 59, 999);

        const fmt = (d) => d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
        setTextSafe('info-rentang-mingguan', `Rentang Minggu: ${fmt(senin)} - ${fmt(minggu)}`);

        return {
            startMs: senin.getTime(),
            endMs: minggu.getTime(),
            labelFile: `Mingguan_${senin.toLocaleDateString('en-CA')}_sd_${minggu.toLocaleDateString('en-CA')}`
        };
    }

    if (mode === 'bulanan') {
        const bulanStr = document.getElementById('filter-bulan')?.value || new Date().toLocaleDateString('en-CA').slice(0, 7);
        const [tahun, bulan] = bulanStr.split('-').map(Number);
        const awalBulan = new Date(tahun, bulan - 1, 1, 0, 0, 0, 0);
        const akhirBulan = new Date(tahun, bulan, 0, 23, 59, 59, 999);

        return {
            startMs: awalBulan.getTime(),
            endMs: akhirBulan.getTime(),
            labelFile: `Bulanan_${bulanStr}`
        };
    }

    if (mode === 'custom') {
        const tglMulai = document.getElementById('filter-tgl-mulai')?.value || new Date().toLocaleDateString('en-CA');
        const tglAkhir = document.getElementById('filter-tgl-akhir')?.value || tglMulai;
        const start = new Date(`${tglMulai}T00:00:00`).getTime();
        const end = new Date(`${tglAkhir}T23:59:59.999`).getTime();

        return {
            startMs: Math.min(start, end),
            endMs: Math.max(start, end),
            labelFile: `Custom_${tglMulai}_sd_${tglAkhir}`
        };
    }

    const tglStr = document.getElementById('filter-tanggal')?.value || new Date().toLocaleDateString('en-CA');
    return {
        startMs: new Date(`${tglStr}T00:00:00`).getTime(),
        endMs: new Date(`${tglStr}T23:59:59.999`).getTime(),
        labelFile: `Harian_${tglStr}`
    };
}

async function renderRiwayatTransaksi() {
    const { startMs, endMs } = getRentangPeriodeAktif();
    const mode = document.getElementById('filter-periode')?.value || 'harian';
    const keywordNota = (document.getElementById('search-riwayat-nota')?.value || '').toLowerCase().trim();

    const rawTransactions = await db.transactions.toArray();
    const allTransactions = rawTransactions.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));

    const rawExpenses = await db.expenses.toArray();
    const allExpenses = rawExpenses.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));

    const filteredTrx = allTransactions.filter(trx => {
        const ts = toTimestampMs(trx.createdAt);
        return ts >= startMs && ts <= endMs;
    });
    const filteredExp = allExpenses.filter(exp => {
        const ts = toTimestampMs(exp.createdAt);
        return ts >= startMs && ts <= endMs;
    });

    const totalOmzet = filteredTrx.reduce((sum, trx) => sum + Number(trx.totalAmount || 0), 0);
    const totalLabaKotor = filteredTrx.reduce((sum, trx) => {
        const profitNota = trx.totalProfit ?? (trx.items || []).reduce((s, it) => s + (it.profit || 0), 0);
        return sum + Number(profitNota);
    }, 0);
    const totalPengeluaran = filteredExp.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
    const labaBersih = totalLabaKotor - totalPengeluaran;

    let totalTunaiLaci = 0;
    let totalNonTunai = 0;

    allTransactions.forEach(trx => {
        const m = trx.paymentMethod || 'tunai';
        const trxTs = toTimestampMs(trx.createdAt);

        if (m === 'kasbon') {
            const logs = Array.isArray(trx.paymentHistory)
                ? trx.paymentHistory
                : (Number(trx.cashPaid || 0) > 0
                    ? [{ amount: Number(trx.cashPaid), method: 'tunai', paidAt: toTimestampMs(trx.paidAt || trx.createdAt) }]
                    : []);

            logs.forEach(log => {
                const logTs = toTimestampMs(log.paidAt || trxTs);
                if (logTs >= startMs && logTs <= endMs) {
                    if (log.method === 'qris' || log.method === 'transfer') {
                        totalNonTunai += Number(log.amount || 0);
                    } else {
                        totalTunaiLaci += Number(log.amount || 0);
                    }
                }
            });
            return;
        }

        if (trxTs < startMs || trxTs > endMs) return;

        if (m === 'qris' || m === 'transfer') {
            totalNonTunai += Number(trx.totalAmount || 0);
        } else if (m === 'campur') {
            totalNonTunai += Number(trx.nonCashAmount || 0);
            totalTunaiLaci += Number(trx.cashAmount || 0);
        } else {
            totalTunaiLaci += Number(trx.totalAmount || 0);
        }
    });

    setTextSafe('omzet-harian', formatRupiah(totalOmzet));
    setTextSafe('jumlah-nota-harian', `${filteredTrx.length}`);
    setTextSafe('laba-kotor-harian', formatRupiah(totalLabaKotor));
    setTextSafe('pengeluaran-harian', formatRupiah(totalPengeluaran));
    setTextSafe('total-tunai-laci', formatRupiah(totalTunaiLaci));
    setTextSafe('total-nontunai-rek', formatRupiah(totalNonTunai));

    const labaBersihEl = document.getElementById('laba-bersih-harian');
    if (labaBersihEl) {
        labaBersihEl.innerText = (labaBersih < 0 ? '-' : '') + formatRupiah(Math.abs(labaBersih));
        labaBersihEl.style.color = labaBersih >= 0 ? '#15803d' : '#dc2626';
    }

    renderDaftarPengeluaran(filteredExp);

    const sumberPencarian = keywordNota ? allTransactions : filteredTrx;
    const daftarNotaTampil = keywordNota
        ? sumberPencarian.filter(trx => {
            const cocokInv = (trx.invoiceNo || '').toLowerCase().includes(keywordNota);
            const cocokCust = (trx.customerName || '').toLowerCase().includes(keywordNota);
            const cocokMetode = getLabelMetodeBayar(trx.paymentMethod || 'tunai').toLowerCase().includes(keywordNota);
            const cocokItem = (trx.items || []).some(it => (it.name || '').toLowerCase().includes(keywordNota));
            return cocokInv || cocokCust || cocokMetode || cocokItem;
        })
        : filteredTrx;

    const container = document.getElementById('riwayat-list');
    if (!container) return;

    if (daftarNotaTampil.length === 0) {
        container.innerHTML = keywordNota
            ? '<p class="text-muted">Tidak ditemukan nota yang sesuai dengan kata kunci pencarian.</p>'
            : '<p class="text-muted">Belum ada transaksi pada periode ini.</p>';
        return;
    }

    const infoCariHtml = keywordNota
        ? `<div class="text-muted" style="margin-bottom:8px; font-weight:600; color:#2563eb;">Menampilkan ${daftarNotaTampil.length} hasil pencarian dari seluruh riwayat transaksi:</div>`
        : '';

    container.innerHTML = infoCariHtml + daftarNotaTampil.map(trx => {
        const ts = toTimestampMs(trx.createdAt);
        const waktuLabel = (mode === 'harian' && !keywordNota)
            ? new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
            : new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

        const hasItems = trx.items && trx.items.length > 0;
        const m = trx.paymentMethod || 'tunai';
        const labelQris = trx.qrisAccountName ? ` • ${trx.qrisAccountName}` : '';

        let badgeMetode = '';
        if (trx.paymentStatus === 'belum_lunas') {
            badgeMetode = `<span style="background:#fee2e2; color:#dc2626; font-size:11px; padding:2px 6px; border-radius:4px; margin-left:4px;">Bon: ${trx.customerName}</span>`;
        } else if (m === 'kasbon' && trx.paymentStatus === 'lunas') {
            const qrisPelunasan = trx.lastPaidQrisName ? ` (${trx.lastPaidQrisName})` : '';
            badgeMetode = `<span style="background:#dcfce7; color:#15803d; font-size:11px; padding:2px 6px; border-radius:4px; margin-left:4px;">Bon Lunas${qrisPelunasan}</span>`;
        } else if (m === 'qris') {
            badgeMetode = `<span style="background:#dbeafe; color:#1d4ed8; font-size:11px; padding:2px 6px; border-radius:4px; margin-left:4px;">QRIS${labelQris}</span>`;
        } else if (m === 'transfer') {
            badgeMetode = `<span style="background:#e0e7ff; color:#4338ca; font-size:11px; padding:2px 6px; border-radius:4px; margin-left:4px;">Transfer</span>`;
        } else if (m === 'campur') {
            badgeMetode = `<span style="background:#fef3c7; color:#b45309; font-size:11px; padding:2px 6px; border-radius:4px; margin-left:4px;">Campur${labelQris}</span>`;
        }

        const rincianHtml = hasItems
            ? trx.items.map(it => `
                <div style="display:flex; justify-content:space-between; font-size:13px; padding:3px 0; color:#374151;">
                    <span>${it.name} (${it.qty}x @ ${formatRupiah(it.price)})</span>
                    <span>${formatRupiah(it.subtotal)}</span>
                </div>
            `).join('')
            : '<div class="text-muted">Detail item tidak tersedia.</div>';

        const infoBayarKiri = m === 'campur'
            ? `Non-Tunai${labelQris}: ${formatRupiah(trx.nonCashAmount || 0)} | Tunai: ${formatRupiah(trx.cashAmount || 0)}`
            : `${getLabelMetodeBayar(m)}${labelQris}: ${formatRupiah(trx.cashPaid ?? trx.totalAmount)}`;

        const tombolAksiHtml = hasItems
            ? `<div style="display:flex; gap:6px; margin-top:10px;">
                    <button class="btn btn-outline btn-sm" style="flex:1; border-color:#16a34a; color:#16a34a;" onclick="kirimWATeksNota(${trx.id})">Kirim WA</button>
                    <button class="btn btn-outline btn-sm" style="flex:1; border-color:#0d9488; color:#0d9488;" onclick="shareUlangGambarNota(${trx.id})">Gambar</button>
                    <button class="btn btn-outline btn-sm" style="flex:1; border-color:#2563eb; color:#2563eb;" onclick="cetakUlangNota(${trx.id})">Cetak</button>
               </div>`
            : '';

        return `
            <details ${keywordNota ? 'open' : ''} style="border:1px solid #e5e7eb; border-radius:8px; padding:10px; margin-bottom:10px; background:#fafafa;">
                <summary style="cursor:pointer; display:flex; justify-content:space-between; align-items:center; font-weight:600;">
                    <div>
                        <span style="color:#1e293b;">${trx.invoiceNo || 'Nota'}</span>
                        <span class="text-muted" style="font-weight:normal; margin-left:6px;">${waktuLabel}</span>
                        ${badgeMetode}
                    </div>
                    <span style="color:#16a34a;">${formatRupiah(trx.totalAmount)}</span>
                </summary>
                <div style="margin-top:10px; padding-top:8px; border-top:1px dashed #d1d5db;">
                    ${rincianHtml}
                    <div style="margin-top:8px; padding-top:6px; border-top:1px solid #e5e7eb; font-size:12px; color:#6b7280; display:flex; justify-content:space-between;">
                        <span>${infoBayarKiri}</span>
                        <span>${trx.paymentStatus === 'belum_lunas' ? 'Sisa Hutang: ' + formatRupiah(trx.remainingDebt) : 'Kembali: ' + formatRupiah(trx.changeAmount || 0)}</span>
                    </div>
                    ${tombolAksiHtml}
                </div>
            </details>
        `;
    }).join('');
}

async function kirimWATeksNota(trxId) {
    const trxData = await db.transactions.get(trxId);
    if (!trxData) return alert('Data transaksi tidak ditemukan!');
    kirimNotaViaWATeks(trxData);
}

async function shareUlangGambarNota(trxId) {
    try {
        const trxData = await db.transactions.get(trxId);
        if (!trxData) return alert('Data transaksi tidak ditemukan!');
        await shareStrukSebagaiGambar(trxData);
    } catch (err) {
        alert('Gagal membagikan gambar struk: ' + err.message);
    }
}

async function cetakUlangNota(trxId) {
    try {
        const trxData = await db.transactions.get(trxId);
        if (!trxData) return alert('Data transaksi tidak ditemukan!');

        const notaSiapCetak = {
            ...trxData,
            cashPaid: trxData.cashPaid ?? trxData.totalAmount,
            changeAmount: trxData.changeAmount ?? 0
        };

        await cetakStrukTransaksi(notaSiapCetak);
    } catch (err) {
        alert('Gagal mencetak ulang struk: ' + err.message);
    }
}

async function simpanPengeluaran() {
    const category = document.getElementById('exp-category').value;
    const amount = Number(document.getElementById('exp-amount').value);
    const description = document.getElementById('exp-desc').value.trim();

    if (amount <= 0) return alert('Masukkan nominal pengeluaran yang valid!');

    const mode = document.getElementById('filter-periode')?.value || 'harian';
    const selectedDate = document.getElementById('filter-tanggal')?.value;
    const today = new Date().toLocaleDateString('en-CA');

    const timestamp = (mode === 'harian' && selectedDate && selectedDate !== today)
        ? new Date(`${selectedDate}T12:00:00`).getTime()
        : Date.now();

    await db.expenses.add({
        category,
        description: description || category,
        amount,
        createdAt: timestamp
    });

    document.getElementById('exp-amount').value = '';
    document.getElementById('exp-desc').value = '';
    await renderRiwayatTransaksi();
}

function renderDaftarPengeluaran(daftarExp) {
    const container = document.getElementById('pengeluaran-list');
    if (!container) return;

    if (daftarExp.length === 0) {
        container.innerHTML = '<p class="text-muted" style="margin:0;">Belum ada pengeluaran operasional tercatat pada periode ini.</p>';
        return;
    }

    container.innerHTML = daftarExp.map(exp => `
        <div class="row" style="font-size:13px;">
            <div>
                <strong style="color:#991b1b;">${exp.category}</strong>
                <div class="text-muted">${exp.description}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
                <strong style="color:#dc2626;">-${formatRupiah(exp.amount)}</strong>
                <button class="btn btn-outline btn-sm" style="padding:3px 8px; color:#dc2626; border-color:#fecaca;" onclick="hapusPengeluaran(${exp.id})">X</button>
            </div>
        </div>
    `).join('');
}

async function hapusPengeluaran(id) {
    if (!confirm('Hapus catatan pengeluaran ini?')) return;
    await db.expenses.delete(id);
    await renderRiwayatTransaksi();
}

// --- FITUR EXPORT & IMPORT CSV (EXCEL) ---
function buatKontenCSV(headers, rows) {
    const escapeCell = (val) => {
        const str = String(val ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    };

    const barisHeader = headers.map(escapeCell).join(',');
    const barisData = rows.map(row => row.map(escapeCell).join(',')).join('\n');
    return '\uFEFF' + barisHeader + '\n' + barisData;
}

async function unduhFileTeks(namaFile, konten, mimeType = 'text/csv;charset=utf-8;') {
    if (window.Capacitor && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins?.Filesystem) {
        try {
            const { Filesystem, Share } = window.Capacitor.Plugins;
            const saved = await Filesystem.writeFile({
                path: namaFile,
                data: konten,
                directory: 'CACHE',
                encoding: 'utf8'
            });
            if (Share) {
                await Share.share({ title: namaFile, url: saved.uri });
                return;
            }
        } catch (err) {
            console.warn('Fallback ke unduhan standar:', err);
        }
    }

    const blob = new Blob([konten], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', namaFile);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

async function exportStokKeCSV() {
    const products = await db.products.toArray();
    if (products.length === 0) return alert('Data stok barang masih kosong!');

    const headers = ['ID', 'Barcode', 'Nama Barang', 'Harga Modal', 'Harga Jual', 'Stok Tersedia'];
    const rows = products.map(p => [p.id, p.barcode || '-', p.name, p.costPrice || 0, p.price, p.stock]);

    const csvText = buatKontenCSV(headers, rows);
    const tgl = new Date().toLocaleDateString('en-CA');
    await unduhFileTeks(`Stok_${getActiveDbName()}_${tgl}.csv`, csvText);
}

async function exportKulakanKeCSV() {
    const purchases = await db.purchases.reverse().toArray();
    if (purchases.length === 0) return alert('Belum ada data riwayat kulakan untuk diekspor!');

    const headers = ['ID', 'Tanggal & Waktu', 'Nama Barang', 'Jumlah Masuk (Qty)', 'Harga Beli Satuan', 'Total Belanja Kulakan', 'Supplier / Agen'];
    const rows = purchases.map(item => {
        const waktu = new Date(toTimestampMs(item.createdAt)).toLocaleString('id-ID');
        const qty = Number(item.qty || 0);
        const hargaBeli = Number(item.buyPrice || 0);
        return [item.id, waktu, item.productName, qty, hargaBeli, qty * hargaBeli, item.supplier || '-'];
    });

    const csvText = buatKontenCSV(headers, rows);
    const tgl = new Date().toLocaleDateString('en-CA');
    await unduhFileTeks(`Riwayat_Kulakan_${getActiveDbName()}_${tgl}.csv`, csvText);
}

async function exportRiwayatKeCSV(hanyaPeriodeTerpilih = true) {
    let transactions = await db.transactions.toArray();
    let expenses = await db.expenses.toArray();
    let labelWaktu = 'Semua_Waktu';

    if (hanyaPeriodeTerpilih) {
        const { startMs, endMs, labelFile } = getRentangPeriodeAktif();
        transactions = transactions.filter(trx => {
            const ts = toTimestampMs(trx.createdAt);
            return ts >= startMs && ts <= endMs;
        });
        expenses = expenses.filter(exp => {
            const ts = toTimestampMs(exp.createdAt);
            return ts >= startMs && ts <= endMs;
        });
        labelWaktu = labelFile;
    }

    if (transactions.length === 0 && expenses.length === 0) {
        return alert('Tidak ada data transaksi maupun pengeluaran pada periode ini!');
    }

    const headersTrx = ['No Invoice', 'Tanggal & Waktu', 'Metode', 'Akun QRIS', 'Status', 'Rincian Barang', 'Total Modal', 'Total Belanja', 'Laba Kotor', 'Tunai / DP', 'Sisa Hutang'];
    let totalOmzet = 0;
    let totalModalSemua = 0;
    let totalLabaKotor = 0;

    const rowsTrx = transactions.map(trx => {
        const waktu = new Date(toTimestampMs(trx.createdAt)).toLocaleString('id-ID');
        const metode = getLabelMetodeBayar(trx.paymentMethod || 'tunai');
        const akunQris = trx.qrisAccountName || trx.lastPaidQrisName || '-';
        const status = trx.paymentStatus === 'belum_lunas' ? `Kas Bon (${trx.customerName || '-'})` : 'Lunas';
        const rincian = (trx.items && trx.items.length > 0)
            ? trx.items.map(it => `${it.name} (${it.qty}x @${it.price})`).join('; ')
            : 'Detail tidak tersedia';

        const labaKotor = Number(trx.totalProfit ?? (trx.items || []).reduce((sum, it) => sum + Number(it.profit || 0), 0));
        const totalBelanja = Number(trx.totalAmount || 0);
        const totalModal = totalBelanja - labaKotor;
        const sisaHutang = Number(trx.remainingDebt || 0);

        totalOmzet += totalBelanja;
        totalModalSemua += totalModal;
        totalLabaKotor += labaKotor;

        return [trx.invoiceNo, waktu, metode, akunQris, status, rincian, totalModal, totalBelanja, labaKotor, trx.cashPaid ?? totalBelanja, sisaHutang];
    });

    const headersExp = ['ID Pengeluaran', 'Tanggal & Waktu', 'Kategori', 'Keterangan', 'Nominal Pengeluaran'];
    let totalPengeluaran = 0;
    const rowsExp = expenses.map(exp => {
        const waktu = new Date(toTimestampMs(exp.createdAt)).toLocaleString('id-ID');
        const nominal = Number(exp.amount || 0);
        totalPengeluaran += nominal;
        return [exp.id, waktu, exp.category, exp.description || '-', nominal];
    });

    const labaBersih = totalLabaKotor - totalPengeluaran;
    const headersRingkasan = ['RINGKASAN KEUANGAN', 'TOTAL (RP)'];
    const rowsRingkasan = [
        ['Total Omzet Penjualan', totalOmzet],
        ['Total Modal Pokok Terjual', totalModalSemua],
        ['Total Laba Kotor', totalLabaKotor],
        ['Total Pengeluaran Operasional', totalPengeluaran],
        ['LABA BERSIH', labaBersih]
    ];

    const bagianPenjualan = buatKontenCSV(headersTrx, rowsTrx);
    const bagianPengeluaran = buatKontenCSV(headersExp, rowsExp).replace(/^\uFEFF/, '');
    const bagianRingkasan = buatKontenCSV(headersRingkasan, rowsRingkasan).replace(/^\uFEFF/, '');

    const csvGabungan = bagianPenjualan + '\n\n' + bagianPengeluaran + '\n\n' + bagianRingkasan;
    await unduhFileTeks(`Laporan_Keuangan_${getActiveDbName()}_${labelWaktu}.csv`, csvGabungan);
}

function parseBarisCSV(baris, delimiter) {
    const hasil = [];
    let sel = '';
    let dalamKutipan = false;

    for (let i = 0; i < baris.length; i++) {
        const huruf = baris[i];
        if (huruf === '"') {
            if (dalamKutipan && baris[i + 1] === '"') {
                sel += '"';
                i++;
            } else {
                dalamKutipan = !dalamKutipan;
            }
        } else if (huruf === delimiter && !dalamKutipan) {
            hasil.push(sel.trim());
            sel = '';
        } else {
            sel += huruf;
        }
    }
    hasil.push(sel.trim());
    return hasil;
}

async function handleImportCSV(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const teks = e.target.result.replace(/^\uFEFF/, '');
            const barisList = teks.split(/\r?\n/).filter(b => b.trim() !== '');
            if (barisList.length < 2) return alert('File CSV kosong atau tidak memiliki baris data!');

            const delimiter = barisList[0].includes(';') ? ';' : ',';
            const headers = parseBarisCSV(barisList[0], delimiter).map(h => h.toLowerCase());

            const idxBarcode = headers.findIndex(h => h.includes('barcode') || h.includes('kode'));
            const idxNama = headers.findIndex(h => h.includes('nama') || h.includes('barang') || h.includes('produk'));
            const idxModal = headers.findIndex(h => h.includes('modal') || h.includes('beli') || h.includes('cost'));
            let idxHarga = headers.findIndex(h => h.includes('jual') || h.includes('price'));
            if (idxHarga === -1) {
                idxHarga = headers.findIndex(h => h.includes('harga') && !h.includes('modal') && !h.includes('beli'));
            }
            const idxStok = headers.findIndex(h => h.includes('stok') || h.includes('stock') || h.includes('jumlah'));

            if (idxNama === -1 || idxHarga === -1) {
                return alert('Format kolom tidak dikenali!\nPastikan baris pertama CSV memiliki judul kolom: Nama Barang, Harga Jual, dan Stok.');
            }

            let jumlahBaru = 0;
            let jumlahUpdate = 0;
            const existingProducts = await db.products.toArray();

            await db.transaction('rw', db.products, async () => {
                for (let i = 1; i < barisList.length; i++) {
                    const kolom = parseBarisCSV(barisList[i], delimiter);
                    const rawBarcode = idxBarcode !== -1 ? (kolom[idxBarcode] || '') : '';
                    const barcode = rawBarcode === '-' ? '' : rawBarcode;
                    const name = kolom[idxNama] || '';
                    const costPrice = idxModal !== -1 ? Number(String(kolom[idxModal] || '0').replace(/[^0-9]/g, '')) : 0;
                    const price = Number(String(kolom[idxHarga] || '0').replace(/[^0-9]/g, ''));
                    const stock = idxStok !== -1 ? Number(String(kolom[idxStok] || '0').replace(/[^0-9-]/g, '')) : 0;

                    if (!name || price <= 0) continue;

                    const duplikat = existingProducts.find(p =>
                        (barcode && p.barcode === barcode) ||
                        p.name.toLowerCase() === name.toLowerCase()
                    );

                    if (duplikat) {
                        await db.products.update(duplikat.id, {
                            barcode: barcode || duplikat.barcode,
                            name,
                            costPrice: costPrice || duplikat.costPrice || 0,
                            price,
                            stock
                        });
                        jumlahUpdate++;
                    } else {
                        await db.products.add({ barcode, name, costPrice, price, stock });
                        jumlahBaru++;
                    }
                }
            });

            await refreshAllUI();
            alert(`Import selesai!\n• Barang baru ditambahkan: ${jumlahBaru}\n• Barang lama diperbarui: ${jumlahUpdate}`);
        } catch (err) {
            alert('Gagal membaca file CSV: ' + err.message);
        } finally {
            event.target.value = '';
        }
    };
    reader.readAsText(file, 'UTF-8');
}

// --- FITUR GANTI DATABASE, BACKUP MANUAL, CLOUD & PRINTER ---
function renderLocalDbList() {
    const list = getLocalDbList();
    const active = getActiveDbName();
    const container = document.getElementById('local-db-list');
    if (!container) return;

    container.innerHTML = list.map(name => `
        <div class="row">
            <strong>${name} ${name === active ? '(Aktif)' : ''}</strong>
            ${name !== active ? `<button class="btn btn-sm" onclick="gantiDbLokal('${name}')">Gunakan</button>` : ''}
        </div>
    `).join('');
}

async function buatDbBaru() {
    const rawName = document.getElementById('new-db-name').value.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!rawName) return alert('Masukkan nama database yang valid!');
    document.getElementById('new-db-name').value = '';
    switchDatabase(rawName);
    await refreshAllUI();
}

async function gantiDbLokal(dbName) {
    switchDatabase(dbName);
    await refreshAllUI();
}

async function exportBackupJsonManual() {
    try {
        const jsonContent = await exportActiveDatabaseToJson();
        const tgl = new Date().toLocaleDateString('en-CA');
        const namaFile = `Backup_${getActiveDbName()}_${tgl}.json`;
        await unduhFileTeks(namaFile, jsonContent, 'application/json;charset=utf-8;');
    } catch (err) {
        alert('Gagal membuat file backup: ' + err.message);
    }
}

function handleRestoreJsonManual(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const jsonText = e.target.result;
            const parsed = JSON.parse(jsonText);

            if (!Array.isArray(parsed.products) || !Array.isArray(parsed.transactions)) {
                return alert('Format file JSON tidak valid atau bukan file backup POS ini!');
            }

            const targetDbName = (parsed.dbName || file.name.replace(/\.json$/i, '') || getActiveDbName())
                .replace(/[^a-zA-Z0-9_-]/g, '_');

            const konfirmasi = confirm(
                `Pulihkan backup ke database "${targetDbName}"?\n` +
                `• Jumlah Barang: ${parsed.products.length}\n` +
                `• Jumlah Transaksi: ${parsed.transactions.length}\n\n` +
                `Catatan: Data lama pada "${targetDbName}" akan digantikan oleh isi file backup ini.`
            );

            if (!konfirmasi) return;

            await importJsonToDatabase(targetDbName, jsonText);
            await refreshAllUI();
            alert(`Database "${targetDbName}" berhasil dipulihkan dan langsung aktif!`);
        } catch (err) {
            alert('Gagal memulihkan file backup: ' + err.message);
        } finally {
            event.target.value = '';
        }
    };
    reader.readAsText(file, 'UTF-8');
}

async function handleUploadDrive() {
    try {
        setTextSafe('drive-status', 'Mengunggah ke Google Drive...');
        await uploadDatabaseToDrive();
        setTextSafe('drive-status', 'Berhasil diunggah ke Google Drive!');
        await loadDriveDbList();
    } catch (err) {
        alert('Gagal upload: ' + err.message);
    }
}

async function loadDriveDbList() {
    try {
        const files = await listDriveDatabases();
        const container = document.getElementById('drive-db-list');
        if (!container) return;
        if (files.length === 0) {
            container.innerHTML = '<p class="text-muted">Belum ada file backup database di Google Drive.</p>';
            return;
        }
        container.innerHTML = files.map(f => `
            <div class="row">
                <div>
                    <strong>${f.name}</strong><br>
                    <span class="text-muted">Update: ${new Date(f.modifiedTime).toLocaleString('id-ID')}</span>
                </div>
                <button class="btn btn-success btn-sm" onclick="pakaiDbDariDrive('${f.id}', '${f.name}')">Muat & Pakai</button>
            </div>
        `).join('');
    } catch (err) {
        console.error(err);
    }
}

async function pakaiDbDariDrive(fileId, fileName) {
    if (!confirm(`Unduh ${fileName} dari Google Drive dan jadikan database aktif?`)) return;
    try {
        setTextSafe('drive-status', 'Mengunduh database dari Drive...');
        await downloadAndSwitchDriveDb(fileId, fileName);
        await refreshAllUI();
        setTextSafe('drive-status', `Aktif menggunakan: ${fileName}`);
    } catch (err) {
        alert('Gagal mengunduh database: ' + err.message);
    }
}

function cekStatusPrinter() {
    const mode = typeof getPrinterMode === 'function' ? getPrinterMode() : 'bluetooth';
    const modeSelect = document.getElementById('printer-mode-select');
    const boxBt = document.getElementById('printer-box-bluetooth');
    const boxUsb = document.getElementById('printer-box-usb');

    if (modeSelect) modeSelect.value = mode;
    if (boxBt) boxBt.style.display = mode === 'bluetooth' ? 'block' : 'none';
    if (boxUsb) boxUsb.style.display = mode === 'usb' ? 'block' : 'none';

    if (mode === 'usb') {
        const usbName = localStorage.getItem(PRINTER_USB_NAME_KEY);
        const usbId = localStorage.getItem(PRINTER_USB_ID_KEY);
        setTextSafe(
            'printer-status',
            usbId ? `Mode USB Aktif: ${usbName || 'USB Printer'} (ID: ${usbId})` : 'Mode USB Aktif: Belum memilih perangkat USB'
        );
    } else {
        const mac = localStorage.getItem(PRINTER_MAC_KEY);
        setTextSafe(
            'printer-status',
            mac ? `Mode Bluetooth Aktif: ${mac}` : 'Mode Bluetooth Aktif: Belum diatur'
        );
    }
}

function ubahModePrinter() {
    const mode = document.getElementById('printer-mode-select')?.value || 'bluetooth';
    setPrinterMode(mode);
    const listEl = document.getElementById('printer-list');
    if (listEl) listEl.innerHTML = '';
    cekStatusPrinter();
}

async function cariPrinterBluetooth() {
    try {
        const devices = await listPairedPrinters();
        const container = document.getElementById('printer-list');
        if (!container) return;
        if (devices.length === 0) {
            container.innerHTML = '<p class="text-muted">Tidak ada perangkat Bluetooth terhubung. Silakan pair printer di Pengaturan Bluetooth HP dulu.</p>';
            return;
        }
        container.innerHTML = devices.map(dev => `
            <div class="row">
                <div>
                    <strong>${dev.name || 'Perangkat Tanpa Nama'}</strong><br>
                    <span class="text-muted">${dev.address}</span>
                </div>
                <button class="btn btn-sm" onclick="pilihPrinter('${dev.address}', '${(dev.name || 'Printer').replace(/'/g, '')}')">Pilih</button>
            </div>
        `).join('');
    } catch (err) {
        alert(err.message);
    }
}

async function pilihPrinter(macAddress, namaPrinter) {
    try {
        setTextSafe('printer-status', 'Menyambungkan ke ' + namaPrinter + '...');
        await connectToPrinter(macAddress);
        cekStatusPrinter();
        alert('Berhasil terhubung ke printer Bluetooth: ' + namaPrinter);
    } catch (err) {
        alert(err.message);
    }
}

async function cariPrinterUSB() {
    try {
        const devices = await listUsbPrinters();
        const container = document.getElementById('printer-list');
        if (!container) return;

        if (!devices || devices.length === 0) {
            container.innerHTML = '<p class="text-muted">Printer USB tidak terdeteksi. Pastikan kabel OTG terpasang rapat dan printer menyala.</p>';
            return;
        }

        container.innerHTML = devices.map(dev => {
            const safeName = (dev.name || 'USB Printer').replace(/'/g, '');
            const idStr = String(dev.deviceId);
            return `
                <div class="row">
                    <div>
                        <strong>${safeName}</strong><br>
                        <span class="text-muted">ID: ${idStr} • VID:${dev.vendorId || '-'} PID:${dev.productId || '-'}</span>
                    </div>
                    <button class="btn btn-sm" onclick="pilihPrinterUSB('${idStr}', '${safeName}')">Pilih</button>
                </div>
            `;
        }).join('');
    } catch (err) {
        alert(err.message);
    }
}

function pilihPrinterUSB(deviceId, namaPrinter) {
    pilihSimpanPrinterUSB(deviceId, namaPrinter);
    cekStatusPrinter();
    alert(`Printer USB "${namaPrinter}" berhasil dipilih!`);
}

async function ujiCetakPrinter() {
    try {
        const profil = getStoreProfile();
        const modeLabel = getPrinterMode() === 'usb' ? 'USB OTG / Kabel' : 'Bluetooth';
        const ESC = '\x1B';
        const GS = '\x1D';
        const tesStruk =
            ESC + '@' +
            ESC + 'a\x01' +
            ESC + 'E\x01' + profil.name.toUpperCase() + '\n' + ESC + 'E\x00' +
            'TES KONEKSI PRINTER BERHASIL\n' +
            `Mode: ${modeLabel}\n` +
            '--------------------------------\n' +
            'POS Kasir Cloud Siap Cetak!\n\n\n' +
            GS + 'V\x41\x03';

        await tulisKePrinterBluetooth(tesStruk);
        alert(`Tes cetak via ${modeLabel} berhasil dikirim!`);
    } catch (err) {
        alert('Gagal tes cetak: ' + err.message);
    }
}

// --- KONTROL SAKLAR AUTO-SYNC GOOGLE DRIVE ---
function renderTampilanSaklarAutoSync(aktif) {
    const toggle = document.getElementById('toggle-auto-sync');
    const slider = document.getElementById('slider-auto-sync');
    const knob = document.getElementById('knob-auto-sync');

    if (toggle) toggle.checked = aktif;
    if (slider) slider.style.background = aktif ? '#16a34a' : '#cbd5e1';
    if (knob) knob.style.transform = aktif ? 'translateX(20px)' : 'translateX(0)';
}

function updateAutoSyncStatusUI(teks) {
    setTextSafe('auto-sync-status', teks);
}

function initAutoSyncUI() {
    const aktif = typeof isAutoSyncEnabled === 'function' ? isAutoSyncEnabled() : false;
    renderTampilanSaklarAutoSync(aktif);

    if (!aktif) {
        updateAutoSyncStatusUI('Nonaktif (Backup manual saja)');
        return;
    }

    const lastAt = Number(localStorage.getItem('pos_drive_autosync_last_at') || 0);
    if (lastAt > 0) {
        const jam = new Date(lastAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        updateAutoSyncStatusUI(`Aktif • Terakhir sinkron pukul ${jam}`);
    } else {
        updateAutoSyncStatusUI('Aktif • Hubungkan akun Google untuk mulai sinkron');
    }
}

function ubahStatusAutoSync(checked) {
    if (typeof setAutoSyncEnabled === 'function') {
        setAutoSyncEnabled(checked);
    }
    renderTampilanSaklarAutoSync(checked);

    if (checked) {
        updateAutoSyncStatusUI('Aktif • Menyiapkan sinkronisasi...');
        if (typeof scheduleAutoSyncDrive === 'function') {
            scheduleAutoSyncDrive('toggle_on');
        }
    } else {
        updateAutoSyncStatusUI('Nonaktif (Backup manual saja)');
    }
}

async function cetakThermalTagihanGrouped(encodedKey) {
    try {
        const dataTagihan = await getTagihanByCustomerKey(encodedKey);
        if (!dataTagihan || dataTagihan.invoices.length === 0) {
            return alert('Tagihan tidak ditemukan!');
        }
        await cetakTagihanKasbonThermal(dataTagihan);
    } catch (err) {
        alert('Gagal mencetak tagihan Kas Bon: ' + err.message);
    }
}

async function cetakThermalBuktiKasbonByKey(encodedBatchKey) {
    try {
        const key = decodeURIComponent(encodedBatchKey);
        const dataBukti = riwayatBatchKasbonMap.get(key);
        if (!dataBukti) return alert('Data bukti pembayaran tidak ditemukan!');
        await cetakBuktiBayarKasbonThermal(dataBukti);
    } catch (err) {
        alert('Gagal mencetak bukti pembayaran: ' + err.message);
    }
}