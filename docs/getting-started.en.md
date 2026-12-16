# Getting started with RameRame

This guide is for someone who has never used RameRame. We will set up the environment, run the app, add the first service, and learn the most-used buttons.

> **Important:** the app targets **Windows 10/11 + WebView2**. Release installers (NSIS `.exe` and MSI) are produced by the Windows build; local Windows builds have been verified, while a clean-VM install and code signing are still pending for public distribution.

## 1. What you need first

| Scenario | Requirements |
|---|---|
| Using a ready installer | Windows 10/11, WebView2 Runtime, `.exe`/`.msi` installer |
| Building from source | Windows 10/11, WebView2 Runtime, **Node.js 22**, **stable Rust**, internet for `npm install` |
| Only running tests | Node.js + `rustc`; Windows not required |

Quick terms:

- **Tauri** = framework that uses Rust for the window "shell" and HTML/JS for the UI.
- **WebView2** = the Chromium engine built into Windows used to render service pages.
- **Profile** = a per-service folder holding cookies/login, separate from other services.

No account, server, or database needs to be prepared.

## 2. Get a copy of the code

Download or clone the repository into a local folder. No secret setup is needed; all settings live in `package.json`, `tsconfig.json`, and `src-tauri/tauri.conf.json`.

> Do not put a repository URL containing a personal access token into files you share.

## 3. Install dependencies

Open a terminal in the project folder:

```bash
npm install
```

This installs two dev dependencies: `@tauri-apps/cli` (the `tauri` command) and `typescript` (for `npm run typecheck`). `package-lock.json` pins their exact versions; use `npm ci` for a reproducible install, and `npm install` when intentionally updating the lockfile.

## 4. Check health (optional but recommended)

```bash
npm test
npm run lint
npm run typecheck
npm run check:build
```

When `npm test` passes you will see lines like:

```
ok - frozen contract: 60 commands, 16 events, 24 config keys, version 0.16.1
test result: ok. 18 passed; 0 failed   # core
test result: ok. 6 passed; 0 failed    # util
ok - all 6 test gates passed
```

That means the app contracts still match and the core logic runs.

## 5. Run the app

```bash
npm run tauri -- dev
```

Tauri compiles the Rust shell and opens a "RameRame" window. On first launch, because no onboarding marker exists yet, the **Add service** panel appears with 31 built-in services.

### Common issue on Linux

A full `cargo build` needs `gdk-3.0` (Tauri's Linux backend). If it is missing, the build fails. That is not a code defect — use Windows for the GUI build, or just run the test commands above.

## 6. Add your first service

1. In the **Add service** panel, type a name in the search box, e.g. `WhatsApp`.
2. Click the tile. The service opens immediately and becomes active.
3. Sign in as usual on that page. The session is stored in that service's profile, not on any server.

Alternatively, click **+** in the sidebar any time to open the same panel.

### Custom URL

If the service you want is not in the catalog:

1. Open the **Add service** panel.
2. Fill **Name** and **URL** under *URL sendiri* / custom URL.
3. URL must start with `http://` or `https://` (other schemes are rejected).
4. Click **Add** / **Tambah**.

## 7. Learn the interface

### Sidebar (left)

| Button | Function |
|---|---|
| Service icon | Switch to that service; right-click for Pin / Edit / Disable / Duplicate / Delete |
| **☰** | Service list (right drawer: search, unread badges, pins, Manage/Add buttons) |
| **+** | Add a service |
| Bell | Notification inbox |
| Down arrow | Download history |
| Moon | Quiet mode |
| Panels | Split view (needs a window ≥ 1180 logical px) |
| Gear | Settings |

All buttons use 44×44 px SVG icons. The theme follows Windows: dark or light automatically.

### Top bar

| Control | Function |
|---|---|
| Active service name | Shows the currently open service |
| **Hidup bareng** ("live together") | Number of WebViews kept alive: `1`, `2`, `3`, `5`, or `∞` |
| **− / 100% / +** | Zoom out / reset to 100% / zoom in on the active service |
| ⟳ | Reload the active service |
| 🔔 | Notification permission for the active service: Allow / Default / Deny |
| ⇧ | Check for app updates |
| `RameRame v...` | Running version |

### Closing the app

The window **X** hides the app to the tray (the process keeps running). To quit fully, right-click the tray icon → **Keluar** / Quit. On exit the app flushes pending notification writes, then closes WebViews after a 1.2-second profile flush window.

## 8. Where data is stored

Everything is under `%APPDATA%\id.ramerame.desktop\`:

| File / folder | Contents |
|---|---|
| `config.json` | Settings snapshot `{ rev, data }` |
| `config.bak.json` | Last known-good copy, written atomically before each save |
| `notifications.json` | Notification history (max 200) |
| `ramerame.log`, `ramerame.log.1` | Operational log (512 KB rotation) |
| `window-state.json` | Window size and position |
| `profiles/<service-id>/` | WebView2 profile per service (cookies, login, cache) |

The `ramerame.lock` key (PIN credential) lives in `config.json` as a **top-level** key, not inside `data`, and is never exported.

## 9. Next steps

- [User guide](user-guide.en.md) — every feature explained.
- [Technical reference](reference.en.md) — commands, events, config keys.
- [Troubleshooting](troubleshooting.en.md) — when something goes wrong.

Versi bahasa Indonesia: [Memulai](getting-started.id.md).
