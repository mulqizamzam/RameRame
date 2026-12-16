import { el, invoke, listen, S, saveDownloads, scheduleSave, write } from "./store.js";
import { closePanels, openPanel } from "./panels.js";
import { emptyState, toast, toastUndo } from "./ui.js";
import { baseName, copyTextWithFallback, filterDownloads, formatBytes, installerMatchesAsset, manageCountLabel } from "./core.js";

let stalePaths = new Set();

function nameOf(source) {
  if (source === "link-popup") return "Popup link";
  if (source === "ramerame-update") return "Update RameRame";
  return S.services.find((s) => s.id === source)?.name || source || "Layanan";
}
function unseen() { return S.downloads.filter((d) => d.status === "completed" && d.time > S.dlSeenAt).length; }
function sourceService(source) {
  if (!source || source === "link-popup" || source === "ramerame-update") return null;
  const service = S.services.find((s) => s.id === source);
  return service && !S.disabled.has(service.id) ? service : null;
}
async function openDownloadSource(source) {
  const service = sourceService(source);
  if (!service) return;
  await closePanels();
  const { switchTo } = await import("./services.js");
  await switchTo(service);
}

export function renderDlBadge() {
  const count = unseen();
  const button = el("dlBtn");
  button.title = count ? "Unduhan (" + count + " baru)" : "Unduhan";
  button.setAttribute("aria-label", count ? "Unduhan, " + count + " baru" : "Unduhan");
}
function pill() {
  const node = el("dlPill");
  const rows = [...S.running.values()];
  if (!rows.length) { node.hidden = true; return; }
  const percent = rows[0].total > 0 ? " " + Math.round(rows[0].received / rows[0].total * 100) + "%" : "";
  node.textContent = rows.length === 1
    ? "Mengunduh: " + rows[0].name + percent
    : rows.length + " unduhan berjalan";
  node.hidden = false;
}

function retire(id, reason) {
  const row = S.running.get(id);
  if (!row) return;
  S.running.delete(id);
  S.downloads.unshift({
    name: row.name, path: row.path || "", source: row.source,
    time: Date.now(), status: "failed", size: null, reason: reason || ""
  });
  saveDownloads();
  renderDownloads();
  pill();
  renderDlBadge();
}

export function renderDownloads() {
  const list = el("dlList");
  list.innerHTML = "";
  const rows = [...S.running.values()].map((r) => ({
    id: r.id, name: r.name, path: r.path, source: r.source,
    received: r.received || 0, total: r.total || -1, status: r.status || "downloading",
    speed: r.speed || 0, reason: "", canResume: r.canResume, time: Date.now()
  }));
  for (const done of S.downloads) {
    rows.push({ doneRef: done, name: done.name, path: done.path, source: done.source, time: done.time,
      received: done.size || 0, total: done.size || -1, status: done.status || "completed", reason: done.reason || "" });
  }
  const filterValue = el("dlFilter") ? el("dlFilter").value : "";
  const statusValue = el("dlStatus") ? el("dlStatus").value : "all";
  const clear = el("dlClearFilter");
  if (clear) clear.hidden = !String(filterValue || "").trim() && statusValue === "all";
  const filtered = Boolean(String(filterValue || "").trim()) || statusValue !== "all";
  const visible = filterDownloads(rows, filterValue, statusValue, (row) => nameOf(row.source));
  const dlCount = el("dlCount");
  if (dlCount) {
    const activeCount = rows.filter((row) => row.id).length;
    const completed = rows.filter((row) => row.status === "completed").length;
    const problem = rows.length - activeCount - completed;
    dlCount.textContent = manageCountLabel(visible.length, rows.length, filtered)
      + " · " + activeCount + " berjalan, " + completed + " selesai, " + problem + " bermasalah";
  }
  let lastDay = "";
  for (const row of visible) {
    if (!row.id && row.time) {
      const day = new Date(row.time).toDateString();
      if (day !== lastDay) {
        lastDay = day;
        const head = document.createElement("div");
        head.className = "meta";
        head.textContent = new Date(row.time).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
        list.appendChild(head);
      }
    }
    const stale = !row.id && !!row.path && stalePaths.has(row.path);
    const card = document.createElement("div");
    card.className = "card";
    const title = document.createElement("strong");
    title.textContent = row.name || "file";
    const meta = document.createElement("div");
    meta.className = "meta";
    const pct = row.total > 0 ? Math.round(row.received / row.total * 100) + "% · " : "";
    const speed = row.speed > 0 ? " · " + formatBytes(row.speed) + "/dtk" : "";
    meta.textContent = nameOf(row.source) + " · " + pct + formatBytes(row.received) + speed
      + (stale ? " · Berkas tidak ditemukan" : "") + (row.reason ? " · " + row.reason : "");
    card.append(title, meta);
    if (row.status === "downloading" || row.status === "paused" || row.status === "interrupted") {
      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("i");
      fill.style.width = row.total > 0 ? Math.min(100, row.received / row.total * 100) + "%" : "35%";
      bar.appendChild(fill);
      card.appendChild(bar);
      const actions = document.createElement("div");
      actions.className = "row";
      if (row.status === "downloading") {
        actions.appendChild(button("Jeda", () => control("download_pause", row.id)));
        actions.appendChild(button("Batal", () => control("download_cancel", row.id)));
      } else {
        if (row.canResume) actions.appendChild(button("Lanjut", () => control("download_resume", row.id)));
        actions.appendChild(button("Hapus", () => forget(row.id)));
      }
      card.appendChild(actions);
    } else {
      const actions = document.createElement("div");
      actions.className = "row";
      if (sourceService(row.source)) actions.appendChild(button("Buka layanan", () => openDownloadSource(row.source)));
      if (row.path && !stale) actions.appendChild(button("Buka file", () => invoke("open_file", { path: row.path }).catch((e) => toast(String(e)))));
      if (row.path) actions.appendChild(button("Buka folder", () => invoke("reveal_file", { path: row.path }).catch((e) => toast(String(e)))));
      if (row.path) actions.appendChild(button("Salin path", async () => {
        const copied = await copyTextWithFallback(row.path);
        toast(copied ? "Path unduhan disalin." : "Gagal menyalin path unduhan.");
      }));
      if (row.doneRef) actions.appendChild(button("Hapus", () => {
        const removed = row.doneRef;
        const index = S.downloads.indexOf(removed);
        S.downloads = S.downloads.filter((item) => item !== removed);
        saveDownloads();
        renderDownloads();
        toastUndo("Riwayat unduhan dihapus", "Urungkan", () => {
          if (S.downloads.includes(removed)) return;
          S.downloads.splice(Math.max(0, index), 0, removed);
          saveDownloads();
          renderDownloads();
          toast("Riwayat unduhan dikembalikan.");
        });
      }));
      card.appendChild(actions);
    }
    list.appendChild(card);
  }
  if (!list.children.length) {
    if (rows.length) {
      list.appendChild(emptyState("\u21E9", "Tidak ada unduhan yang cocok",
        "Coba kata kunci atau status lain, atau kosongkan filter."));
    } else {
      list.appendChild(emptyState("\u21E9", "Belum ada unduhan", "Unduhan dari layanan akan dicatat di sini dengan progres dan tombol lanjutkan."));
    }
  }
}
function button(label, action) {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", action);
  return b;
}
async function control(command, id) {
  try { await invoke(command, { id }); }
  catch (error) { toast(String(error)); retire(id, "Unduhan berhenti"); }
  renderDownloads();
}
async function forget(id) {
  try { await invoke("download_forget", { id }); }
  catch (error) { toast(String(error)); }
  S.running.delete(id);
  renderDownloads();
  pill();
  renderDlBadge();
}

async function refreshStalePaths(paths) {
  if (!paths.length) {
    stalePaths = new Set();
    return true;
  }
  const found = await invoke("files_exist", { paths }).catch(() => null);
  // A failed existence check must not keep markers from an earlier opening:
  // otherwise a file deleted or restored since then shows the wrong action.
  stalePaths = Array.isArray(found)
    ? new Set(paths.filter((path, i) => found[i] === false))
    : new Set();
  return Array.isArray(found);
}

export async function recheckDownloadFiles() {
  const paths = S.downloads.map((d) => d.path).filter(Boolean);
  if (!paths.length) {
    toast("Tidak ada berkas unduhan untuk diperiksa.");
    return false;
  }
  const ok = await refreshStalePaths(paths);
  renderDownloads();
  if (!ok) {
    toast("Gagal memeriksa berkas unduhan.");
    return false;
  }
  toast(stalePaths.size
    ? stalePaths.size + " berkas tidak ditemukan."
    : "Semua berkas unduhan masih ada.");
  return true;
}

export async function openDownloads() {
  S.dlSeenAt = Date.now();
  write("ramerame.dlSeenAt", String(S.dlSeenAt));
  scheduleSave();
  if (el("dlFilter")) el("dlFilter").value = "";
  if (el("dlStatus")) el("dlStatus").value = "all";
  const paths = S.downloads.map((d) => d.path).filter(Boolean);
  await refreshStalePaths(paths);
  const live = await invoke("download_live_ids").catch(() => null);
  if (Array.isArray(live)) {
    const set = new Set(live.map(String));
    for (const id of [...S.running.keys()]) if (!set.has(id)) retire(id, "Sumber unduhan ditutup");
  }
  renderDownloads();
  renderDlBadge();
  openPanel("dlPanel");
}

export function wireDownloads() {
  const filter = el("dlFilter");
  if (filter) filter.addEventListener("input", renderDownloads);
  const status = el("dlStatus");
  if (status) status.addEventListener("change", renderDownloads);
  el("dlClearFilter")?.addEventListener("click", () => {
    if (el("dlFilter")) el("dlFilter").value = "";
    if (el("dlStatus")) el("dlStatus").value = "all";
    renderDownloads();
    el("dlFilter")?.focus();
  });
  listen("download-started", (event) => {
    const name = String(event.payload || "file");
    el("dlPill").textContent = "Mengunduh: " + name + "…";
    el("dlPill").hidden = false;
  });
  listen("download-finished", (event) => {
    const [path, source, success] = event.payload || [];
    if (success && path) {
      const pathText = String(path);
      stalePaths.delete(pathText);
      const existing = S.downloads.find((item) => item.path === pathText);
      const runningRow = [...S.running.values()].find((row) => row.path === pathText);
      if (existing) {
        existing.size = existing.size || (runningRow ? runningRow.size : null);
        existing.status = "completed";
        existing.reason = "";
        existing.time = Date.now();
        existing.source = source || existing.source;
        existing.name = existing.name || baseName(pathText);
      } else {
        S.downloads.unshift({ name: baseName(path), path: pathText, source: source || "",
          time: Date.now(), status: "completed", size: runningRow ? runningRow.size : null });
      }
      saveDownloads();
      if (source === "ramerame-update") {
        S.installerPath = pathText;
        const install = el("updateInstall");
        if (install) install.hidden = S.linkOpen || !installerMatchesAsset(S.installerPath, S.updateAsset);
      }
      toast("Tersimpan: " + pathText);
      for (const [id, row] of S.running) if (row.path === pathText) S.running.delete(id);
      renderDownloads();
    } else if (!success) {
      toast("Unduhan gagal atau dibatalkan.");
    }
    pill();
    renderDlBadge();
  });
  listen("download-progress", (event) => {
    const p = event.payload || {};
    if (!p.id || p.source === "ramerame-update") return;
    const prev = S.running.get(p.id);
    const now = Date.now();
    const speed = prev && now > prev.at && p.received >= prev.received
      ? (p.received - prev.received) / ((now - prev.at) / 1000) : (prev ? prev.speed : 0);
    if (p.status === "completed") {
      const done = S.downloads.find((d) => d.path === p.path && (!d.size || d.size === null));
      if (done) { done.size = p.received; saveDownloads(); }
      // Remember the final byte count so download-finished can fill the size.
      const row = S.running.get(p.id);
      if (row) row.size = p.received;
    } else if (p.status === "cancelled" || (p.status === "interrupted" && !p.can_resume)) {
      if (prev) {
        S.downloads.unshift({ name: p.name || prev.name, path: p.path || prev.path || "", source: p.source || prev.source,
          time: now, status: p.status === "cancelled" ? "cancelled" : "failed", size: null, reason: p.reason || "" });
        saveDownloads();
      }
      S.running.delete(p.id);
    } else {
      S.running.set(p.id, { id: p.id, source: p.source || "", name: p.name || (prev && prev.name) || "file",
        path: p.path || (prev && prev.path) || "", received: p.received || 0,
        total: typeof p.total === "number" ? p.total : -1, status: p.status,
        canResume: !!p.can_resume, reason: p.reason || "", speed, at: now });
    }
    pill();
    if (!el("dlPanel").hidden) renderDownloads();
    renderDlBadge();
  });
  listen("download-orphaned", (event) => retire(String(event.payload || ""), "Sumber unduhan ditutup"));
  renderDlBadge();
}
