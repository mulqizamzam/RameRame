# Troubleshooting & FAQ — RameRame

Kumpulan masalah yang paling sering muncul plus batasan yang memang disengaja. Lihat juga [Operasi](OPERATIONS.md) (bahasa Inggris) dan [Referensi](reference.id.md).

## 1. Masalah build dan tes

### `npm test` gagal dengan "rustc is required to run the Rust tests"

Pasang Rust stabil dan pastikan `cargo`/`rustc` ada di `PATH`. Gate kontrak juga memvalidasi `tests/contract.snapshot.json` yang ikut tersimpan; perbandingan opsional terhadap checkout Sodium asli hanya berjalan bila `RAMERAME_OLD_ROOT` (atau `/home/administrator/workspace/Sodium/`) tersedia.

Contoh keluaran lulus:

```
ok - frozen contract: 60 commands, 16 events, 24 config keys, version 0.16.1
test result: ok. 18 passed; 0 failed   # core
test result: ok. 6 passed; 0 failed    # util
ok - all 6 test gates passed
```

### `cargo build` gagal di Linux: `gdk-3.0` tidak ditemukan

Tauri membutuhkan backend GTK untuk build Linux. RameRame menargetkan **Windows/WebView2**, jadi ini bukan bug kode. Gunakan Windows untuk `npm run tauri -- build --bundles nsis,msi`. Di Linux, perintah `npm test`, `lint`, `typecheck`, `check:build`, dan `bench` tetap bisa dijalankan.

### `npm install` gagal atau versi berubah-ubah

`package-lock.json` mengunci pohon dependensi. Jalankan `npm ci` untuk memasang ulang versi yang persis sama, atau hapus `node_modules` dan lockfile lalu jalankan `npm install` hanya bila memang ingin menyelesaikan versi baru. CI memakai `npm ci`.

## 2. Masalah menjalankan aplikasi

### WebView2 belum terpasang

Installer tidak membundel runtime WebView2. Pasang **Microsoft Edge WebView2 Runtime** di Windows 10/11.

### SmartScreen menolak installer

Installer **belum ditandatangani**. Di Windows, pilih **More info → Run anyway**. Ini bukan tanda file rusak, melainkan peringatan karena installer tidak memiliki tanda tangan digital.

### Tombol X tidak menghentikan aplikasi

Tombol close **menyembunyikan ke tray**, bukan keluar. Klik kanan ikon tray → **Keluar**. Saat keluar, aplikasi menulis notifikasi tertunda secara sinkron dan menutup WebView setelah 1,2 detik.

### Shortcut tidak merespons

Shortcut hanya aktif saat jendela RameRame sedang difokus. Jika aplikasi lain menangkap kombinasi yang sama, nonaktifkan shortcut di aplikasi lain atau pakai palette (`Alt+Space`). Daftar: `Ctrl+1..9`, `Alt+Space`, `Ctrl+,`, `Alt+Shift+L`.

## 3. Masalah data dan konfigurasi

### `config.json` diduga rusak / pengaturan hilang

Aplikasi otomatis memakai `config.bak.json` jika `config.json` hilang atau bukan JSON valid, lalu menulis log `config-recovered-from-backup`.

Pemulihan manual:

1. Keluar dari RameRame lewat tray → **Keluar**.
2. Salin `config.bak.json` menjadi `config.json`.
3. Jalankan kembali aplikasi.

Semua path ada di `%APPDATA%\id.ramerame.desktop\`.

### Impor konfigurasi ditolak

Pesan umum:

- `Berkas terlalu besar (maks 16 MB).` → file melebihi 16 MB.
- Toast "File konfigurasi tidak valid." → bentuk JSON salah atau ada field yang melanggar aturan.

Aturan impor: objek `{rev,data}`, `ramerame.services` berupa string JSON array 1–200 entri, id `[a-z0-9-]{1,64}`, nama/grup ≤80 karakter, URL http/https ≤2048 karakter. Warna yang salah diganti `#262a33`, bukan menyebabkan kegagalan.

Sebelum impor, aplikasi menyimpan `ramerame.preImportBackup` di localStorage. Kunci ini **tidak diekspor** dan tidak punya tombol restore di UI; pemulihan harus manual melalui localStorage webview `ui`.

### Sesi login hilang setelah layanan dihapus

Menghapus layanan memang **tidak** menghapus profil; seharusnya sesi masih ada. Jika profil benar-benar hilang, periksa `%APPDATA%\id.ramerame.desktop\profiles\<id>\`. Hanya perintah `close_service` (bukan `close_webview`) yang menghapus profil, dan UI tidak memanggilnya untuk penghapusan biasa.

### Lupa PIN

Jalan terakhir:

1. Keluar dari RameRame.
2. Buka `%APPDATA%\id.ramerame.desktop\config.json` dengan editor teks.
3. Hapus **hanya** kunci `ramerame.lock` (kunci tingkat atas, bukan seluruh file).
4. Simpan dan jalankan ulang aplikasi.

Layanan dan sesi tetap utuh karena kunci itu terpisah dari `data`. Setelah 5 PIN salah, percobaan diblokir 30 detik baik di UI maupun di Rust — menunggu lebih cepat daripada mengedit file.

> Peringatan: PIN bukan enkripsi. Siapa pun dengan hak pengguna yang sama tetap bisa membaca profil layanan.

## 4. Masalah fitur

### Notifikasi tidak muncul di inbox

Periksa urutan ini:

1. Mode Senyap aktif? Badge dan notifikasi ditekan sementara.
2. Izin layanan = **Ditolak**? Ubah lewat tombol 🔔 atau panel Edit.
3. Halaman membuat notifikasi hanya lewat service worker? Skrip bridge hanya membungkus `Notification` dan `ServiceWorkerRegistration.showNotification`; notifikasi service-worker murni tidak teramati dari halaman (batasan yang diterima).
4. Notifikasi identik dalam 5 detik dibuang sebagai duplikat; entri dengan tag sama mengganti yang lama.
5. Riwayat dibatasi 200 entri.
6. Bridge aktif hanya di Windows (WebView2 WebMessageReceived).

### Unduhan terlihat "menggantung"

Jika WebView sumber ditutup, baris diubah menjadi `download-orphaned` → gagal/terputus, bukan proses aktif. Buka drawer **Unduhan** untuk melihatnya. Berkas yang dihapus manual ditandai *"Berkas tidak ditemukan"*. Riwayat UI dibatasi 50 entri; hapus lewat `⋯ → Hapus riwayat` jika penuh.

### Tombol Split view tidak aktif

Syarat ganda: jendela ≥ **1180 px logis** dan monitor ≥ **1280 px logis**. Perbesar jendela atau pindah ke monitor lebih lebar. Saat jendela mengecil, split view otomatis keluar dan event `split-gate` dikirim ke UI.

### Update tidak ditemukan / gagal

- Cek otomatis 5 detik setelah start lalu tiap 6 jam; tombol ⇧ memaksa cek manual.
- Dibutuhkan akses ke `api.github.com` dan `raw.githubusercontent.com` (keduanya diizinkan CSP).
- Jika ada versi baru, unduh installernya lalu klik **Pasang**; aplikasi akan menutup diri.
- Tidak ada auto-update biner.

### Adblock YouTube tidak bekerja

- Skrip hanya disuntikkan ke `youtube.com` dan subdomain `.youtube.com`; hostname lain tidak terpengaruh.
- Pastikan **Aktif** di Pengaturan → Adblock.
- Skrip dari unduhan diterima hanya jika SHA-256 sama dengan pin di `ui/js/core.js` dan dengan manifest; jika tidak, ditolak. Skrip bawaan tetap bekerja offline.

## 5. FAQ

| Pertanyaan | Jawaban |
|---|---|
| Apakah data dikirim ke server? | Tidak. Semua state lokal. Jaringan hanya dipakai untuk cek rilis GitHub dan manifest/script adblock. |
| Apakah ada akun / database? | Tidak. Konfigurasi adalah berkas JSON; notifikasi berkas JSON terpisah. |
| Bisa dipakai di Linux atau macOS? | Tidak didukung untuk GUI. Target resmi Windows 10/11 + WebView2. Tes murni bisa jalan di Linux. |
| Berapa layanan yang bisa ditambahkan? | Tidak ada batas di UI; impor dibatasi 200 layanan. |
| Apakah kode asli diubah? | Tidak. Repositori ini adalah implementasi saudara (clean-room). |
| Apakah PIN mengenkripsi data? | Tidak. PIN hanya gerbang layar; token DPAPI disimpan di `ramerame.lock`. |
| Apakah bisa auto-start saat komputer menyala? | Bisa di Windows: aktifkan **Mulai otomatis saat komputer menyala** di Pengaturan → Umum. Ini menulis entri Run untuk pengguna saat ini; non-Windows melaporkan tidak tersedia. |
| Mengapa sesi tetap ada saat layanan dihapus? | Profil WebView2 sengaja dipertahankan agar login tidak hilang. |
| Di mana log operasional? | `ramerame.log` dan `ramerame.log.1`, maks 512 KB per berkas. Isinya event tanpa konten pengguna. |
| Bagaimana memeriksa kesehatan aplikasi? | Buka Pengaturan → **Diagnostik** (diperbarui otomatis) atau klik **Segarkan**. Gunakan **Salin laporan** untuk laporan bug; laporan tidak memuat URL atau isi halaman. |
| Versi apa yang sedang berjalan? | `0.16.1`; ditampilkan di bar atas sebagai `RameRame v...`. |

## 6. Batasan yang belum diverifikasi

- Perilaku runtime Windows: callback COM WebView2, prompt Windows Hello, tray.
- Kesetaraan visual penuh dengan skrip 4.935 baris asli.
- Installer Windows NSIS/MSI sudah dibangun lokal di Windows; instalasi bersih di VM dan code signing masih perlu diverifikasi untuk rilis publik.

English version: [Troubleshooting](troubleshooting.en.md).
