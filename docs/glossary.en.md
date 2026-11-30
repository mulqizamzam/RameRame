# RameRame Glossary

Terms that appear in the code and docs, explained for beginners.

| Term | Plain meaning | Where it appears |
|---|---|---|
| **Tauri** | Desktop framework: Rust shell + web UI | `src-tauri/` |
| **WebView2** | Windows Chromium engine used to render service pages | Windows runtime |
| **WebView** | One internal "browser window" inside the app; each service has one | `src-tauri/src/lifecycle.rs` |
| **IPC** | How the web UI talks to the Rust shell (invoke & events) | `ui/js/store.js`, `lib.rs` |
| **invoke** | A call from UI to a Rust command | `invoke("name", args)` |
| **event** | A message from Rust to UI (or between UI parts) | `listen("name", fn)` |
| **command** | A Rust function callable from the UI; 53 in this app | `commands.rs`, `lib.rs` |
| **bridge** | Small script injected into service pages to forward notifications | `bridge/bridge.js` |
| **bridge report** | Message `{v:1,t:"hello"|"notif"|"pagepointer"}` from page to host | `bridge/bridge.js` |
| **config rev** | Config revision number; the snapshot with the larger `rev` wins | `{rev,data}` |
| **snapshot** | Full settings copy containing `rev` and `data` | `config.json`, export |
| **CFG_KEYS** | The 23 managed config keys | `ui/js/core.js`, `config.rs` |
| **localStorage** | Webview storage; the working copy before disk write | `ui/js/store.js` |
| **hydrate** | Fill UI state from localStorage at startup | `store.js::hydrate()` |
| **profile** | `profiles/<id>/` folder holding cookies/login/cache per service | `%APPDATA%\id.ramerame.desktop\` |
| **LRU** | Least Recently Used — rule for evicting the least-used WebView | `core::eviction_victim` |
| **MRU** | Most Recently Used — WebView list ordered by last use | `state::Services.alive_mru` |
| **parked** | Inactive WebView placed at `-32000`, still alive | `PARK_POS` |
| **eviction** | Removing WebViews when count exceeds `maxAlive` | `lifecycle::evict` |
| **pin** | Mark a service as LRU-exempt and start it at boot | `set_pinned` |
| **split view** | Two service panes side by side | `ui/js/split.js` |
| **companion** | The service in the right pane during split view | `split_set_companion` |
| **gate** | Requirement: window ≥1180 and monitor ≥1280 logical px | `core::compute_split_gate` |
| **drawer** | Side panel for the notification inbox or download list | `ui/js/panels.js` |
| **scrim** | Dark layer behind a dialog panel | `ui/index.html` |
| **CSP** | Content Security Policy — restricts script/connection sources | `tauri.conf.json` |
| **capability** | IPC permission; here only webview `ui` has it | `capabilities/default.json` |
| **DPAPI** | Windows API protecting data under the user account; wraps the PIN token | `lock.rs` |
| **Windows Hello** | OS biometric/PIN consent; here unlocks the DPAPI token without entropy | `lock_hello_verify` |
| **entropy** | Extra DPAPI input; for the PIN, the digits themselves | `protect(token, pin)` |
| **PIN brake** | 30-second lockout after 5 wrong PINs | `PIN_FAILURE_LIMIT` |
| **debounce** | Delay a write until activity stops; only the last call runs | `util::debounced` |
| **atomic write** | Write to temp file then `rename`, so no half-written file appears | `util::atomic_write` |
| **backup** | `config.bak.json`, last valid copy before a save | `config::backup_existing` |
| **adblock pin** | Fixed SHA-256 hash a script must match before acceptance | `ADBLOCK_SHA256` |
| **SHA-256** | Hash function used to verify file/script contents | `ui/js/updater.js` |
| **catalog** | The 31 built-in services addable with one click | `store.js::CATALOG` |
| **brand / glyph** | Icon source: brand icon path or simple SVG | `ui/icons.js` |
| **zoom** | Page scale for a service, per service | `set_service_zoom` |
| **Quiet mode** | Global notification suppression, manual or scheduled | `ui/js/mute.js` |
| **onboarded** | Marker that the user picked a first service | `ramerame.onboarded` |
| **Clean-room** | Reimplementation from observed behavior, not copied source | `README.md` |

Versi bahasa Indonesia: [Glosarium](glossary.id.md).
