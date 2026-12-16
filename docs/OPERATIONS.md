# RameRame — Operations

> Beginner documentation: [README.md](../README.md) (Indonesian), [README.en.md](../README.en.md) (English), plus the bilingual `docs/*` guides for getting started, user features, architecture, reference, troubleshooting and glossary.

## Scope

Desktop Tauri 2 application for Windows 10/11 with WebView2. No server,
database, account, or remote telemetry. All state is local to the user.

## Build and release

```bash
npm install
npm test              # contracts, behavior, config flow, Rust core + util tests
npm run test:ui       # real-browser UI interactions (optional: Python Playwright + Chromium)
npm run lint          # invariants + node --check
npm run typecheck     # strict checkJs on ui/js/core.js
npm run check:build   # locked Cargo metadata + rustfmt --check
npm run bench         # std-only microbenchmarks
npm run tauri -- build --bundles nsis,msi
```

`.github/workflows/qa.yml` runs QA on push/PR (Ubuntu) and `cargo check` on Windows.
`.github/workflows/release.yml` generates icons, builds NSIS/MSI on Windows, uploads
artifacts, and publishes assets only for `v*` tags. No release has been executed by this
repository snapshot.

## Data locations

All paths are under `%APPDATA%\id.ramerame.desktop\`:

- `config.json` — `{ rev, data }` snapshot; `data` values are strings.
- `config.bak.json` — last known-good snapshot, written atomically before every save.
- `notifications.json` — capped notification history (200 entries).
- `ramerame.log`, `ramerame.log.1` — bounded operational log (512 KB rotation).
- `profiles/<service-id>/` — isolated WebView2 profile per service.

`ramerame.lock` is a reserved top-level key inside `config.json`. It is never part of the
UI snapshot, export, or import. Deleting it disables the PIN; sessions remain intact.

## Backup and recovery

- Automatic: each config write stages the previous valid file to `config.bak.json` via
  atomic rename. If `config.json` is missing or corrupt at startup, the backup is used
  and `config-recovered-from-backup` is logged.
- In-app: Settings → Data exports/imports a bounded 16 MB JSON snapshot. Imports keep a
  `ramerame.preImportBackup` copy in localStorage (not exported) and preserve service
  profiles.
- Manual recovery: exit RameRame, copy `config.bak.json` over `config.json`, restart.

## Logging and health

Log lines are `<epoch_ms> <LEVEL> <fixed-event>`; events carry no user content.
Startup writes `health-config-ok|health-config-empty` and `health-notices-*`.
Service lifecycle writes `service-created` / `service-evicted`. Exit writes
`shutdown-requested` after flushing pending notification writes.
I/O failures write `config-backup-failed`, `config-recovered-from-backup`, or
`notifications-write-failed`.

Settings → Diagnostik (Diagnostics) calls the read-only `app_health` command and
combines it with bounded in-memory UI errors and load/save status. The report contains
service ids/names and file sizes only (no URLs or page content) and can be copied for
support. It refreshes automatically while the tab is visible, compares the UI and disk
configuration revisions, reports local-storage write failures and the last update-check
outcome, and falls back to a temporary textarea when the Clipboard API is unavailable.
Saves are serialized, coalesced, retried with capped backoff, and flushed when the page
is hidden or unloads.

## Graceful shutdown

Tray → Keluar (or `ExitRequested`) cancels pending debounced notification writes,
persists synchronously, closes service/popup webviews, then exits after a 1.2 s profile
flush window. Closing the main window hides to tray instead.

## Security configuration

- IPC capability restricted to local webview `ui`; no remote capability.
- CSP blocks inline scripts, frames and plugins; GitHub endpoints only in `connect-src`.
- PIN is never stored; a DPAPI-wrapped random token is kept under `ramerame.lock`.
- PIN attempts share a 5-failure / 30 s brake across verify/change/disable/Hello setup.
- Remote adblock script must match the pinned SHA-256 in `ui/js/core.js`.
- Import caps: 200 services, 80-char names/groups, 2048-char URLs, 16 MB file.

## Known limits

- Windows runtime (WebView2, DPAPI, Hello, tray) is not verifiable on Linux hosts
  lacking `gdk-3.0`; CI covers it statically with `cargo check` on Windows. The WSL2
  dev host with GTK present builds the Linux release (with
  `--features tauri/custom-protocol`) and the Windows NSIS/MSI bundles.
- Installer is unsigned; SmartScreen may require More info → Run anyway.
- No application auto-updater for the binary; the in-app updater installs a release
  after the user downloads it.
- `package-lock.json` pins npm dependencies; CI and release builds install with `npm ci`.

Verification performed for this snapshot: `npm test`, `npm run test:ui` (Python Playwright
+ Chromium), `npm run lint`, `npm run typecheck`, `npm run check:build`, `npm run coverage`,
`npm run bench`, a Linux release build, a Windows NSIS/MSI release build, and a Windows
WebView2 runtime smoke test — all pass locally. No deployment or release was executed.
