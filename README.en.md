# RameRame — Beginner Documentation

RameRame is a **clean-room modular reimplementation** of the Sodium desktop shell. The original repository is untouched; this directory is a sibling implementation built from observed behavior. Goal: keep full contract compatibility (command names, event names, config shape, bridge protocol) with code that is easier to test and maintain.

Current version: **0.16.1**. License: **MIT**.

## Who is this for?

Beginners who want to:

- understand the app without reading Rust/JavaScript first;
- install, run, and use it day to day;
- change or extend it safely;
- look up terms such as *WebView*, *IPC*, *config rev*, or *LRU*.

Start with [Getting started](docs/getting-started.en.md), then the [User guide](docs/user-guide.en.md). For "why is the code like this", read [Architecture](docs/architecture.en.md).

## What does it do, briefly?

> **Release status:** there is no hosted download attached to this repository; Windows `.exe` and `.msi` installers are built from source (see "Quick start" below).

RameRame opens many web services (WhatsApp, Telegram, YouTube, Gmail, and 27 more) inside **one desktop window**, each in its own WebView with its own login profile.

- One service is active in the center; others are "parked" at coordinate `-32000` (still alive, not closed) so sessions and pages keep running.
- The number of live WebViews is controlled by **"Hidup bareng"** (live together), default `1`; `∞` means unlimited.
- Page notifications are collected into a local inbox; nothing is sent to a server.
- No server, database, account, or telemetry. All data stays on the user's machine.

## Main features

| Feature | Short description |
|---|---|
| 31 built-in services | Ready catalog + custom URL services (http/https) |
| Service management | Add, edit, pin, disable, duplicate, delete, groups; service list drawer with search and badges |
| Multi-WebView | One active WebView, others parked; LRU evicts the least recently used |
| Split view | Two side-by-side panes (only when window ≥ 1180 and monitor ≥ 1280 logical px) |
| Quiet mode | Manual (30 m/1 h/2 h/until morning) or schedule |
| Theme | Dark and light, following the Windows setting |
| Notification inbox | Up to 200 entries, deduplicated by tag/content |
| Downloads | Native Save As, progress, pause/resume/cancel, history |
| App lock | 4–6 digit PIN (DPAPI) + optional Windows Hello; not data encryption |
| YouTube adblock | Bundled script + hash-pinned updates |
| App updater | GitHub release check, download installer, install via button |
| Import/export | JSON snapshot up to 16 MB with a pre-import backup and one-click restore |
| Shortcuts | `Ctrl+1..9`, `Alt+Space`, `Ctrl+,`, `Alt+Shift+L` |
| Tray | Open, Quiet mode, Lock, Quit; close hides to tray |

## Verified contracts

`npm test` (passes on this host) confirms:

- **55** Tauri commands: all 53 original names remain, plus compatible additive commands;
- **16** event names with matching payload shapes;
- **23** config keys with the `config.json` shape `{ rev, data }`;
- bridge reports: `{v:1,t:"hello"|"notif"|"pagepointer"}`;
- version `0.16.1`;
- 18 Rust core tests + 5 Rust util tests + 28 Rust library tests total + browser logic tests + config flow tests.

## Requirements

| Need | Detail |
|---|---|
| Run the release app | Windows 10/11 with WebView2 Runtime. Installer is unsigned. |
| Build from source | Node.js 22 (CI version), stable Rust, Tauri CLI (`@tauri-apps/cli`), Windows for GUI build. |
| Test without Windows | Node + `rustc` are enough for `npm test`, `lint`, `typecheck`, `check:build`, `bench`. |

On this development host (WSL2) a Linux `cargo build --release --features tauri/custom-protocol` succeeds (~2 min). A Linux host without GTK dev packages (`gdk-3.0`) still cannot build the GUI; Windows remains the release target.

## Quick start

```bash
npm install
npm test              # contracts, browser logic, config flow, Rust tests
npm run lint           # invariants + node --check
npm run typecheck      # strict checkJs on ui/js/core.js
npm run check:build   # locked Cargo metadata + rustfmt --check
npm run coverage      # UI line coverage from the Node gates (V8)
npm run bench          # std-only microbenchmarks
npm run tauri -- dev   # run the app (needs Tauri toolchain)
```

Windows installer: `npm run tauri -- build --bundles nsis,msi`.

App icons ship in `src-tauri/icons/` (generated from `icon-source.png`). If the source icon changes, rerun `npm run tauri -- icon icon-source.png`.

## Documentation map

| Document | Contents |
|---|---|
| [Getting started](docs/getting-started.en.md) | Install, first run, first service |
| [User guide](docs/user-guide.en.md) | All user-facing features |
| [Architecture & development](docs/architecture.en.md) | Modules, data flow, security, build, CI |
| [Technical reference](docs/reference.en.md) | 55 commands, 16 events, 24 config keys, bridge protocol |
| [Troubleshooting & FAQ](docs/troubleshooting.en.md) | Common problems, recovery, limits |
| [Glossary](docs/glossary.en.md) | Beginner terms |
| [Operations (existing)](docs/OPERATIONS.md) | Short operational notes in English |
| [Performance](docs/PERFORMANCE.md) | Baseline vs after, benchmarks, reverted experiments |

Versi bahasa Indonesia: [README.md](README.md).

## Project structure (short)

```
README.md                 this document (Indonesian)
README.en.md              English mirror
package.json              npm scripts, version, dev dependencies
tsconfig.json             strict checkJs for ui/js/core.js
ui/                       ES-module frontend, no framework/bundler
  index.html              full UI structure (static HTML)
  style.css               visual styles
  icons.js                brand icon paths + SVG glyphs
  js/                     UI logic (core.js is pure, no DOM/IPC)
bridge/bridge.js          page side: {v:1,t:...} → WebView2 host
adblock/                  youtube.js + manifest.json (SHA-256 pin)
src-tauri/
  tauri.conf.json         app identity, CSP, bundling
  capabilities/default.json  IPC only for webview "ui"
  Cargo.toml / Cargo.lock pinned Rust dependencies
  core/mod.rs             std-only domain logic + 18 unit tests
  src/                    platform shell (Rust)
tests/                    contracts, parity, config flow, lint
benches/perf.rs           std-only benchmarks
.github/workflows/        QA (Ubuntu+Windows) and release (Windows)
docs/                     bilingual docs + OPERATIONS.md
```

## Verification performed

- `npm test` → passed (`TEST_EXIT:0`), including 18/18 `core` tests and 6/6 `util` tests; `cargo test --lib` → 29/29 passed.
- `node --check` on all JS files → passed via `npm run lint` in CI.
- `cargo check --release` for the Windows target → passed (Rust 1.100.1, MSVC toolchain).
- NSIS installer built on Windows 10/11: `RameRame_0.16.1_x64-setup.exe` (2.2 MiB), installed silently; the app opens a "RameRame" window and writes `ramerame.log` (`startup`, `health-config-ok/empty`).

## Not verified

- Interactive UI flows at browser level are covered by Playwright (`npm run test:ui`); native WebView2, tray, and real service login flows are not.
- Windows Hello prompt and WebView2 COM callbacks were only observed with the app running, not per feature.
- Full visual equivalence: functionally equivalent UI, but simpler DOM/CSS and ES modules than the original 4,935-line script.
- MSI bundle (`--bundles msi`) is now built (3.4 MiB) alongside NSIS (2.2 MiB); all 19 compressed UI assets were verified inside `ramerame.exe`. Installing the MSI on a clean Windows machine is still untested.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Mulqizamzam.
