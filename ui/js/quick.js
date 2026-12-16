import { el, invoke, listen, nextId, read, S, saveServices, scheduleSave, write } from "./store.js";
import { copyTextWithFallback, duplicateName, parseImportBackup, quickMatchScore } from "./core.js";
import { closePanels } from "./panels.js";
import { openEditor, renderServices, reloadActiveService, startGroup, switchTo, togglePin } from "./services.js";
import { openInbox } from "./notifications.js";
import { openDownloads } from "./downloads.js";
import { applyMute, setManual } from "./mute.js";
import { enterSplit, exitSplit } from "./split.js";
import { lockApp } from "./lock.js";
import { checkUpdate } from "./updater.js";
import { exportConfig, importConfig } from "./settings.js";
import { emptyState, iconVisual, toast } from "./ui.js";
import { uniqueGroups } from "./ui.js";

let selected = 0;
let rows = [];
let commandMode = false;
const RECENT_COMMANDS_KEY = "ramerame.recentCommands";
const RECENT_COMMANDS_MAX = 5;

function recentCommandIds() {
  try {
    const parsed = JSON.parse(read(RECENT_COMMANDS_KEY, "[]"));
    return Array.isArray(parsed)
      ? parsed.filter((id) => typeof id === "string").slice(0, RECENT_COMMANDS_MAX)
      : [];
  } catch {
    return [];
  }
}

function rememberCommand(id) {
  if (!id) return;
  const next = [id, ...recentCommandIds().filter((item) => item !== id)].slice(0, RECENT_COMMANDS_MAX);
  write(RECENT_COMMANDS_KEY, JSON.stringify(next));
}

/** The restore command only makes sense when a valid pre-import snapshot exists. */
function restoreBackupAvailable() {
  return !!parseImportBackup(read("ramerame.preImportBackup", ""));
}

export function commands() {
  const out = [];
  const push = (id, label, keywords, action) => out.push({ id, label, caption: "Perintah", keywords, action, command: true });
  const openSettingsSection = (name) => async () => {
    closePanels();
    const { openSettings } = await import("./settings.js");
    openSettings(name);
  };
  push("settings", "Pengaturan", "settings pengaturan setelan", async () => {
    closePanels();
    const { openSettings } = await import("./settings.js");
    openSettings();
  });
  push("settings-services", "Kelola layanan", "layanan kelola daftar", openSettingsSection("layanan"));
  push("settings-umum", "Pengaturan umum", "umum umum pengaturan zoom ikon", openSettingsSection("umum"));
  push("settings-security", "Buka Keamanan", "keamanan pin kunci", openSettingsSection("keamanan"));
  push("settings-tampilan", "Pengaturan tampilan", "tampilan tema gelap terang", openSettingsSection("tampilan"));
  push("settings-adblock", "Adblock YouTube", "adblock youtube iklan", openSettingsSection("adblock"));
  push("settings-diagnostics", "Buka Diagnostik", "diagnostik kesehatan status health", openSettingsSection("diagnostik"));
  push("copy-diagnostics", "Salin laporan diagnostik", "diagnostik laporan salin health copy", async () => {
    closePanels();
    const { copyDiagnosticsReport } = await import("./diagnostics.js");
    await copyDiagnosticsReport();
  });
  push("open-data-dir", "Buka folder data", "data folder explorer buka direktori", async () => {
    closePanels();
    const { openDataFolder } = await import("./diagnostics.js");
    await openDataFolder();
  });
  push("settings-data", "Impor/Ekspor data", "data impor ekspor cadangan data", openSettingsSection("data"));
  push("settings-help", "Bantuan dan pintasan", "bantuan help pintasan shortcut panduan", openSettingsSection("bantuan"));
  if (S.lockConfigured) push("lock", "Kunci RameRame", "lock kunci", async () => { closePanels(); lockApp(); });
  push("mute", S.muteOn ? "Matikan Mode Senyap" : "Nyalakan Mode Senyap", "mute senyap quiet", async () => {
    closePanels();
    if (S.muteOn) setManual(0); else setManual(60);
    applyMute();
  });
  push("inbox", "Buka Notifikasi", "notifikasi inbox", async () => { closePanels(); openInbox(); });
  push("mark-read", "Tandai semua notifikasi dibaca", "notifikasi tandai baca", async () => {
    closePanels();
    const { markAllRead } = await import("./notifications.js");
    markAllRead();
  });
  push("downloads", "Buka Unduhan", "unduhan download", async () => { closePanels(); openDownloads(); });
  push("update", "Cek update sekarang", "update pembaruan", async () => { closePanels(); checkUpdate(true); });
  if (S.activeId) push("reload", "Muat ulang layanan aktif", "reload muat ulang", () => reloadActiveService());
  if (S.activeId) {
    const activeService = S.services.find((service) => service.id === S.activeId);
    if (activeService) push("edit-active", "Edit layanan aktif…", "edit ubah layanan aktif", () => {
      closePanels();
      openEditor(activeService);
    });
    if (activeService) push("pin-active",
      S.pinned.has(activeService.id) ? "Lepas pin layanan aktif" : "Pin layanan aktif",
      "pin semat layanan aktif", () => {
        closePanels();
        togglePin(activeService);
        toast(S.pinned.has(activeService.id)
          ? "Layanan " + activeService.name + " dipin."
          : "Pin layanan " + activeService.name + " dilepas.");
      });
    if (activeService) push("duplicate-active", "Duplikat layanan aktif", "duplikat salin layanan aktif", () => {
      closePanels();
      const copy = { ...activeService, id: nextId(activeService.id), name: duplicateName(activeService.name) };
      S.services.push(copy);
      saveServices();
      renderServices();
      toast("Layanan " + activeService.name + " diduplikasi menjadi " + copy.name + ".");
    });
    if (activeService) push("reset-zoom", "Reset zoom layanan aktif", "zoom ukuran teks reset", () => {
      closePanels();
      S.zoomByService[activeService.id] = 1;
      write("ramerame.zoomByService", JSON.stringify(S.zoomByService));
      scheduleSave();
      invoke("set_service_zoom", { id: activeService.id, scale: 1 }).catch(() => {});
      const label = el("zoomLabel");
      if (label) label.textContent = "100%";
      toast("Zoom " + activeService.name + " direset ke 100%.");
    });
  }
  if (S.activeId) push("copy-url", "Salin URL layanan aktif", "salin url copy", async () => {
    const service = S.services.find((s) => s.id === S.activeId);
    if (!service) { toast("Tidak ada layanan aktif."); return; }
    const copied = await copyTextWithFallback(service.url);
    toast(copied ? "URL layanan aktif disalin." : "Gagal menyalin URL layanan aktif.");
  });
  push("add", "Tambah layanan…", "tambah layanan baru", async () => {
    closePanels();
    const { renderPicker } = await import("./services.js");
    renderPicker();
    const { openPanel } = await import("./panels.js");
    openPanel("pickerPanel");
  });
  push("export", "Ekspor konfigurasi…", "ekspor cadangan", async () => { closePanels(); exportConfig(); });
  push("import", "Impor konfigurasi…", "impor pulihkan", async () => { closePanels(); importConfig(); });
  if (restoreBackupAvailable()) push("restore-backup", "Pulihkan cadangan pemulihan terakhir…",
    "pulihkan cadangan restore backup", async () => {
      closePanels();
      const { restoreBackup } = await import("./settings.js");
      restoreBackup();
    });
  const enabled = S.services.filter((service) => !S.disabled.has(service.id));
  for (const name of uniqueGroups(enabled)) {
    push("group:" + name, "Mulai kelompok " + name, "kelompok grup " + name.toLowerCase(), async () => {
      closePanels(); startGroup(name);
    });
  }
  if (S.splitGate && S.activeId && !S.splitOn) push("split-enter", "Buka split view", "split", async () => { closePanels(); enterSplit(); });
  if (S.splitOn) push("split-exit", "Keluar dari split view", "split", async () => { closePanels(); exitSplit(); });
  if (S.splitGate && S.activeId && S.splitOn && S.companionId) push("split-swap", "Tukar panel kiri/kanan", "split tukar swap", async () => {
    closePanels();
    try {
      await invoke("split_swap");
      const previous = S.companionId;
      S.companionId = S.activeId;
      S.activeId = previous;
      const { saveSplitPrefs, write, scheduleSave } = await import("./store.js");
      write("ramerame.lastActive", S.activeId);
      scheduleSave();
      saveSplitPrefs();
      const { renderServices, updateBadge } = await import("./services.js");
      renderServices();
      updateBadge(S.activeId);
      const { layoutChrome, renderSplitButton } = await import("./split.js");
      layoutChrome(); renderSplitButton();
    } catch {
      toast("Panel split tidak bisa ditukar.");
    }
  });
  push("tray", "Sembunyikan ke tray", "tray sembunyikan", async () => {
    closePanels();
    if (!S.trayReady) { toast("Ikon tray tidak tersedia — aplikasi tidak ditutup."); return; }
    window.close();
  });
  return out;
}

export function renderQuick() {
  const raw = el("quickInput").value.trim();
  commandMode = raw.startsWith(">");
  const query = commandMode ? raw.slice(1).trim() : raw;
  const list = el("quickList");
  list.innerHTML = "";
  rows = [];
  const recent = commandMode ? recentCommandIds() : [];
  const candidate = commandMode ? commands() : S.services.filter((s) => !S.disabled.has(s.id)).map((s) => ({
    id: s.id, label: s.name, caption: "Layanan", keywords: s.url, service: s,
    action: async () => { closePanels(); switchTo(s); }
  }));
  const matched = [];
  for (const entry of candidate) {
    const strength = quickMatchScore(query, entry.label, entry.keywords || "");
    if (query && !strength) continue;
    matched.push({
      entry, strength,
      pinned: entry.service ? S.pinned.has(entry.service.id) : false,
      recent: entry.command ? recent.indexOf(entry.id) : -1,
    });
  }
  if (query) {
    matched.sort((a, b) => b.strength - a.strength || Number(b.pinned) - Number(a.pinned));
  } else if (commandMode) {
    matched.sort((a, b) => {
      if (a.recent >= 0 && b.recent >= 0) return a.recent - b.recent;
      if (a.recent >= 0) return -1;
      if (b.recent >= 0) return 1;
      return 0;
    });
  }
  for (const { entry } of matched) {
    const index = rows.length;
    rows.push(entry);
    const div = document.createElement("div");
    div.className = "quickRow";
    div.id = "quickRow-" + index;
    div.setAttribute("role", "option");
    div.setAttribute("aria-selected", "false");
    div.appendChild(iconVisual(entry.service || { name: entry.label }, 22));
    const text = document.createElement("span");
    text.textContent = entry.label;
    div.appendChild(text);
    const caption = document.createElement("span");
    caption.className = "muted";
    caption.textContent = entry.caption;
    div.appendChild(caption);
    div.addEventListener("click", () => activate(entry));
    list.appendChild(div);
  }
  if (!rows.length) {
    list.appendChild(emptyState(">", commandMode ? "Perintah tidak ditemukan" : "Layanan tidak ditemukan",
      commandMode ? "Ketik > lalu kata kunci seperti pengaturan, kunci, atau impor." : "Coba kata kunci lain, atau tambahkan layanan baru."));
  }
  selected = Math.min(selected, Math.max(0, rows.length - 1));
  paintSelection();
  el("quickFoot").textContent = rows.length + " hasil · ↑↓ navigasi (melingkar), Home/End lompat, Enter jalankan, Esc tutup · Alt+Space buka lagi";
}

function paintSelection() {
  const options = [...el("quickList").querySelectorAll('[role="option"]')];
  options.forEach((node, i) => {
    const on = i === selected;
    node.classList.toggle("sel", on);
    node.setAttribute("aria-selected", on ? "true" : "false");
  });
  const active = options[selected];
  const input = el("quickInput");
  if (active) {
    input.setAttribute("aria-activedescendant", active.id);
    if (typeof active.scrollIntoView === "function") active.scrollIntoView({ block: "nearest" });
  } else {
    input.removeAttribute("aria-activedescendant");
  }
}

export async function activate(entry) {
  if (!entry) return;
  if (entry.command) rememberCommand(entry.id);
  closePanels();
  await entry.action();
}

export async function openQuick() {
  if (S.appLocked) return;
  el("quickInput").value = "";
  selected = 0;
  renderQuick();
  const { openPanel } = await import("./panels.js");
  openPanel("quickPanel");
  el("quickInput").focus();
}

export function wireQuick() {
  listen("quick-switch", openQuick);
  listen("shortcut-switch", (event) => {
    const service = S.services[Number(event.payload) || 0];
    if (service && !S.appLocked) switchTo(service);
  });
  el("quickInput").addEventListener("input", () => { selected = 0; renderQuick(); });
  el("quickInput").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      // Wrap-around keeps the palette usable with keyboard-only input.
      const step = event.key === "ArrowDown" ? 1 : -1;
      selected = (selected + step + Math.max(0, rows.length)) % Math.max(1, rows.length);
      paintSelection();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      selected = event.key === "Home" ? 0 : Math.max(0, rows.length - 1);
      paintSelection();
    } else if (event.key === "Enter") {
      event.preventDefault();
      activate(rows[selected]);
    }
  });
}
