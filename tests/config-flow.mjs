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

async function fresh(options = {}) {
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
          if (name === "save_config") { disk = args.data; return null; }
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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  await store.applyDiskConfig();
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
  await store.applyDiskConfig();
  assert.equal(store.S.services[0].id, "keep", "older rev must be ignored");
  setDisk("{not-json");
  await store.applyDiskConfig();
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
  await store.applyDiskConfig();
  assert.ok(Date.now() - started < 1000, "applyDiskConfig must stop waiting after its timeout");
  await wait(400);
  assert.equal(calls.filter(([name]) => name === "save_config").length, 0,
    "timed-out disk load must never echo a save");
  assert.equal(store.S.services[0].id, "whatsapp", "local state must stay untouched after a timeout");
  console.log("ok - timed-out disk load never clobbers newer config");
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
await restoreRoundTrip();
await staleAndMalformed();
await unlimitedSurvivesHydrate();
await slowLoadDoesNotOverwrite();
  await malformedStorageSurvivesHydrate();
  await staleMembershipFlagsAreDropped();
await invalidStoredServicesAreFiltered();
