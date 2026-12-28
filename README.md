# CafeSync

Mengubah laporan penjualan CSV dari aplikasi kasir menjadi insight bisnis, langsung di browser HP. Pengguna tidak perlu daftar atau mengisi API key.

File dibaca dan disimpan di browser pengguna. Tidak ada database atau server pengolah data, dan tidak ada environment variable yang wajib diisi. Gunakan HTTPS: mode offline dan kode aktivasi membutuhkannya.

```bash
npm install
npm run build
npm start
npm test
```

## CSV yang didukung

Pemisah koma, titik koma, tab, atau pipa. Kolom dikenali otomatis; bila gagal, pengguna mencocokkannya sendiri. Wajib: nama menu, dan total atau harga. Opsional: tanggal, jam, nomor nota, jumlah, kategori, pelanggan, cabang, status.

Aturan insight ada di `lib/insight.ts`. Semuanya perhitungan biasa, tanpa AI.

## Menjual Pro

Nomor WhatsApp dan harga diatur di `lib/config.ts`. Setelah pembeli membayar, buat link aktivasinya:

```bash
npm run kode -- "Kopi Pojok" 12 https://alamat-situs-anda.com
```

Angka 12 adalah jumlah bulan. Kirim link yang muncul; saat dibuka di HP pembeli, Pro langsung aktif.

- **Cadangkan `kunci-penjual.json`.** File ini rahasia dan tidak ikut ke Git. Kalau hilang, Anda tidak bisa membuat kode baru tanpa mematikan kode lama. Kalau bocor, orang lain bisa membuat kode sendiri.
- Satu link bisa dibuka di beberapa HP. Nama toko tampil di halaman Pro supaya link tidak mudah dibagikan.
- Pemeriksaan kode berjalan di browser, jadi orang yang paham teknis bisa mengakalinya. Untuk pengamanan penuh dibutuhkan akun dan server.
