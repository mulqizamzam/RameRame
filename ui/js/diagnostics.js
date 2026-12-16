import { applyDiskConfig, el, flushSave, hasPendingSave, hydrate, invoke, pushMaxAlive, pushPinned, pushPolicies, S } from "./store.js";
import { buildHealthReport, formatHealthReport, shouldAutoRefreshHealth } from "./health.js";
import { copyTextWithFallback } from "./core.js";
import { toast } from "./ui.js";

let lastReport = null;
let refreshInFlight = false;
let ticker = null;

function item(level, title, detail) {
  const node = document.createElement("div");
  node.className = "diagItem" + (level ? " " + level : "");
  const head = document.createElement("strong");
  head.textContent = title;
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = detail || "";
  node.append(head, meta);
  return node;
}

function paintDiagnostics(report) {
  const summary = el("diagSummary");
  const checks = el("diagChecks");
  const services = el("diagServices");
  const errors = el("diagErrors");
  if (!summary || !checks || !services || !errors) return;
  const labels = { ok: "Sehat", warn: "Perlu perhatian", fail: "Bermasalah" };
  summary.textContent = "Status: " + (labels[report.overall] || report.overall)
    + " · " + report.counts.alive + " WebView hidup · " + report.counts.errors
    + " kesalahan tercatat · diperbarui " + new Date(report.generatedAt).toLocaleTimeString("id-ID");
  checks.textContent = "";
  for (const check of report.checks) {
    checks.appendChild(item(check.level, "[" + check.level.toUpperCase() + "] " + check.title, check.detail));
  }
  services.textContent = "";
  for (const service of report.services) {
    const tags = [];
    if (service.active) tags.push("aktif");
    if (service.companion) tags.push("pendamping");
    if (service.alive) tags.push("WebView hidup");
    else tags.push("tidak hidup");
    if (service.pinned) tags.push("dipin");
    if (service.disabled) tags.push("nonaktif");
    services.appendChild(item(service.disabled && service.alive ? "warn" : "",
      service.name, tags.join(" · ")));
  }
  if (!report.services.length) {
    services.appendChild(item("", "Belum ada layanan", "Tambahkan layanan untuk melihat status runtime."));
  }
  errors.textContent = "";
  if (!report.errors.length) {
    errors.appendChild(item("", "Tidak ada kesalahan tercatat",
      "Kegagalan aksi dan penyimpanan akan tampil di sini."));
  } else {
    for (const error of report.errors) {
      errors.appendChild(item("warn", error.scope || "aksi",
        new Date(Number(error.at) || 0).toLocaleString("id-ID") + " · " + (error.message || "tidak diketahui")));
    }
  }
}

export async function refreshDiagnostics() {
  if (refreshInFlight) return;
  refreshInFlight = true;
  const summary = el("diagSummary");
  if (summary) summary.textContent = "Memeriksa status lokal…";
  let snapshot = null;
  try {
    snapshot = await invoke("app_health");
  } catch {}
  try {
    lastReport = buildHealthReport({
      snapshot,
      services: S.services,
      pinned: S.pinned,
      disabled: S.disabled,
      activeId: S.activeId,
      companionId: S.companionId,
      downloading: new Set([...S.running.values()].map((row) => row.source)),
      errors: S.errors,
      storage: S.storage,
    configRev: S.cfgRev,
    updateCheck: S.updateCheck,
    adblockInfo: S.adblockInfo,
    maxAlive: S.maxAlive,
    });
    paintDiagnostics(lastReport);
  } finally {
    refreshInFlight = false;
  }
}

export async function copyDiagnosticsReport() {
  if (!lastReport) await refreshDiagnostics();
  if (!lastReport) return false;
  const copied = await copyTextWithFallback(formatHealthReport(lastReport));
  toast(copied ? "Laporan diagnostik disalin." : "Gagal menyalin laporan diagnostik.");
  return copied;
}

export async function reloadConfigFromDisk() {
  await applyDiskConfig();
  if (S.storage.load === "loaded" || S.storage.load === "empty") {
    hydrate();
    document.documentElement.dataset.theme = S.themeMode;
    document.documentElement.style.setProperty("--svc", S.iconSize + "px");
    document.documentElement.style.setProperty("--svc-sm", Math.round(S.iconSize * 28 / 48) + "px");
    pushMaxAlive();
    pushPinned();
    pushPolicies();
    const { renderServices } = await import("./services.js");
    renderServices();
    const { layoutChrome, renderSplitButton } = await import("./split.js");
    layoutChrome();
    renderSplitButton();
    const maxAlive = el("maxAlive");
    if (maxAlive) maxAlive.value = String(S.maxAlive);
    toast("Konfigurasi dimuat ulang dari disk.");
    await refreshDiagnostics();
  } else if (S.storage.load === "timeout") {
    toast("Muat ulang konfigurasi melewati batas waktu. Coba lagi.");
  } else {
    toast("Konfigurasi disk tidak dapat dibaca.");
  }
  return S.storage.load;
}

export async function openDataFolder() {
  try {
    await invoke("open_data_dir");
    toast("Folder data dibuka di Explorer.");
    return true;
  } catch (error) {
    toast("Tidak bisa membuka folder data: " + String((error && error.message) || error));
    return false;
  }
}

export async function retrySaveNow() {
  if (S.storage.load === "timeout" || S.storage.load === "error") {
    toast("Muat ulang konfigurasi dari disk terlebih dahulu sebelum menyimpan.");
    return false;
  }
  if (!hasPendingSave()) {
    toast("Tidak ada perubahan konfigurasi yang tertunda.");
    return true;
  }
  await flushSave();
  if (S.storage.saveError) {
    toast("Gagal menyimpan konfigurasi: " + S.storage.saveError);
    await refreshDiagnostics();
    return false;
  }
  toast("Konfigurasi tersimpan.");
  await refreshDiagnostics();
  return true;
}

export function wireDiagnostics() {
  el("diagRefresh").addEventListener("click", refreshDiagnostics);
  el("diagCopy").addEventListener("click", copyDiagnosticsReport);
  el("diagReloadConfig").addEventListener("click", reloadConfigFromDisk);
  el("diagRetrySave").addEventListener("click", retrySaveNow);
  el("diagOpenData").addEventListener("click", openDataFolder);
  for (const link of el("settingsPanel").querySelectorAll("a[data-docs]")) {
    link.addEventListener("click", async (event) => {
      event.preventDefault();
      const relative = link.dataset.docs;
      try {
        await invoke("reveal_file", { path: relative });
        toast("Dokumen ditunjukkan: " + relative);
      } catch {
        toast("Tidak bisa membuka " + relative + ".");
      }
    });
  }
  if (!ticker) {
    ticker = setInterval(() => {
      const panel = el("settingsPanel");
      const selected = panel ? panel.querySelector(".setNavItem.sel") : null;
      if (!shouldAutoRefreshHealth({
        panelHidden: !panel || panel.hidden,
        documentHidden: document.hidden,
        section: selected ? selected.dataset.section : "",
      })) return;
      void refreshDiagnostics();
    }, 5000);
  }
}
