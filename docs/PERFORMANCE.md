# Performance & verification snapshot

Measured on the WSL2 development host (Linux, Node v26.14.0, cargo/rustc 1.100.1)
and the Windows toolchain exposed from it (Node v26.13.0, cargo/rustc 1.100.1,
Tauri CLI 2.13.0). Batches were run several times and ranges are given where the
host was noisy. Commands are the ones committed in `package.json`.

## Baseline → after

Baseline is commit `c3c7c1b`.

| Metric | Baseline | After | Notes |
|---|---|---|---|
| `npm test` warm wall time | 8.4–9.3 s (first cold run 24.5 s) | 0.86–0.97 s (1.3–1.7 s when host is busy) | ~9x; six gates run concurrently, config-flow timers are virtual, compiled Rust test binaries are reused |
| `npm run lint` | 1.40–1.57 s | 0.63–0.68 s | ~2.2x; JS syntax checks run in parallel |
| `npm run coverage` | n/a (no script) | 1.46 s, 35.9 % of `ui/js` lines (1301/3619) | new measurement script; same 35.9 % on `c3c7c1b` and after |
| Rust `cargo check` warnings, Windows | 8 | 0 | dead config snapshot helpers/field removed, tested core API annotated |
| Rust `cargo check` warnings, Linux | 25 | 17 | remaining warnings are Windows-only code paths that are unused on Linux; not addressed |
| `tsc -p tsconfig.json` | 1.95 s, clean | 1.44–1.58 s, clean | no code change; timing noise |
| `cargo metadata` + `rustfmt --check` | 2.25 s, clean | 0.74–0.76 s, clean | no code change; timing noise |
| `cargo test --lib` | 28 passed | 28 passed | pass count unchanged |
| Windows release exe | 10,752,000 B | 10,752,000 B | unchanged; all 19 brotli-compressed UI assets verified present in the exe |
| NSIS setup | 2,326,170 B | 2,326,700 B | repackaging noise, not a size win |
| MSI | 3,477,504 B | 3,559,424 B | repackaging noise (+2.4 %), not a size win |
| Windows full release build (bundles) | 194 s (cold deps) | 231.6 s / 283.4 s (profile experiments) | no build-time win claimed; experiments reverted |
| Hot-path latency | see bench below | no product hot-path change landed | one Rust attempt was slower and reverted |

No dimension improved by 100x. The measurable wins are test wall time (~9x) and
lint wall time (~2.2x); Rust warnings on the product target went from 8 to 0.

## Per-gate test timings (representative warm run)

| Gate | ms |
|---|---|
| contracts | 332 |
| parity | 699 |
| imports | 391 |
| config-flow | 319 |
| core | 258 |
| util | 700 |

All six gates run in parallel; wall time is dominated by the slowest gate.

## Benchmark output (`npm run bench`, best of 7)

These compare each "legacy" pattern with the function the shell actually uses
today. They are a snapshot, not a before/after for this optimization pass:

```
notices 20k x 200 rows: clone-convert 812.03ms, in-place 29.29ms
parse_unread 100k titles: old 19.87ms, live 4.75ms
is_youtube_host 200k: old 2.89ms, live 1.69ms
debounce 500 calls: dispatch 777.91µs, threads 1 -> 2, callbacks 1
eviction_victim 100k x 8 services: old 57.90ms, live 44.63ms
newer_snapshot 20k x 23 keys / 200 rows (tested core API, unused by shell): old 39.21ms, live 53.02ms
settle_popup_close lock pattern 200k: old 10.58ms, live 6.31ms
```

Known caveats:

- `newer_snapshot` is slower than the legacy scan, but the shell no longer calls
  it (snapshot merging happens in `ui/js/store.js`); it is covered by core tests
  and the bench only.
- The `settle_popup_close` bench re-implements the lock pattern (`live_settle`)
  instead of calling `downloads.rs::settle_popup_close`; the contracts test
  guards the one-lock invariant in the real function.

## Tried and reverted

1. `record_notice`: checking the dedupe time window first made the in-place bench
   slower (51.8–69.5 ms vs 29.3–44.6 ms), so it was reverted.
2. `[profile.release] strip = true`: exe 10,752,000 → 10,747,392 B (−4,608 B,
   −0.04 %), installers unchanged within noise. Reverted.
3. `strip = true` + `lto = "thin"`: exe 10,998,272 B (+246,272 B), NSIS
   2,378,970 B, MSI 3,649,536 B, and the full build took 283 s. Reverted.

## Reproduce

```bash
export PATH="$HOME/.cargo/bin:$PATH"
npm test
npm run lint
npm run typecheck
npm run check:build
npm run coverage
npm run bench
npm run test:ui          # needs Python + Playwright Chromium
```

Windows artifacts (from WSL or Windows):

```bash
cmd.exe /c "cd /d D:\SenjataPerang\RameRame && npm run tauri -- build --bundles nsis,msi"
```

## Coverage scope

`npm run coverage` runs the Node gates (`parity`, `imports`, `config-flow`) with
`NODE_V8_COVERAGE` and counts a line as covered when the innermost V8 range
containing its first non-space character ran at least once. It covers
`ui/js/**` only; the Playwright UI tests and Rust code are not included, so DOM
modules show low numbers (e.g. `settings.js` 4.3 %). The number is a regression
baseline, not a quality target on its own.
