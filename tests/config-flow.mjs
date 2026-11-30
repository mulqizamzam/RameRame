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

async function fresh() {
  const calls = [];
  let disk = null;
  globalThis.localStorage = makeStorage();
  globalThis.window = {
    __TAURI__: {
      core: {
        invoke: async (name, args) => {
          calls.push([name, args]);
          if (name === "load_config") return disk;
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

await saveRoundTrip();
await restoreRoundTrip();
await staleAndMalformed();
