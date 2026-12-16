# Troubleshooting & FAQ — RameRame

Common problems and intentional limits. See also [Operations](OPERATIONS.md) and the [Technical reference](reference.en.md).

## 1. Build and test problems

### `npm test` fails with "rustc is required to run the Rust tests"

Install Rust (stable) and make sure `cargo`/`rustc` are on `PATH`. The contract gates also validate the checked-in `tests/contract.snapshot.json`; the optional comparison against the original Sodium checkout only runs when `RAMERAME_OLD_ROOT` (or `/home/administrator/workspace/Sodium/`) exists.

Representative passing output:

```
ok - frozen contract: 60 commands, 16 events, 24 config keys, version 0.16.1
test result: ok. 18 passed; 0 failed   # core
test result: ok. 6 passed; 0 failed    # util
ok - all 6 test gates passed
```

### `cargo build` fails on Linux: `gdk-3.0` not found

Tauri needs GTK for a Linux build. RameRame targets **Windows/WebView2**, so this is not a code defect. Use Windows for `npm run tauri -- build --bundles nsis,msi`. On Linux, `npm test`, `lint`, `typecheck`, `check:build`, and `bench` still run.

### `npm install` fails or versions drift

`package-lock.json` pins the dependency tree. Run `npm ci` to reinstall exactly those versions, or delete `node_modules` and the lockfile and run `npm install` only when you intend to resolve fresh versions. CI uses `npm ci`.

## 2. Runtime problems

### WebView2 is not installed

The installer does not bundle the WebView2 runtime. Install **Microsoft Edge WebView2 Runtime** on Windows 10/11.

### SmartScreen blocks the installer

The installer is **unsigned**. On Windows choose **More info → Run anyway**. This is a warning about the missing digital signature, not a sign of a corrupt file.

### The X button does not stop the app

Close **hides to tray**, it does not quit. Right-click the tray icon → **Quit** / **Keluar**. On exit the app flushes pending notification writes synchronously and closes WebViews after 1.2 seconds.

### Shortcuts do nothing

Shortcuts are registered **only while the RameRame window is focused**. If another app captures the same combination, disable it there or use the palette (`Alt+Space`). List: `Ctrl+1..9`, `Alt+Space`, `Ctrl+,`, `Alt+Shift+L`.

## 3. Data and configuration problems

### `config.json` seems corrupt / settings disappeared

The app automatically uses `config.bak.json` when `config.json` is missing or not valid JSON, and logs `config-recovered-from-backup`.

Manual recovery:

1. Quit RameRame from the tray → **Keluar**.
2. Copy `config.bak.json` to `config.json`.
3. Start the app again.

All paths live under `%APPDATA%\id.ramerame.desktop\`.

### Import rejected

Common messages:

- `Berkas terlalu besar (maks 16 MB).` → file exceeds 16 MB.
- Toast "File konfigurasi tidak valid." → bad JSON shape or a rule violation.

Import rules: object `{rev,data}`, `ramerame.services` is a JSON-stringified array of 1–200 entries, id `[a-z0-9-]{1,64}`, name/group ≤80 characters, http/https URL ≤2048 characters. Invalid colors are replaced with `#262a33` rather than failing the import.

Before importing, the app saves `ramerame.preImportBackup` in localStorage. That key is **not exported** and has no restore button in the UI; recovery requires manual localStorage editing in the `ui` webview.

### Login session lost after deleting a service

Deleting a service intentionally **keeps** the profile, so the session should remain. If the profile truly disappeared, check `%APPDATA%\id.ramerame.desktop\profiles\<id>\`. Only `close_service` (not `close_webview`) deletes a profile, and normal UI deletion does not call it.

### Forgotten PIN

Last resort:

1. Quit RameRame.
2. Open `%APPDATA%\id.ramerame.desktop\config.json` in a text editor.
3. Remove **only** the top-level `ramerame.lock` key (not the whole file).
4. Save and restart.

Services and sessions stay intact because that key is separate from `data`. After 5 wrong PINs, attempts are blocked for 30 seconds in both the UI and Rust — waiting is faster than editing the file.

> Warning: the PIN is not encryption. Anyone with the same user rights can still read service profiles.

## 4. Feature problems

### Notifications not in the inbox

Check in order:

1. Quiet mode active? Badges and notices are suppressed temporarily.
2. Service permission set to **Deny**? Change it via 🔔 or the Edit panel.
3. Page only uses service-worker notifications? The bridge wraps `Notification` and `ServiceWorkerRegistration.showNotification`; pure service-worker-only notifications are not observable from the page (accepted limitation).
4. Identical notices within 5 seconds are dropped; same-tag notices replace older ones.
5. History is capped at 200 entries.
6. The bridge works only on Windows (WebView2 WebMessageReceived).

### A download seems stuck

If the source WebView closes, the row becomes `download-orphaned` → failed/interrupted rather than an active process. Open the **Downloads** drawer to see it. Files deleted manually are marked *"File not found"*. The UI keeps 50 history entries; clear with `⋯ → Clear history`.

### Split view button inactive

Double gate: window ≥ **1180 logical px** and monitor ≥ **1280 logical px**. Enlarge the window or use a wider monitor. Shrinking the window exits split view automatically and emits `split-gate` to the UI.

### Update not found / fails

- Automatic check runs 5 seconds after start, then every 6 hours; ⇧ forces a manual check.
- Needs access to `api.github.com` and `raw.githubusercontent.com` (both allowed by CSP).
- When a newer version exists, download the installer and click **Install**; the app closes itself.
- There is no binary auto-updater.

### YouTube adblock not working

- The script is injected only into `youtube.com` and `.youtube.com` subdomains; other hosts are unaffected.
- Ensure **Enabled** in Settings → Adblock.
- A downloaded script is accepted only if its SHA-256 matches both the pin in `ui/js/core.js` and the manifest; otherwise it is rejected. The bundled script works offline.

## 5. FAQ

| Question | Answer |
|---|---|
| Is data sent to a server? | No. All state is local. Network use is limited to GitHub release checks and the adblock manifest/script. |
| Is there an account or database? | No. Config is a JSON file; notifications are a separate JSON file. |
| Can it run on Linux or macOS? | GUI not supported. Official target is Windows 10/11 + WebView2. Pure tests run on Linux. |
| How many services can be added? | No UI limit; import caps at 200 services. |
| Is the original code modified? | No. This repo is a clean-room sibling implementation. |
| Does the PIN encrypt data? | No. It is a screen gate; a DPAPI token is stored in `ramerame.lock`. |
| Can it auto-start with the computer? | Yes on Windows: enable **Mulai otomatis saat komputer menyala** in Settings → Umum. It writes the current user Run-key entry; non-Windows reports unavailable. |
| Why does the session survive deletion? | The WebView2 profile is intentionally preserved so login survives. |
| Where are operational logs? | `ramerame.log` and `ramerame.log.1`, 512 KB max each. They contain events without user content. |
| How do I check app health? | Open Settings → **Diagnostics** (it refreshes automatically) or click **Refresh**. Use **Copy report** for a bug report; the report contains no URLs or page content. |
| What version is running? | `0.16.1`, shown in the top bar as `RameRame v...`. |

## 6. Unverified limits

- Windows runtime behavior: WebView2 COM callbacks, Windows Hello prompt, tray.
- Full visual equivalence with the original 4,935-line script.
- Windows NSIS/MSI installers were built locally on Windows; clean-VM install and code signing remain to be verified for a public release.

Versi bahasa Indonesia: [Troubleshooting](troubleshooting.id.md).
