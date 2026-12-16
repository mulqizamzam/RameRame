import { CFG_KEYS, adblockTrusted, closeCommand, describeImportSummary, duplicateUrlService, filterManagedServices, iconSizeValue, importRevision, listNavigationIndex, manageCountLabel, movedServiceOrder, parseImportBackup, sameGroupName, summarizeImport, themeModeValue, validateImport, zoomScale } from "./core.js";
import { el, hasPendingSave, invoke, read, S, hydrate, saveDisabled, saveMute, savePinned, saveSplitPrefs, scheduleSave, saveServices, write } from "./store.js";
import { askConfirm, closePanels, openPanel } from "./panels.js";
import { clearServiceSplit, renderServices, openEditor, togglePin, toggleDisabled, startGroup, switchTo } from "./services.js";
import { paintLockSettings } from "./lock.js";
import { applyMute } from "./mute.js";
import { hash, pushAdblockToRust } from "./updater.js";
import { emptyState, toast, toastUndo, uniqueGroups } from "./ui.js";
import { layoutChrome, renderSplitButton } from "./split.js";
import { refreshDiagnostics, retrySaveNow, wireDiagnostics } from "./diagnostics.js";
import { formatStorageStatus } from "./health.js";

const SETTINGS_SECTIONS = ["layanan", "umum", "keamanan", "tampilan", "adblock", "data", "diagnostik", "bantuan"];
const SECTION_KEY = "ramerame.settingsSection";
const storedSection = read(SECTION_KEY, "layanan");
let section = SETTINGS_SECTIONS.includes(storedSection) ? storedSection : "layanan";

function rememberSection(name) {
  if (!SETTINGS_SECTIONS.includes(name)) return;
  section = name;
  write(SECTION_KEY, name);
}

export function openSettings(name = section) {
  rememberSection(name);
  paintSettings();
  openPanel("settingsPanel");
}

export function paintSettings() {
  for (const button of el("settingsPanel").querySelectorAll(".setNavItem")) {
    const active = button.dataset.section === section;
    button.classList.toggle("sel", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
    button.id = "setTab-" + button.dataset.section;
    button.setAttribute("aria-controls", "setSection-" + button.dataset.section);
    button.tabIndex = active ? 0 : -1;
  }
  for (const pane of el("settingsPanel").querySelectorAll(".setSection")) {
    pane.hidden = pane.dataset.section !== section;
    pane.id = "setSection-" + pane.dataset.section;
    pane.setAttribute("role", "tabpanel");
    pane.setAttribute("aria-labelledby", "setTab-" + pane.dataset.section);
  }
  el("showNames").checked = S.showNames;
  if (section === "umum") refreshAutostartStatus();
  el("iconSize").value = String(S.iconSize);
  el("themeMode").value = S.themeMode;
  const zoomDefault = el("zoomDefault");
  const currentZoom = zoomScale(undefined, S.zoom);
  if (zoomDefault && ![...zoomDefault.options].some((option) => Number(option.value) === currentZoom)) {
    const custom = document.createElement("option");
    custom.value = String(currentZoom);
    custom.textContent = Math.round(currentZoom * 100) + "%";
    zoomDefault.appendChild(custom);
  }
  if (zoomDefault) zoomDefault.value = String(currentZoom);
  el("adblockOn").checked = S.adblockEnabled;
  const lastAdblockCheck = Number(S.adblockInfo.lastCheck) || 0;
  const adblockError = String(S.adblockInfo.lastError || "").trim();
  el("adblockInfo").textContent = "Versi: " + (S.adblockInfo.version || "bawaan") +
    (S.adblockInfo.source ? " · " + S.adblockInfo.source : "") +
    (adblockError ? " · pemeriksaan gagal: " + adblockError
      : (lastAdblockCheck > 0 ? " · dicek " + new Date(lastAdblockCheck).toLocaleString("id-ID") : " · belum pernah dicek"));
  const backup = parseImportBackup(read("ramerame.preImportBackup", ""));
  const backupInfo = el("backupInfo");
  const restoreBackupButton = el("restoreBackup");
  if (backup) {
    const when = backup.at ? new Date(backup.at).toLocaleString("id-ID") : "waktu tidak diketahui";
    backupInfo.textContent = "Cadangan pemulihan tersedia dari " + when + " (" + backup.serviceCount + " layanan).";
    restoreBackupButton.hidden = false;
    const clearBackupButton = el("clearBackup");
    if (clearBackupButton) clearBackupButton.hidden = false;
  } else {
    backupInfo.textContent = "Belum ada cadangan pemulihan.";
    restoreBackupButton.hidden = true;
    const clearBackupButton = el("clearBackup");
    if (clearBackupButton) clearBackupButton.hidden = true;
  }
  el("lockAuto").value = String(read("ramerame.lockAuto", "15"));
  el("muteSchedOn").checked = !!S.muteCfg.schedOn;
  el("muteSchedStart").value = S.muteCfg.schedStart || "22:00";
  el("muteSchedEnd").value = S.muteCfg.schedEnd || "07:00";
  el("muteSchedDays").value = S.muteCfg.schedDays || "everyday";
  el("muteSchedCustom").hidden = el("muteSchedDays").value !== "custom";
  for (const box of el("muteSchedCustom").querySelectorAll("input[data-mute-day]")) {
    box.checked = (S.muteCfg.schedCustom || []).includes(Number(box.dataset.muteDay));
  }
  paintManage();
  paintLockSettings();
  paintStorageStatus();
  if (section === "diagnostik") refreshDiagnostics();
  if (section === "data") refreshAutoBackupInfo();
  if (section === "umum") refreshAutostartStatus();
}

function paintStorageStatus() {
  const storageStatus = el("storageStatus");
  if (storageStatus) storageStatus.textContent = formatStorageStatus(S.storage, S.cfgRev);
  const retry = el("dataRetrySave");
  if (retry) retry.hidden = !hasPendingSave();
}

export function paintManage() {
  const list = el("manageList");
  const active = document.activeElement;
  const activeSvc = active && list.contains(active) ? active.dataset.svc || "" : "";
  const activeAction = active && list.contains(active) ? active.dataset.action || "" : "";
  list.innerHTML = "";
  let last = "";
  const query = el("manageFilter") ? el("manageFilter").value : "";
  const status = el("manageStatus") ? el("manageStatus").value : "all";
  const groupSelect = el("manageGroup");
  let group = "all";
  if (groupSelect) {
    const groups = uniqueGroups(S.services);
    const previous = groupSelect.value || "all";
    groupSelect.innerHTML = "";
    const allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = "Semua kelompok";
    groupSelect.appendChild(allOption);
    for (const name of groups) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      groupSelect.appendChild(option);
    }
    const selectedGroup = groups.find((name) => sameGroupName(name, previous));
    groupSelect.value = selectedGroup || "all";
    group = groupSelect.value;
  }
  const items = filterManagedServices(S.services, query, status, S.pinned, S.disabled, group);
  for (const id of ["manageBulkEnable", "manageBulkDisable", "manageBulkPin", "manageBulkUnpin"]) {
    const button = el(id);
    if (button) button.disabled = !items.length;
  }
  const clearFilter = el("manageClearFilter");
  if (clearFilter) clearFilter.hidden = !String(query || "").trim() && status === "all" && group === "all";
  const manageCount = el("manageCount");
  if (manageCount) {
    manageCount.textContent = manageCountLabel(items.length, S.services.length,
      Boolean(String(query || "").trim()) || status !== "all" || group !== "all");
  }
  const duplicates = el("manageDuplicates");
  if (duplicates) {
    let dupCount = 0;
    const seenUrls = new Map();
    for (const service of S.services) {
      const key = (service.url || "").trim().toLowerCase();
      if (!key) continue;
      seenUrls.set(key, (seenUrls.get(key) || 0) + 1);
    }
    for (const count of seenUrls.values()) if (count > 1) dupCount += count - 1;
    duplicates.textContent = dupCount ? dupCount + " URL duplikat terdeteksi" : "";
    duplicates.hidden = !dupCount;
  }
  for (const service of items) {
    const index = S.services.indexOf(service);
    const group = String(service.group || "").trim();
    if (group && group !== last) {
      const head = document.createElement("div");
      head.className = "meta";
      head.textContent = group;
      list.appendChild(head);
    }
    last = group;
    const row = document.createElement("div");
    row.className = "manageRow";
    row.dataset.svc = service.id;
    const name = document.createElement("span");
    name.className = "grow";
    const duplicate = duplicateUrlService(S.services, service.url, service.id);
    name.textContent = service.name + (S.pinned.has(service.id) ? " · pin" : "")
      + (S.disabled.has(service.id) ? " · nonaktif" : "")
      + (duplicate ? " · URL sama dengan " + duplicate.name : "");
    row.appendChild(name);
    const up = document.createElement("button");
    up.textContent = "\u2191";
    up.title = "Naikkan " + service.name;
    up.setAttribute("aria-label", "Naikkan " + service.name);
    up.disabled = index <= 0;
    up.addEventListener("click", () => reorderService(service, -1));
    const down = document.createElement("button");
    down.textContent = "\u2193";
    down.title = "Turunkan " + service.name;
    down.setAttribute("aria-label", "Turunkan " + service.name);
    down.disabled = index < 0 || index === S.services.length - 1;
    down.addEventListener("click", () => reorderService(service, 1));
    const open = document.createElement("button");
    open.textContent = "Buka";
    open.setAttribute("aria-label", "Buka " + service.name);
    open.disabled = S.disabled.has(service.id);
    if (open.disabled) open.title = "Layanan nonaktif";
    open.addEventListener("click", async () => {
      await closePanels();
      await switchTo(service);
    });
    const edit = document.createElement("button");
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", "Edit " + service.name);
    edit.addEventListener("click", () => openEditor(service));
    const pin = document.createElement("button");
    pin.textContent = S.pinned.has(service.id) ? "Lepas pin" : "Pin";
    pin.setAttribute("aria-label", (S.pinned.has(service.id) ? "Lepas pin " : "Pin ") + service.name);
    pin.setAttribute("aria-pressed", S.pinned.has(service.id) ? "true" : "false");
    pin.addEventListener("click", () => { togglePin(service); paintManage(); });
    const off = document.createElement("button");
    off.textContent = S.disabled.has(service.id) ? "Aktifkan" : "Nonaktifkan";
    off.setAttribute("aria-label", (S.disabled.has(service.id) ? "Aktifkan " : "Nonaktifkan ") + service.name);
    off.addEventListener("click", () => { toggleDisabled(service); paintManage(); });
    const del = document.createElement("button");
    del.textContent = "Hapus";
    del.setAttribute("aria-label", "Hapus " + service.name);
    del.className = "danger";
    del.addEventListener("click", () => askConfirm("Hapus layanan", "Layanan " + service.name + " dihapus. Sesi login disimpan.", () => {
      const index = S.services.findIndex((s) => s.id === service.id);
      const wasPinned = S.pinned.has(service.id);
      const wasDisabled = S.disabled.has(service.id);
      invoke(closeCommand(true), { id: service.id }).catch(() => {});
      S.services = S.services.filter((s) => s.id !== service.id);
      S.pinned.delete(service.id);
      S.disabled.delete(service.id);
      invoke("set_pinned", { id: service.id, pinned: false }).catch(() => {});
      saveServices();
      savePinned();
      saveDisabled();
      clearServiceSplit(service.id);
      renderServices();
      paintManage();
      toastUndo("Layanan " + service.name + " dihapus", "Urungkan", () => {
        S.services.splice(Math.max(0, index), 0, service);
        if (wasPinned) { S.pinned.add(service.id); invoke("set_pinned", { id: service.id, pinned: true }).catch(() => {}); }
        if (wasDisabled) S.disabled.add(service.id);
        saveServices();
        savePinned();
        saveDisabled();
        renderServices();
        paintManage();
        toast("Layanan " + service.name + " dikembalikan");
      });
    }));
    for (const [button, action] of [[up, "up"], [down, "down"], [open, "open"], [edit, "edit"], [pin, "pin"], [off, "off"], [del, "delete"]]) {
      button.dataset.action = action;
      button.dataset.svc = service.id;
    }
    row.append(up, down, open, edit, pin, off, del);
    list.appendChild(row);
  }
  if (!list.children.length) {
    if (S.services.length) {
      const filteredActive = Boolean(String(query || "").trim()) || status !== "all";
      list.appendChild(emptyState("?", "Layanan tidak ditemukan",
        filteredActive
          ? "Coba kata kunci atau status lain, atau tekan \u201cHapus filter\u201d."
          : "Tambahkan layanan dari katalog lewat tombol + di sidebar."));
    } else {
      list.appendChild(emptyState("+", "Belum ada layanan", "Tambahkan layanan dari katalog lewat tombol + di sidebar."));
    }
  }
  el("groupList").innerHTML = "";
  for (const name of uniqueGroups(S.services)) {
    const option = document.createElement("option");
    option.value = name;
    el("groupList").appendChild(option);
  }
  if (activeSvc && activeAction) {
    const buttons = [...list.querySelectorAll("button[data-action]")];
    const same = buttons.find((button) => button.dataset.svc === activeSvc
      && button.dataset.action === activeAction && !button.disabled);
    const fallback = buttons.find((button) => button.dataset.svc === activeSvc && !button.disabled);
    (same || fallback)?.focus();
  }
}

function currentManagedItems() {
  const query = el("manageFilter") ? el("manageFilter").value : "";
  const status = el("manageStatus") ? el("manageStatus").value : "all";
  const group = el("manageGroup") ? el("manageGroup").value : "all";
  return filterManagedServices(S.services, query, status, S.pinned, S.disabled, group);
}

function setBulkDisabled(disabled) {
  let changed = 0;
  for (const service of currentManagedItems()) {
    if (S.disabled.has(service.id) === disabled) continue;
    if (disabled) {
      S.disabled.add(service.id);
      invoke("close_webview", { id: service.id }).catch(() => {});
      clearServiceSplit(service.id);
    } else {
      S.disabled.delete(service.id);
    }
    changed += 1;
  }
  if (!changed) {
    toast(disabled ? "Semua layanan tersaring sudah nonaktif." : "Semua layanan tersaring sudah aktif.");
    return;
  }
  saveDisabled();
  renderServices();
  paintManage();
  toast(changed + " layanan " + (disabled ? "dinonaktifkan." : "diaktifkan."));
}

function setBulkPinned(pinned) {
  let changed = 0;
  for (const service of currentManagedItems()) {
    if (S.pinned.has(service.id) === pinned) continue;
    if (pinned) S.pinned.add(service.id);
    else S.pinned.delete(service.id);
    invoke("set_pinned", { id: service.id, pinned }).catch(() => {});
    changed += 1;
  }
  if (!changed) {
    toast(pinned ? "Semua layanan tersaring sudah dipin." : "Semua layanan tersaring tidak dipin.");
    return;
  }
  savePinned();
  renderServices();
  paintManage();
  toast(changed + " layanan " + (pinned ? "dipin." : "tidak lagi dipin."));
}

function reorderService(service, delta) {
  const next = movedServiceOrder(S.services, service.id, delta);
  if (next.every((item, index) => item.id === S.services[index].id)) return;
  S.services = next;
  saveServices();
  renderServices();
  paintManage();
}

export async function exportConfig() {
  const data = {};
  for (const key of CFG_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  }
  const done = await invoke("export_config", { data: JSON.stringify({ rev: S.cfgRev, data }) }).catch(() => false);
  if (done) toast("Konfigurasi diekspor.");
  else toast("Ekspor dibatalkan atau gagal.");
}

export async function importConfig() {
  let text;
  try { text = await invoke("import_config"); } catch { toast("File tidak bisa dibaca."); return; }
  if (!text) return;
  if (text.length > 16 * 1024 * 1024) { toast("File terlalu besar."); return; }
  let snap;
  try {
    snap = JSON.parse(text);
    validateImport(snap);
  } catch (error) {
    // Map the validator's terse reasons to actionable user messages instead
    // of one undifferentiated "tidak valid".
    const detail = String((error && error.message) || "");
    const hints = {
      "value": "beberapa nilai pengaturan bukan teks; hapus atau perbaiki berkas sumber ekspor.",
      "services": "bagian daftar layanan tidak ada atau tidak berupa JSON string.",
      "services list": "daftar layanan kosong, terlalu panjang, atau tidak berupa array.",
      "entry": "ada entri layanan yang bukan objek.",
      "id": "ada layanan dengan id tidak valid atau kosong.",
      "duplicate id": "ada dua layanan dengan id yang sama.",
      "name": "ada layanan dengan nama kosong atau melebihi 80 karakter.",
      "url": "ada layanan dengan URL bukan http/https atau melebihi 2048 karakter.",
      "group": "ada layanan dengan kelompok melebihi 80 karakter.",
      "rev": "nomor revisi berkas tidak valid.",
      "data": "bagian data berkas tidak ada atau bukan objek.",
      "shape": "berkas bukan objek JSON; pilih ulang hasil ekspor RameRame.",
    };
    const hint = hints[detail];
    toast(hint ? "File konfigurasi tidak valid: " + hint : "File konfigurasi tidak valid.");
    return;
  }
  const summary = summarizeImport(S.services, localConfigData(), snap);
  const changes = describeImportSummary(summary);
  askConfirm("Impor konfigurasi", "Seluruh pengaturan lokal akan diganti." + changes + " Profil sesi tetap disimpan.", async () => {
    // Recovery snapshot stays outside CFG_KEYS so exports cannot carry it.
    saveRecoverySnapshot();
    await applySnapshotState(snap);
    paintSettings();
    scheduleSave();
    toast("Konfigurasi diimpor.");
  });
}

function localConfigData() {
  const data = {};
  for (const key of CFG_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return data;
}

function saveRecoverySnapshot() {
  write("ramerame.preImportBackup", JSON.stringify({ rev: S.cfgRev, data: localConfigData(), at: Date.now() }));
}

async function sanitizeAdblockScript(snap) {
  const script = snap.data["ramerame.ytAdblockScript"];
  if (script && !adblockTrusted(await hash(script))) {
    delete snap.data["ramerame.ytAdblockScript"];
    write("ramerame.ytAdblockScript", "");
  }
}

async function applySnapshotState(snap) {
  await sanitizeAdblockScript(snap);
  const oldPinned = new Set(S.pinned);
  const oldIds = new Map(S.services.map((s) => [s.id, s.url]));
  S.applying = true;
  for (const key of CFG_KEYS) {
    if (key in snap.data) write(key, snap.data[key]);
    else localStorage.removeItem(key);
  }
  S.cfgRev = importRevision(S.cfgRev, snap.rev);
  write("ramerame.cfgRev", String(S.cfgRev));
  S.applying = false;
  hydrate();
  await invoke("set_max_alive", { max: S.maxAlive }).catch(() => {});
  for (const id of S.pinned) invoke("set_pinned", { id, pinned: true }).catch(() => {});
  for (const id of oldPinned) {
    if (!S.pinned.has(id)) invoke("set_pinned", { id, pinned: false }).catch(() => {});
  }
  for (const service of S.services) {
    invoke("set_service_notif", { id: service.id, mode: service.notif || "allow" }).catch(() => {});
    invoke("set_service_media", { id: service.id, mode: service.media || "allow" }).catch(() => {});
  }
  let activeUrlChanged = false;
  for (const [id, url] of oldIds) {
    const current = S.services.find((s) => s.id === id);
    const changed = !current || S.disabled.has(id) || current.url !== url;
    if (changed) await invoke("close_webview", { id }).catch(() => {});
    if (id === S.activeId && current && !S.disabled.has(id) && current.url !== url) {
      activeUrlChanged = true;
    }
  }
  const activeService = S.activeId ? S.services.find((s) => s.id === S.activeId) : null;
  if (S.activeId && (!activeService || S.disabled.has(S.activeId))) {
    clearServiceSplit(S.activeId);
  } else if (activeService && activeUrlChanged) {
    await switchTo(activeService);
  }
  if (S.companionId && (!S.services.some((s) => s.id === S.companionId)
    || S.disabled.has(S.companionId) || S.companionId === S.activeId)) {
    clearServiceSplit(S.companionId);
  }
  if (!S.splitOn || !S.activeId || !S.splitGate) {
    if (S.splitOn) {
      S.splitOn = false;
      saveSplitPrefs();
    }
    await invoke("split_exit").catch(() => {});
  } else {
    await invoke("split_enter", { ratio: S.splitRatio }).catch(() => {});
    const companion = S.companionId
      ? S.services.find((s) => s.id === S.companionId && s.id !== S.activeId && !S.disabled.has(s.id))
      : null;
    if (companion) {
      await invoke("split_set_companion", { id: companion.id, url: companion.url }).catch(() => {});
    } else {
      await invoke("split_set_companion", { id: null, url: null }).catch(() => {});
    }
  }
  layoutChrome();
  renderSplitButton();
  document.documentElement.dataset.theme = S.themeMode;
  document.documentElement.style.setProperty("--svc", S.iconSize + "px");
  document.documentElement.style.setProperty("--svc-sm", Math.round(S.iconSize * 28 / 48) + "px");
  await pushAdblockToRust();
  renderServices();
}

export async function restoreBackup() {
  const backup = parseImportBackup(read("ramerame.preImportBackup", ""));
  if (!backup) {
    paintSettings();
    toast("Cadangan pemulihan terakhir tidak tersedia atau tidak valid.");
    return;
  }
  const when = backup.at ? new Date(backup.at).toLocaleString("id-ID") : "waktu tidak diketahui";
  const summary = summarizeImport(S.services, localConfigData(), backup.snap);
  const changes = describeImportSummary(summary);
  askConfirm("Pulihkan cadangan",
    "Pengaturan saat ini akan diganti dengan cadangan dari " + when + " (" + backup.serviceCount + " layanan)."
      + changes,
    async () => {
      saveRecoverySnapshot();
      await applySnapshotState(backup.snap);
      paintSettings();
      scheduleSave();
      toast("Cadangan pemulihan terakhir dipulihkan.");
    });
}

async function refreshAutoBackupInfo() {
  const info = el("autoBackupInfo");
  if (!info) return;
  try {
    const health = await invoke("app_health");
    const facts = (health && health.storage) || {};
    if (facts.config_backup) {
      info.textContent = "Cadangan otomatis tersedia (" + (Number(facts.config_backup_bytes) || 0) + " B).";
    } else {
      info.textContent = "Belum ada cadangan otomatis config.bak.json.";
    }
  } catch {
    info.textContent = "Status cadangan otomatis tidak tersedia.";
  }
}

export async function restoreAutoBackup() {
  let text;
  try {
    text = await invoke("read_config_backup");
  } catch (error) {
    toast("Gagal membaca cadangan otomatis: " + String((error && error.message) || error));
    return;
  }
  if (!text) {
    toast("Cadangan otomatis config.bak.json tidak tersedia.");
    return;
  }
  let snap;
  try {
    snap = JSON.parse(text);
    validateImport(snap, true);
  } catch {
    toast("Cadangan otomatis tidak valid atau tidak dapat dipulihkan.");
    return;
  }
  const summary = summarizeImport(S.services, localConfigData(), snap);
  const changes = describeImportSummary(summary);
  askConfirm("Pulihkan cadangan otomatis",
    "Pengaturan saat ini akan diganti dengan cadangan otomatis config.bak.json (revisi " + String(snap.rev || 0) + ")."
      + changes,
    async () => {
      saveRecoverySnapshot();
      await applySnapshotState(snap);
      S.storage.load = "loaded";
      scheduleSave();
      paintSettings();
      toast("Cadangan otomatis dipulihkan.");
    });
}

export function clearImportBackup() {
  if (!parseImportBackup(read("ramerame.preImportBackup", ""))) { paintSettings(); return; }
  askConfirm("Hapus cadangan pemulihan",
    "Cadangan pemulihan terakhir akan dihapus dari penyimpanan lokal. Konfigurasi saat ini tidak berubah.", () => {
      try { localStorage.removeItem("ramerame.preImportBackup"); } catch {}
      paintSettings();
      toast("Cadangan pemulihan terakhir dihapus.");
    });
}

async function refreshAutostartStatus() {
  const box = el("autostartOn");
  const hint = el("autostartHint");
  if (!box || !hint) return;
  try {
    const enabled = await invoke("autostart_status");
    box.disabled = false;
    box.checked = !!enabled;
    hint.textContent = enabled
      ? "Aktif — RameRame dijalankan saat Windows mulai."
      : "Nonaktif — tidak dijalankan otomatis saat Windows mulai.";
  } catch (error) {
    box.checked = false;
    box.disabled = true;
    hint.textContent = "Tidak tersedia: " + String((error && error.message) || error);
  }
}

export function wireSettings() {
  const tabs = [...el("settingsPanel").querySelectorAll(".setNavItem")];
  const selectSection = (name, focus = false) => {
    rememberSection(name);
    paintSettings();
    if (focus) tabs.find((tab) => tab.dataset.section === name)?.focus();
  };
  for (const button of tabs) {
    button.addEventListener("click", () => selectSection(button.dataset.section));
  }
  el("settingsPanel").querySelector(".settingsNav").addEventListener("keydown", (event) => {
    const tab = event.target.closest ? event.target.closest(".setNavItem") : null;
    if (!tab) return;
    const index = tabs.indexOf(tab);
    let next = -1;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    selectSection(tabs[next].dataset.section, true);
  });
  el("showNames").addEventListener("change", () => {
    S.showNames = el("showNames").checked;
    write("ramerame.showNames", S.showNames ? "1" : "0");
    scheduleSave();
    renderServices();
  });
  window.addEventListener("ramerame-storage", paintStorageStatus);
  el("manageFilter").addEventListener("input", paintManage);
  el("manageStatus").addEventListener("change", paintManage);
  el("manageGroup")?.addEventListener("change", paintManage);
  el("manageClearFilter")?.addEventListener("click", () => {
    if (el("manageFilter")) el("manageFilter").value = "";
    if (el("manageStatus")) el("manageStatus").value = "all";
    if (el("manageGroup")) el("manageGroup").value = "all";
    paintManage();
    el("manageFilter")?.focus();
  });
  el("manageBulkEnable").addEventListener("click", () => setBulkDisabled(false));
  el("manageBulkDisable").addEventListener("click", () => setBulkDisabled(true));
  el("manageBulkPin").addEventListener("click", () => setBulkPinned(true));
  el("manageBulkUnpin").addEventListener("click", () => setBulkPinned(false));
  el("manageList").addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const button = event.target.closest ? event.target.closest("button[data-action]") : null;
    if (!button) return;
    const rows = [...el("manageList").querySelectorAll(".manageRow")];
    const current = rows.findIndex((row) => row.dataset.svc === button.dataset.svc);
    const next = listNavigationIndex(event.key, current, rows.length);
    if (next < 0) return;
    event.preventDefault();
    const buttons = [...rows[next].querySelectorAll("button[data-action]")];
    const target = buttons.find((item) => item.dataset.action === button.dataset.action && !item.disabled)
      || buttons.find((item) => !item.disabled);
    target?.focus();
  });
  el("zoomReset")?.addEventListener("click", () => {
    askConfirm("Reset ukuran teks",
      "Semua layanan akan memakai ukuran teks 100% (nilai per layanan dihapus).", () => {
        S.zoomByService = {};
        S.zoom = 1;
        write("ramerame.zoomByService", "{}");
        write("ramerame.zoom", "1");
        scheduleSave();
        for (const service of S.services) {
          invoke("set_service_zoom", { id: service.id, scale: 1 }).catch(() => {});
        }
        const label = el("zoomLabel");
        if (label) label.textContent = "100%";
        toast("Semua ukuran teks direset ke 100%.");
      });
  });
  el("iconSize").addEventListener("change", () => {
    S.iconSize = iconSizeValue(el("iconSize").value);
    document.documentElement.style.setProperty("--svc", S.iconSize + "px");
    document.documentElement.style.setProperty("--svc-sm", Math.round(S.iconSize * 28 / 48) + "px");
    write("ramerame.iconSize", String(S.iconSize));
    scheduleSave();
  });
  el("themeMode").addEventListener("change", () => {
    S.themeMode = themeModeValue(el("themeMode").value);
    document.documentElement.dataset.theme = S.themeMode;
    write("ramerame.theme", S.themeMode);
    scheduleSave();
  });
  const commitMute = () => { saveMute(); applyMute(); };
  el("autostartOn").addEventListener("change", async () => {
    const box = el("autostartOn");
    const hint = el("autostartHint");
    const wanted = box.checked;
    box.disabled = true;
    try {
      await invoke("set_autostart", { enabled: wanted });
      const enabled = !!(await invoke("autostart_status"));
      box.checked = enabled;
      hint.textContent = enabled
        ? "Aktif — RameRame dijalankan saat Windows mulai."
        : "Nonaktif — tidak dijalankan otomatis saat Windows mulai.";
      toast(enabled ? "Mulai otomatis diaktifkan." : "Mulai otomatis dinonaktifkan.");
    } catch (error) {
      box.checked = !wanted;
      hint.textContent = "Gagal mengubah mulai otomatis: " + String((error && error.message) || error);
      toast("Gagal mengubah mulai otomatis: " + String((error && error.message) || error));
    } finally {
      box.disabled = false;
    }
  });
  el("zoomDefault")?.addEventListener("change", () => {
    const scale = zoomScale(el("zoomDefault").value, S.zoom);
    S.zoom = scale;
    write("ramerame.zoom", String(scale));
    scheduleSave();
    for (const service of S.services) {
      if (!(Number(S.zoomByService[service.id]) > 0)) {
        invoke("set_service_zoom", { id: service.id, scale }).catch(() => {});
      }
    }
    const active = S.activeId ? S.services.find((service) => service.id === S.activeId) : null;
    const shown = active ? zoomScale(S.zoomByService[active.id], S.zoom) : S.zoom;
    const label = el("zoomLabel");
    if (label) label.textContent = Math.round(shown * 100) + "%";
    toast("Zoom default diatur ke " + Math.round(scale * 100) + "%.");
  });
  el("muteSchedOn").addEventListener("change", () => {
    S.muteCfg.schedOn = el("muteSchedOn").checked;
    commitMute();
  });
  for (const id of ["muteSchedStart", "muteSchedEnd"]) {
    el(id).addEventListener("change", () => {
      if (!/^\d{2}:\d{2}$/.test(el(id).value)) { paintSettings(); return; }
      S.muteCfg[id === "muteSchedStart" ? "schedStart" : "schedEnd"] = el(id).value;
      commitMute();
    });
  }
  el("muteSchedDays").addEventListener("change", () => {
    S.muteCfg.schedDays = el("muteSchedDays").value;
    el("muteSchedCustom").hidden = S.muteCfg.schedDays !== "custom";
    commitMute();
  });
  for (const box of el("muteSchedCustom").querySelectorAll("input[data-mute-day]")) {
    box.addEventListener("change", () => {
      const day = Number(box.dataset.muteDay);
      const set = new Set(S.muteCfg.schedCustom || []);
      if (box.checked) set.add(day); else set.delete(day);
      S.muteCfg.schedCustom = [...set].sort((a, b) => a - b);
      commitMute();
    });
  }
  el("groupStart").addEventListener("click", () => {
    const name = el("groupNameInput").value.trim();
    if (name) startGroup(name);
    closePanels();
  });
  el("exportConfig").addEventListener("click", exportConfig);
  el("importConfig").addEventListener("click", importConfig);
  el("dataRetrySave")?.addEventListener("click", async () => {
    await retrySaveNow();
    paintStorageStatus();
  });
  el("restoreBackup").addEventListener("click", restoreBackup);
  el("restoreAutoBackup").addEventListener("click", restoreAutoBackup);
  el("clearBackup")?.addEventListener("click", clearImportBackup);
  wireDiagnostics();
}
