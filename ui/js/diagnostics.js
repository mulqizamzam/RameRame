import { el, invoke, S } from "./store.js";
import { buildHealthReport, formatHealthReport } from "./health.js";
import { toast } from "./ui.js";

let lastReport = null;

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
  const summary = el("diagSummary");
  if (summary) summary.textContent = "Memeriksa status lokal…";
  let snapshot = null;
  try {
    snapshot = await invoke("app_health");
  } catch {}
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
    maxAlive: S.maxAlive,
  });
  paintDiagnostics(lastReport);
}

export function wireDiagnostics() {
  el("diagRefresh").addEventListener("click", refreshDiagnostics);
  el("diagCopy").addEventListener("click", async () => {
    if (!lastReport) await refreshDiagnostics();
    if (!lastReport) return;
    try {
      await navigator.clipboard.writeText(formatHealthReport(lastReport));
      toast("Laporan diagnostik disalin.");
    } catch {
      toast("Gagal menyalin laporan diagnostik.");
    }
  });
}
