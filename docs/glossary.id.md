# Glosarium RameRame

Istilah yang sering muncul di kode dan dokumentasi, dijelaskan untuk pemula.

| Istilah | Arti sederhana | Tempat muncul |
|---|---|---|
| **Tauri** | Kerangka kerja untuk aplikasi desktop: shell Rust + antarmuka web | `src-tauri/` |
| **WebView2** | Mesin browser Chromium dari Windows yang dipakai untuk menampilkan halaman | Windows runtime |
| **WebView** | Satu "jendela browser" internal di dalam jendela aplikasi; tiap layanan punya satu | `src-tauri/src/lifecycle.rs` |
| **IPC** | Cara UI web berbicara dengan shell Rust (invoke & event) | `ui/js/store.js`, `lib.rs` |
| **invoke** | Panggilan dari UI ke perintah Rust | `invoke("nama", args)` |
| **event** | Pesan dari Rust ke UI (atau antar bagian UI) | `listen("nama", fn)` |
| **command** | Fungsi Rust yang bisa dipanggil UI; ada 53 di aplikasi ini | `commands.rs`, `lib.rs` |
| **bridge** | Skrip kecil yang disuntikkan ke halaman layanan untuk meneruskan notifikasi ke aplikasi | `bridge/bridge.js` |
| **laporan bridge** | Pesan `{v:1,t:"hello"|"notif"|"pagepointer"}` dari halaman ke host | `bridge/bridge.js` |
| **config rev** | Nomor revisi konfigurasi; snapshot dengan `rev` lebih besar yang menang | `{rev,data}` |
| **snapshot** | Salinan lengkap pengaturan berisi `rev` dan `data` | `config.json`, ekspor |
| **CFG_KEYS** | Daftar 23 kunci konfigurasi yang dikelola aplikasi | `ui/js/core.js`, `config.rs` |
| **localStorage** | Penyimpanan sementara di browser/webview; working copy sebelum ditulis ke disk | `ui/js/store.js` |
| **hydrate** | Mengisi state UI dari localStorage saat aplikasi mulai | `store.js::hydrate()` |
| **profil** | Folder `profiles/<id>/` berisi cookie/login/cache per layanan | `%APPDATA%\id.ramerame.desktop\` |
| **LRU** | *Least Recently Used* — aturan membuang WebView yang paling lama tak dipakai | `core::eviction_victim` |
| **MRU** | *Most Recently Used* — daftar WebView diurutkan dari yang terakhir dipakai | `state::Services.alive_mru` |
| **diparkir** | WebView tidak aktif ditempatkan di koordinat `-32000`, tetap hidup | `PARK_POS` |
| **eviction** | Proses membuang WebView saat jumlahnya melebihi `maxAlive` | `lifecycle::evict` |
| **pin** | Menandai layanan agar dikecualikan dari LRU dan dijalankan saat startup | `set_pinned` |
| **split view** | Dua panel layanan berdampingan | `ui/js/split.js` |
| **companion** | Layanan di panel kanan saat split view | `split_set_companion` |
| **gate** | Syarat yang harus terpenuhi: jendela ≥1180 dan monitor ≥1280 px logis | `core::compute_split_gate` |
| **drawer** | Panel samping untuk inbox notifikasi atau daftar unduhan | `ui/js/panels.js` |
| **scrim** | Lapisan gelap di belakang panel dialog | `ui/index.html` |
| **CSP** | *Content Security Policy* — aturan yang membatasi sumber script/koneksi | `tauri.conf.json` |
| **capability** | Izin IPC; di sini hanya webview `ui` yang boleh memakainya | `capabilities/default.json` |
| **DPAPI** | API Windows untuk melindungi data memakai akun pengguna; dipakai untuk token PIN | `lock.rs` |
| **Windows Hello** | Persetujuan biometrik/PIN OS; di sini membuka token DPAPI tanpa entropy | `lock_hello_verify` |
| **entropy** | Data tambahan untuk DPAPI; pada PIN, digit PIN itu sendiri | `protect(token, pin)` |
| **brake PIN** | Penguncian 30 detik setelah 5 kali PIN salah | `PIN_FAILURE_LIMIT` |
| **debounce** | Menunda penulisan sampai aktivitas berhenti; yang terakhir yang dijalankan | `util::debounced` |
| **atomic write** | Menulis ke file sementara lalu `rename`, supaya tidak ada file setengah tertulis | `util::atomic_write` |
| **backup** | `config.bak.json`, salinan terakhir yang valid sebelum simpan | `config::backup_existing` |
| **adblock pin** | Hash SHA-256 tetap yang harus cocok sebelum skrip adblock diterima | `ADBLOCK_SHA256` |
| **SHA-256** | Fungsi hash untuk memverifikasi isi berkas/skrip | `ui/js/updater.js` |
| **katalog** | Daftar 31 layanan bawaan yang bisa ditambahkan sekali klik | `store.js::CATALOG` |
| **brand / glyph** | Sumber ikon: jalur ikon merek atau SVG sederhana | `ui/icons.js` |
| **zoom** | Skala tampilan halaman layanan, per layanan | `set_service_zoom` |
| **Mode Senyap** | Penekanan notifikasi global, manual atau terjadwal | `ui/js/mute.js` |
| **onboarded** | Penanda bahwa pengguna sudah memilih layanan pertama | `ramerame.onboarded` |
| **Clean-room** | Implementasi ulang dari perilaku yang diamati, bukan salinan kode asli | `README.md` |

English version: [Glossary](glossary.en.md).
