# Arsitektur & Pengembangan RameRame

Dokumen ini menjelaskan bagaimana kode disusun dan bagaimana data mengalir. Pembaca sebaiknya sudah membaca [Memulai](getting-started.id.md) dan [Panduan pengguna](user-guide.id.md).

## 1. Gambaran besar

Aplikasi terdiri dari empat lapis:

```
Halaman layanan (web)
   │  bridge/bridge.js → {v:1,t:"hello"|"notif"|"pagepointer"}
   ▼
Shell Rust (Tauri 2)     ← src-tauri/src/*.rs
   │  invoke / event (IPC)
   ▼
UI lokal (ES module)     ← ui/js/*.js, ui/index.html
   │  localStorage working copy → {rev,data} → config.json
   ▼
Domain core (std-only)   ← src-tauri/core/mod.rs
```

Prinsip utama: **keputusan bisnis ada di `core/mod.rs` yang murni Rust standar**, sehingga bisa diuji dengan `rustc --test` tanpa Tauri, tanpa Windows, tanpa WebView2. File di `src-tauri/src/` hanya "shell" yang memanggil keputusan itu dan berbicara dengan sistem operasi.

Lapis UI memakai ES module native — **tidak ada framework dan tidak ada bundler**. `ui/js/core.js` sengaja bebas DOM dan IPC agar bisa dipakai bersama tes Node.

## 2. Peta file

| Path | Peran |
|---|---|
| `ui/index.html` | Struktur antarmuka statis (sidebar, topbar, panel, drawer, layar kunci) |
| `ui/style.css` | Gaya visual; variabel `--svc` / `--svc-sm` diatur dari JS |
| `ui/icons.js` | `ICON_PATHS` (path ikon merek) dan `GLYPHS` (SVG) |
| `ui/js/core.js` | Helper murni: validasi, mute, PIN, adblock pin, `validateImport`, 24 `CFG_KEYS` |
| `ui/js/store.js` | State global `S`, akses localStorage, hydrasi, debounce simpan, katalog 31 layanan |
| `ui/js/main.js` | Boot: wiring chrome, event, split, lock, settings, updater; restore sesi |
| `ui/js/services.js` | CRUD layanan, switch, grup, panel edit/izin, menu konteks |
| `ui/js/panels.js` | Mesin satu panel/drawer, scrim, konfirmasi, dismiss |
| `ui/js/ui.js` | Toast, ikon, ubin, daftar grup unik |
| `ui/js/notifications.js` | Inbox, badge, event `notif-added` / `page-pointer` |
| `ui/js/downloads.js` | Drawer unduhan, event progres, deteksi berkas stale |
| `ui/js/mute.js` | Model Mode Senyap + ticker 30 detik |
| `ui/js/split.js` | Chrome split view, companion, pembagi, gate |
| `ui/js/lock.js` | Layar kunci, PIN/Hello, idle, brake UI |
| `ui/js/updater.js` | Cek rilis GitHub, unduh/pasang, cek adblock + hash |
| `ui/js/quick.js` | Palette `Alt+Space`, mode perintah `>` |
| `ui/js/settings.js` | Delapan bagian pengaturan, ekspor/impor |
| `ui/js/health.js` | Pembangun laporan kesehatan murni (tanpa DOM/IPC) + format teks |
| `ui/js/diagnostics.js` | Panel Diagnostik: minta snapshot `app_health`, render, salin laporan |
| `bridge/bridge.js` | Sisi halaman: membungkus Notification & showNotification, kirim laporan |
| `adblock/youtube.js`, `adblock/manifest.json` | Skrip bawaan + versi/hash |
| `src-tauri/core/mod.rs` | Layout, LRU, dedupe notifikasi, snapshot config, validasi + 15 tes |
| `src-tauri/src/state.rs` | `AppState`: kumpulan Mutex/Atomic untuk layanan, policy, bridge, layout, notice, download, lock, adblock |
| `src-tauri/src/lib.rs` | Builder Tauri, plugin, setup, 55 command, event window/tray, shutdown |
| `src-tauri/src/commands.rs` | 36 command tipis untuk layanan, split, popup, berkas, adblock, config, kesehatan |
| `src-tauri/src/health.rs` | Snapshot kesehatan shell read-only: WebView, bridge, unduhan, lock, ukuran berkas + 1 tes |
| `src-tauri/src/lifecycle.rs` | Buat WebView, LRU, popup tautan, tray, shutdown |
| `src-tauri/src/layout.rs` | Terapkan `core::compute_layout` ke WebView native + gate |
| `src-tauri/src/bridge.rs` | Penerima WebMessage WebView2 (khusus Windows) |
| `src-tauri/src/downloads.rs` | Save As, observer progres, cancel/pause/resume/forget (6 command) |
| `src-tauri/src/notifications.rs` | Parse laporan bridge, simpan, 2 command |
| `src-tauri/src/config.rs` | `config.json` `{rev,data}`, backup, lock key, 23 kunci |
| `src-tauri/src/lock.rs` | DPAPI, Hello, 11 command, brake Rust, idle watcher |
| `src-tauri/src/shortcuts.rs` | Daftar shortcut + dispatch event |
| `src-tauri/src/util.rs` | Log, atomic write, debounce bersama + 3 tes |
| `src-tauri/tauri.conf.json` | Identitas `id.ramerame.desktop`, versi, CSP, bundle NSIS/MSI |
| `src-tauri/capabilities/default.json` | IPC hanya untuk webview `ui` |
| `src-tauri/Cargo.toml`, `Cargo.lock` | Dependensi Rust, pinned |
| `tests/contracts.mjs` | Bandingkan kontrak dengan repo asli (path absolut) |
| `tests/parity.mjs` | Kasus perilaku logika browser |
| `tests/config-flow.mjs` | Integrasi localStorage ↔ config via stub IPC |
| `tests/lint.mjs` | Invariant: tanpa eval, tanpa inline handler, CSP, capability |
| `benches/perf.rs` | Mikrobenchmark std-only |
| `.github/workflows/qa.yml` | QA Ubuntu + `cargo check` Windows |
| `.github/workflows/release.yml` | Bangun NSIS/MSI Windows untuk tag `v*` |

## 3. Urutan startup

**Rust (`lib.rs` setup):**

1. Inisialisasi log di `app_data_dir`, tulis `startup` dan `health-config-ok|health-config-empty`.
2. Buat `Window` biasa bernama `main` (bukan `WebviewWindow`, karena hanya `Window` yang mendukung `add_child` untuk WebView native).
3. Daftarkan shortcut global; muat ukuran jendela dari `window-state.json`.
4. Hitung `layout::gate` berdasarkan jendela + monitor.
5. Muat notifikasi dari disk; tulis `health-notices-*`.
6. Tambahkan child webview `ui` dari `index.html` — **satu-satunya webview dengan izin IPC**.
7. Pasang download handler & observer, atur direktori unduhan.
8. Bangun tray; jika PIN terkonfigurasi, segarkan tray; mulai idle watcher.

**UI (`main.js boot`):**

1. `applyDiskConfig()` — ambil `load_config` dengan race timeout 800 ms.
2. `hydrate()` dari localStorage, lalu render semua.
3. Wire chrome, event, split, lock, settings, download, notifikasi, quick, updater, mute ticker.
4. Ambil `split_gate`, dorong adblock, max alive, pin, policy, lock idle ke Rust.
5. `initGate()` — jika PIN ada, tampilkan layar kunci.
6. Jalankan pinned services secara hidden; restore layanan terakhir & split jika pengguna sudah onboarding.
7. Jadwalkan cek update (5 detik, lalu 6 jam) dan adblock (1 hari).

## 4. Siklus hidup WebView

- Label WebView layanan: `service-<id>`; popup tautan: `link-popup`; UI: `ui`.
- Setiap layanan mendapat folder profil `profiles/<id>/` melalui `WebviewBuilder::data_directory`.
- WebView tidak aktif diparkir di `PARK_POS = -32000` oleh `core::compute_layout` — tidak `hide()`, agar halaman tidak throttled dan sesi terjaga.
- `lifecycle::switch` membuat WebView jika belum ada, menyesuaikan zoom, menandai MRU, menerapkan layout, lalu memanggil eviction.
- `lifecycle::evict` memilih korban lewat `core::eviction_victim` dengan perlindungan: pin, panel split aktif+companion, dan sumber unduhan aktif.
- `close_webview` menutup WebView tetapi **menjaga profil**; `close_service` (dipakai hanya untuk penghapusan profil eksplisit) menghapus folder dengan retry 5×2 detik.
- `on_new_window` menolak jendela baru dan mengirim event `link-clicked`; UI membuka `link-popup` native.
- Saat `ExitRequested`, `lifecycle::shutdown` mem-flush notifikasi, menutup WebView `service-*` dan `link-popup`, lalu `exit(0)` setelah 1200 ms.

## 5. Layout dan gate

`src-tauri/core/mod.rs` berisi konstanta geometri:

| Konstanta | Nilai |
|---|---|
| `SIDEBAR_W` | 76 |
| `TOPBAR_H` | 44 |
| `LINKBAR_H` | 40 |
| `DIVIDER_W` | 6 |
| `MIN_PANE_W` | 400 |
| `PARK_POS` | -32000 |
| `DRAWER_W` | 380 |
| `MIN_WINDOW_LOGICAL_W` | 1180 |
| `MIN_MONITOR_LOGICAL_W` | 1280 |

`compute_layout(LayoutInput) -> Vec<Placement>` memutuskan posisi, ukuran, dan visibilitas. `layout::apply` hanya menjalankan keputusan itu ke `set_position`/`set_size`/`show`/`hide`. Gate split dihitung ulang dengan debounce 150 ms saat jendela di-resize atau dipindah; event `split-gate` dikirim hanya saat nilainya berubah.

## 6. Alur konfigurasi

```
UI: localStorage (23 CFG_KEYS)
   │ scheduleSave(): debounce 250 ms, serialkan + koalesce, rev += 1
   ▼ invoke("save_config", {data: JSON.stringify({rev,data})})
Rust: config::save_snapshot
   ├─ pertahankan ramerame.lock dari file lama
   ├─ backup_existing() → config.bak.json
   └─ atomic_write() → config.json
```

Saat startup, `config::load_text` memakai `config.json` jika JSON valid; jika tidak, memakai `config.bak.json` dan menulis log `config-recovered-from-backup`. `apply_snapshot`/`newer_snapshot` hanya menerima snapshot dengan `rev` lebih besar dan membuang kunci di luar daftar yang dikelola. `ramerame.lock` tidak pernah masuk ke snapshot UI maupun ekspor.

`store.js` menyimpan `ramerame.cfgRev` di localStorage sebagai penanda revisi lokal; kunci itu **bukan** salah satu dari 23 kunci yang disalin ke `config.json`.
Hanya satu panggilan `save_config` yang berjalan pada satu waktu; perubahan selama
penulisan digabung ke snapshot berikutnya, kegagalan dicoba ulang dengan backoff
eksponensial berbatas, dan `pagehide`/visibility tersembunyi segera mem-flush simpanan
atau retry yang tertunda. Kegagalan kuota/keamanan localStorage dicatat, bukan dibuang.

## 7. Alur notifikasi

```
Halaman web → bridge.js → postMessage {v:1,t:"notif",...}
   ▼ WebView2 WebMessageReceived (Windows)
bridge::attach → notifications::handle_message
   ├─ tolak >8192 byte / v≠1 / t tidak dikenal
   ├─ core::record_notice (tag replace, dedupe 5 s)
   ├─ cap_notices(200)
   ├─ emit "notif-added" jikaAdded
   └─ debounce 400 ms → notifications.json
UI: listen("notif-added") → inboxItems, badge
```

`pagepointer` diterjemahkan menjadi event `page-pointer` **hanya jika drawer sedang terbuka**; UI memakainya untuk menutup drawer saat pengguna mengklik halaman. `hello` diterima tetapi tidak melakukan apa-apa (hanya sebagai sinyal liveness).

## 8. Unduhan

`downloads::handler` memakai dialog Save As native (`rfd`/WebView2). Progres hanya **diamati** (observe-only), bukan dijalankan oleh aplikasi. Event yang dipancarkan: `download-started`, `download-progress` (id, source, name, path, received, total, status, can_resume, reason), `download-finished`, `download-orphaned`. Command: `download_cancel`, `download_pause`, `download_resume`, `download_live_ids`, `download_forget`, `files_exist`. Baris yang sumbernya hilang diubah menjadi gagal/terputus agar tidak menggantung.

## 9. Kunci dan keamanan

- **PIN:** token acak 32 byte dari `BCryptGenRandom`, dibungkus `CryptProtectData` (DPAPI) dengan PIN sebagai entropy. PIN tidak pernah disimpan. `lock_change`, `lock_disable`, `lock_hello_setup`, `lock_verify`, `lock_hello_verify` semuanya memakai `rate_limit` dan `note_failure`.
- **Brake:** 5 kegagalan → 30 detik, di UI dan Rust (`PIN_FAILURE_LIMIT`, `PIN_COOLDOWN_MS`).
- **Hello:** token yang sama dibungkus tanpa entropy, hanya bisa dibuka setelah `RequestVerificationForWindowAsync` disetujui.
- **IPC least privilege:** `capabilities/default.json` hanya mencantumkan `webviews: ["ui"]`, bukan `windows: ["main"]`; aturan window juga akan mencocokkan child webview, sehingga halaman layanan tidak mendapat izin IPC.
- **CSP** di `tauri.conf.json`: `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-src 'none'`; GitHub hanya di `connect-src`. Tidak ada script inline atau inline event handler (`tests/lint.mjs` memeriksanya).
- **Validasi:** id `[a-z0-9-]{1,64}`, URL http/https, warna hex, batas impor (200 layanan, 80/2048 karakter, 16 MB).
- **Adblock:** hash SHA-256 tunggal `bff65e75...123f` dipakai oleh UI, import guard, dan tes. Skrip tanpa hash cocok ditolak; manifest lama tanpa `sha256` masih diterima asal hash skrip cocok dengan pin.
- **No eval:** `tests/lint.mjs` melarang `eval(`, `new Function(`, URL `javascript:`, dan PAT GitHub di teks yang dilacak.

## 9.1 Diagnostik lokal

`app_health` adalah command read-only yang mengumpulkan fakta otoritatif dari shell tanpa mengubah berkas atau memancarkan event: daftar id WebView hidup, layanan aktif/pendamping, jumlah pin, batas `Hidup bareng`, jumlah bridge terpasang, unduhan aktif, notifikasi tersimpan, status tray/split/kunci, serta keberadaan dan ukuran `config.json`, `notifications.json`, backup, dan log. Tidak ada URL, isi halaman, atau kredensial dalam snapshot.

UI memisahkan dua lapis: `ui/js/health.js` adalah fungsi murni yang membandingkan snapshot shell dengan state UI (layanan, pin, nonaktif, unduhan berjalan, kesalahan terbaru, status muat/simpan, revisi konfigurasi UI vs disk, kegagalan tulis localStorage, dan hasil pemeriksaan pembaruan terakhir) lalu menghasilkan pemeriksaan dan laporan teks; `ui/js/diagnostics.js` hanya merender dan menyalin laporan sekaligus menyegarkannya otomatis saat terlihat. `store.js` menyimpan hingga 20 kesalahan aksi terakhir di memori dan status muat/simpan konfigurasi, sehingga masalah yang sebelumnya hanya muncul sebagai toast singkat bisa diperiksa ulang. Penyalinan memakai Clipboard API dengan fallback textarea sementara. Kapabilitas ini menjadi dasar untuk pemantauan, pemulihan otomatis, dan pengelolaan sumber daya berikutnya tanpa menambah event atau kunci konfigurasi.

## 10. Pengujian dan CI

| Perintah | Yang diuji |
|---|---|
| `npm test` | `contracts.mjs`, `parity.mjs`, `config-flow.mjs`, `test:core`, `test:util` |
| `npm run lint` | Invariant + `node --check` semua JS |
| `npm run typecheck` | `tsc` dengan `checkJs` ketat pada `core.js` |
| `npm run check:build` | `cargo metadata --offline --locked` + `rustfmt --check` |
| `npm run bench` | `rustc -O benches/perf.rs` |

CI `qa.yml` menjalankan semua perintah di Ubuntu (Node 22 + rustfmt) dan `cargo check --locked` di Windows. `release.yml` membangun NSIS/MSI di Windows dan meng-upload aset hanya untuk tag `v*`.

`tests/contracts.mjs` membaca repositori asli dari path absolut `/home/administrator/workspace/Sodium/`. Karena itu, menambah/menghapus command atau kunci konfigurasi akan membuat tes gagal sampai repositori asli ikut diperbarui. Ini disengaja: kontrak publik dipakai sebagai patokan.

## 11. Cara menambah sesuatu (untuk pemula)

**Menambah layanan katalog:** tambahkan entri di `CATALOG` (`ui/js/store.js`) dengan `id`, `name`, `url`, `brand` atau `glyph`, dan `color`. Jika memakai `brand`, pastikan `ICON_PATHS[brand]` ada di `ui/icons.js`. Perbarui `tests/parity.mjs` yang memeriksa jumlah 31 entri.

**Menambah kunci konfigurasi:** daftarkan di `CFG_KEYS` (`ui/js/core.js`) **dan** `config.rs`, lalu sesuaikan `hydrate()`/`scheduleSave()` di `store.js`. Perbarui ekspektasi tes paritas.

**Menambah command:** tulis `#[tauri::command]` di module yang sesuai, daftarkan di `invoke_handler!` pada `lib.rs`, panggil dari UI dengan `invoke(name, args)`, lalu perbarui `tests/contracts.mjs` dan repositori asli.

**Mengubah aturan domain:** ubah fungsi di `core/mod.rs`, jalankan `npm run test:core`, lalu pastikan shell di `src-tauri/src/` masih memakai fungsi itu (jangan men-duplikasi logika di shell).

## 12. Batasan verifikasi

- `npm test`, `lint`, `typecheck`, `check:build`, `coverage`, dan `bench` lulus di host ini.
- `cargo build --release --features tauri/custom-protocol` berhasil di WSL2 (GTK tersedia); build Windows NSIS + MSI juga berhasil. Host Linux tanpa `gdk-3.0` tetap tidak bisa build GUI.
- Perilaku Windows (WebView2 COM, Hello, tray) dan kesetaraan visual belum diverifikasi otomatis.

English version: [Architecture](architecture.en.md).
