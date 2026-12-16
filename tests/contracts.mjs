// Contract parity checks: frozen inventory always, plus read-only comparison
// against the original Sodium repository when it is available locally.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const newRoot = process.env.RAMERAME_NEW_ROOT || fileURLToPath(new URL("..", import.meta.url));
const candidate = process.env.RAMERAME_OLD_ROOT
  || (existsSync("/home/administrator/workspace/Sodium/") ? "/home/administrator/workspace/Sodium/" : "");
const oldRoot = candidate && existsSync(candidate + "src-tauri/src/lib.rs") ? candidate : "";
const readOld = (p) => readFileSync(oldRoot + p, "utf8");
const readNew = (p) => readFileSync(newRoot + p, "utf8");

function commands(text) {
  const out = new Set();
  for (const match of text.matchAll(/#\[tauri::command\]\s*(?:#\[[^\]]+\]\s*)*(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/g)) out.add(match[1]);
  return [...out].sort();
}
function events(text) {
  const out = new Set();
  for (const match of text.matchAll(/emit_to\([^,]+,\s*"([a-z-]+)"/g)) out.add(match[1]);
  return [...out].sort();
}
function keys(text) {
  const start = text.search(/(?:export\s+)?const CFG_KEYS\s*=\s*\[/);
  assert.ok(start >= 0, "CFG_KEYS missing");
  const block = text.slice(start, text.indexOf("];", start));
  // Prefix may be legacy "sodium." or "ramerame."; compare the key names.
  return [...block.matchAll(/"\w+\.([A-Za-z]+)"/g)].map((m) => m[1]);
}

const rustSources = readdirSync(newRoot + "src-tauri/src")
  .filter((name) => name.endsWith(".rs"))
  .map((name) => readNew("src-tauri/src/" + name))
  .join("\n");
const newCommands = commands(
  ["commands.rs", "downloads.rs", "notifications.rs", "lock.rs"]
    .map((f) => readNew("src-tauri/src/" + f)).join("\n")
);
const newEvents = events(rustSources);
const newKeys = keys(readNew("ui/js/core.js"));
const version = JSON.parse(readNew("src-tauri/tauri.conf.json")).version;

// A checked-in snapshot keeps public-contract drift detectable on CI hosts
// where the original repository is not present.
const snapshot = JSON.parse(readFileSync(new URL("./contract.snapshot.json", import.meta.url), "utf8"));
assert.deepEqual(newCommands, snapshot.commands,
  "command inventory drifted from the frozen contract; update the snapshot only for approved changes");
assert.deepEqual(newEvents, snapshot.events,
  "event inventory drifted from the frozen contract; update the snapshot only for approved changes");
assert.deepEqual(newKeys, snapshot.configKeys,
  "config-key inventory drifted from the frozen contract; update the snapshot only for approved changes");
assert.equal(newKeys.length, 24, "cfg keys must stay exactly 24");
assert.equal(version, snapshot.version, "app version drifted from the frozen contract");
for (const type of snapshot.bridgeTypes) {
  assert.match(readNew("bridge/bridge.js"), new RegExp('"' + type + '"'));
}
console.log(`ok - frozen contract: ${newCommands.length} commands, ${newEvents.length} events, `
  + `${newKeys.length} config keys, version ${version}`);

if (!oldRoot) {
  const message = "contracts: original Sodium baseline not found (set RAMERAME_OLD_ROOT=/path/to/Sodium/ with trailing slash)";
  if (process.env.RAMERAME_REQUIRE_BASELINE === "1") {
    console.error(message);
    process.exit(2);
  }
  console.error(message + " - skipping baseline comparison");
  process.exit(0);
}

const oldCommands = commands(readOld("src-tauri/src/lib.rs"));
// Added commands are allowed; every original command must survive.
assert.deepEqual(oldCommands.filter((name) => !newCommands.includes(name)), [],
  "original public commands must remain available");
assert.ok(newCommands.length > 53, "expected evolved command inventory");

assert.deepEqual(newEvents, events(readOld("src-tauri/src/lib.rs")), "event names differ");
assert.ok(!rustSources.includes("split_protected"),
  "eviction must not call into layout while holding the services lock (deadlock)");
assert.match(readNew("src-tauri/src/notifications.rs"), /record_notice\(&mut guard\.items/,
  "notification reports must update the store in place");
assert.match(readNew("src-tauri/src/util.rs"), /let \(guard, _\) = cv\s*\.wait_timeout\(state, wait\)/,
  "debounced writers must share one coalescing timer");
const lockSource = readNew("src-tauri/src/lock.rs");
for (const name of ["lock_change", "lock_disable", "lock_hello_setup"]) {
  const start = lockSource.indexOf("pub fn " + name + "(");
  assert.ok(start >= 0, "missing " + name);
  const body = lockSource.slice(start, lockSource.indexOf("\n}", start));
  assert.match(body, /rate_limit\(&state\)/, name + " must honour the PIN brake");
  assert.match(body, /note_failure\(&state\)/, name + " must count failed PIN attempts");
}
assert.match(lockSource.slice(lockSource.indexOf("pub fn lock_hello_verify(")),
  /rate_limit\(&state\)/, "Hello unlock must honour the PIN brake");
assert.match(lockSource.slice(lockSource.indexOf("pub fn lock_setup(")),
  /read_store\(&app\)\.is_some\(\)/, "setup must not overwrite an existing PIN");
assert.ok(existsSync(newRoot + "src-tauri/Cargo.lock"), "Rust dependencies must be pinned");
assert.ok(existsSync(newRoot + "LICENSE"), "distribution needs a license");
assert.ok(existsSync(newRoot + ".github/workflows/qa.yml"));
assert.ok(existsSync(newRoot + ".github/workflows/release.yml"));
assert.ok(existsSync(newRoot + "docs/OPERATIONS.md"));
assert.match(readNew("src-tauri/src/util.rs"), /pub fn init_log/, "runtime logging must exist");
assert.match(readNew("src-tauri/src/config.rs"), /backup_existing\(&target\)/, "config saves must stage a backup");
assert.match(readNew("src-tauri/src/config.rs"), /config-recovered-from-backup/, "backup recovery must be observable");
assert.match(readNew("src-tauri/src/lifecycle.rs"), /notifications::flush\(app, &state\)/, "shutdown must flush pending writes");
const dlSource = readNew("src-tauri/src/downloads.rs");
const settle = dlSource.slice(dlSource.indexOf("pub fn settle_popup_close("));
assert.equal((settle.slice(0, settle.indexOf("\n}")).match(/\.lock\(\)/g) || []).length, 1,
  "settle_popup_close must use one download lock, not three");
const bundle = JSON.parse(readNew("src-tauri/tauri.conf.json")).bundle;
assert.ok(bundle.icon && bundle.icon.length > 0, "bundle must declare app icons");
assert.equal(bundle.windows?.nsis?.installerIcon, "icons/icon.ico");

assert.deepEqual(newKeys.filter((k) => k !== "theme"), keys(readOld("ui/main.js")),
  "original config keys must remain available");
for (const type of ["hello", "notif", "pagepointer"]) {
  assert.match(readNew("bridge/bridge.js"), new RegExp('"' + type + '"'));
  assert.match(readOld("bridge/bridge.js"), new RegExp('"' + type + '"'));
}
assert.equal(version, JSON.parse(readOld("package.json")).version);
console.log("ok - original Sodium commands, events, config keys and bridge reports match");
