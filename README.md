# CafeSync

Membantu pemilik kafe tahu menu mana yang benar-benar untung, memakai laporan CSV dari kasir yang sudah ada. Berjalan di browser HP. Pengguna tidak perlu daftar atau mengisi API key.

File dibaca dan disimpan di browser pengguna. Tidak ada database atau server pengolah data, dan tidak ada environment variable yang wajib diisi. Gunakan HTTPS: mode offline dan kode aktivasi membutuhkannya.

```bash
npm install
npm run build
npm start
npm test
```

## CSV yang didukung

Pemisah koma, titik koma, tab, atau pipa. Kolom dikenali otomatis; bila gagal, pengguna mencocokkannya sendiri. Wajib: nama menu, dan total atau harga. Opsional: tanggal, jam, nomor nota, jumlah, kategori, pelanggan, cabang, kanal (GoFood dan lain-lain), status.

## Isi aplikasi

- **Isi sendiri:** untuk penjual tanpa laporan kasir. Menu, harga, dan porsi per minggu diketik per kanal, lalu dihitung sebagai satu bulan (30 hari).
- **Harga bahan naik:** coba harga bahan baru, lihat untung yang hilang, menu yang jadi rugi, dan harga jual yang disarankan per kanal. Resep baru berubah setelah disimpan. Potongan tetap per pesanan dan promo tidak dihitung.
- **Untung:** laba per menu setelah modal, komisi aplikasi, dan biaya bulanan. Modal bisa diketik langsung atau dihitung dari resep. Ada simulasi harga dengan batas aman penurunan penjualan. Aturannya di `lib/profit.ts`.
- **Uji coba:** membandingkan satu menu sebelum dan sesudah perubahan, dengan penjualan menu lain sebagai patokan. Selisih di bawah dua simpangan baku ditulis "Belum jelas".
- **Saran:** pola penjualan (`lib/insight.ts`).
- **Dashboard:** grafik yang saling menyaring (`lib/dashboard.ts`).

Semuanya perhitungan biasa, tanpa AI. Modal, resep, dan uji coba hanya tersimpan di browser pengguna; ada tombol cadangan di "Modal dan biaya".

## Menjual Pro

Versi gratis mencakup semuanya kecuali uji coba kedua dan seterusnya, perbandingan bulan, perbandingan cabang, dan PDF berlogo.

Nomor WhatsApp dan harga diatur di `lib/config.ts`. Setelah pembeli membayar, buat link aktivasinya:

```bash
npm run kode -- "Kopi Pojok" 12 https://alamat-situs-anda.com
```

Angka 12 adalah jumlah bulan. Kirim link yang muncul; saat dibuka di HP pembeli, Pro langsung aktif.

- **Cadangkan `kunci-penjual.json`.** File ini rahasia dan tidak ikut ke Git. Kalau hilang, Anda tidak bisa membuat kode baru tanpa mematikan kode lama. Kalau bocor, orang lain bisa membuat kode sendiri.
- Satu link bisa dibuka di beberapa HP. Nama toko tampil di halaman Pro supaya link tidak mudah dibagikan.
- Pemeriksaan kode berjalan di browser, jadi orang yang paham teknis bisa mengakalinya. Untuk pengamanan penuh dibutuhkan akun dan server.

## Memasang di VPS

`npm run vps` menghasilkan folder `out/` berisi file statis. VPS cukup memakai Nginx, tanpa Node atau PM2. Contoh konfigurasinya ada di `deploy/nginx.conf`.

```powershell
npm run vps
tar -czf "$env:TEMP\cafesync.tgz" -C out .
scp "$env:TEMP\cafesync.tgz" USER@IP_VPS:/tmp/
```

Lalu di VPS:

```bash
sudo mkdir -p /var/www/cafesync
sudo tar -xzf /tmp/cafesync.tgz -C /var/www/cafesync --no-same-owner --no-same-permissions
```

HTTPS wajib. `npm start` membutuhkan `npm run build` biasa, bukan `npm run vps`.
