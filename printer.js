const PRINTER_MAC_KEY = 'pos_saved_printer_mac';
const PRINTER_MODE_KEY = 'pos_printer_mode';
const PRINTER_USB_ID_KEY = 'pos_saved_usb_device_id';
const PRINTER_USB_NAME_KEY = 'pos_saved_usb_device_name';

let webUsbDeviceAktif = null;

function getPrinterMode() {
    return localStorage.getItem(PRINTER_MODE_KEY) || 'bluetooth';
}

function setPrinterMode(mode) {
    localStorage.setItem(PRINTER_MODE_KEY, mode === 'usb' ? 'usb' : 'bluetooth');
}

function getBluetoothSerialPlugin() {
    if (window.bluetoothSerial) return window.bluetoothSerial;
    if (window.Capacitor?.Plugins?.BluetoothSerial) return window.Capacitor.Plugins.BluetoothSerial;
    return null;
}

function getUsbPrinterPlugin() {
    if (window.Capacitor?.Plugins?.UsbPrinter) return window.Capacitor.Plugins.UsbPrinter;
    return null;
}

function listPairedPrinters() {
    return new Promise((resolve, reject) => {
        const bt = getBluetoothSerialPlugin();
        if (!bt) {
            return reject(new Error('Fitur Bluetooth Serial hanya berjalan di aplikasi Android (APK) dengan plugin bluetooth-serial.'));
        }
        bt.list(
            (devices) => resolve(devices || []),
            (err) => reject(new Error('Gagal mengambil daftar Bluetooth: ' + err))
        );
    });
}

function connectToPrinter(macAddress) {
    return new Promise((resolve, reject) => {
        const bt = getBluetoothSerialPlugin();
        if (!bt) {
            return reject(new Error('Plugin Bluetooth tidak tersedia di browser biasa.'));
        }
        bt.connect(
            macAddress,
            () => {
                localStorage.setItem(PRINTER_MAC_KEY, macAddress);
                setPrinterMode('bluetooth');
                resolve(true);
            },
            (err) => reject(new Error('Gagal menyambung ke printer: ' + err))
        );
    });
}

async function listUsbPrinters() {
    const usbPlugin = getUsbPrinterPlugin();
    if (usbPlugin) {
        const res = await usbPlugin.listDevices();
        return res?.devices || [];
    }

    if (navigator.usb) {
        const device = await navigator.usb.requestDevice({ filters: [] });
        webUsbDeviceAktif = device;
        return [{
            deviceId: device.serialNumber || 'WEBUSB_1',
            name: device.productName || 'Printer USB Browser',
            vendorId: device.vendorId,
            productId: device.productId,
            isWebUsb: true
        }];
    }

    throw new Error('Koneksi USB OTG hanya didukung di APK Android atau browser Chrome desktop.');
}

function pilihSimpanPrinterUSB(deviceId, deviceName) {
    localStorage.setItem(PRINTER_USB_ID_KEY, String(deviceId));
    localStorage.setItem(PRINTER_USB_NAME_KEY, deviceName || 'USB Printer');
    setPrinterMode('usb');
}

function teksEscPosKeBase64(str) {
    let binary = '';
    for (let i = 0; i < str.length; i++) {
        binary += String.fromCharCode(str.charCodeAt(i) & 0xFF);
    }
    return btoa(binary);
}

function teksEscPosKeUint8Array(str) {
    const arr = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
        arr[i] = str.charCodeAt(i) & 0xFF;
    }
    return arr;
}

async function tulisKePrinterUSB(teksStruk) {
    const usbPlugin = getUsbPrinterPlugin();
    if (usbPlugin) {
        const savedId = localStorage.getItem(PRINTER_USB_ID_KEY);
        const payload = { data: teksEscPosKeBase64(teksStruk) };
        if (savedId && !isNaN(Number(savedId))) {
            payload.deviceId = Number(savedId);
        }
        await usbPlugin.printBase64(payload);
        return true;
    }

    if (navigator.usb) {
        if (!webUsbDeviceAktif) {
            const devices = await navigator.usb.getDevices();
            if (devices.length > 0) {
                webUsbDeviceAktif = devices[0];
            } else {
                throw new Error('Printer USB belum dipilih! Klik "Cari Printer USB" di tab Cloud & DB.');
            }
        }

        const dev = webUsbDeviceAktif;
        if (!dev.opened) await dev.open();
        if (dev.configuration === null) await dev.selectConfiguration(1);

        let targetIntf = null;
        let outEndpointNum = null;
        for (const intf of dev.configuration.interfaces) {
            for (const alt of intf.alternates) {
                const epOut = alt.endpoints.find(e => e.direction === 'out' && e.type === 'bulk');
                if (epOut) {
                    targetIntf = intf.interfaceNumber;
                    outEndpointNum = epOut.endpointNumber;
                    break;
                }
            }
            if (outEndpointNum !== null) break;
        }

        if (targetIntf === null || outEndpointNum === null) {
            throw new Error('Endpoint cetak USB tidak ditemukan pada perangkat ini.');
        }

        await dev.claimInterface(targetIntf);
        await dev.transferOut(outEndpointNum, teksEscPosKeUint8Array(teksStruk));
        return true;
    }

    throw new Error('Fitur cetak USB hanya tersedia di APK Android (OTG) atau Google Chrome PC.');
}

function tulisKePrinterBluetooth(teksStruk) {
    if (getPrinterMode() === 'usb') {
        return tulisKePrinterUSB(teksStruk);
    }

    return new Promise((resolve, reject) => {
        const bt = getBluetoothSerialPlugin();
        if (!bt) {
            return reject(new Error('Printer Bluetooth hanya tersedia di versi APK Android. Gunakan mode USB atau "Bagikan Struk (Gambar)".'));
        }

        const savedMac = localStorage.getItem(PRINTER_MAC_KEY);
        if (!savedMac) {
            return reject(new Error('Printer Bluetooth belum diatur! Silakan pilih printer dulu di tab Cloud & DB.'));
        }

        const kirimData = () => {
            bt.write(
                teksStruk,
                () => resolve(true),
                (err) => reject(new Error('Gagal mengirim data ke printer: ' + err))
            );
        };

        bt.isConnected(
            () => kirimData(),
            () => {
                bt.connect(
                    savedMac,
                    () => kirimData(),
                    (err) => reject(new Error('Printer tidak merespons. Pastikan printer menyala & terhubung: ' + err))
                );
            }
        );
    });
}

function formatBarisKiriKanan(kiri, kanan, lebar = 32) {
    const k = String(kiri || '');
    const kn = String(kanan || '');
    const sisaSpasi = lebar - k.length - kn.length;
    if (sisaSpasi >= 1) {
        return k + ' '.repeat(sisaSpasi) + kn;
    }
    const maxKiri = Math.max(8, lebar - kn.length - 1);
    return k.substring(0, maxKiri) + ' ' + kn;
}

function labelMetodeAman(metode) {
    if (typeof getLabelMetodeBayar === 'function') {
        return getLabelMetodeBayar(metode);
    }
    const map = {
        tunai: 'Tunai',
        qris: 'QRIS',
        transfer: 'Transfer Bank',
        campur: 'Bayar Campur',
        kasbon: 'Kas Bon'
    };
    return map[metode] || 'Tunai';
}

// --- 1. CETAK STRUK THERMAL BLUETOOTH (58mm / 32 Karakter) ---
async function cetakStrukTransaksi(trxData) {
    if (!trxData) throw new Error('Data transaksi kosong.');

    const profil = typeof getStoreProfile === 'function'
        ? getStoreProfile()
        : { name: 'Toko Utama', address: '', contact: '' };

    const waktu = new Date(trxData.createdAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    const ESC = '\x1B';
    const GS = '\x1D';
    const INIT = ESC + '@';
    const ALIGN_CENTER = ESC + 'a\x01';
    const ALIGN_LEFT = ESC + 'a\x00';
    const BOLD_ON = ESC + 'E\x01';
    const BOLD_OFF = ESC + 'E\x00';
    const CUT = GS + 'V\x41\x03';

    let struk = INIT + ALIGN_CENTER + BOLD_ON;
    struk += profil.name.toUpperCase() + '\n';
    struk += BOLD_OFF;
    if (profil.address) struk += profil.address + '\n';
    if (profil.contact) struk += profil.contact + '\n';
    struk += '--------------------------------\n';

    struk += ALIGN_LEFT;
    struk += `No : ${trxData.invoiceNo || '-'}\n`;
    struk += `Tgl: ${waktu}\n`;
    if (trxData.customerName) {
        struk += `Plg: ${trxData.customerName}\n`;
    }
    struk += '--------------------------------\n';

    (trxData.items || []).forEach(it => {
        struk += `${it.name}\n`;
        const kiri = `${it.qty} x ${Number(it.price).toLocaleString('id-ID')}`;
        const kanan = Number(it.subtotal).toLocaleString('id-ID');
        struk += formatBarisKiriKanan(kiri, kanan, 32) + '\n';
    });

    struk += '--------------------------------\n';

    if (Number(trxData.discountAmount) > 0) {
        const sub = Number(trxData.subtotalAmount || (trxData.totalAmount + trxData.discountAmount));
        struk += formatBarisKiriKanan('Subtotal', Number(sub).toLocaleString('id-ID'), 32) + '\n';
        struk += formatBarisKiriKanan('Diskon', '-' + Number(trxData.discountAmount).toLocaleString('id-ID'), 32) + '\n';
    }

    struk += BOLD_ON;
    struk += formatBarisKiriKanan('TOTAL', 'Rp ' + Number(trxData.totalAmount).toLocaleString('id-ID'), 32) + '\n';
    struk += BOLD_OFF;

    const metode = trxData.paymentMethod || 'tunai';
    struk += formatBarisKiriKanan('Metode', labelMetodeAman(metode), 32) + '\n';

    if (metode === 'kasbon') {
        const sisa = Number(trxData.remainingDebt ?? 0);
        if (Number(trxData.cashPaid) > 0) {
            struk += formatBarisKiriKanan('DP / Bayar', Number(trxData.cashPaid).toLocaleString('id-ID'), 32) + '\n';
        }
        struk += BOLD_ON;
        struk += sisa > 0
            ? formatBarisKiriKanan('Sisa Hutang', 'Rp ' + sisa.toLocaleString('id-ID'), 32) + '\n'
            : formatBarisKiriKanan('Status', 'LUNAS', 32) + '\n';
        struk += BOLD_OFF;
    } else if (metode === 'campur') {
        struk += formatBarisKiriKanan('Non-Tunai', Number(trxData.nonCashAmount || 0).toLocaleString('id-ID'), 32) + '\n';
        struk += formatBarisKiriKanan('Tunai', Number(trxData.cashAmount || 0).toLocaleString('id-ID'), 32) + '\n';
        struk += formatBarisKiriKanan('Kembali', Number(trxData.changeAmount || 0).toLocaleString('id-ID'), 32) + '\n';
    } else if (metode === 'qris' || metode === 'transfer') {
        struk += formatBarisKiriKanan('Status', 'LUNAS', 32) + '\n';
    } else {
        struk += formatBarisKiriKanan('Tunai', Number(trxData.cashPaid ?? trxData.totalAmount).toLocaleString('id-ID'), 32) + '\n';
        struk += formatBarisKiriKanan('Kembali', Number(trxData.changeAmount || 0).toLocaleString('id-ID'), 32) + '\n';
    }

    struk += '--------------------------------\n';
    struk += ALIGN_CENTER + 'Terima kasih sudah berbelanja!\n\n\n' + CUT;

    await tulisKePrinterBluetooth(struk);
}

// --- 2. CETAK LABEL HARGA RAK ---
async function cetakLabelHargaRak(produk) {
    if (!produk) throw new Error('Data produk tidak valid.');

    const ESC = '\x1B';
    const GS = '\x1D';
    const INIT = ESC + '@';
    const ALIGN_CENTER = ESC + 'a\x01';
    const BOLD_ON = ESC + 'E\x01';
    const BOLD_OFF = ESC + 'E\x00';
    const DOUBLE_SIZE = GS + '!\x11';
    const NORMAL_SIZE = GS + '!\x00';
    const CUT = GS + 'V\x41\x03';

    let label = INIT + ALIGN_CENTER;
    label += '================================\n';
    label += BOLD_ON + produk.name.toUpperCase() + '\n' + BOLD_OFF;
    if (produk.barcode) {
        label += `[${produk.barcode}]\n`;
    }
    label += DOUBLE_SIZE + BOLD_ON;
    label += `Rp ${Number(produk.price).toLocaleString('id-ID')}\n`;
    label += NORMAL_SIZE + BOLD_OFF;
    label += '================================\n\n\n' + CUT;

    await tulisKePrinterBluetooth(label);
}

async function cetakLabelHargaMassal(daftarProduk) {
    if (!Array.isArray(daftarProduk) || daftarProduk.length === 0) {
        throw new Error('Tidak ada produk yang dipilih.');
    }

    const ESC = '\x1B';
    const GS = '\x1D';
    const INIT = ESC + '@';
    const ALIGN_CENTER = ESC + 'a\x01';
    const BOLD_ON = ESC + 'E\x01';
    const BOLD_OFF = ESC + 'E\x00';
    const DOUBLE_SIZE = GS + '!\x11';
    const NORMAL_SIZE = GS + '!\x00';
    const CUT = GS + 'V\x41\x03';

    let batch = INIT + ALIGN_CENTER;
    daftarProduk.forEach(p => {
        batch += '--------------------------------\n';
        batch += BOLD_ON + p.name.toUpperCase() + '\n' + BOLD_OFF;
        if (p.barcode) batch += `[${p.barcode}]\n`;
        batch += DOUBLE_SIZE + BOLD_ON + `Rp ${Number(p.price).toLocaleString('id-ID')}\n` + NORMAL_SIZE + BOLD_OFF;
    });
    batch += '--------------------------------\n\n\n' + CUT;

    await tulisKePrinterBluetooth(batch);
}

// --- 3. SHARE STRUK TRANSAKSI SEBAGAI GAMBAR PNG ---
async function shareStrukSebagaiGambar(trxData) {
    if (!trxData) throw new Error('Data transaksi tidak ditemukan.');

    const profil = typeof getStoreProfile === 'function'
        ? getStoreProfile()
        : { name: 'Toko Utama', address: '', contact: '' };

    const waktu = new Date(trxData.createdAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    const items = trxData.items || [];
    const width = 440;
    const extraHeader = (profil.address ? 20 : 0) + (profil.contact ? 20 : 0) + (trxData.customerName ? 22 : 0);
    const height = Math.max(400, 310 + extraHeader + (items.length * 42));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    let y = 38;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(profil.name.toUpperCase(), width / 2, y);

    if (profil.address) {
        y += 20;
        ctx.fillStyle = '#64748b';
        ctx.font = '13px sans-serif';
        ctx.fillText(profil.address, width / 2, y);
    }
    if (profil.contact) {
        y += 19;
        ctx.fillStyle = '#64748b';
        ctx.font = '13px sans-serif';
        ctx.fillText(profil.contact, width / 2, y);
    }

    y += 18;
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(width - 24, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 22;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = '13px monospace';
    ctx.fillText(`No  : ${trxData.invoiceNo || '-'}`, 24, y);

    y += 20;
    ctx.fillText(`Tgl : ${waktu}`, 24, y);

    if (trxData.customerName) {
        y += 20;
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(`Plg : ${trxData.customerName}`, 24, y);
    }

    y += 16;
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(width - 24, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 24;
    items.forEach(it => {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(it.name, 24, y);

        y += 19;
        ctx.fillStyle = '#475569';
        ctx.font = '13px monospace';
        ctx.fillText(`${it.qty} x Rp ${Number(it.price).toLocaleString('id-ID')}`, 24, y);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(`Rp ${Number(it.subtotal).toLocaleString('id-ID')}`, width - 24, y);

        y += 23;
    });

    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(width - 24, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 24;
    if (Number(trxData.discountAmount) > 0) {
        const sub = Number(trxData.subtotalAmount || (trxData.totalAmount + trxData.discountAmount));
        ctx.textAlign = 'left';
        ctx.fillStyle = '#475569';
        ctx.font = '13px monospace';
        ctx.fillText('Subtotal', 24, y);
        ctx.textAlign = 'right';
        ctx.fillText(`Rp ${sub.toLocaleString('id-ID')}`, width - 24, y);

        y += 20;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#dc2626';
        ctx.fillText('Diskon', 24, y);
        ctx.textAlign = 'right';
        ctx.fillText(`-Rp ${Number(trxData.discountAmount).toLocaleString('id-ID')}`, width - 24, y);
        y += 24;
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('TOTAL BAYAR', 24, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#2563eb';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`Rp ${Number(trxData.totalAmount).toLocaleString('id-ID')}`, width - 24, y);

    y += 24;
    const metode = trxData.paymentMethod || 'tunai';
    const infoQris = trxData.qrisAccountName ? ` (${trxData.qrisAccountName})` : '';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = '13px monospace';
    ctx.fillText(`Metode: ${labelMetodeAman(metode)}${infoQris}`, 24, y);

    y += 20;
    if (metode === 'kasbon') {
        const sisa = Number(trxData.remainingDebt ?? 0);
        ctx.fillStyle = sisa > 0 ? '#dc2626' : '#16a34a';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(
            sisa > 0 ? `Sisa Hutang: Rp ${sisa.toLocaleString('id-ID')}` : 'Status: LUNAS',
            24,
            y
        );
    } else if (metode === 'campur') {
        ctx.fillText(
            `Non-Tunai: Rp ${Number(trxData.nonCashAmount || 0).toLocaleString('id-ID')} | Tunai: Rp ${Number(trxData.cashAmount || 0).toLocaleString('id-ID')}`,
            24,
            y
        );
    } else if (metode === 'tunai') {
        ctx.fillText(
            `Tunai: Rp ${Number(trxData.cashPaid ?? trxData.totalAmount).toLocaleString('id-ID')} | Kembali: Rp ${Number(trxData.changeAmount || 0).toLocaleString('id-ID')}`,
            24,
            y
        );
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px sans-serif';
    ctx.fillText('Terima kasih sudah berbelanja!', width / 2, height - 18);

    await kirimAtauUnduhCanvasPNG(
        canvas,
        `Struk_${trxData.invoiceNo || Date.now()}.png`,
        `Struk ${profil.name}`,
        `Struk belanja ${profil.name} - Rp ${Number(trxData.totalAmount).toLocaleString('id-ID')}`
    );
}

// --- 4. SHARE RINCIAN TAGIHAN KAS BON GABUNGAN SEBAGAI GAMBAR PNG ---
async function shareTagihanKasbonSebagaiGambar(dataTagihan) {
    if (!dataTagihan || !Array.isArray(dataTagihan.invoices) || dataTagihan.invoices.length === 0) {
        throw new Error('Data tagihan Kas Bon tidak ditemukan.');
    }

    const profil = typeof getStoreProfile === 'function'
        ? getStoreProfile()
        : { name: 'Toko Utama', address: '', contact: '' };

    const { customerName, customerNote, invoices, totalDebt } = dataTagihan;

    let totalBaris = 0;
    invoices.forEach(inv => {
        const sisaNota = Number(inv.remainingDebt ?? inv.totalAmount);
        const totalNota = Number(inv.totalAmount || sisaNota);
        const itemCount = (inv.items || []).length;
        // Header nota (1) + tanggal (1) + items (itemCount) + subtotal/sisa (1 atau 2)
        totalBaris += 3 + itemCount + (sisaNota < totalNota ? 1 : 0);
    });

    const width = 460;
    const headerHeight = 90;
    const customerBoxHeight = customerNote ? 68 : 48;
    const footerHeight = 115;
    const height = Math.max(420, headerHeight + customerBoxHeight + 36 + (totalBaris * 20) + footerHeight);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Header Toko
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, headerHeight);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(profil.name.toUpperCase(), width / 2, 38);

    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('RINCIAN TAGIHAN KAS BON', width / 2, 64);

    // Info Pelanggan
    let y = headerHeight + 28;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '13px sans-serif';
    ctx.fillText('Pelanggan', 24, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(customerName, width - 24, y);

    if (customerNote) {
        y += 22;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = '13px sans-serif';
        ctx.fillText('Kontak / Ket', 24, y);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#334155';
        ctx.fillText(customerNote, width - 24, y);
    }

    y += 16;
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(width - 24, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 22;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`DAFTAR NOTA BELUM LUNAS (${invoices.length} NOTA)`, 24, y);
    y += 20;

    // Rincian per Nota beserta nomor INV-... & detail item
    invoices.forEach((inv, idx) => {
        const waktuNota = new Date(inv.createdAt).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        const sisaNota = Number(inv.remainingDebt ?? inv.totalAmount);
        const totalNota = Number(inv.totalAmount || sisaNota);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`Nota #${idx + 1} • ${inv.invoiceNo || '-'}`, 24, y);
        y += 17;

        ctx.fillStyle = '#64748b';
        ctx.font = '11px sans-serif';
        ctx.fillText(`Tanggal: ${waktuNota}`, 24, y);
        y += 18;

        (inv.items || []).forEach(it => {
            ctx.font = '12px monospace';
            ctx.fillStyle = '#334155';
            ctx.textAlign = 'left';
            const labelBarang = `• ${it.name} (${it.qty}x)`;
            const potongNama = labelBarang.length > 34 ? labelBarang.substring(0, 33) + '…' : labelBarang;
            ctx.fillText(potongNama, 30, y);

            ctx.textAlign = 'right';
            ctx.fillText(`Rp ${Number(it.subtotal).toLocaleString('id-ID')}`, width - 24, y);
            y += 18;
        });

        if (sisaNota < totalNota) {
            ctx.font = '12px monospace';
            ctx.fillStyle = '#475569';
            ctx.textAlign = 'left';
            ctx.fillText('  Subtotal Nota:', 30, y);
            ctx.textAlign = 'right';
            ctx.fillText(`Rp ${totalNota.toLocaleString('id-ID')}`, width - 24, y);
            y += 18;

            ctx.font = 'bold 12px monospace';
            ctx.fillStyle = '#dc2626';
            ctx.textAlign = 'left';
            ctx.fillText('  Sisa Tagihan Nota:', 30, y);
            ctx.textAlign = 'right';
            ctx.fillText(`Rp ${sisaNota.toLocaleString('id-ID')}`, width - 24, y);
            y += 24;
        } else {
            ctx.font = 'bold 12px monospace';
            ctx.fillStyle = '#dc2626';
            ctx.textAlign = 'left';
            ctx.fillText('  Subtotal Nota:', 30, y);
            ctx.textAlign = 'right';
            ctx.fillText(`Rp ${sisaNota.toLocaleString('id-ID')}`, width - 24, y);
            y += 24;
        }
    });

    // Kotak Total Akumulasi Tagihan
    y += 4;
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(24, y, width - 48, 56);

    y += 35;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#991b1b';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('TOTAL TAGIHAN', 38, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(`Rp ${Number(totalDebt).toLocaleString('id-ID')}`, width - 38, y);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px sans-serif';
    ctx.fillText('Terima kasih atas kepercayaannya!', width / 2, height - 16);

    const namaFileAman = customerName.replace(/[^a-zA-Z0-9]/g, '_');
    await kirimAtauUnduhCanvasPNG(
        canvas,
        `Tagihan_KasBon_${namaFileAman}_${Date.now()}.png`,
        `Tagihan Kas Bon ${customerName}`,
        `Rincian tagihan Kas Bon ${customerName} sebesar Rp ${Number(totalDebt).toLocaleString('id-ID')}`
    );
}

// --- 5. CETAK & SHARE GAMBAR NOTA RIWAYAT KULAKAN ---
async function cetakNotaKulakanThermal(dataKulakan) {
    if (!dataKulakan || !Array.isArray(dataKulakan.items) || dataKulakan.items.length === 0) {
        throw new Error('Data kulakan kosong.');
    }

    const profil = typeof getStoreProfile === 'function'
        ? getStoreProfile()
        : { name: 'Toko Utama', address: '', contact: '' };

    const waktu = new Date(dataKulakan.createdAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    const ESC = '\x1B';
    const GS = '\x1D';
    const INIT = ESC + '@';
    const ALIGN_CENTER = ESC + 'a\x01';
    const ALIGN_LEFT = ESC + 'a\x00';
    const BOLD_ON = ESC + 'E\x01';
    const BOLD_OFF = ESC + 'E\x00';
    const CUT = GS + 'V\x41\x03';

    let struk = INIT + ALIGN_CENTER + BOLD_ON;
    struk += profil.name.toUpperCase() + '\n';
    struk += 'NOTA KULAKAN / STOK MASUK\n';
    struk += BOLD_OFF;
    struk += '--------------------------------\n';

    struk += ALIGN_LEFT;
    struk += `Tgl : ${waktu}\n`;
    struk += `Sup : ${dataKulakan.supplier || '-'}\n`;
    struk += `Jns : ${dataKulakan.isBatch ? 'Rencana Kulakan' : 'Input Satuan'}\n`;
    struk += '--------------------------------\n';

    dataKulakan.items.forEach(it => {
        const sub = Number(it.qty || 0) * Number(it.buyPrice || 0);
        struk += `${it.productName}\n`;
        const kiri = `${it.qty} x ${Number(it.buyPrice).toLocaleString('id-ID')}`;
        const kanan = sub.toLocaleString('id-ID');
        struk += formatBarisKiriKanan(kiri, kanan, 32) + '\n';
    });

    struk += '--------------------------------\n';
    struk += BOLD_ON;
    struk += formatBarisKiriKanan('TOTAL MODAL', 'Rp ' + Number(dataKulakan.totalModal).toLocaleString('id-ID'), 32) + '\n';
    struk += BOLD_OFF;
    struk += '--------------------------------\n';
    struk += ALIGN_CENTER + 'Catatan Stok Masuk POS Kasir\n\n\n' + CUT;

    await tulisKePrinterBluetooth(struk);
}

async function shareNotaKulakanSebagaiGambar(dataKulakan) {
    if (!dataKulakan || !Array.isArray(dataKulakan.items) || dataKulakan.items.length === 0) {
        throw new Error('Data kulakan tidak ditemukan.');
    }

    const profil = typeof getStoreProfile === 'function'
        ? getStoreProfile()
        : { name: 'Toko Utama', address: '', contact: '' };

    const waktu = new Date(dataKulakan.createdAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    const items = dataKulakan.items;
    const width = 450;
    const headerHeight = 92;
    const infoHeight = 68;
    const rowHeight = 40;
    const footerHeight = 96;
    const height = Math.max(360, headerHeight + infoHeight + 32 + (items.length * rowHeight) + footerHeight);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, headerHeight);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(profil.name.toUpperCase(), width / 2, 38);

    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(dataKulakan.isBatch ? 'NOTA RENCANA KULAKAN' : 'CATATAN STOK MASUK / KULAKAN', width / 2, 64);

    let y = headerHeight + 26;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '13px sans-serif';
    ctx.fillText('Waktu Masuk', 24, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(waktu, width - 24, y);

    y += 22;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '13px sans-serif';
    ctx.fillText('Supplier / Agen', 24, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(dataKulakan.supplier || '-', width - 24, y);

    y += 16;
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(width - 24, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 22;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`DAFTAR BARANG MASUK (${items.length} ITEM)`, 24, y);
    y += 14;

    items.forEach((it, idx) => {
        const sub = Number(it.qty || 0) * Number(it.buyPrice || 0);
        y += 22;

        ctx.textAlign = 'left';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px sans-serif';
        const labelNama = `${idx + 1}. ${it.productName}`;
        ctx.fillText(labelNama.length > 34 ? labelNama.substring(0, 33) + '…' : labelNama, 24, y);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#1d4ed8';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`Rp ${sub.toLocaleString('id-ID')}`, width - 24, y);

        y += 16;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = '12px monospace';
        ctx.fillText(`   +${it.qty} pcs  x  Rp ${Number(it.buyPrice).toLocaleString('id-ID')}`, 24, y);
    });

    y += 20;
    ctx.fillStyle = '#eff6ff';
    ctx.fillRect(24, y, width - 48, 52);

    y += 32;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('TOTAL BELANJA MODAL', 36, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1d4ed8';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`Rp ${Number(dataKulakan.totalModal).toLocaleString('id-ID')}`, width - 36, y);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px sans-serif';
    ctx.fillText('Dicatat via POS Kasir Cloud', width / 2, height - 14);

    await kirimAtauUnduhCanvasPNG(
        canvas,
        `Nota_Kulakan_${dataKulakan.createdAt || Date.now()}.png`,
        `Nota Kulakan ${profil.name}`,
        `Catatan Kulakan ${profil.name} - Rp ${Number(dataKulakan.totalModal).toLocaleString('id-ID')}`
    );
}

// --- 6. CETAK TAGIHAN & BUKTI PELUNASAN KAS BON (BLUETOOTH & USB) ---
async function cetakTagihanKasbonThermal(dataTagihan) {
    if (!dataTagihan || !Array.isArray(dataTagihan.invoices) || dataTagihan.invoices.length === 0) {
        throw new Error('Data tagihan Kas Bon tidak ditemukan.');
    }

    const profil = typeof getStoreProfile === 'function'
        ? getStoreProfile()
        : { name: 'Toko Utama', address: '', contact: '' };

    const ESC = '\x1B';
    const GS = '\x1D';
    const INIT = ESC + '@';
    const ALIGN_CENTER = ESC + 'a\x01';
    const ALIGN_LEFT = ESC + 'a\x00';
    const BOLD_ON = ESC + 'E\x01';
    const BOLD_OFF = ESC + 'E\x00';
    const CUT = GS + 'V\x41\x03';

    let struk = INIT + ALIGN_CENTER + BOLD_ON;
    struk += profil.name.toUpperCase() + '\n';
    struk += 'RINCIAN TAGIHAN KAS BON\n';
    struk += BOLD_OFF;
    if (profil.address) struk += profil.address + '\n';
    struk += '--------------------------------\n';

    struk += ALIGN_LEFT;
    struk += `Plg : ${dataTagihan.customerName}\n`;
    if (dataTagihan.customerNote) {
        struk += `Ket : ${dataTagihan.customerNote}\n`;
    }
    struk += `Nota: ${dataTagihan.invoices.length} Nota Belum Lunas\n`;
    struk += '--------------------------------\n';

    dataTagihan.invoices.forEach((inv, idx) => {
        const tgl = new Date(inv.createdAt).toLocaleDateString('id-ID', {
            day: '2-digit', month: '2-digit', year: '2-digit'
        });
        const sisaNota = Number(inv.remainingDebt ?? inv.totalAmount);

        struk += BOLD_ON + `#${idx + 1} ${inv.invoiceNo || '-'} (${tgl})\n` + BOLD_OFF;
        (inv.items || []).forEach(it => {
            struk += `${it.name}\n`;
            const kiri = `${it.qty} x ${Number(it.price).toLocaleString('id-ID')}`;
            const kanan = Number(it.subtotal).toLocaleString('id-ID');
            struk += formatBarisKiriKanan(kiri, kanan, 32) + '\n';
        });
        struk += formatBarisKiriKanan('Sisa Nota', 'Rp ' + sisaNota.toLocaleString('id-ID'), 32) + '\n';
        struk += '--------------------------------\n';
    });

    struk += BOLD_ON;
    struk += formatBarisKiriKanan('TOTAL TAGIHAN', 'Rp ' + Number(dataTagihan.totalDebt).toLocaleString('id-ID'), 32) + '\n';
    struk += BOLD_OFF;
    struk += '--------------------------------\n';
    struk += ALIGN_CENTER + 'Terima kasih atas kepercayaannya\n\n\n' + CUT;

    await tulisKePrinterBluetooth(struk);
}

async function cetakBuktiBayarKasbonThermal(dataBukti) {
    if (!dataBukti) throw new Error('Data bukti pembayaran tidak ditemukan.');

    const profil = typeof getStoreProfile === 'function'
        ? getStoreProfile()
        : { name: 'Toko Utama', address: '', contact: '' };

    const waktuBayar = new Date(dataBukti.paidAt).toLocaleString('id-ID', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
    const isLunas = dataBukti.isLunasBatch || Number(dataBukti.remainingDebtAfter) === 0;
    const infoQris = dataBukti.qrisAccountName ? ` (${dataBukti.qrisAccountName})` : '';

    const ESC = '\x1B';
    const GS = '\x1D';
    const INIT = ESC + '@';
    const ALIGN_CENTER = ESC + 'a\x01';
    const ALIGN_LEFT = ESC + 'a\x00';
    const BOLD_ON = ESC + 'E\x01';
    const BOLD_OFF = ESC + 'E\x00';
    const CUT = GS + 'V\x41\x03';

    let struk = INIT + ALIGN_CENTER + BOLD_ON;
    struk += profil.name.toUpperCase() + '\n';
    struk += 'BUKTI PEMBAYARAN KAS BON\n';
    struk += BOLD_OFF;
    if (profil.address) struk += profil.address + '\n';
    struk += '--------------------------------\n';

    struk += ALIGN_LEFT;
    struk += `Plg   : ${dataBukti.customerName}\n`;
    struk += `Waktu : ${waktuBayar}\n`;
    struk += `Metode: ${labelMetodeAman(dataBukti.method)}${infoQris}\n`;
    struk += '--------------------------------\n';

    (dataBukti.invoicesCovered || []).forEach((inv, idx) => {
        struk += `#${idx + 1} ${inv.invoiceNo || '-'}\n`;
        if (Array.isArray(inv.items) && inv.items.length > 0) {
            inv.items.forEach(it => {
                const kiri = `  ${it.name} (${it.qty}x)`;
                const kanan = Number(it.subtotal).toLocaleString('id-ID');
                struk += formatBarisKiriKanan(kiri, kanan, 32) + '\n';
            });
        }
        struk += formatBarisKiriKanan('  Dibayar', 'Rp ' + Number(inv.paidForThisInvoice).toLocaleString('id-ID'), 32) + '\n';
    });

    struk += '--------------------------------\n';
    struk += BOLD_ON;
    struk += formatBarisKiriKanan('TOTAL DIBAYAR', 'Rp ' + Number(dataBukti.totalPaid).toLocaleString('id-ID'), 32) + '\n';
    struk += isLunas
        ? formatBarisKiriKanan('STATUS', 'LUNAS (Rp 0)', 32) + '\n'
        : formatBarisKiriKanan('SISA HUTANG', 'Rp ' + Number(dataBukti.remainingDebtAfter).toLocaleString('id-ID'), 32) + '\n';
    struk += BOLD_OFF;
    struk += '--------------------------------\n';
    struk += ALIGN_CENTER + 'Terima kasih atas pembayarannya\n\n\n' + CUT;

    await tulisKePrinterBluetooth(struk);
}