let html5QrCode = null;
let modeScannerAktif = 'kasir';

function bunyiBeepSukses() {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(1000, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(0.15, audioCtx.currentTime);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.12);
    } catch (e) {}
}

async function bukaScannerBarcode(mode = 'kasir') {
    modeScannerAktif = mode;
    const modal = document.getElementById('modal-scanner');
    const judulEl = document.getElementById('scanner-modal-title');
    if (judulEl) {
        judulEl.innerText = mode === 'qris' ? 'Arahkan Kamera ke QRIS' : 'Arahkan Kamera ke Barcode';
    }
    modal.style.display = 'flex';

    if (typeof Html5Qrcode === 'undefined') {
        alert('Library pemindai belum dimuat.');
        await tutupScannerBarcode();
        return;
    }

    html5QrCode = new Html5Qrcode('reader-camera');

    const config = {
        fps: 12,
        qrbox: mode === 'qris' ? { width: 230, height: 230 } : { width: 250, height: 140 },
        aspectRatio: 1.0
    };

    try {
        await html5QrCode.start(
            { facingMode: 'environment' },
            config,
            async (decodedText) => {
                bunyiBeepSukses();
                await tutupScannerBarcode();
                await prosesHasilBarcode(decodedText);
            },
            () => {}
        );
    } catch (err) {
        alert('Gagal mengakses kamera: ' + err + '\nPastikan izin kamera sudah diaktifkan.');
        await tutupScannerBarcode();
    }
}

async function tutupScannerBarcode() {
    const modal = document.getElementById('modal-scanner');
    if (html5QrCode) {
        try {
            if (html5QrCode.isScanning) {
                await html5QrCode.stop();
            }
            html5QrCode.clear();
        } catch (err) {
            console.warn('Error saat menutup kamera:', err);
        }
        html5QrCode = null;
    }
    modal.style.display = 'none';
}

async function prosesHasilBarcode(kodeBarcode) {
    const kodeBersih = String(kodeBarcode).trim();

    if (modeScannerAktif === 'stok') {
        document.getElementById('prod-barcode').value = kodeBersih;
        document.getElementById('prod-name').focus();
        return;
    }

    if (modeScannerAktif === 'kulak') {
        const searchKulakEl = document.getElementById('search-kulak-produk');
        if (searchKulakEl) {
            searchKulakEl.value = kodeBersih;
            await renderDropdownKulakan(true);
            document.getElementById('kulak-qty')?.focus();
        }
        return;
    }

    if (modeScannerAktif === 'qris') {
        const inputPayload = document.getElementById('qris-raw-payload');
        if (inputPayload) {
            inputPayload.value = kodeBersih;
            alert('Kode QRIS berhasil terbaca! Silakan beri nama QRIS lalu klik Simpan Akun QRIS.');
        }
        return;
    }

    await tambahKeKeranjangByBarcode(kodeBersih);
}

async function scanQrisDariGambar(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (typeof Html5Qrcode === 'undefined') {
        alert('Library pemindai belum siap.');
        return;
    }

    const tempScanner = new Html5Qrcode('reader-file-temp');
    try {
        const decodedText = await tempScanner.scanFile(file, true);
        bunyiBeepSukses();
        document.getElementById('qris-raw-payload').value = decodedText.trim();
        alert('Gambar QRIS berhasil dibaca! Isi nama QRIS lalu klik Simpan.');
    } catch (err) {
        alert('Gagal membaca QR dari gambar tersebut. Pastikan gambar QRIS jelas dan tidak terpotong.');
    } finally {
        tempScanner.clear();
        event.target.value = '';
    }
}

// Detektor Barcode Scanner Fisik (USB OTG / Bluetooth HID)
let bufferBarcodeFisik = '';
let waktuKetikTerakhir = 0;

document.addEventListener('keydown', async (e) => {
    const tagAktif = document.activeElement?.tagName;
    if (tagAktif === 'INPUT' || tagAktif === 'TEXTAREA' || tagAktif === 'SELECT') {
        return;
    }

    const tabKasirAktif = document.getElementById('tab-kasir')?.classList.contains('active');
    if (!tabKasirAktif) return;

    const sekarang = Date.now();
    if (sekarang - waktuKetikTerakhir > 60) {
        bufferBarcodeFisik = '';
    }
    waktuKetikTerakhir = sekarang;

    if (e.key === 'Enter') {
        if (bufferBarcodeFisik.length >= 3) {
            e.preventDefault();
            const kodeTerbaca = bufferBarcodeFisik;
            bufferBarcodeFisik = '';

            bunyiBeepSukses();
            await tambahKeKeranjangByBarcode(kodeTerbaca);
        } else {
            bufferBarcodeFisik = '';
        }
        return;
    }

    if (e.key.length === 1) {
        bufferBarcodeFisik += e.key;
    }
});