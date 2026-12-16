// Headless integration test: localStorage <-> config.json IPC lifecycle.
// No DOM, no framework, no network: a minimal Tauri IPC stub drives real modules.
import assert from "node:assert/strict";
import { CFG_KEYS } from "../ui/js/core.js";

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    raw: map,
  };
}

// The suite exercises ~4.5s of real debounce, retry and timeout sleeps. A
// controllable virtual clock fires the same timers in the same order and
// keeps Date.now() consistent, so the suite runs in milliseconds instead
// of seconds without changing the windows under test.
let clockNow = 1_700_000_000_000;
let timerSeq = 0;
const timers = new Map();
const realImmediate = globalThis.setImmediate;
globalThis.setTimeout = (fn, ms = 0, ...args) => {
  const id = ++timerSeq;
  timers.set(id, { at: clockNow + Math.max(0, Number(ms) || 0), fn: () => fn(...args) });
  return id;
};
globalThis.clearTimeout = (id) => { timers.delete(id); };
Date.now = () => clockNow;
const tick = () => new Promise((resolve) => realImmediate(resolve));
function dueTimer(limit) {
  let best = null;
  for (const [id, entry] of timers) {
    if (entry.at > limit) continue;
    if (!best || entry.at < best[1].at || (entry.at === best[1].at && id < best[0])) best = [id, entry];
  }
  return best;
}
async function wait(ms) {
  const target = clockNow + ms;
  for (let entry = dueTimer(target); entry; entry = dueTimer(target)) {
    timers.delete(entry[0]);
    clockNow = Math.max(clockNow, entry[1].at);
    entry[1].fn();
    await tick();
  }
  clockNow = Math.max(clockNow, target);
  await tick();
}
async function settle(promise) {
  const state = { done: false, value: undefined, error: undefined };
  promise.then((value) => { state.done = true; state.value = value; },
    (error) => { state.done = true; state.error = error; });
  for (;;) {
    await tick();
    if (state.done) break;
    const entry = dueTimer(Infinity);
    if (!entry) throw new Error("virtual clock cannot advance: no timer pending");
    await wait(entry[1].at - clockNow);
  }
  if (state.error) throw state.error;
  return state.value;
}

async function fresh(options = {}) {
  timers.clear();
  clockNow = 1_700_000_000_000;
  const calls = [];
  let disk = null;
  globalThis.localStorage = makeStorage();
  globalThis.window = {
    __TAURI__: {
    core: {
      invoke: async (name, args) => {
        calls.push([name, args]);
        if (name === "load_config") {
          if (options.loadDelay) await new Promise((resolve) => setTimeout(resolve, options.loadDelay));
          return disk;
        }
        if (name === "save_config") {
          if (options.saveDelay) await new Promise((resolve) => setTimeout(resolve, options.saveDelay));
          if (options.failSaves) {
            options.failSaves -= 1;
            throw new Error("disk write failed");
          }
          disk = args.data;
          return null;
        }
        return null;
      },
      },
      event: { listen: async () => {} },
      app: { getVersion: async () => "0.16.1" },
    },
  };
  const url = new URL("../ui/js/store.js", import.meta.url).href + "?v=" + Math.random();
  const store = await import(url);
  return { store, calls, setDisk: (text) => { disk = text; }, disk: () => disk };
}

async function themeRoundTrip() {
  const { store, disk } = await fresh();
  store.hydrate();
  store.write("ramerame.theme", "light");
  store.scheduleSave();
  await wait(320);
  const snap = JSON.parse(disk());
  assert.equal(snap.data["ramerame.theme"], "light", "theme must be part of the persisted snapshot");
  console.log("ok - theme mode persists through the managed config snapshot");
}

async function saveRoundTrip() {
  const { store, calls, disk } = await fresh();
  store.hydrate();
  assert.deepEqual(store.S.services.map((s) => s.id), ["whatsapp"], "fresh install has one default service");
  store.S.services.push({ id: "telegram", name: "Telegram", url: "https://web.telegram.org/k/" });
  store.markOnboarded();
  store.saveServices();
  assert.equal(localStorage.getItem("ramerame.onboarded"), "1");
  await wait(320);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 1, "writes are debounced once");
  const snap = JSON.parse(disk());
  assert.equal(snap.rev, 1);
  assert.ok(snap.data["ramerame.services"].includes("telegram"));
  assert.ok(!("ramerame.lock" in snap.data), "PIN blob must never enter the UI snapshot");
  assert.ok(!("ramerame.preImportBackup" in snap.data), "backup key must never be exported");
  assert.ok(Object.keys(snap.data).every((k) => CFG_KEYS.includes(k)));
  console.log("ok - fresh state saves one debounced, managed-key-only snapshot");
}

async function restoreRoundTrip() {
  const { store, calls, setDisk } = await fresh();
  store.hydrate();
  const data = { "ramerame.services": JSON.stringify([{ id: "x", name: "X", url: "https://x.test/" }]), "ramerame.maxAlive": "3" };
  setDisk(JSON.stringify({ rev: 9, data }));
  await settle(store.applyDiskConfig());
  assert.equal(store.S.cfgRev, 9);
  assert.deepEqual(store.S.services.map((s) => s.id), ["x"]);
  assert.equal(store.S.maxAlive, 3);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 0, "restore must not echo a save");
  console.log("ok - newer disk snapshot replaces working copy without write-back");
}

async function staleAndMalformed() {
  const { store, setDisk } = await fresh();
  localStorage.setItem("ramerame.services", JSON.stringify([{ id: "keep", name: "Keep", url: "https://keep.test/" }]));
  store.hydrate();
  setDisk(JSON.stringify({ rev: 0, data: { "ramerame.services": "[]" } }));
  await settle(store.applyDiskConfig());
  assert.equal(store.S.services[0].id, "keep", "older rev must be ignored");
  setDisk("{not-json");
  await settle(store.applyDiskConfig());
  assert.equal(store.S.services[0].id, "keep", "malformed snapshot must be ignored");
  assert.equal(store.S.applying, false, "failed apply must clear the guard");
  console.log("ok - stale and malformed snapshots cannot corrupt working state");
}

async function unlimitedSurvivesHydrate() {
  const { store } = await fresh();
  localStorage.setItem("ramerame.maxAlive", "0");
  store.hydrate();
  assert.equal(store.S.maxAlive, 0, "stored unlimited setting must not collapse to 1");
  console.log("ok - unlimited max-alive setting survives hydration");
}

async function slowLoadDoesNotOverwrite() {
  const { store, calls, setDisk } = await fresh({ loadDelay: 1500 });
  store.hydrate();
  const data = { "ramerame.services": JSON.stringify([{ id: "remote", name: "Remote", url: "https://remote.test/" }]) };
  setDisk(JSON.stringify({ rev: 9, data }));
  const started = Date.now();
  await settle(store.applyDiskConfig());
  assert.ok(Date.now() - started < 1000, "applyDiskConfig must stop waiting after its timeout");
  await wait(400);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 0,
    "timed-out disk load must never echo a save");
  assert.equal(store.S.services[0].id, "whatsapp", "local state must stay untouched after a timeout");
  console.log("ok - timed-out disk load never clobbers newer config");
}

async function timedOutLoadBootDoesNotOverwriteDisk() {
  const { store, calls, setDisk } = await fresh({ loadDelay: 1500 });
  store.hydrate();
  const data = { "ramerame.services": JSON.stringify([{ id: "remote", name: "Remote", url: "https://remote.test/" }]), "ramerame.maxAlive": "3" };
  setDisk(JSON.stringify({ rev: 9, data }));
  await settle(store.applyDiskConfig());
  assert.equal(store.S.storage.load, "timeout", "slow load must be reported as timeout");
  // The boot sequence continues after the timeout and must not echo the
  // stale local state back to disk while a newer snapshot may exist there.
  store.saveSplit();
  await wait(400);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 0,
    "boot after a timed-out load must not overwrite a newer disk snapshot");
  console.log("ok - boot after a timed-out load does not overwrite newer disk config");
}

async function malformedStorageSurvivesHydrate() {
  const { store } = await fresh();
  localStorage.setItem("ramerame.services", "{}");
  localStorage.setItem("ramerame.pinned", "{}");
  localStorage.setItem("ramerame.disabled", "\"nope\"");
  localStorage.setItem("ramerame.groups", "{\"a\":1}");
  localStorage.setItem("ramerame.zoomByService", "[]");
  localStorage.setItem("ramerame.downloads", "{\"x\":1}");
  localStorage.setItem("ramerame.adblockInfo", "7");
  localStorage.setItem("ramerame.iconSize", "-40");
  store.hydrate();
  assert.deepEqual(store.S.services.map((s) => s.id), ["whatsapp"], "non-array services fall back to default");
  assert.equal(store.S.pinned.size, 0);
  assert.equal(store.S.disabled.size, 0);
  assert.deepEqual(store.S.groups, []);
  assert.deepEqual(store.S.zoomByService, {});
  assert.deepEqual(store.S.downloads, []);
  assert.deepEqual(store.S.adblockInfo, {});
  assert.equal(store.S.iconSize, 48);
  console.log("ok - malformed stored types cannot break hydration");
}

async function invalidStoredServicesAreFiltered() {
  const { store } = await fresh();
  localStorage.setItem("ramerame.services", JSON.stringify([
    { id: "ok", name: "OK", url: "https://ok.test/" },
    { id: "bad id", name: "Bad", url: "https://x.test/" },
    { id: "evil", name: "Evil", url: "file:///etc/passwd" },
    { id: "ok", name: "Duplicate", url: "https://dup.test/" }
  ]));
  store.hydrate();
  assert.deepEqual(store.S.services.map((s) => s.id), ["ok"]);
  assert.equal(store.S.services[0].name, "OK");
  console.log("ok - invalid stored service entries are filtered");
}

async function failedSaveRetriesInOrder() {
  const { store, calls, disk } = await fresh({ failSaves: 1 });
  store.hydrate();
  store.markOnboarded();
  store.scheduleSave();
  await wait(320);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 1);
  assert.match(store.S.storage.saveError, /disk write failed/);
  assert.ok(store.S.storage.retryAt > Date.now(), "a failed save must schedule a retry");
  await wait(1150);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 2, "failed save must retry once");
  assert.equal(store.S.storage.saveError, "", "a successful retry must clear the error");
  assert.ok(JSON.parse(disk()).rev >= 1);
  console.log("ok - failed configuration saves retry and clear their error");
}

async function overlappingSavesAreSerialized() {
  const { store, calls, disk } = await fresh({ saveDelay: 500 });
  store.hydrate();
  store.markOnboarded();
  store.saveServices();
  await wait(320);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 1, "first save is in flight");
  store.write("ramerame.showNames", "1");
  store.scheduleSave();
  await wait(300);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 1,
    "a change during an in-flight save must not start a second overlapping write");
  await wait(650);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 2,
    "queued changes must save after the first write settles");
  assert.equal(JSON.parse(disk()).data["ramerame.showNames"], "1");
  console.log("ok - overlapping configuration saves are serialized and coalesced");
}

async function localStorageWriteFailureIsSurfaced() {
  const { store } = await fresh();
  store.hydrate();
  const original = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw new Error("quota full"); };
  assert.equal(store.write("ramerame.showNames", "1"), false);
  assert.match(store.S.storage.localError, /quota full/);
  assert.equal(store.S.errors[0].scope, "menyimpan pengaturan lokal");
  globalThis.localStorage.setItem = original;
  assert.equal(store.write("ramerame.showNames", "1"), true);
  assert.equal(store.S.storage.localError, "");
  console.log("ok - local storage write failures are captured and cleared");
}

async function downloadHistoryStaysBounded() {
  const { store, disk } = await fresh();
  store.hydrate();
  store.S.downloads = Array.from({ length: 80 },
    (_, i) => ({ name: "file-" + i, path: "/tmp/file-" + i, source: "x", time: i, status: "completed" }));
  store.saveDownloads();
  assert.equal(store.S.downloads.length, 50, "in-memory history must be capped");
  await wait(320);
  assert.equal(JSON.parse(disk()).data["ramerame.downloads"] ? JSON.parse(JSON.parse(disk()).data["ramerame.downloads"]).length : 0,
    50, "persisted history must also be capped");
  console.log("ok - download history stays bounded in memory and on disk");
}

async function flushSavePersistsPendingChangeImmediately() {
  const { store, calls, disk } = await fresh();
  store.hydrate();
  store.write("ramerame.showNames", "1");
  store.scheduleSave();
  store.flushSave();
  await wait(60);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 1,
    "flush must start the save without waiting for the debounce");
  assert.equal(JSON.parse(disk()).data["ramerame.showNames"], "1");
  await wait(320);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 1,
    "flush must clear the pending debounce timer");
  console.log("ok - pending configuration changes flush immediately");
}

async function staleMembershipFlagsAreDropped() {
  const { store } = await fresh();
  localStorage.setItem("ramerame.services", JSON.stringify([
    { id: "known", name: "Known", url: "https://known.test/" }
  ]));
  localStorage.setItem("ramerame.pinned", JSON.stringify(["known", "ghost"]));
  localStorage.setItem("ramerame.disabled", JSON.stringify(["ghost", "known"]));
  store.hydrate();
  assert.deepEqual([...store.S.pinned], ["known"], "pins for absent services must not reach Rust");
  assert.deepEqual([...store.S.disabled], ["known"], "disabled flags for absent services must be dropped");
  console.log("ok - membership flags are restricted to existing services");
}

await saveRoundTrip();
await themeRoundTrip();
await restoreRoundTrip();
await staleAndMalformed();
await unlimitedSurvivesHydrate();
await slowLoadDoesNotOverwrite();
  await malformedStorageSurvivesHydrate();
  await staleMembershipFlagsAreDropped();
await invalidStoredServicesAreFiltered();
await failedSaveRetriesInOrder();
await overlappingSavesAreSerialized();
await localStorageWriteFailureIsSurfaced();
await downloadHistoryStaysBounded();
await flushSavePersistsPendingChangeImmediately();
await timedOutLoadBootDoesNotOverwriteDisk();
