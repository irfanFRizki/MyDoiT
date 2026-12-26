# Saldo Beasiswa

Aplikasi pencatat saldo beasiswa dalam satu file HTML (`index.html`) — tanpa server, tanpa build, tanpa akun. Semua data tersimpan di **IndexedDB** browser perangkat Anda.

Buka `index.html` langsung di browser (Chrome/Edge/Firefox/Safari di HP maupun desktop), atau host di mana pun (mis. GitHub Pages).

## Cara pakai

1. **Atur saldo awal** — ketik nominal (angka saja, format otomatis), tekan *Simpan*.
2. **Tambah nota** — isi tanggal pembelian, tanggal nota dikirim, keterangan, nominal, jenis (*Diganti* = sudah dibayar dulu, *Dibayarkan* = dari beasiswa), lalu lampirkan **foto atau PDF** nota (wajib).
3. **Potongan tanggal 25** — pilih tanggal potong, nominal terisi otomatis dari nota periode berjalan (bisa diubah centangnya), tekan *Catat potongan*. Baru di langkah ini saldo berkurang.
4. **Rekap per bulan** — total nota dan potongan tgl 25 per periode.
5. **Unduh CSV** — semua nota + potongan dalam satu berkas CSV.
6. **Backup & restore** — *Backup* menyimpan seluruh data (termasuk file nota) ke satu file JSON; *Restore* memilih file JSON dan **menimpa** semua data saat ini setelah konfirmasi.

## Aturan bisnis

- Nota wajib berupa **foto atau PDF**. Mengunggah nota **belum** memotong saldo.
- Periode mengikuti **tanggal kirim (WIB)**: nota dikirim tgl 5 bulan lalu s.d. tgl 4 pukul 23.59 masuk periode bulan ini, dan diganti/dibayarkan **tgl 25** bulan ini. Nota yang dikirim tgl 5 atau setelahnya masuk periode bulan berikutnya.
- Saldo berkurang **hanya** saat potongan tgl 25 dicatat manual.
- Menghapus potongan mengembalikan saldo.
- Potongan tidak boleh melebihi sisa saldo.

## Penyimpanan & privasi

- Data (saldo, nota, potongan, file nota) disimpan di IndexedDB browser perangkat — **tidak ada** yang dikirim ke server.
- Data bertahan setelah halaman dimuat ulang, tetapi **hilang jika situs/data browser dibersihkan**. Untuk pindah perangkat, gunakan Backup → Restore.
- Menghapus data situs (Clear site data) menghapus semua data secara permanen.

## APK Android (Capacitor)

Proyek memakai Capacitor 7. Setelah checkout, pasang dependensi Node.js dengan `npm ci`, lalu tambahkan atau sinkronkan platform Android dengan `npx cap add android` dan `npx cap sync android`. Plugin native terpasang: `@capacitor/filesystem`, `@capacitor/share`, dan `@capacitor/browser`.

Build APK release lokal (JDK 17 dan Android SDK diperlukan):

```sh
cd android
./gradlew assembleRelease
```

Workflow `.github/workflows/release.yml` membangun APK bertanda tangan saat tag `vX.Y.Z` didorong. Siapkan repository secrets `RELEASE_KEYSTORE_BASE64`, `RELEASE_KEYSTORE_PASSWORD`, `RELEASE_KEY_ALIAS`, dan `RELEASE_KEY_PASSWORD` sebelum membuat tag release.

## Catatan teknis

- HTML + vanilla JS, satu file. Font Space Mono + DM Sans via Google Fonts (opsional; aplikasi tetap jalan tanpa internet). Buka langsung `index.html` untuk versi web; Capacitor memakai salinan di `www/index.html`.
- Object store IndexedDB: `config`, `nota`, `potong`, `files` (file nota disimpan sebagai Blob dan bisa dibuka kembali).
- Backup JSON berisi file nota dalam base64; restore mengonversinya kembali ke Blob.
- Tidak ada data apa pun yang dikomit ke repo ini; semua data milik pengguna ada di browser masing-masing.
