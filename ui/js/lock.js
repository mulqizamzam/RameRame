import { normalizePin, validPinText } from "./core.js";
import { el, invoke, listen, S, scheduleSave, write } from "./store.js";
import { closePanels } from "./panels.js";
import { toast } from "./ui.js";

let waitUntil = 0;
let failures = 0;

export async function initGate() {
  let status = null;
  try { status = await invoke("lock_status"); } catch {
    // Never fail open when the lock state cannot be read. Keep the lock
    // screen in front and explain why the app cannot proceed.
    S.lockConfigured = true;
    S.appLocked = true;
    await invoke("set_app_locked", { locked: true }).catch(() => {});
    await invoke("set_services_visible", { visible: false }).catch(() => {});
    el("lockScreen").hidden = false;
    message("Status kunci tidak tersedia. Mulai ulang aplikasi.");
    return;
  }
  S.lockConfigured = !!(status && status.configured);
  S.lockHello = !!(status && status.hello_on);
  if (!S.lockConfigured) {
    S.appLocked = false;
    return;
  }
  S.appLocked = true;
  await invoke("set_app_locked", { locked: true }).catch(() => {});
  await invoke("set_services_visible", { visible: false }).catch(() => {});
  el("lockScreen").hidden = false;
  el("lockHelloBtn").hidden = !S.lockHello;
  el("lockPin").focus();
}

export async function lockApp() {
  if (!S.lockConfigured || S.appLocked) return;
  S.appLocked = true;
  await invoke("set_app_locked", { locked: true }).catch(() => {});
  failures = 0;
  waitUntil = 0;
  closePanels();
  await invoke("set_services_visible", { visible: false }).catch(() => {});
  el("lockPin").value = "";
  el("lockHelloBtn").hidden = !S.lockHello;
  el("lockScreen").hidden = false;
  el("lockPin").focus();
}

export function wireLock() {
  listen("lock-app", () => {
    if (!S.lockReady || S.appLocked) return;
    lockApp();
  });
  el("lockUnlockBtn").addEventListener("click", tryUnlock);
  el("lockHelloBtn").addEventListener("click", tryHello);
  el("lockPin").addEventListener("keydown", (event) => { if (event.key === "Enter") tryUnlock(); });
  el("lockPin").addEventListener("input", () => {
    const node = el("lockPin");
    node.value = normalizePin(node.value);
    if (node.value.length === 6) tryUnlock();
  });
  el("lockForgot").addEventListener("click", () => { el("lockForgotText").hidden = !el("lockForgotText").hidden; });
  el("lockSetup").addEventListener("click", async () => {
    try {
      await invoke("lock_setup", { pin: el("lockNewPin").value.trim() });
      toast("PIN dipasang.");
    } catch (error) { toast(String(error)); }
    paintLockSettings();
  });
  el("lockChange").addEventListener("click", async () => {
    const ok = await invoke("lock_change", { oldPin: el("lockOldPin").value.trim(), newPin: el("lockNewPin").value.trim() }).catch(() => false);
    toast(ok ? "PIN diubah." : "PIN lama salah.");
    paintLockSettings();
  });
  el("lockDisable").addEventListener("click", async () => {
    const ok = await invoke("lock_disable", { pin: el("lockOldPin").value.trim() }).catch(() => false);
    if (ok) { S.lockConfigured = false; S.lockHello = false; }
    toast(ok ? "Kunci dimatikan." : "PIN salah.");
    paintLockSettings();
  });
  el("helloSetup").addEventListener("click", async () => {
    const ok = await invoke("lock_hello_setup", { pin: el("lockOldPin").value.trim() }).catch(() => false);
    toast(ok ? "Windows Hello aktif." : "PIN salah.");
    paintLockSettings();
  });
  el("helloDisable").addEventListener("click", async () => {
    const ok = await invoke("lock_hello_disable", { pin: el("lockOldPin").value.trim() }).catch(() => false);
    toast(ok ? "Windows Hello dimatikan." : "PIN salah.");
    paintLockSettings();
  });
  el("lockAuto").addEventListener("change", () => {
    const minutes = Number(el("lockAuto").value) || 0;
    write("ramerame.lockAuto", String(minutes));
    scheduleSave();
    invoke("set_lock_idle", { minutes }).catch(() => {});
    const hint = el("lockAutoHint");
    if (hint) hint.textContent = minutes > 0
      ? "Jendela akan terkunci otomatis setelah " + minutes + " menit tanpa aktivitas."
      : "Auto-kunci dimatikan — jendela tidak akan terkunci otomatis.";
  });
}

export async function unlockApp() {
  if (!S.appLocked) return;
  try {
    await invoke("set_app_locked", { locked: false });
  } catch {
    message("Gagal membuka kunci.");
    return;
  }
  S.appLocked = false;
  el("lockScreen").hidden = true;
  el("lockPin").value = "";
  await invoke("set_services_visible", { visible: true }).catch(() => {});
  if (window.__ramerameRestore) {
    const restore = window.__ramerameRestore;
    window.__ramerameRestore = null;
    await restore();
  }
}

function message(text) {
  el("lockMsg").textContent = text;
  el("lockMsg").hidden = false;
}

export async function tryUnlock() {
  if (!S.appLocked || Date.now() < waitUntil) return;
  const pin = normalizePin(el("lockPin").value);
  if (!validPinText(pin)) { message("PIN salah"); return; }
  let ok = false;
  try { ok = await invoke("lock_verify", { pin }); } catch {}
  if (ok) { failures = 0; await unlockApp(); return; }
  failures += 1;
  el("lockPin").value = "";
  if (failures >= 5) {
    failures = 0;
    waitUntil = Date.now() + 30_000;
    message("Terlalu banyak percobaan. Coba lagi dalam 30 detik.");
  } else {
    message("PIN salah");
  }
}

export async function tryHello() {
  if (!S.appLocked) return;
  let ok = false;
  try { ok = await invoke("lock_hello_verify"); } catch {}
  if (ok) await unlockApp();
  else message("Windows Hello tidak berhasil — coba PIN.");
}

export async function paintLockSettings() {
  const status = await invoke("lock_status").catch(() => ({ configured: false, hello_on: false }));
  S.lockConfigured = !!status.configured;
  S.lockHello = !!status.hello_on;
  el("lockStatusText").textContent = S.lockConfigured
    ? "PIN terpasang" + (S.lockHello ? " · Windows Hello aktif" : "")
    : "Belum ada PIN.";
  const available = await invoke("lock_hello_available").catch(() => false);
  el("helloSetup").disabled = !available || !S.lockConfigured;
  el("lockSetup").disabled = S.lockConfigured;
  el("lockSetup").title = S.lockConfigured ? "Gunakan Ubah PIN" : "";
  el("helloDisable").disabled = !S.lockHello;
  const hint = el("lockAutoHint");
  if (hint) {
    const minutes = Number(el("lockAuto").value) || 0;
    hint.textContent = minutes > 0
      ? "Jendela akan terkunci otomatis setelah " + minutes + " menit tanpa aktivitas."
      : "Auto-kunci dimatikan — jendela tidak akan terkunci otomatis.";
  }
}
