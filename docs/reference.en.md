# RameRame Technical Reference

Complete public contract: 60 Tauri commands, 16 events, 24 config keys, bridge protocol, data files, and constants. All counts are verified by `npm test`.

## 1. 60 Tauri commands

Every command is called from the UI with `invoke(name, args)`. Argument names use Rust `snake_case`.

### Services and lifecycle (12)

| Command | Args | Result / note |
|---|---|---|
| `switch_service` | `id`, `url` | Create/open service WebView, make active, run LRU |
| `start_service_hidden` | `id`, `url` | Create WebView without activating (pinned/groups) |
| `set_services_visible` | `visible` | Show/hide all service WebViews |
| `set_drawer_open` | `open` | Change drawer space; recomputes layout |
| `close_service` | `id` | Close WebView **and delete the profile** (explicit wipe) |
| `close_webview` | `id` | Close WebView, **keep the profile** |
| `set_pinned` | `id`, `pinned` | Pin/unpin; unpin triggers LRU |
| `set_max_alive` | `max` | `0` = unlimited; other values trigger LRU |
| `set_service_zoom` | `id`, `scale` | Per-service zoom (f64) |
| `set_service_notif` | `id`, `mode` | `allow` / `default` / `deny` |
| `set_service_media` | `id`, `mode` | `allow` / `default` / `deny` (mic & camera) |
| `set_global_mute` | `muted` | Global quiet mode; refreshes tray |

### Split view (8)

| Command | Args | Result / note |
|---|---|---|
| `split_enter` | `ratio` | Enter split mode |
| `split_exit` | — | Exit split mode |
| `split_set_companion` | `id`, `url` | `null`/`null` clears companion; id/url validated |
| `split_set_picking` | `picking` | Companion-picking flag |
| `split_swap` | — | Swap active and companion panes |
| `split_set_ratio` | `ratio` | Clamped to `0.05..0.95` |
| `split_drag_start` | — | Start 30 ms divider polling (max 120 s) |
| `split_gate` | — | Returns `bool` for split gate |

### Popup, links, files, system (10)

| Command | Args | Result / note |
|---|---|---|
| `open_link_popup` | `url` | Open/navigate `link-popup` WebView; http/https only |
| `close_link_popup` | — | Close popup (deferred while a download is busy) |
| `open_external` | `url` | Open in browser via `explorer`; http/https only |
| `run_installer` | `path` | Run `.exe`, save window state, then `exit(0)` |
| `alive_services` | — | List of live service WebView labels (MRU) |
| `tray_ready` | — | Whether the tray icon was built successfully |
| `reload_service` | — | Reload active WebView |
| `reveal_file` | `path` | `explorer /select,"path"` |
| `open_file` | `path` | `ShellExecuteW`, Windows only |
| `app_health` | — | Read-only shell health snapshot: version, config revision, live/active/companion services, pin count, live limit, bridge, downloads, notifications, tray/split/lock, data-file presence and sizes |

### Downloads (6)

| Command | Args | Result / note |
|---|---|---|
| `download_cancel` | `id` | Cancel |
| `download_pause` | `id` | Pause |
| `download_resume` | `id` | Resume |
| `download_live_ids` | — | Ids of active downloads |
| `download_forget` | `id` | Remove from state |
| `files_exist` | `paths` | Array of `bool`, one per path (stale detection) |

### Adblock and configuration (6)

| Command | Args | Result / note |
|---|---|---|
| `set_adblock_script` | `script` | Accepted only when hash matches the pin (UI side) |
| `set_adblock_enabled` | `enabled` | Enable/disable adblock |
| `load_config` | — | Text of `config.json` (or backup) |
| `save_config` | `data` | JSON `{rev,data}`; lock key preserved |
| `export_config` | `data` | Save As dialog; returns `bool` |
| `import_config` | — | Open dialog; max 16 MB; returns text |
| `read_config_backup` | — | Read and validate `config.bak.json`; returns text or `null` |
| `open_data_dir` | — | Open the app data folder in Explorer (Windows) or xdg-open |
| `profile_size` | `{ id }` | Service profile size in bytes; invalid ids are rejected |
| `autostart_status` | — | Read Windows Run-key autostart state; false on non-Windows |
| `set_autostart` | `enabled` | Add or remove the Windows Run-key entry for this executable |

### Notifications (2)

| Command | Args | Result / note |
|---|---|---|
| `notifications_list` | — | Newest-first notification list |
| `notifications_clear` | — | Clear history and persist |

### App lock (11)

| Command | Args | Result / note |
|---|---|---|
| `lock_status` | — | `{ configured, hello_on }` |
| `lock_setup` | `pin` | PIN 4–6 digits; refuses if a PIN exists |
| `lock_verify` | `pin` | `bool`; honours brake |
| `lock_change` | `old_pin`, `new_pin` | `bool`; honours brake |
| `lock_disable` | `pin` | `bool`; honours brake |
| `lock_hello_available` | — | `bool` (Windows Hello available) |
| `lock_hello_setup` | `pin` | `bool`; honours brake |
| `lock_hello_disable` | — | Disable Hello |
| `lock_hello_verify` | — | `bool`; Hello prompt; honours brake |
| `set_lock_idle` | `minutes` | `0` disables auto-lock |
| `set_app_locked` | `locked` | Lock-screen flag in Rust |

## 2. 16 events

Events are emitted by Rust to webview `ui`, or inside the UI via `listen()`.

| Event | Payload | Emitter / trigger |
|---|---|---|
| `quick-switch` | `()` | `Alt+Space` → open palette |
| `shortcut-settings` | `()` | `Ctrl+,` → open Settings |
| `lock-app` | `()` | `Alt+Shift+L`, tray, idle watcher |
| `shortcut-switch` | `usize` (index) | `Ctrl+1..9` |
| `notif-added` | `Note {service_id,title,body,tag,at_ms}` | Genuinely new bridge report |
| `page-pointer` | `()` | `pagepointer` while a drawer is open |
| `split-drag-end` | `f64` (ratio) | Divider drag finished |
| `split-ratio` | `f64` (ratio) | Ratio changed during drag |
| `link-clicked` | `String` (url) | `on_new_window` on service/popup |
| `unread-changed` | `(String id, usize count)` | Document title changed / WebView closed |
| `mute-toggle` | `()` | Tray → Quiet mode |
| `split-gate` | `bool` | Gate changed on resize/move |
| `download-started` | `String` (name) | Download started |
| `download-progress` | `Progress` (below) | Download progress |
| `download-finished` | `(String path, String source, bool success)` | Download finished/cancelled |
| `download-orphaned` | `String` (id) | Download source disappeared |

`Progress` shape: `{ id, source, name, path, received, total, status, can_resume, reason }`. Status values include `downloading`, `paused`, `interrupted`, `completed`, `cancelled`.

## 3. 24 config keys

`config.json` shape: `{ "rev": <number>, "data": { "<key>": "<string>", ... } }`. Every value inside `data` is a **string** (objects/arrays are JSON-stringified).

| Key | Contents | Default |
|---|---|---|
| `ramerame.services` | JSON array of services (`id,name,url,color,...`) | WhatsApp |
| `ramerame.pinned` | JSON array of pinned ids | `[]` |
| `ramerame.disabled` | JSON array of disabled ids | `[]` |
| `ramerame.groups` | JSON array of group names | `[]` |
| `ramerame.showNames` | `"1"` show names in sidebar | `"0"` |
| `ramerame.lastActive` | Last active service id | — |
| `ramerame.onboarded` | `"1"` after onboarding | — |
| `ramerame.zoom` | Zoom when no active service | `1` |
| `ramerame.zoomByService` | JSON object `id → scale` | `{}` |
| `ramerame.maxAlive` | Live WebView count; `0` = unlimited | `1` |
| `ramerame.downloads` | JSON download history (UI cap 50) | `[]` |
| `ramerame.dlSeenAt` | Epoch ms of last downloads drawer open | `Date.now()` |
| `ramerame.lastUpdateCheck` | Date string of last update check | — |
| `ramerame.iconSize` | `40` / `48` / `56` | `48` |
| `ramerame.ytAdblock` | `"1"` on, `"0"` off | `"1"` |
| `ramerame.ytAdblockInfo` | JSON `{version,source,sha256,lastCheck}` | `{}` |
| `ramerame.ytAdblockScript` | Adblock script text (hash-validated) | `""` |
| `ramerame.splitRatio` | Pane ratio (`0.05..0.95`) | `0.5` |
| `ramerame.splitCompanion` | Companion service id | `""` |
| `ramerame.splitOn` | `"1"` split active | `"0"` |
| `ramerame.notifSeenAt` | Epoch ms of last inbox read | `0` |
| `ramerame.mute` | JSON quiet-mode config | see below |
| `ramerame.lockAuto` | Auto-lock minutes; `0` = off | `15` |
| `ramerame.theme` | Theme mode: `auto`, `dark`, `light` | `auto` |

`MUTE_DEFAULTS` for `ramerame.mute`:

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

`schedDays`: `everyday`, `weekdays`, `weekend`, `custom`. Day indices follow JS: `0` = Sunday … `6` = Saturday.

Example file (simplified):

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

`ramerame.lock` is top-level (not inside `data`) and never enters an export or UI snapshot. `ramerame.cfgRev` exists only in localStorage as a local revision marker; it is not one of the 24 keys.

## 4. Bridge protocol

`bridge/bridge.js` is injected into every service page. Report format:

```json
{ "v": 1, "t": "hello" | "notif" | "pagepointer" }
```

| Type | When | Rust handling |
|---|---|---|
| `hello` | Script load and `DOMContentLoaded` | Accepted, no action |
| `notif` | `new Notification(...)` or `showNotification(...)` | Stored, deduped, `notif-added` event |
| `pagepointer` | `pointerdown` on page (max 1 per 500 ms) | `page-pointer` only when a drawer is open |

`notif` fields: `title` (≤300), `body` (≤1000), `tag` (≤200). Rust rejects messages over 8192 bytes, `v ≠ 1`, or unknown `t`. `hello` and `pagepointer` carry no other fields.

## 5. Data files

All under `%APPDATA%\id.ramerame.desktop\`:

| Path | Purpose |
|---|---|
| `config.json` | `{rev,data}` snapshot + `ramerame.lock` key |
| `config.bak.json` | Last valid backup before each save |
| `notifications.json` | Notification history (max 200) |
| `ramerame.log`, `ramerame.log.1` | Log `<epoch_ms> <LEVEL> <event>`; 512 KB rotation |
| `window-state.json` | Width, height, x, y (clamped 900–10000 / 600–10000) |
| `profiles/<service-id>/` | WebView2 profile per service |
| `profiles/link-popup/` | Link popup profile |

Common log events: `startup`, `health-config-ok|health-config-empty`, `health-notices-*`, `service-created`, `service-evicted`, `shutdown-requested`, `config-backup-failed`, `config-recovered-from-backup`, `notifications-write-failed`, `autostart-enabled`, `autostart-disabled`. Logs carry no user content.

## 6. Important constants

| Constant | Value | Meaning |
|---|---|---|
| `SIDEBAR_W` | 76 | Sidebar width |
| `TOPBAR_H` | 44 | Top bar height |
| `LINKBAR_H` | 40 | Link bar height |
| `DIVIDER_W` | 6 | Split divider width |
| `MIN_PANE_W` | 400 | Minimum pane width |
| `PARK_POS` | -32000 | Parked WebView position |
| `DRAWER_W` | 380 | Maximum drawer width |
| `MAX_NOTICES` | 200 | Notice history cap |
| `DEDUPE_WINDOW_MS` | 5000 | Identical-notice dedupe window |
| `MIN_WINDOW_LOGICAL_W` | 1180 | Split window gate |
| `MIN_MONITOR_LOGICAL_W` | 1280 | Split monitor gate |
| `PIN_FAILURE_LIMIT` | 5 | PIN failures before brake |
| `PIN_COOLDOWN_MS` | 30000 | PIN brake duration |
| `MAX_LOG_BYTES` | 524288 | Log rotation threshold |
| `ADBLOCK_VERSION` | `1.1.0` | Adblock script version |
| `ADBLOCK_SHA256` | `bff65e75538e74de1fcbcbc8c49517ab3e01e6282e8e33c09e18ffd00cad123f` | Adblock script pin |
| App version | `0.16.1` | `package.json` = `tauri.conf.json` |

## 7. Validation rules

| Rule | Value |
|---|---|
| Service id | `[a-z0-9-]{1,64}` |
| Service URL | `http://` or `https://` |
| Color | `#RGB` / `#RRGGBB` / 3–8 hex digits; otherwise fallback |
| PIN | 4–6 digits |
| Import | max 16 MB, 200 services, 80-char name/group, 2048-char URL |
| Export | 24 keys only; no `ramerame.lock` / `ramerame.preImportBackup` |
| CSP | `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-src 'none'`; GitHub in `connect-src` |

Versi bahasa Indonesia: [Referensi teknis](reference.id.md).
