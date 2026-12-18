# RameRame Architecture & Development

This document explains how the code is organized and how data flows. Read [Getting started](getting-started.en.md) and the [User guide](user-guide.en.md) first.

## 1. Big picture

The app has four layers:

```
Service pages (web)
   │  bridge/bridge.js → {v:1,t:"hello"|"notif"|"pagepointer"}
   ▼
Rust shell (Tauri 2)     ← src-tauri/src/*.rs
   │  invoke / events (IPC)
   ▼
Local UI (ES modules)    ← ui/js/*.js, ui/index.html
   │  localStorage working copy → {rev,data} → config.json
   ▼
Domain core (std-only)   ← src-tauri/core/mod.rs
```

Core principle: **business decisions live in `core/mod.rs`, pure standard Rust**, testable with `rustc --test` without Tauri, Windows, or WebView2. Files in `src-tauri/src/` are the shell that applies those decisions and talks to the OS.

The UI uses native ES modules — **no framework, no bundler**. `ui/js/core.js` is deliberately free of DOM and IPC so Node tests can import it.

## 2. File map

| Path | Role |
|---|---|
| `ui/index.html` | Static UI structure (sidebar, top bar, panels, drawers, lock screen) |
| `ui/style.css` | Visual styles; `--svc` / `--svc-sm` variables set from JS |
| `ui/icons.js` | `ICON_PATHS` (brand icons) and `GLYPHS` (SVG) |
| `ui/js/core.js` | Pure helpers: validation, mute, PIN, adblock pin, `validateImport`, 24 `CFG_KEYS` |
| `ui/js/store.js` | Global state `S`, localStorage access, hydration, save debounce, 31-service catalog |
| `ui/js/main.js` | Boot: chrome, events, split, lock, settings, updater wiring; session restore |
| `ui/js/services.js` | Service CRUD, switching, groups, edit/permission panels, context menu |
| `ui/js/panels.js` | Single panel/drawer machinery, scrim, confirm, dismiss |
| `ui/js/ui.js` | Toast, icons, tiles, unique group list |
| `ui/js/notifications.js` | Inbox, badge, `notif-added` / `page-pointer` events |
| `ui/js/downloads.js` | Download drawer, progress events, stale-file detection |
| `ui/js/mute.js` | Quiet mode model + 30-second ticker |
| `ui/js/split.js` | Split chrome, companion, divider, gate |
| `ui/js/lock.js` | Lock screen, PIN/Hello, idle, UI brake |
| `ui/js/updater.js` | GitHub release check, download/install, adblock check + hash |
| `ui/js/quick.js` | `Alt+Space` palette, `>` command mode |
| `ui/js/settings.js` | Eight settings sections, export/import |
| `ui/js/health.js` | Pure health-report builder (no DOM/IPC) + text formatter |
| `ui/js/diagnostics.js` | Diagnostics panel: requests `app_health`, renders, copies report |
| `bridge/bridge.js` | Page side: wraps Notification & showNotification, posts reports |
| `adblock/youtube.js`, `adblock/manifest.json` | Bundled script + version/hash |
| `src-tauri/core/mod.rs` | Layout, LRU, notice dedupe, config snapshot, validation + 18 tests |
| `src-tauri/src/state.rs` | `AppState`: Mutex/Atomic groups for services, policies, bridge, layout, notices, downloads, lock, adblock |
| `src-tauri/src/lib.rs` | Tauri builder, plugins, setup, 60 commands, window/tray events, shutdown |
| `src-tauri/src/commands.rs` | 41 thin commands: services, split, popup, files, adblock, config, health |
| `src-tauri/src/health.rs` | Read-only shell health snapshot: WebViews, bridge, downloads, lock, file sizes + 2 tests |
| `src-tauri/src/lifecycle.rs` | WebView creation, LRU, link popup, tray, shutdown |
| `src-tauri/src/layout.rs` | Applies `core::compute_layout` to native WebViews + gate |
| `src-tauri/src/bridge.rs` | WebView2 WebMessage receiver (Windows only) |
| `src-tauri/src/downloads.rs` | Save As, progress observer, cancel/pause/resume/forget (6 commands) |
| `src-tauri/src/notifications.rs` | Bridge report parsing, store, 2 commands |
| `src-tauri/src/config.rs` | `config.json` `{rev,data}`, backup, lock key, 24 keys |
| `src-tauri/src/lock.rs` | DPAPI, Hello, 11 commands, Rust brake, idle watcher |
| `src-tauri/src/shortcuts.rs` | Shortcut list + dispatch events |
| `src-tauri/src/util.rs` | Log, atomic write, shared debounce + 7 tests |
| `src-tauri/tauri.conf.json` | Identity `id.ramerame.desktop`, version, CSP, NSIS/MSI bundle |
| `src-tauri/capabilities/default.json` | IPC only for webview `ui` |
| `src-tauri/Cargo.toml`, `Cargo.lock` | Pinned Rust dependencies |
| `tests/contracts.mjs` | Compares contracts with the original repo (absolute path) |
| `tests/parity.mjs` | Browser logic behavioral cases |
| `tests/config-flow.mjs` | localStorage ↔ config integration via IPC stub |
| `tests/lint.mjs` | Invariants: no eval, no inline handlers, CSP, capability |
| `benches/perf.rs` | std-only microbenchmarks |
| `.github/workflows/qa.yml` | QA on Ubuntu + `cargo check` on Windows |
| `.github/workflows/release.yml` | Windows NSIS/MSI build for `v*` tags |

## 3. Startup sequence

**Rust (`lib.rs` setup):**

1. Initialize log in `app_data_dir`, write `startup` and `health-config-ok|health-config-empty`.
2. Create a plain `Window` named `main` (not `WebviewWindow`: only `Window` supports `add_child` for native service WebViews).
3. Register global shortcuts; load window size from `window-state.json`.
4. Compute `layout::gate` from window + monitor.
5. Load notifications from disk; write `health-notices-*`.
6. Add child webview `ui` from `index.html` — **the only webview with IPC permission**.
7. Attach download handler/observer; set the downloads directory.
8. Build the tray; refresh it if a PIN is configured; start the idle watcher.

**UI (`main.js boot`):**

1. `applyDiskConfig()` — calls `load_config` with an 800 ms race timeout.
2. `hydrate()` from localStorage, then render everything.
3. Wire chrome, events, split, lock, settings, downloads, notifications, quick palette, updater, mute ticker.
4. Read `split_gate`, push adblock, max alive, pin, policies, lock idle to Rust.
5. `initGate()` — show the lock screen if a PIN exists.
6. Start pinned services hidden; restore the last service and split state if onboarded.
7. Schedule update checks (5 seconds, then 6 hours) and adblock check (1 day).

## 4. WebView lifecycle

- Service WebView labels: `service-<id>`; link popup: `link-popup`; UI: `ui`.
- Each service gets a profile folder `profiles/<id>/` via `WebviewBuilder::data_directory`.
- Inactive WebViews are parked at `PARK_POS = -32000` by `core::compute_layout` — not hidden, so pages are not throttled and sessions stay alive.
- `lifecycle::switch` creates a WebView if missing, applies zoom, marks MRU, applies layout, then evicts.
- `lifecycle::evict` picks a victim via `core::eviction_victim` with exemptions: pinned, active split panes, and active download sources.
- `close_webview` closes the WebView but **keeps the profile**; `close_service` (explicit profile wipe only) deletes the folder with 5×2-second retries.
- `on_new_window` denies new windows and emits `link-clicked`; the UI opens a native `link-popup`.
- On `ExitRequested`, `lifecycle::shutdown` flushes notifications, closes `service-*` and `link-popup` WebViews, then calls `exit(0)` after 1200 ms.

## 5. Layout and gate

`src-tauri/core/mod.rs` holds geometry constants:

| Constant | Value |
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

`compute_layout(LayoutInput) -> Vec<Placement>` decides position, size, and visibility. `layout::apply` only applies those decisions with `set_position`/`set_size`/`show`/`hide`. The split gate is re-evaluated with a 150 ms debounce on resize/move; the `split-gate` event is emitted only when the value changes.

## 6. Configuration flow

```
UI: localStorage (23 CFG_KEYS)
   │ scheduleSave(): 250 ms debounce, serialize + coalesce, rev += 1
   ▼ invoke("save_config", {data: JSON.stringify({rev,data})})
Rust: config::save_snapshot
   ├─ preserve ramerame.lock from the old file
   ├─ backup_existing() → config.bak.json
   └─ atomic_write() → config.json
```

At startup, `config::load_text` uses `config.json` when it is valid JSON; otherwise it uses `config.bak.json` and logs `config-recovered-from-backup`. `apply_snapshot`/`newer_snapshot` accept only snapshots with a greater `rev` and drop keys outside the managed list. `ramerame.lock` never enters a UI snapshot or an export.

`store.js` keeps `ramerame.cfgRev` in localStorage as a local revision marker; that key is **not** one of the 23 copied into `config.json`.
Only one `save_config` call is in flight at a time; changes made during a write are
coalesced into the next snapshot, failures retry with capped exponential backoff, and
`pagehide`/hidden visibility immediately flush a pending save or retry when the page is
hidden. Local-storage quota/security failures are recorded instead of swallowed.

## 7. Notification flow

```
Web page → bridge.js → postMessage {v:1,t:"notif",...}
   ▼ WebView2 WebMessageReceived (Windows)
bridge::attach → notifications::handle_message
   ├─ reject >8192 bytes / v≠1 / unknown t
   ├─ core::record_notice (tag replace, 5 s dedupe)
   ├─ cap_notices(200)
   ├─ emit "notif-added" when Added
   └─ 400 ms debounce → notifications.json
UI: listen("notif-added") → inboxItems, badge
```

`pagepointer` becomes a `page-pointer` event **only when a drawer is open**; the UI uses it to close the drawer when the user clicks the page. `hello` is accepted but does nothing (liveness signal only).

## 8. Downloads

`downloads::handler` uses a native Save As dialog (`rfd`/WebView2). Progress is **observed only**, never driven by the app. Emitted events: `download-started`, `download-progress` (id, source, name, path, received, total, status, can_resume, reason), `download-finished`, `download-orphaned`. Commands: `download_cancel`, `download_pause`, `download_resume`, `download_live_ids`, `download_forget`, `files_exist`. Rows whose source disappeared become failed/interrupted instead of hanging.

## 9. Lock and security

- **PIN:** a random 32-byte token from `BCryptGenRandom`, wrapped with DPAPI (`CryptProtectData`) using the PIN as entropy. The PIN is never stored. `lock_change`, `lock_disable`, `lock_hello_setup`, `lock_verify`, `lock_hello_verify` all use `rate_limit` and `note_failure`.
- **Brake:** 5 failures → 30 seconds, in both UI and Rust (`PIN_FAILURE_LIMIT`, `PIN_COOLDOWN_MS`).
- **Hello:** the same token wrapped without entropy, unlocked only after `RequestVerificationForWindowAsync` succeeds.
- **Least-privilege IPC:** `capabilities/default.json` lists only `webviews: ["ui"]`, not `windows: ["main"]`; a window rule would also match child webviews, so remote service pages get no IPC permission.
- **CSP** in `tauri.conf.json`: `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-src 'none'`; GitHub only in `connect-src`. No inline scripts or inline handlers (`tests/lint.mjs` checks this).
- **Validation:** id `[a-z0-9-]{1,64}`, http/https URLs, hex colors, import caps (200 services, 80/2048 chars, 16 MB).
- **Adblock:** one SHA-256 pin `bff65e75...123f` shared by the UI updater, import guard, and tests. A script whose hash does not match is rejected; older manifests without `sha256` are accepted as long as the script hash matches the pin.
- **No eval:** `tests/lint.mjs` forbids `eval(`, `new Function(`, `javascript:` URLs, and GitHub PATs in tracked text.

## 9.1 Local diagnostics

`app_health` is a read-only command that collects authoritative shell facts without mutating files or emitting events: live WebView ids, active/companion services, pin count, `Hidup bareng` limit, attached bridge count, active downloads, stored notifications, tray/split/lock state, and the presence and sizes of `config.json`, `notifications.json`, their backups, and the log. The snapshot contains no URLs, page content, or credentials.

The UI separates two layers: `ui/js/health.js` is pure code that compares the shell snapshot with UI state (services, pins, disabled set, running downloads, recent errors, load/save status, UI vs disk config revision, local-storage write failure, and the last update-check result) and produces checks plus a text report; `ui/js/diagnostics.js` only renders and copies that report while refreshing automatically when visible. `store.js` keeps the last 20 action failures in memory and tracks configuration load/save status, so issues that were previously only transient toasts can be inspected later. Copy uses the Clipboard API with a temporary-textarea fallback. This capability is the foundation for future monitoring, self-healing, and resource-management features without new events or config keys.

## 10. Testing and CI

| Command | What it tests |
|---|---|
| `npm test` | `contracts.mjs`, `parity.mjs`, `config-flow.mjs`, `test:core`, `test:util` |
| `npm run lint` | Invariants + `node --check` on all JS |
| `npm run typecheck` | `tsc` with strict `checkJs` on `core.js` |
| `npm run check:build` | `cargo metadata --offline --locked` + `rustfmt --check` |
| `npm run bench` | `rustc -O benches/perf.rs` |

CI `qa.yml` runs everything on Ubuntu (Node 22 + rustfmt) and `cargo check --locked` on Windows. `release.yml` builds NSIS/MSI on Windows and uploads assets only for `v*` tags.

`tests/contracts.mjs` reads the original repository from the absolute path `/home/administrator/workspace/Sodium/`. Adding or removing a command or config key makes the tests fail until the original repo is updated too. This is intentional: the public contract is the baseline.

## 11. Extending the project (beginner notes)

**Add a catalog service:** add an entry to `CATALOG` in `ui/js/store.js` with `id`, `name`, `url`, `brand` or `glyph`, and `color`. For `brand`, ensure `ICON_PATHS[brand]` exists in `ui/icons.js`. Update `tests/parity.mjs`, which checks for 31 entries.

**Add a config key:** register it in `CFG_KEYS` in `ui/js/core.js` **and** `config.rs`, then update `hydrate()`/`scheduleSave()` in `store.js`. Update parity expectations.

**Add a command:** write `#[tauri::command]` in the right module, register it in `invoke_handler!` in `lib.rs`, call it from the UI with `invoke(name, args)`, then update `tests/contracts.mjs` and the original repo.

**Change domain logic:** edit the function in `core/mod.rs`, run `npm run test:core`, and make sure the shell in `src-tauri/src/` still calls that function (do not duplicate logic in the shell).

## 12. Verification limits

- `npm test`, `lint`, `typecheck`, `check:build`, `coverage`, and `bench` pass on this host.
- `cargo build --release --features tauri/custom-protocol` succeeds on WSL2 (GTK present); the Windows NSIS + MSI build also succeeds. A Linux host without `gdk-3.0` still cannot build the GUI.
- Windows behavior (WebView2 COM, Hello, tray) and full visual equivalence remain unverified automatically.

Versi bahasa Indonesia: [Arsitektur](architecture.id.md).
