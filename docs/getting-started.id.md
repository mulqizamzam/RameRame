# Memulai RameRame

Panduan ini untuk pembaca yang belum pernah memakai RameRame. Kita akan menyiapkan lingkungan, menjalankan aplikasi, menambahkan layanan pertama, dan mengenal tombol yang paling sering dipakai.

> **Catatan penting:** target aplikasi adalah **Windows 10/11 + WebView2**. Installer rilis (NSIS `.exe` dan MSI) dihasilkan oleh build Windows; build lokal Windows sudah diverifikasi, sedangkan instalasi bersih di VM dan code signing masih menunggu untuk distribusi publik.

## 1. Pahami dulu apa yang Anda butuhkan

| Skenario | Yang dibutuhkan |
|---|---|
| Memakai installer jadi | Windows 10/11, WebView2 Runtime, file installer `.exe`/`.msi` |
| Membangun dari sumber | Windows 10/11, WebView2 Runtime, **Node.js 22**, **Rust stable**, koneksi internet untuk `npm install` |
| Cuma ingin menjalankan tes | Node.js + `rustc` saja; Windows tidak diperlukan |

Istilah cepat:

- **Tauri** = kerangka kerja yang memakai Rust untuk "shell" jendela dan HTML/JS untuk tampilan.
- **WebView2** = mesin browser Chromium bawaan Windows yang dipakai untuk menampilkan halaman layanan.
- **Profil** = folder penyimpanan cookie/login per layanan, terpisah satu sama lain.

Tidak ada akun, server, atau database yang harus disiapkan.

## 2. Dapatkan salinan kode

Unduh atau kloning repositori ke folder lokal. Tidak ada langkah konfigurasi rahasia; semua pengaturan ada di `package.json`, `tsconfig.json`, dan `src-tauri/tauri.conf.json`.

> Hindari menyimpan URL repositori yang menyertakan token akses pribadi di file yang ikut dibagikan.

## 3. Pasang dependensi

Buka terminal di folder proyek:

```bash
npm install
```

Ini memasang dua dependensi pengembangan: `@tauri-apps/cli` (perintah `tauri`) dan `typescript` (untuk `npm run typecheck`). `package-lock.json` mengunci versi persisnya; gunakan `npm ci` untuk pemasangan yang reproducible, dan `npm install` saat sengaja memperbarui lockfile.

## 4. Pastikan semuanya sehat (opsional, disarankan)

```bash
npm test
npm run lint
npm run typecheck
npm run check:build
```

Jika `npm test` lulus, Anda akan melihat baris seperti:

```
ok - frozen contract: 55 commands, 16 events, 24 config keys, version 0.16.1
test result: ok. 18 passed; 0 failed   # core
test result: ok. 6 passed; 0 failed    # util
ok - all 6 test gates passed
```

Artinya kontrak aplikasi masih sesuai dan logika inti berjalan.

## 5. Jalankan aplikasi

```bash
npm run tauri -- dev
```

Tauri menyusun shell Rust dan membuka jendela "RameRame". Pada peluncuran pertama, karena belum ada penanda onboarding, akan muncul panel **Tambah layanan** berisi 31 layanan bawaan.

### Masalah umum di Linux

`cargo build` penuh membutuhkan `gdk-3.0` (backend Linux Tauri). Jika tidak ada, build gagal. Itu bukan kerusakan kode — gunakan Windows untuk build GUI, atau cukup jalankan perintah tes di atas.

## 6. Tambahkan layanan pertama

1. Di panel **Tambah layanan**, ketik nama layanan di kolom pencarian, misalnya `WhatsApp`.
2. Klik ubin layanan. Layanan langsung dibuka dan menjadi aktif.
3. Masuk (login) seperti biasa di halaman tersebut. Sesi login tersimpan di profil layanan itu, bukan di server mana pun.

Alternatif: klik tombol **+** di sidebar kapan saja untuk membuka panel yang sama.

### URL sendiri

Jika layanan yang Anda cari tidak ada di katalog:

1. Buka panel **Tambah layanan**.
2. Isi **Nama** dan **URL** di bagian *URL sendiri*.
3. URL harus diawali `http://` atau `https://` (skema lain ditolak).
4. Klik **Tambah**.

## 7. Kenali antarmuka

### Sidebar (kiri)

| Tombol | Fungsi |
|---|---|
| Ikon layanan | Beralih ke layanan itu; klik kanan untuk Pin / Edit / Nonaktifkan / Duplikat / Hapus |
| **☰** | Daftar layanan (drawer kanan: cari, badge belum dibaca, pin, tombol Kelola/Tambah) |
| **+** | Tambah layanan |
| Lonceng | Inbox notifikasi |
| Panah bawah | Riwayat unduhan |
| Bulan | Mode Senyap |
| Panel | Split view (butuh jendela ≥ 1180 px logis) |
| Gerigi | Pengaturan |

Semua tombol memakai ikon SVG 44×44 px. Tema mengikuti Windows: gelap atau terang otomatis.

### Bar atas

| Kontrol | Fungsi |
|---|---|
| Nama layanan aktif | Menampilkan layanan yang sedang dibuka |
| **Hidup bareng** | Jumlah WebView yang hidup bersamaan: `1`, `2`, `3`, `5`, atau `∞` |
| **− / 100% / +** | Perkecil / reset 100% / perbesar zoom layanan aktif |
| ⟳ | Muat ulang layanan aktif |
| 🔔 | Izin notifikasi layanan aktif: Diizinkan / Ikuti bawaan / Ditolak |
| ⇧ | Cek pembaruan aplikasi |
| `RameRame v...` | Versi yang sedang berjalan |

### Menutup aplikasi

Tombol **X** pada jendela menyembunyikan aplikasi ke tray (proses tetap jalan). Untuk benar-benar keluar, klik kanan ikon tray → **Keluar**. Saat keluar, aplikasi menyimpan notifikasi tertunda lalu menutup WebView setelah jeda 1,2 detik.

## 8. Di mana data disimpan?

Semua berada di `%APPDATA%\id.ramerame.desktop\`:

| Berkas / folder | Isi |
|---|---|
| `config.json` | Snapshot pengaturan `{ rev, data }` |
| `config.bak.json` | Salinan terakhir yang valid, dibuat otomatis sebelum setiap simpan |
| `notifications.json` | Riwayat notifikasi (maks. 200) |
| `ramerame.log`, `ramerame.log.1` | Log operasional (rotasi 512 KB) |
| `window-state.json` | Ukuran dan posisi jendela |
| `profiles/<id-layanan>/` | Profil WebView2 per layanan (cookie, login, cache) |

Kunci `ramerame.lock` (kunci PIN) ada di dalam `config.json` sebagai kunci tingkat atas, **bukan** di dalam `data`, dan tidak pernah ikut diekspor.

## 9. Langkah berikutnya

- [Panduan pengguna](user-guide.id.md) — penjelasan lengkap semua fitur.
- [Referensi teknis](reference.id.md) — daftar perintah, event, dan kunci konfigurasi.
- [Troubleshooting](troubleshooting.id.md) — jika sesuatu tidak berjalan.

English version: [Getting started](getting-started.en.md).
