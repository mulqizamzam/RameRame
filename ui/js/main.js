import { ZOOM_STEPS, copyTextWithFallback, listNavigationIndex, lockIdleMinutes, manualMuteUntil, maxAliveValue, notifModeOf, zoomScale } from "./core.js";
import { CATALOG, applyDiskConfig, el, flushSave, hydrate, invoke, listen, markOnboarded, pushMaxAlive, pushPinned, pushPolicies, read, S, saveDownloads, saveServices, saveSplit, scheduleSave, write } from "./store.js";
import { ACTION_MENUS, closeActionMenus, openPanel, closePanels, wirePanelDismiss, askConfirm } from "./panels.js";
import { renderPicker, renderServices, switchTo, addCustom, togglePin, openEditor, toggleDisabled, openPermDialog, savePermDialog, contextAction, updateBadge, openServiceList, renderServiceList, wireRailKeys, reloadActiveService } from "./services.js";
import { wireNotifications, openInbox } from "./notifications.js";
import { wireDownloads, openDownloads, renderDlBadge } from "./downloads.js";
import { applyMute, startMuteTicker, setManual } from "./mute.js";
import { wireSplit, layoutChrome, enterSplit, renderSplitButton } from "./split.js";
import { initGate, wireLock } from "./lock.js";
import { wireUpdater, scheduleUpdateChecks, scheduleAdblockCheck, pushAdblockToRust, setAppVersion } from "./updater.js";
import { wireQuick, openQuick } from "./quick.js";
import { openSettings, wireSettings, paintSettings } from "./settings.js";
import { toast } from "./ui.js";

window.__RAMERAME_CATALOG__ = CATALOG;
window.addEventListener("ramerame-error", (event) => {
  const detail = event.detail || {};
  toast(detail.message || "tidak diketahui", "Gagal " + (detail.scope || "menjalankan aksi"));
});
hydrate();
document.documentElement.dataset.theme = S.themeMode;
document.documentElement.style.setProperty("--svc", S.iconSize + "px");
document.documentElement.style.setProperty("--svc-sm", Math.round(S.iconSize * 28 / 48) + "px");

function renderAll() {
  renderServices();
  renderSplitButton();
  layoutChrome();
}

function buildMuteMenu() {
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.id = "muteMenu";
  menu.hidden = true;
  for (const [label, minutes] of [["30 menit", 30], ["1 jam", 60], ["2 jam", 120], ["Sampai besok pagi", -1], ["Matikan", 0]]) {
    const button = document.createElement("button");
    button.textContent = label;
    button.addEventListener("click", () => {
      if (minutes === -1) {
        const now = new Date();
        const morning = new Date(manualMuteUntil(S.muteCfg, now));
        S.muteCfg.manualUntil = morning.getTime();
        S.muteCfg.manualOn = true;
        write("ramerame.mute", JSON.stringify(S.muteCfg));
        scheduleSave();
        applyMute();
      } else {
        setManual(minutes);
      }
      menu.hidden = true;
    });
    menu.appendChild(button);
  }
  document.body.appendChild(menu);
  return menu;
}

function wireChrome() {
  function setMenuOpen(menu, open) {
    if (!menu) return;
    if (open) closeActionMenus(menu.id);
    menu.hidden = !open;
    const pair = ACTION_MENUS.find(([menuId]) => menuId === menu.id);
    const button = pair ? el(pair[1]) : null;
    if (button) button.setAttribute("aria-expanded", open ? "true" : "false");
  }
  el("addBtn").addEventListener("click", () => { renderPicker(""); openPanel("pickerPanel"); });
  el("svcBtn").addEventListener("click", () => { if (el("svcPanel").hidden) openServiceList(); else closePanels(); });
  el("svcFilter").addEventListener("input", () => renderServiceList(el("svcFilter").value));
  el("svcClearFilter").addEventListener("click", () => {
    el("svcFilter").value = "";
    renderServiceList("");
    el("svcFilter").focus();
  });
  el("svcAdd").addEventListener("click", () => { renderPicker(""); openPanel("pickerPanel"); });
  el("svcManage").addEventListener("click", () => { import("./settings.js").then((mod) => mod.openSettings("layanan")); });
  el("svcMenuBtn").addEventListener("click", () => openSettings("layanan"));
  el("svcList").addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const rows = [...el("svcList").querySelectorAll(".svcRow")];
    if (!rows.length) return;
    event.preventDefault();
    const index = rows.indexOf(document.activeElement);
    const next = listNavigationIndex(event.key, index, rows.length);
    if (next < 0) return;
    rows[next].focus();
  });
  el("welcomeAdd").addEventListener("click", () => { renderPicker(""); openPanel("pickerPanel"); });
  el("welcomeQuick").addEventListener("click", () => openQuick());
  el("pickerPanel").querySelector(".closeBtn").addEventListener("click", () => { markOnboarded(); scheduleSave(); });
  el("pickerSearch").addEventListener("input", () => renderPicker(el("pickerSearch").value.trim()));
  el("addCustom").addEventListener("click", async () => {
    const service = addCustom(el("customName").value.trim(), el("customUrl").value.trim());
    if (!service) return;
    el("customName").value = "";
    el("customUrl").value = "";
    await closePanels();
    switchTo(service);
  });
  el("settingsBtn").addEventListener("click", () => openSettings());
  el("inboxBtn").addEventListener("click", openInbox);
  el("linkCopy").addEventListener("click", copyLink);
  el("updateLater").addEventListener("click", () => {
    if (!S.linkOpen) return;
    S.linkOpen = false;
    el("linkCopy").hidden = true;
    invoke("close_link_popup").catch(() => {});
  });
  el("dlBtn").addEventListener("click", openDownloads);
  el("reloadBtn").addEventListener("click", reloadActiveService);
  const muteMenu = buildMuteMenu();
  el("muteBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    setMenuOpen(muteMenu, muteMenu.hidden);
  });
  const notifMenu = el("notifMenu");
  el("notifBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    const service = S.services.find((s) => s.id === S.activeId);
    if (!service) return;
    const mode = notifModeOf(service.notif);
    notifMenu.querySelectorAll("button[data-mode]").forEach((b) => b.classList.toggle("sel", b.dataset.mode === mode));
    el("notifBtn").title = "Izin notifikasi: " + mode;
    setMenuOpen(notifMenu, notifMenu.hidden);
  });
  for (const button of notifMenu.querySelectorAll("button[data-mode]")) {
    button.addEventListener("click", async () => {
      const service = S.services.find((s) => s.id === S.activeId);
      if (service) {
        const mode = notifModeOf(button.dataset.mode);
        if (mode === "allow") delete service.notif; else service.notif = mode;
        saveServices();
        await invoke("set_service_notif", { id: service.id, mode }).catch(() => {});
        el("notifBtn").title = "Izin notifikasi: " + mode;
      }
      closeActionMenus();
    });
  }
  el("maxAlive").addEventListener("change", () => {
    S.maxAlive = maxAliveValue(el("maxAlive").value);
    write("ramerame.maxAlive", String(S.maxAlive));
    scheduleSave();
    pushMaxAlive();
  });
  const steps = ZOOM_STEPS;
  function zoomIndex(id) {
    const value = zoomScale(id ? S.zoomByService[id] : undefined, S.zoom);
    const index = steps.indexOf(value);
    return index < 0 ? steps.indexOf(1) : index;
  }
  function zoom(delta) {
    const index = Math.min(steps.length - 1, Math.max(0, zoomIndex(S.activeId) + delta));
    const scale = steps[index];
    el("zoomLabel").textContent = Math.round(scale * 100) + "%";
    if (S.activeId) {
      S.zoomByService[S.activeId] = scale;
      write("ramerame.zoomByService", JSON.stringify(S.zoomByService));
      scheduleSave();
      invoke("set_service_zoom", { id: S.activeId, scale }).catch(() => {});
    } else {
      S.zoom = scale;
      write("ramerame.zoom", String(scale));
      scheduleSave();
    }
  }
  el("zoomIn").addEventListener("click", () => zoom(1));
  el("zoomOut").addEventListener("click", () => zoom(-1));
  el("zoomLabel").addEventListener("click", () => {
    const index = steps.indexOf(1);
    zoom(index - zoomIndex(S.activeId));
  });
  el("zoomLabel").textContent = Math.round(zoomScale(S.activeId ? S.zoomByService[S.activeId] : undefined, S.zoom) * 100) + "%";

  el("ctxPin").addEventListener("click", () => contextAction("pin"));
  el("ctxEdit").addEventListener("click", () => contextAction("edit"));
  el("ctxDisable").addEventListener("click", () => contextAction("disable"));
  el("ctxDuplicate").addEventListener("click", () => contextAction("duplicate"));
  el("ctxDelete").addEventListener("click", () => contextAction("delete"));
  el("editSave").addEventListener("click", () => import("./services.js").then((m) => m.saveEditor()));
  el("editCopyUrl").addEventListener("click", () => import("./services.js").then((m) => m.copyEditorUrl()));
  el("editClearSession").addEventListener("click", () => import("./services.js").then((m) => m.clearEditorSession()));
  el("permSave").addEventListener("click", savePermDialog);
  el("inboxClear").addEventListener("click", () => {
    closeActionMenus();
    askConfirm("Hapus semua notifikasi", "Riwayat notifikasi lokal akan dihapus permanen.",
      () => import("./notifications.js").then((m) => m.clearInbox()));
  });
  el("dlRecheck").addEventListener("click", () => {
    closeActionMenus();
    import("./downloads.js").then((m) => m.recheckDownloadFiles());
  });
  el("dlClear").addEventListener("click", () => {
    closeActionMenus();
    const backup = S.downloads;
    S.downloads = [];
    saveDownloads();
    el("dlList").innerHTML = "";
    renderDlBadge();
    import("./ui.js").then((m) => m.toastUndo("Riwayat unduhan dihapus", "Urungkan", () => {
      S.downloads = backup;
      saveDownloads();
      import("./downloads.js").then((d) => d.renderDownloads());
      renderDlBadge();
    }));
  });
  el("inboxMenuBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = el("inboxMenu");
    setMenuOpen(menu, menu.hidden);
  });
  el("dlMenuBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = el("dlMenu");
    setMenuOpen(menu, menu.hidden);
  });
  document.addEventListener("click", (event) => {
    const path = event.composedPath ? event.composedPath() : [event.target];
    let dismiss = false;
    for (const [menuId, buttonId] of ACTION_MENUS) {
      const menu = el(menuId);
      const button = el(buttonId);
      if (!menu || menu.hidden) continue;
      if (path.includes(menu) || (button && path.includes(button))) continue;
      dismiss = true;
    }
    if (dismiss) closeActionMenus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeActionMenus();
  });
  el("confirmOk").addEventListener("click", () => import("./panels.js").then((m) => m.confirmOk()));
  el("confirmCancel").addEventListener("click", closePanels);
  el("appVersion").textContent = "RameRame v";
}

function wireEvents() {
  window.addEventListener("pagehide", flushSave);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushSave();
  });
  listen("unread-changed", (event) => {
    const [id, count] = event.payload || [];
    if (!id) return;
    if (S.appLocked) return;
    S.unread.set(id, Number(count) || 0);
    updateBadge(id);
  });
  listen("link-clicked", (event) => {
    if (S.appLocked) return;
    const url = String(event.payload || "");
    if (!url) return;
    askLink(url);
  });
  listen("mute-toggle", () => {
    if (S.appLocked || !S.lockReady) return;
    applyMute();
    if (S.muteOn && S.muteCfg.manualOn) setManual(0); else setManual(60);
  });
  listen("shortcut-settings", () => { if (S.lockReady && !S.appLocked) openSettings(); });
}

function askLink(url) {
  el("updateTitle").textContent = "Buka tautan";
  el("updateBody").textContent = url;
  S.updateUrl = url;
  S.linkOpen = true;
  el("updateDownload").hidden = true;
  el("updateInstall").hidden = true;
  el("updateBrowser").hidden = false;
  el("linkCopy").hidden = false;
    el("updateLater").hidden = false;
    invoke("open_link_popup", { url, source: "link-popup" }).catch(() => {});
    openPanel("updatePanel");
}

async function copyLink() {
  const url = S.updateUrl;
  if (!url) return;
  const copied = await copyTextWithFallback(url);
  el("linkCopy").textContent = copied ? "Tersalin ✓" : "Gagal menyalin";
  if (!copied) toast("Tidak bisa menyalin tautan; salin alamat dari jendela ini.");
  setTimeout(() => { el("linkCopy").textContent = "Salin link"; }, 1500);
}

async function boot() {
  await applyDiskConfig();
  hydrate();
  renderAll();
  await initGate();
  wirePanelDismiss();
  wireRailKeys();
  wireChrome();
  wireEvents();
  wireSplit();
  wireLock();
  wireSettings();
  wireDownloads();
  wireNotifications();
  wireQuick();
  wireUpdater();
  startMuteTicker();
  S.lockReady = true;

  S.trayReady = await invoke("tray_ready").catch(() => false);
  S.splitGate = await invoke("split_gate").catch(() => false);
  renderSplitButton();
  el("maxAlive").value = String(S.maxAlive);
  await pushAdblockToRust();
  pushMaxAlive();
  pushPinned();
  pushPolicies();
  invoke("set_lock_idle", { minutes: lockIdleMinutes(read("ramerame.lockAuto", "15")) }).catch(() => {});
  applyMute();

  for (const id of S.pinned) {
    const service = S.services.find((s) => s.id === id);
    if (service && !S.disabled.has(id)) await invoke("start_service_hidden", { id, url: service.url }).catch(() => {});
  }
  const restore = async () => {
    if (!read("ramerame.onboarded")) { renderPicker(""); openPanel("pickerPanel"); return; }
    const last = S.services.find((s) => s.id === read("ramerame.lastActive"));
    if (last && !S.disabled.has(last.id)) await switchTo(last);
    if (S.splitOn) await enterSplit();
  };
  window.__ramerameRestore = restore;
  if (!S.appLocked) await restore();
  else write("ramerame.onboarded", read("ramerame.onboarded", "") || "1");

  scheduleUpdateChecks();
  scheduleAdblockCheck();
  window.__TAURI__.app.getVersion().then((version) => {
    setAppVersion(version);
    el("appVersion").textContent = "RameRame v" + version;
    el("helpVersion").textContent = "Versi terpasang: RameRame v" + version;
  }).catch(() => {});
  saveSplit();
  paintSettings();
}

boot().catch((error) => {
  const detail = String((error && error.message) || error || "tidak diketahui");
  toast("Aplikasi gagal dimuat sepenuhnya: " + detail, "Kesalahan");
});
