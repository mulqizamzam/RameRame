# Panduan Pengguna RameRame

Panduan ini menjelaskan semua fitur yang terlihat oleh pengguna. Untuk instalasi dan pertama kali jalan, baca [Memulai](getting-started.id.md). Untuk detail teknis, baca [Referensi](reference.id.md).

## 1. Layanan

### Menambah layanan

- Klik **+** di sidebar untuk membuka panel **Tambah layanan**.
- Cari nama di kolom pencarian, lalu klik ubin. Katalog berisi **31 layanan** (WhatsApp, Telegram, Discord, Gmail, YouTube, ChatGPT, Tokopedia, Shopee, dan lain-lain).
- Untuk layanan di luar katalog, isi **Nama** dan **URL** di bagian *URL sendiri*, lalu klik **Tambah**. URL wajib `http://` atau `https://`.

### Daftar layanan (drawer)

Klik **☰** (tombol teratas di sidebar) untuk membuka drawer **Layanan** di kanan: setiap baris menampilkan ikon, nama, grup atau domain, badge belum dibaca, dan tanda pin. Kolom **Cari layanan** menyaring berdasarkan nama, URL, atau grup; **↑/↓** memindahkan fokus antar baris. Tombol **Kelola layanan** membuka Pengaturan → Layanan, **Tambah layanan** membuka katalog. Di Pengaturan → Layanan, tombol **Aktifkan tersaring**, **Nonaktifkan tersaring**, **Pin tersaring**, dan **Lepas pin tersaring** berlaku untuk daftar yang sedang terfilter.

### Berpindah layanan

Klik ikon di sidebar. Layanan yang dipilih menjadi aktif dan halamannya ditampilkan di area utama. Layanan lain tetap hidup di latar belakang (lihat bagian *Hidup bareng*).

### Menu klik kanan pada ikon layanan

| Aksi | Hasil |
|---|---|
| **Pin / lepas pin** | Layanan pin tidak pernah dibuang oleh LRU; Dimulai otomatis saat aplikasi dibuka |
| **Edit** | Ubah nama, URL, kelompok, warna, izin notifikasi, izin mikrofon/kamera |
| **Nonaktifkan / aktifkan** | Menutup WebView tanpa menghapus profil; layanan tidak bisa dipilih saat nonaktif |
| **Duplikat** | Membuat salinan dengan id baru dan nama `(2)` |
| **Hapus** | Menghapus entri layanan; **sesi login tetap disimpan** di profil |

Mengubah URL pada panel Edit juga menutup WebView lama agar halaman dimuat ulang dari alamat baru. Panel Edit menampilkan **ukuran profil sesi** layanan. Tombol **Hapus sesi login** menghapus cookie, cache, dan data login layanan tanpa menghapus entri layanannya.

Di Pengaturan → **Layanan**, tombol **↑/↓** mengubah urutan layanan. Urutan ini dipakai oleh sidebar, palette cepat, dan pemetaan `Ctrl+1`…`Ctrl+9`; id layanan dan sesi login tidak berubah.

### Kelompok

Isi kolom **Kelompok** pada panel Edit (nama tidak peka huruf besar/kecil). Di Pengaturan → **Umum** → *Grup*, ketik nama kelompok lalu klik **Mulai kelompok**: semua anggota yang tidak dinonaktifkan dijalankan secara tersembunyi, lalu anggota pertama dibuka. Kelompok juga tersedia sebagai perintah di palette (`>Mulai kelompok Nama`).

## 2. "Hidup bareng" dan LRU

Kontrol **Hidup bareng** di bar atas menentukan berapa banyak WebView layanan yang boleh hidup bersamaan: `1`, `2`, `3`, `5`, atau `∞` (tanpa batas). Default `1` menghemat memori.

- WebView yang tidak aktif **tidak ditutup**, melainkan diparkir di koordinat `-32000` (masih terlihat oleh sistem sebagai jendela, bukan disembunyikan). Halaman tetap berjalan dan sesi tetap ada.
- Saat jumlah melebihi batas, sistem memilih korban **LRU** (*least recently used* / paling lama tak dipakai).
- **Pengecualian dari LRU:** layanan yang di-pin, dua panel split view, dan layanan yang sedang memiliki unduhan aktif.
- Menonaktifkan pin atau menurunkan batas langsung memicu evaluasi LRU.

## 3. Zoom dan muat ulang

- Tombol **−**, label persentase, dan **+** mengubah zoom layanan aktif melalui langkah `50%, 67%, 75%, 80%, 90%, 100%, 110%, 125%, 150%, 175%, 200%`.
- Klik label persentase untuk kembali ke 100%.
- Tombol **⟳** memuat ulang WebView aktif. Perintah yang sama tersedia di palette: `>Muat ulang layanan aktif`.

## 4. Split view

Split view menampilkan dua layanan berdampingan.

**Syarat (double gate):** jendela minimal **1180 px logis** **dan** monitor minimal **1280 px logis**. Jika syarat tidak terpenuhi, tombol ▥ bertuliskan *"Split view butuh layar lebih lebar"* dan perintah tidak aktif. Saat jendela mengecil, split view otomatis keluar.

Cara pakai:

1. Pastikan ada layanan aktif, lalu klik tombol **▥**.
2. Jika belum ada panel kanan, klik **Ganti** pada bilah pendamping (*companion bar*) untuk memilih layanan. Bilah ini juga muncul saat menekan `Ctrl` + nomor layanan yang sama dengan companion — sistem menukar panel aktif dan companion.
3. Geser garis pemisah dengan mouse, atau arahkan fokus ke pembagi lalu tekan `←`/`→` (langkah 2%).
4. **Ganti** mengganti companion; **Tutup** mengakhiri split view. Tombol ▥ juga bisa dipakai untuk keluar.

Saat drawer (inbox/unduhan) terbuka, panel companion diparkir sementara agar drawer tidak tertutup.

## 5. Mode Senyap

Mode Senyap menekan notifikasi secara global **tanpa menghapus** izin notifikasi per layanan.

- Klik tombol **☾** untuk membuka menu: **30 menit**, **1 jam**, **2 jam**, **Sampai besok pagi** (07:00), **Matikan**.
- Di Pengaturan → **Umum** → *Jadwal Tenang*, aktifkan jadwal, atur jam mulai/selesai, dan pilih hari: **Setiap hari**, **Hari kerja**, **Akhir pekan**, atau **Pilih hari** (checkbox Sen–Min).
- Badge angka pada ikon layanan dan inbox ikut disembunyikan selama Mode Senyap aktif.
- Tray → **Mode Senyap** melakukan hal yang sama dengan tombol ☾ (1 jam saat aktif, mati saat nonaktif).

## 6. Notifikasi

### Dari halaman ke inbox

Skrip `bridge/bridge.js` disuntikkan ke setiap halaman layanan. Skrip ini membungkus `Notification` dan `ServiceWorkerRegistration.showNotification` sehingga notifikasi yang dibuat halaman juga dilaporkan ke aplikasi. Laporan berbentuk `{v:1,t:"notif",title,body,tag}` dan hanya diterima jika versi `v` sama dengan `1`.

- Judul dibatasi 300 karakter, isi 1000 karakter, tag 200 karakter; pesan lebih dari 8192 karakter diabaikan.
- Notifikasi dengan **tag sama** pada layanan yang sama mengganti entri lama.
- Notifikasi identik (judul + isi sama) dalam **5 detik** dibuang sebagai duplikat.
- Riwayat dibatasi **200 entri**, disimpan ke `notifications.json` dengan penundaan 400 ms, dan di-flush saat aplikasi keluar.
- Sebelum `notifications.json` ditimpa, salinan valid terakhir disimpan ke `notifications.bak.json`. Bila berkas utama rusak atau hilang, riwayat dipulihkan dari salinan itu; **Hapus semua** juga menghapus salinan pemulihan.

### Memakai inbox

Klik tombol **☼** di sidebar. Entri dikelompokkan menurut hari dan dikelompokkan sebagai belum dibaca/sudah dibaca. Setiap kartu memiliki tombol **Tandai dibaca** / **Tandai belum dibaca**; membuka entri menandainya dibaca. Kolom **Cari notifikasi** dan filter status (**Semua**, **Belum dibaca**, **Sudah dibaca**) menyaring judul, isi, status, dan nama layanan tanpa mengubah riwayat. Notifikasi bertag yang diperbarui dianggap belum dibaca lagi. Menu `⋯` berisi **Tandai semua dibaca** (menampilkan **Urungkan** untuk mengembalikan status baca sebelumnya) dan **Hapus semua**; membuka inbox saja tidak lagi menandai semua entri dibaca.

### Izin per layanan

- Tombol **🔔** di bar atas: **Diizinkan** / **Ikuti bawaan** / **Ditolak** untuk layanan aktif.
- Panel Edit atau panel izin saat pertama kali membuka layanan juga mengatur **Mikrofon & kamera** dengan pilihan yang sama.
- Jika Mode Senyap aktif, izin notifikasi ditolak sementara di tingkat WebView, tetapi pengaturan per layanan tetap tersimpan.

## 7. Unduhan

- Setiap unduhan dari halaman layanan, popup tautan, atau pembaruan memakai dialog **Save As** native.
- Saat unduhan berjalan, muncul pill **"Mengunduh: nama …%"** di dekat bawah layar.
- Klik tombol **⇩** untuk membuka drawer **Unduhan**. Riwayat dikelompokkan menurut hari; UI menyimpan hingga 50 entri.
- Kolom **Cari unduhan** dan filter status (**Semua**, **Berjalan**, **Selesai**, **Bermasalah**) menyaring tampilan tanpa menghapus riwayat. Status *Berjalan* mencakup unduhan yang sedang berjalan, dijeda, atau terputus.
- Aksi untuk unduhan aktif: **Jeda**, **Batal**; untuk yang terjeda/terputus: **Lanjut** (jika bisa dilanjutkan), **Hapus**.
- Aksi untuk berkas selesai: **Buka file**, **Buka folder**, **Hapus**. Menghapus satu entri menampilkan **Urungkan** selama 8 detik.
- Berkas yang sudah dihapus dari disk ditandai *"Berkas tidak ditemukan"*. Unduhan yang sumber WebView-nya ditutup menjadi entri gagal/terputus, bukan proses menggantung.
- Menu `⋯` → **Periksa ulang berkas** mengulang pemeriksaan keberadaan semua berkas tanpa menutup drawer. **Hapus riwayat** mengosongkan daftar, bukan berkas di disk.

## 8. Kunci aplikasi (PIN / Windows Hello)

Di Pengaturan → **Keamanan**:

| Aksi | Penjelasan |
|---|---|
| **Pasang PIN** | PIN 4–6 digit angka. PIN tidak disimpan apa adanya; token acak 32 byte dibungkus DPAPI dengan PIN sebagai entropy, lalu disimpan di `ramerame.lock` |
| **Ubah PIN** | Perlu PIN lama + PIN baru |
| **Matikan kunci** | Perlu PIN; menghapus `ramerame.lock` dari konfigurasi |
| **Aktifkan / Matikan Windows Hello** | Membungkus token yang sama tanpa entropy; hanya bisa dibuka setelah persetujuan Hello |
| **Auto-kunci** | Matikan / 1 / 5 / 15 / 30 / 60 menit sesuai idle |

Kunci bisa dipicu manual dengan `Alt+Shift+L`, tray → **Kunci RameRame**, atau perintah `>Kunci RameRame` di palette. Layar kunci menutup semua WebView layanan; membuka kunci mengembalikannya.

**Remuk PIN:** setelah 5 kegagalan, percobaan ditolak selama 30 detik. Rem ini ada di UI **dan** di Rust, jadi memanggil perintah langsung tidak memotongnya.

> **Peringatan:** ini pengaman layar, **bukan enkripsi data**. Profil layanan tetap dapat dibaca oleh proses lain dengan hak pengguna yang sama. Jika PIN terlupa, jalan terakhir adalah menghapus kunci `ramerame.lock` dari `config.json` (lihat [Troubleshooting](troubleshooting.id.md)).

## 9. Adblock YouTube

Di Pengaturan → **Adblock**:

- Centang **Aktif** untuk menyuntikkan skrip pemblokir iklan hanya ke halaman `youtube.com` dan subdomainnya. Skrip bawaan tetap bekerja offline.
- **Cek sekarang** mengecek manifest GitHub satu kali per hari. Skrip yang diunduh diterima hanya jika SHA-256-nya cocok dengan pin yang ada di kode **dan** dengan manifest; jika tidak, pembaruan ditolak.
- Impor konfigurasi tidak bisa menyuntikkan skrip sembarangan karena aturan hash yang sama.

## 10. Pembaruan aplikasi

Tombol **⇧** di bar atas mengecek rilis terbaru GitHub (otomatis 5 detik setelah mulai, lalu tiap 6 jam). Jika ada versi baru:

| Tombol | Fungsi |
|---|---|
| **Unduh** | Mengunduh installer ke folder unduhan (memakai dialog Save As) |
| **Pasang** | Muncul setelah installer terunduh; menjalankan `.exe` lalu menutup aplikasi |
| **Browser** | Membuka halaman rilis di browser default |
| **Salin link** | Menyalin URL (misalnya pada popup tautan) |
| **Nanti** | Menutup panel |

Tidak ada *auto-updater* biner; pengguna yang menekan unduh lalu pasang.

## 11. Impor / ekspor konfigurasi

Di Pengaturan → **Data**:

- **Ekspor konfigurasi** menyimpan `ramerame-config.json` berisi `{ rev, data }` dengan hanya 24 kunci yang dikelola. Kunci `ramerame.lock` dan backup impor tidak ikut.
- Status penyimpanan di bagian **Data** menampilkan revisi dan error simpan; tombol **Coba simpan sekarang** muncul saat ada perubahan tertunda atau error simpan.
- **Impor konfigurasi** membaca berkas maks. **16 MB**, memvalidasi bentuknya, lalu menampilkan ringkasan perubahan (layanan ditambah/dihapus/diubah dan jumlah pengaturan lain yang berubah) sebelum mengganti seluruh pengaturan lokal. Sebelum impor atau pemulihan berikutnya, salinan `ramerame.preImportBackup` disimpan di localStorage (tidak diekspor).
- **Pulihkan cadangan pemulihan terakhir** dan **Pulihkan cadangan otomatis** memulihkan pengaturan dari salinan yang dipilih; kedua jalur menyimpan konfigurasi saat ini ke `ramerame.preImportBackup` lebih dulu sehingga pemulihan terakhir tetap bisa diurungkan. Pemulihan memakai jalur rekonsiliasi yang sama dengan impor.
- Validasi impor menolak: lebih dari **200 layanan**, nama/grup lebih dari **80 karakter**, URL lebih dari **2048 karakter**, id layanan bukan `[a-z0-9-]{1,64}`, atau URL bukan http/https. Warna yang tidak valid diganti `#262a33`.
- Profil login per layanan **tidak** dihapus saat impor.

## 12. Palette cepat

Tekan `Alt+Space` untuk membuka palette.

- Ketik nama layanan untuk mencari, lalu **Enter**.
- Hasil diurutkan menurut relevansi: nama yang sama persis atau berawalan kata kunci lebih dulu, lalu kecocokan di dalam nama, URL, dan kecocokan parsial. Layanan yang di-pin menang saat skornya sama.
- Awali dengan `>` untuk mode perintah. Perintah yang tersedia: Pengaturan, Kunci RameRame (jika PIN terpasang), Mode Senyap nyala/mati, Buka Notifikasi, Buka Unduhan, Cek update, Muat ulang layanan aktif, Tambah layanan, **Buka folder data**, Ekspor/impor konfigurasi, Mulai kelompok, Buka/keluar split view, Sembunyikan ke tray.
- Lima perintah yang terakhir dijalankan tersimpan lokal dan tampil paling atas saat mode perintah `>` masih kosong.
- `↑`/`↓` memilih, `Enter` menjalankan, `Esc` menutup.

## 13. Shortcut keyboard

Shortcut hanya terdaftar **selagi jendela RameRame mendapat fokus**, sehingga halaman layanan tetap menerima ketikan sendiri.

| Shortcut | Aksi |
|---|---|
| `Ctrl+1` … `Ctrl+9` | Buka layanan ke-1 … ke-9 (indeks dalam daftar) |
| `Alt+Space` | Buka palette cepat |
| `Ctrl+,` | Buka Pengaturan |
| `Alt+Shift+L` | Kunci aplikasi |
| `Esc` | Tutup panel atau drawer yang terbuka |
| `↑` / `↓` | Pindah antar ikon layanan atau baris daftar |

Pintasan yang sama ada di dalam aplikasi: **Pengaturan → Bantuan**, lengkap dengan versi terpasang.

## 14. Tray dan perilaku jendela

- Klik kiri ikon tray atau menu **Buka RameRame** → menampilkan jendela.
- **Mode Senyap** → toggle 1 jam/mati.
- **Kunci RameRame** → layar kunci (item hanya aktif jika PIN terpasang).
- **Keluar** → keluar secara tertib: notifikasi tertunda disimpan sinkron, WebView ditutup, proses berhenti setelah 1,2 detik.
- Menutup jendela dengan **X** menyembunyikan ke tray selama tray siap.

## 15. Ringkasan Pengaturan

| Bagian | Isi |
|---|---|
| **Layanan** | Cari/filter layanan (Semua, Aktif, Nonaktif, Dipin) lalu Edit, Pin, Nonaktifkan, Hapus, atau ubah urutan dengan ↑/↓ |
| **Umum** | Tampilkan nama, jadwal Tenang, Grup |
| **Keamanan** | PIN, Windows Hello, auto-kunci |
| **Tampilan** | Ukuran ikon: 40 / 48 / 56 px. Mode tema: **Ikuti sistem**, **Gelap**, atau **Terang** (pilihan tema disimpan lokal di perangkat, tidak ikut ekspor). |
| **Adblock** | Aktif/nonaktif, info versi, Cek sekarang |
| **Data** | Ekspor / impor konfigurasi dan status revisi/penyimpanan |
| **Diagnostik** | Ringkasan kesehatan WebView, penyimpanan lokal, kesalahan terbaru, dan status pembaruan; tombol Segarkan, Salin laporan, Buka folder data, Muat ulang konfigurasi, dan Coba simpan sekarang; diperbarui otomatis |

Catatan: opsi *"Mulai otomatis saat komputer menyala"* tersedia di Windows melalui Pengaturan → Umum; aplikasi menulis entri Registry Run pengguna saat ini. Di non-Windows opsi ini tidak tersedia.

Di Pengaturan → **Diagnostik**, RameRame membandingkan state layanan lokal dengan snapshot WebView dari shell. Pemeriksaan mencakup layanan nonaktif yang masih hidup, WebView tanpa entri layanan, layanan aktif yang belum berjalan, batas **Hidup bareng**, ketersediaan tray, kegagalan muat/simpan atau tulis localStorage, selisih revisi konfigurasi UI/disk, kegagalan pemeriksaan pembaruan, notifikasi utama yang hilang padahal cadangannya tersedia, dan kesalahan aksi dalam 15 menit terakhir. **Muat ulang konfigurasi** mencoba membaca ulang disk setelah muat gagal/timeout; **Coba simpan sekarang** memaksa penyimpanan tertunda tanpa menunggu jadwal ulang. Laporan hanya berisi id/nama layanan dan ukuran berkas, tanpa URL layanan atau isi halaman; **Salin laporan** menyalin teks ke clipboard untuk lampiran laporan bug.

## 16. Tips untuk pemula

1. Mulai dengan satu layanan (`Hidup bareng = 1`) agar memori ringan.
2. Pin layanan yang selalu dipakai supaya tidak dibuang LRU.
3. Jika URL ditolak, pastikan alamat diawali `http://` atau `https://`, bukan `file://` atau `javascript:`.
4. Klik kanan ikon layanan saat ingin menghapus — sesi login tetap aman.
5. Jangan simpan PIN di catatan; jika lupa, hapus `ramerame.lock` dari `config.json`.

English version: [User guide](user-guide.en.md).
