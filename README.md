# RameRame — Dokumentasi Pemula

RameRame adalah **implementasi ulang modular (clean-room)** dari shell desktop Sodium. Repositori asli tidak disentuh; direktori ini adalah implementasi "saudara" yang dibangun dari perilaku yang diamati. Tujuannya: tetap 100% kompatibel dari sisi kontrak (nama perintah, nama event, bentuk konfigurasi, protokol jembatan), dengan struktur kode yang lebih mudah diuji dan dipelihara.

Versi saat ini: **0.16.1**. Lisensi: **MIT**.

## Untuk siapa dokumentasi ini?

Pemula yang ingin:

- memahami apa aplikasi ini tanpa membaca kode Rust/JavaScript dulu;
- menginstal, menjalankan, dan memakainya sehari-hari;
- mengubah atau memperpanjangnya dengan aman;
- mencari arti istilah seperti *WebView*, *IPC*, *config rev*, atau *LRU*.

Mulai dari [panduan memulai](docs/getting-started.id.md), lalu [panduan pengguna](docs/user-guide.id.md). Jika Anda ingin tahu "kenapa kodenya begini", baca [arsitektur](docs/architecture.id.md).

## Singkatnya: apa yang dilakukan aplikasi ini?

> **Slot rilis kosong.** Repositori belum memiliki halaman unduhan biner tetap; installer Windows `.exe` dan `.msi` dibangun dari sumber (`npm run tauri -- build --bundles nsis,msi`).

RameRame membuka banyak layanan web (WhatsApp, Telegram, YouTube, Gmail, dan 27 lainnya) di dalam **satu jendela desktop**, masing-masing berupa WebView tersendiri dengan profil login sendiri.

- Satu layanan aktif di tengah; layanan lain "diparkir" di koordinat `-32000` (masih hidup, bukan ditutup) sehingga sesi login dan halaman tetap berjalan.
- Jumlah WebView yang hidup diatur oleh **"Hidup bareng"** (default `1`; `∞` = tanpa batas).
- Notifikasi halaman dikumpulkan ke inbox lokal, bukan dikirim ke server mana pun.
- Tidak ada server, database, akun, atau telemetri. Semua data ada di komputer pengguna.

## Fitur utama

| Fitur | Penjelasan singkat |
|---|---|
| 31 layanan bawaan | Katalog siap pakai + layanan URL sendiri (http/https) |
| Manajemen layanan | Tambah, edit, pin, nonaktifkan, duplikat, hapus, grup; daftar layanan dalam drawer dengan pencarian dan badge |
| Multi-WebView | Satu WebView aktif, sisanya diparkir; LRU membuang yang paling lama tak dipakai |
| Split view | Dua panel bersebelahan (hanya jika jendela ≥ 1180 dan monitor ≥ 1280 px logis) |
| Mode Senyap | Manual (30 mnt/1 jam/2 jam/sampai pagi) atau jadwal harian |
| Tema | Gelap dan terang, mengikuti pengaturan Windows |
| Inbox notifikasi | Riwayat hingga 200 entri, deduplikasi menurut tag/isi |
| Unduhan | Save As native, progres, jeda/lanjutkan/batalkan, riwayat |
| Kunci aplikasi | PIN 4–6 digit (DPAPI) + opsional Windows Hello; bukan enkripsi data |
| Adblock YouTube | Skrip bawaan + pembaruan yang Divalidasi dengan SHA-256 |
| Pembaruan aplikasi | Cek rilis GitHub, unduh installer, pasang via tombol |
| Impor/ekspor | Snapshot JSON maks. 16 MB dengan cadangan pemulihan sebelum impor/pemulihan dan pemulihan satu klik |
| Shortcut | `Ctrl+1..9`, `Alt+Space`, `Ctrl+,`, `Alt+Shift+L` |
| Tray | Buka, Mode Senyap, Kunci, Keluar; tombol close menyembunyikan ke tray |

## Kontrak yang diverifikasi

`npm test` (lulus di host ini) memastikan:

- **55** perintah Tauri: 53 nama asli tetap ada, ditambah command aditif yang kompatibel;
- **16** nama event dengan bentuk payload yang sama;
- **23** kunci konfigurasi dengan bentuk `config.json` `{ rev, data }`;
- laporan jembatan: `{v:1,t:"hello"|"notif"|"pagepointer"}`;
- versi `0.16.1`;
- 18 tes inti Rust + 5 tes utilitas Rust + 28 tes pustaka Rust total + tes logika browser + alur konfigurasi.

## Persyaratan

| Keperluan | Detail |
|---|---|
| Menjalankan aplikasi (release) | Windows 10/11 dengan WebView2 Runtime. Installer belum ditandatangani. |
| Membangun dari sumber | Node.js 22 (versi CI), Rust stable, Tauri CLI (`@tauri-apps/cli`), Windows untuk build GUI. |
| Menguji tanpa Windows | Node + `rustc` cukup untuk `npm test`, `lint`, `typecheck`, `check:build`, `bench`. |

Di lingkungan pengembangan ini (WSL2) `cargo build --release --features tauri/custom-protocol` untuk Linux berhasil (±2 mnt). Host Linux tanpa GTK dev (`gdk-3.0`) tetap tidak bisa build GUI; target rilis resmi tetap Windows.

## Mulai cepat

```bash
npm install
npm test              # kontrak, logika browser, alur config, tes Rust
npm run lint           # invariant + node --check
npm run typecheck      # checkJs ketat pada ui/js/core.js
npm run check:build   # metadata Cargo terkunci + rustfmt --check
npm run coverage      # cakupan baris UI dari gate Node (V8)
npm run bench          # mikrobenchmark std-only
npm run tauri -- dev   # jalankan aplikasi (butuh toolchain Tauri)
```

Build installer Windows: `npm run tauri -- build --bundles nsis,msi`.

Ikon aplikasi sudah tersedia di `src-tauri/icons/` (dibuat dari `icon-source.png`). Jika ikon sumber diubah, jalankan ulang `npm run tauri -- icon icon-source.png`.

## Peta dokumentasi

| Dokumen | Isi |
|---|---|
| [Memulai](docs/getting-started.id.md) | Instal, pertama kali jalan, layanan pertama |
| [Panduan pengguna](docs/user-guide.id.md) | Semua fitur yang terlihat pengguna |
| [Arsitektur & pengembangan](docs/architecture.id.md) | Modul, alur data, keamanan, build, CI |
| [Referensi teknis](docs/reference.id.md) | 60 perintah, 16 event, 24 kunci config, protokol bridge |
| [Troubleshooting & FAQ](docs/troubleshooting.id.md) | Masalah umum, pemulihan, batasan |
| [Glosarium](docs/glossary.id.md) | Istilah untuk pemula |
| [Operasi (existing)](docs/OPERATIONS.md) | Catatan operasional ringkas dalam bahasa Inggris |
| [Performa](docs/PERFORMANCE.md) | Baseline vs sesudah, benchmark, percobaan yang di-revert |

English version: [README.en.md](README.en.md).

## Struktur proyek (ringkas)

```
README.md                 dokumentasi ini (Indonesia)
README.en.md              versi Inggris
package.json              skrip npm, versi, dependensi dev
tsconfig.json             checkJs ketat untuk ui/js/core.js
ui/                       frontend ES module, tanpa framework/bundler
  index.html              seluruh struktur antarmuka (HTML statis)
  style.css               gaya visual
  icons.js                path ikon merek + glyph SVG
  js/                     logika UI (core.js murni, tanpa DOM/IPC)
bridge/bridge.js          sisi halaman: {v:1,t:...} → host WebView2
adblock/                  youtube.js + manifest.json (SHA-256 pin)
src-tauri/
  tauri.conf.json         identitas aplikasi, CSP, bundling
  capabilities/default.json  IPC hanya untuk webview "ui"
  Cargo.toml / Cargo.lock dependensi Rust (terkunci)
  core/mod.rs             logika domain std-only + 18 unit test
  src/                    shell platform (Rust)
tests/                    kontrak, paritas, alur config, lint
benches/perf.rs           benchmark std-only
.github/workflows/        QA (Ubuntu+Windows) dan rilis (Windows)
docs/                     dokumentasi bilingual + OPERATIONS.md
```

## Verifikasi yang sudah dilakukan

- `npm test` → lulus (`TEST_EXIT:0`), termasuk 18/18 tes `core` dan 6/6 tes `util`; `cargo test --lib` → 29/29 lulus.
- `node --check` untuk semua file JS → lulus lewat `npm run lint` di CI.
- `cargo check --release` untuk target Windows → lulus (Rust 1.100.1, MSVC toolchain).
- Installer NSIS dibangun di Windows 10/11: `RameRame_0.16.1_x64-setup.exe` (2,2 MiB), dipasang senyap, aplikasi terbuka dengan jendela "RameRame" dan menulis `ramerame.log` (`startup`, `health-config-ok/empty`).

## Belum diverifikasi

- Alur interaktif level browser sudah diuji otomatis dengan Playwright (`npm run test:ui`); alur dengan WebView2 native, tray, dan login layanan nyata belum tercakup.
- Prompt Windows Hello dan callback COM WebView2 hanya terverifikasi saat aplikasi terbuka, bukan per fitur.
- Kesetaraan visual penuh: UI fungsional setara, tetapi memakai DOM/CSS dan ES module yang lebih sederhana daripada skrip 4.935 baris asli.
- Bundle MSI (`--bundles msi`) sudah dibangun (3,4 MiB) bersama NSIS (2,2 MiB); isi aset UI terverifikasi tertanam di `ramerame.exe`. Instalasi MSI di Windows bersih belum diuji.

## Lisensi

MIT — lihat [LICENSE](LICENSE). Copyright (c) 2026 Mulqizamzam.
