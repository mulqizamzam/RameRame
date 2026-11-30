# Sodium Next

Clean-room, modular reimplementation of Sodium's desktop shell. The original
repository is untouched; this directory is a sibling implementation built from
its observed behavior.

## Contract parity

Verified by `npm test`:

- 53 Tauri command names, identical to the original.
- 16 event names with the same payload shapes.
- 23 config keys, same `config.json` shape `{ rev, data }`.
- Bridge reports: `{v:1,t:"hello"|"notif"|"pagepointer"}`.
- Version `0.16.1`.

## Layout

```
src-tauri/core/mod.rs   std-only domain logic + 8 unit tests
  validation, layout planning, eviction, notification dedupe,
  config revision merge
src-tauri/src/          platform shell
  state.rs          grouped AppState
  commands.rs       the 53-command public surface (thin wrappers)
  lifecycle.rs      WebView creation, LRU eviction, tray, shutdown
  layout.rs         pure plan -> native WebView placement
  bridge.rs         WebView2 WebMessage receiver
  downloads.rs      Save As + observe-only WebView2 progress
  notifications.rs  bridge reports -> durable notification store
  config.rs         revisioned atomic config + lock key preservation
  lock.rs           PIN/DPAPI, Windows Hello, idle watcher, rate limit
  shortcuts.rs      focus-scoped global shortcuts
ui/js/                ES modules, no framework/bundler
  core.js           pure UI logic (also imported by Node tests)
  store.js          localStorage working copy + config.json mirror
  services.js       catalog, CRUD, sidebar, switching
  panels.js         one panel/drawer machinery
  notifications.js  inbox drawer
  downloads.js      download drawer
  mute.js           quiet mode model
  split.js          split-view chrome and divider
  lock.js           lock screen
  updater.js        GitHub updater + hash-pinned adblock updates
  quick.js          command palette
  settings.js       settings sections, import/export
```

## Behavioral essentials kept

- One native service WebView alive by default; others are parked off-screen at
  `-32000` (not hidden) so pages keep running and sessions survive.
- Pinned services, split panes and sources with live downloads are exempt from
  LRU eviction.
- Per-service notification and microphone/camera policies; global mute wins
  over notification policy without erasing it.
- Page notifications recorded through the bridge, deduped by tag or identical
  report within 5 s, capped at 200, persisted debounced to `notifications.json`.
- Native Save As for every download; observe-only progress observer;
  cancel/pause/resume/forget; orphan rows retired instead of hanging.
- Split view double gate (window >= 1600, monitor >= 1920 logical px),
  companion picker, swap, divider drag.
- Tray hide-on-close, graceful 1.2 s profile flush on exit, focus-scoped
  shortcuts `Ctrl+1..9`, `Alt+Space`, `Ctrl+,`, `Alt+Shift+L`.
- Config import/export, 16 MB cap, service id/url validation, backup on import.

## Deliberate improvements

1. **Domain core separated from Tauri.** Layout, eviction, notification dedupe,
   config revisioning and validation are pure and tested without Windows.
2. **Least-privilege capability.** `webviews:["ui"]` instead of `windows:["main"]`:
   the original window rule also matches child webviews. Remote service pages
   get no IPC even if the remote guard regresses.
3. **CSP added.** Scripts from `self` only; GitHub endpoints explicitly allowed
   in `connect-src`; no inline script and no frames.
4. **Adblock integrity pin.** Remote script is accepted only when its SHA-256
   matches both the fetched manifest and the pinned bundled-script hash.
   Imported configs cannot inject adblock JavaScript unless the hash matches.
5. **Rust-side lock brake.** `lock_verify` throttles after five failures in
   Rust, not only in the UI. Lock remains a screen gate, not data encryption.
6. **Thinner commands.** All 53 commands are thin wrappers over testable
   modules; the previous 156 KB single file is gone.
7. **Lower drag polling** (30 ms instead of 16 ms) with the same global
   mouse-button release detection.

## Verification

```
npm test                       # contracts, browser logic, Rust core + util tests
rustfmt --emit stdout src-tauri/src/*.rs src-tauri/core/mod.rs
node --check ui/js/*.js
```

All of the above pass on this host. A full `cargo build` was **not** run here:
this Linux host lacks `gdk-3.0`, which Tauri's Linux backend needs. The target
platform is Windows; use the same Windows CI path as the original for a release
build and GUI verification.

## Not verified

- Windows runtime behavior (WebView2 COM callbacks, Hello prompt, tray).
- Visual equivalence: the UI is functionally equivalent but uses a simpler
  DOM/CSS and ES modules rather than the original 4,935-line script.
