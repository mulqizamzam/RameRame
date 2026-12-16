# Referensi Teknis RameRame

Daftar lengkap kontrak publik: 60 perintah Tauri, 16 event, 24 kunci konfigurasi, protokol bridge, berkas data, dan konstanta. Semua angka di sini diverifikasi oleh `npm test`.

## 1. 60 perintah Tauri

Semua perintah dipanggil dari UI dengan `invoke(nama, args)`. Argumen memakai `snake_case` sesuai tanda tangan Rust.

### Layanan dan siklus hidup (12)

| Perintah | Argumen | Hasil / catatan |
|---|---|---|
| `switch_service` | `id`, `url` | Buka WebView layanan, jadikan aktif, jalankan LRU |
| `start_service_hidden` | `id`, `url` | Buat WebView tanpa menjadikannya aktif (dipakai pinned/grup) |
| `set_services_visible` | `visible` | Tampilkan/sembunyikan semua WebView layanan |
| `set_drawer_open` | `open` | Mengubah ruang drawer; layout dihitung ulang |
| `close_service` | `id` | Tutup WebView **dan hapus profil** (penghapusan eksplisit) |
| `close_webview` | `id` | Tutup WebView, **profil tetap disimpan** |
| `set_pinned` | `id`, `pinned` | Pin/lepas pin; lepas pin memicu LRU |
| `set_max_alive` | `max` | `0` = tanpa batas; nilai lain memicu LRU |
| `set_service_zoom` | `id`, `scale` | Zoom per layanan (f64) |
| `set_service_notif` | `id`, `mode` | `allow` / `default` / `deny` |
| `set_service_media` | `id`, `mode` | `allow` / `default` / `deny` (mikrofon & kamera) |
| `set_global_mute` | `muted` | Mode Senyap global; menyegarkan tray |

### Split view (8)

| Perintah | Argumen | Hasil / catatan |
|---|---|---|
| `split_enter` | `ratio` | Masuk mode split |
| `split_exit` | — | Keluar mode split |
| `split_set_companion` | `id`, `url` | `null`/`null` menghapus companion; id/url divalidasi |
| `split_set_picking` | `picking` | Tandai sedang memilih companion |
| `split_swap` | — | Tukar panel aktif dan companion |
| `split_set_ratio` | `ratio` | Dibatasi ke `0.05..0.95` |
| `split_drag_start` | — | Mulai polling pembagi 30 ms (maks 120 dtk) |
| `split_gate` | — | Mengembalikan `bool` syarat split terpenuhi |

### Popup, tautan, berkas, sistem (10)

| Perintah | Argumen | Hasil / catatan |
|---|---|---|
| `open_link_popup` | `url` | Buka/arahkan WebView `link-popup`; hanya http/https |
| `close_link_popup` | — | Tutup popup (atau tunda jika unduhan masih jalan) |
| `open_external` | `url` | Buka di browser via `explorer`; hanya http/https |
| `run_installer` | `path` | Jalankan `.exe`, simpan window state, lalu `exit(0)` |
| `alive_services` | — | Daftar label WebView layanan yang hidup (MRU) |
| `tray_ready` | — | Apakah ikon tray berhasil dibuat |
| `reload_service` | — | Muat ulang WebView aktif |
| `reveal_file` | `path` | `explorer /select,"path"` |
| `open_file` | `path` | `ShellExecuteW`, hanya Windows |
| `app_health` | — | Snapshot kesehatan shell read-only: versi, revisi konfigurasi, layanan hidup/aktif/pendamping, pin, batas hidup, bridge, unduhan, notifikasi, tray/split/kunci, keberadaan dan ukuran berkas data |

### Unduhan (6)

| Perintah | Argumen | Hasil / catatan |
|---|---|---|
| `download_cancel` | `id` | Batalkan |
| `download_pause` | `id` | Jeda |
| `download_resume` | `id` | Lanjutkan |
| `download_live_ids` | — | Id unduhan yang masih aktif |
| `download_forget` | `id` | Hapus dari state |
| `files_exist` | `paths` | Array `bool` per path (deteksi berkas stale) |

### Adblock dan konfigurasi (6)

| Perintah | Argumen | Hasil / catatan |
|---|---|---|
| `set_adblock_script` | `script` | Skrip hanya diterima jika hash cocok dengan pin (UI) |
| `set_adblock_enabled` | `enabled` | Aktif/nonaktif adblock |
| `load_config` | — | Teks `config.json` (atau backup) |
| `save_config` | `data` | JSON `{rev,data}`; lock key dipertahankan |
| `export_config` | `data` | Dialog Save As; mengembalikan `bool` |
| `import_config` | — | Dialog open; maks 16 MB; mengembalikan teks |
| `read_config_backup` | — | Baca dan validasi `config.bak.json`; mengembalikan teks atau `null` |
| `open_data_dir` | — | Buka folder data aplikasi di Explorer (Windows) atau xdg-open |
| `profile_size` | `{ id }` | Ukuran profil sesi layanan (byte); id tidak valid ditolak |
| `autostart_status` | — | Baca status autostart Registry Run Windows; false di non-Windows |
| `set_autostart` | `enabled` | Tambah atau hapus entri Registry Run untuk executable ini |

### Notifikasi (2)

| Perintah | Argumen | Hasil / catatan |
|---|---|---|
| `notifications_list` | — | Daftar notifikasi terbaru lebih dulu |
| `notifications_clear` | — | Kosongkan riwayat dan simpan |

### Kunci aplikasi (11)

| Perintah | Argumen | Hasil / catatan |
|---|---|---|
| `lock_status` | — | `{ configured, hello_on }` |
| `lock_setup` | `pin` | PIN 4–6 digit; menolak jika PIN sudah ada |
| `lock_verify` | `pin` | `bool`; memakai brake |
| `lock_change` | `old_pin`, `new_pin` | `bool`; memakai brake |
| `lock_disable` | `pin` | `bool`; memakai brake |
| `lock_hello_available` | — | `bool` (Windows Hello tersedia) |
| `lock_hello_setup` | `pin` | `bool`; memakai brake |
| `lock_hello_disable` | — | Menonaktifkan Hello |
| `lock_hello_verify` | — | `bool`; prompt Hello; memakai brake |
| `set_lock_idle` | `minutes` | `0` = matikan auto-lock |
| `set_app_locked` | `locked` | Flag layar kunci di Rust |

## 2. 16 event

Event dikirim Rust ke webview `ui`, atau di dalam UI melalui `listen()`.

| Event | Payload | Pengirim / pemicu |
|---|---|---|
| `quick-switch` | `()` | `Alt+Space` → buka palette |
| `shortcut-settings` | `()` | `Ctrl+,` → buka Pengaturan |
| `lock-app` | `()` | `Alt+Shift+L`, tray, idle watcher |
| `shortcut-switch` | `usize` (indeks) | `Ctrl+1..9` |
| `notif-added` | `Note {service_id,title,body,tag,at_ms}` | Laporan bridge yang benar-benar baru |
| `page-pointer` | `()` | `pagepointer` saat drawer terbuka |
| `split-drag-end` | `f64` (ratio) | Selesai drag pembagi |
| `split-ratio` | `f64` (ratio) | Ratio berubah saat drag |
| `link-clicked` | `String` (url) | `on_new_window` pada service/popup |
| `unread-changed` | `(String id, usize count)` | Judul dokumen berubah / WebView ditutup |
| `mute-toggle` | `()` | Tray → Mode Senyap |
| `split-gate` | `bool` | Gate berubah saat resize/move |
| `download-started` | `String` (nama) | Unduhan dimulai |
| `download-progress` | `Progress` (lihat bawah) | Progres unduhan |
| `download-finished` | `(String path, String source, bool success)` | Unduhan selesai/dibatalkan |
| `download-orphaned` | `String` (id) | Sumber unduhan hilang |

Bentuk `Progress`: `{ id, source, name, path, received, total, status, can_resume, reason }`. `status` antara lain `downloading`, `paused`, `interrupted`, `completed`, `cancelled`.

## 3. 24 kunci konfigurasi

Bentuk `config.json`: `{ "rev": <number>, "data": { "<key>": "<string>", ... } }`. Semua nilai di dalam `data` adalah **string** (JSON di-stringify untuk objek/array).

| Kunci | Isi | Nilai awal |
|---|---|---|
| `ramerame.services` | Array JSON layanan (`id,name,url,color,...`) | WhatsApp |
| `ramerame.pinned` | Array JSON id yang di-pin | `[]` |
| `ramerame.disabled` | Array JSON id yang dinonaktifkan | `[]` |
| `ramerame.groups` | Array JSON nama grup | `[]` |
| `ramerame.showNames` | `"1"` tampilkan nama di sidebar | `"0"` |
| `ramerame.lastActive` | Id layanan terakhir aktif | — |
| `ramerame.onboarded` | `"1"` setelah onboarding selesai | — |
| `ramerame.zoom` | Zoom saat tidak ada layanan aktif | `1` |
| `ramerame.zoomByService` | JSON objek `id → scale` | `{}` |
| `ramerame.maxAlive` | Jumlah WebView hidup; `0` = tak terbatas | `1` |
| `ramerame.downloads` | Array JSON riwayat unduhan (UI maks 50) | `[]` |
| `ramerame.dlSeenAt` | Epoch ms terakhir drawer unduhan dibuka | `Date.now()` |
| `ramerame.lastUpdateCheck` | Tanggal cek update terakhir | — |
| `ramerame.iconSize` | `40` / `48` / `56` | `48` |
| `ramerame.ytAdblock` | `"1"` aktif, `"0"` nonaktif | `"1"` |
| `ramerame.ytAdblockInfo` | JSON info `{version,source,sha256,lastCheck}` | `{}` |
| `ramerame.ytAdblockScript` | Teks skrip adblock (divalidasi hash) | `""` |
| `ramerame.splitRatio` | Rasio panel (`0.05..0.95`) | `0.5` |
| `ramerame.splitCompanion` | Id layanan panel kanan | `""` |
| `ramerame.splitOn` | `"1"` split aktif | `"0"` |
| `ramerame.notifSeenAt` | Epoch ms terakhir inbox dibaca | `0` |
| `ramerame.mute` | JSON konfigurasi Mode Senyap | lihat bawah |
| `ramerame.lockAuto` | Menit auto-lock; `0` = mati | `15` |
| `ramerame.theme` | Mode tema: `auto`, `dark`, `light` | `auto` |

Nilai awal `ramerame.mute` (`MUTE_DEFAULTS`):

```json
{
  "manualUntil": 0,
  "manualOn": false,
  "schedOn": false,
  "schedStart": "22:00",
  "schedEnd": "07:00",
  "schedDays": "everyday",
  "schedCustom": [1,2,3,4,5]
}
```

`schedDays`: `everyday`, `weekdays`, `weekend`, `custom`. Hari memakai indeks JS: `0` = Minggu … `6` = Sabtu.

Contoh bentuk file (disederhanakan):

```json
{
  "rev": 3,
  "data": {
    "ramerame.services": "[{\"id\":\"whatsapp\",\"name\":\"WhatsApp\",\"url\":\"https://web.whatsapp.com/\"}]",
    "ramerame.maxAlive": "1"
  },
  "ramerame.lock": { "v": 1, "pin": "<base64 DPAPI blob>", "hello": null, "hello_on": false }
}
```

`ramerame.lock` ada di tingkat atas (bukan di dalam `data`) dan tidak pernah masuk ekspor maupun snapshot UI. `ramerame.cfgRev` hanya ada di localStorage sebagai penanda revisi lokal; bukan salah satu dari 24 kunci.

## 4. Protokol bridge

Skrip `bridge/bridge.js` dikirim ke setiap halaman layanan. Format laporan:

```json
{ "v": 1, "t": "hello" | "notif" | "pagepointer" }
```

| Tipe | Kapan | Perlakuan Rust |
|---|---|---|
| `hello` | Saat skrip dimuat dan saat `DOMContentLoaded` | Diterima, tidak melakukan apa-apa |
| `notif` | `new Notification(...)` atau `showNotification(...)` | Disimpan, dedupe, event `notif-added` |
| `pagepointer` | `pointerdown` pada halaman (maks 1 per 500 ms) | Event `page-pointer` hanya jika drawer terbuka |

Field `notif`: `title` (≤300), `body` (≤1000), `tag` (≤200). Rust menolak pesan >8192 byte, `v ≠ 1`, atau `t` di luar daftar. `hello` dan `pagepointer` tidak membawa field lain.

## 5. Berkas data

Semua di `%APPDATA%\id.ramerame.desktop\`:

| Path | Fungsi |
|---|---|
| `config.json` | Snapshot `{rev,data}` + kunci `ramerame.lock` |
| `config.bak.json` | Backup valid terakhir sebelum setiap simpan |
| `notifications.json` | Riwayat notifikasi (maks 200) |
| `ramerame.log`, `ramerame.log.1` | Log `<epoch_ms> <LEVEL> <event>`; rotasi 512 KB |
| `window-state.json` | Lebar, tinggi, x, y (dibatasi 900–10000 / 600–10000) |
| `profiles/<service-id>/` | Profil WebView2 per layanan |
| `profiles/link-popup/` | Profil popup tautan |

Event log yang umum: `startup`, `health-config-ok|health-config-empty`, `health-notices-*`, `service-created`, `service-evicted`, `shutdown-requested`, `config-backup-failed`, `config-recovered-from-backup`, `notifications-write-failed`, `autostart-enabled`, `autostart-disabled`. Log tidak memuat konten pengguna.

## 6. Konstanta penting

| Konstanta | Nilai | Arti |
|---|---|---|
| `SIDEBAR_W` | 76 | Lebar sidebar |
| `TOPBAR_H` | 44 | Tinggi topbar |
| `LINKBAR_H` | 40 | Tinggi bilah tautan popup |
| `DIVIDER_W` | 6 | Lebar pembagi split |
| `MIN_PANE_W` | 400 | Lebar panel minimum |
| `PARK_POS` | -32000 | Posisi WebView yang diparkir |
| `DRAWER_W` | 380 | Lebar drawer maksimum |
| `MAX_NOTICES` | 200 | Batas riwayat notifikasi |
| `DEDUPE_WINDOW_MS` | 5000 | Jendela dedupe notifikasi identik |
| `MIN_WINDOW_LOGICAL_W` | 1180 | Syarat lebar jendela split |
| `MIN_MONITOR_LOGICAL_W` | 1280 | Syarat lebar monitor split |
| `PIN_FAILURE_LIMIT` | 5 | Kegagalan PIN sebelum brake |
| `PIN_COOLDOWN_MS` | 30000 | Durasi brake PIN |
| `MAX_LOG_BYTES` | 524288 | Batas log sebelum rotasi |
| `ADBLOCK_VERSION` | `1.1.0` | Versi skrip adblock |
| `ADBLOCK_SHA256` | `bff65e75538e74de1fcbcbc8c49517ab3e01e6282e8e33c09e18ffd00cad123f` | Pin skrip adblock |
| Versi aplikasi | `0.16.1` | `package.json` = `tauri.conf.json` |

## 7. Aturan validasi

| Aturan | Nilai |
|---|---|
| Id layanan | `[a-z0-9-]{1,64}` |
| URL layanan | `http://` atau `https://` |
| Warna | `#RGB` / `#RRGGBB` / hex 3–8 digit; selain itu → fallback |
| PIN | 4–6 digit angka |
| Impor | maks 16 MB, 200 layanan, nama/grup 80 char, URL 2048 char |
| Ekspor | hanya 24 kunci; tanpa `ramerame.lock` / `ramerame.preImportBackup` |
| CSP | `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-src 'none'`; GitHub di `connect-src` |

English version: [Technical reference](reference.en.md).
