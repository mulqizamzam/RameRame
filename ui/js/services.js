import { closeCommand, copyTextWithFallback, duplicateName, duplicateUrlService, formatBytes, hostOf, sameGroupName, serviceAriaLabel, validServiceGroup, validServiceName, validServiceUrl, zoomScale } from "./core.js";
import { el, invoke, markOnboarded, nextId, read, S, saveDisabled, saveGroups, savePinned, saveServices, saveSplitPrefs, scheduleSave, write } from "./store.js";
import { askConfirm, closePanels, openPanel } from "./panels.js";
import { emptyState, iconVisual, tile, toast, toastUndo, uniqueGroups } from "./ui.js";

export function groupOf(service) { return String((service && service.group) || "").trim(); }

export function wireRailKeys() {
  el("services").addEventListener("keydown", (event) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const buttons = [...el("services").querySelectorAll(".svc")];
    if (!buttons.length) return;
    const at = buttons.indexOf(document.activeElement);
    let next = at < 0 ? 0 : at;
    if (event.key === "ArrowDown") next = Math.min(buttons.length - 1, next + 1);
    if (event.key === "ArrowUp") next = Math.max(0, next - 1);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = buttons.length - 1;
    event.preventDefault();
    for (const node of buttons) node.tabIndex = -1;
    buttons[next].tabIndex = 0;
    buttons[next].focus();
  });
}

export function renderServices() {
  const nav = el("services");
  nav.innerHTML = "";
  let last = null;
  for (const service of S.services) {
    const group = groupOf(service);
    if (group && !sameGroupName(group, last)) {
      const sep = document.createElement("div");
      sep.className = "groupSep";
      sep.textContent = group;
      nav.appendChild(sep);
    }
    last = group;
    const button = document.createElement("button");
    button.className = "svc" + (service.id === S.activeId ? " active" : "") + (S.disabled.has(service.id) ? " disabled" : "");
    button.dataset.svc = service.id;
    button.title = service.name;
    button.tabIndex = -1;
    const count = S.muteOn ? 0 : (S.unread.get(service.id) || 0);
    button.setAttribute("aria-label", serviceAriaLabel(service.name, S.disabled.has(service.id),
      S.pinned.has(service.id), count));
    if (service.id === S.activeId) button.setAttribute("aria-current", "true");
    button.appendChild(iconVisual(service, 28));
    if (S.pinned.has(service.id)) {
      const pin = document.createElement("i");
      pin.className = "pin";
      button.appendChild(pin);
    }
    if (count > 0) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = count > 99 ? "99+" : String(count);
      button.appendChild(badge);
    }
    if (S.showNames) {
      const name = document.createElement("span");
      name.className = "svcName";
      name.textContent = service.name;
      button.appendChild(name);
    }
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      openContext(service);
    });
    button.addEventListener("click", () => switchTo(service));
    nav.appendChild(button);
  }
  const buttons = [...nav.querySelectorAll(".svc")];
  const roving = buttons.find((node) => node.classList.contains("active")) || buttons[0];
  if (roving) roving.tabIndex = 0;
  document.body.classList.toggle("showNames", S.showNames);
  el("activeName").textContent = S.activeId ? (S.services.find((s) => s.id === S.activeId)?.name || "") : "";
}

function paintBadge(button, count, holder) {
  let badge = button.querySelector(".badge");
  if (!count) { if (badge) badge.remove(); return; }
  if (!badge) { badge = document.createElement("span"); badge.className = "badge"; holder.appendChild(badge); }
  badge.textContent = count > 99 ? "99+" : String(count);
}

export function updateBadge(id) {
  const count = S.muteOn ? 0 : (S.unread.get(id) || 0);
  const button = el("services").querySelector('.svc[data-svc="' + CSS.escape(id) + '"]');
  if (button) {
    paintBadge(button, count, button);
    const service = S.services.find((s) => s.id === id);
    if (service) button.setAttribute("aria-label", serviceAriaLabel(service.name,
      S.disabled.has(id), S.pinned.has(id), count));
  }
  const row = el("svcList").querySelector('.svcRow[data-svc="' + CSS.escape(id) + '"]');
  if (row) paintBadge(row, count, row.querySelector(".end"));
}

export async function switchTo(service) {
  if (!service || S.disabled.has(service.id)) return;
  await closePanels();
  if (S.splitOn && S.companionId === service.id && S.activeId && S.activeId !== service.id) {
    const previous = S.activeId;
    try { await invoke("split_swap"); } catch { return; }
    S.companionId = previous;
    saveSplitPrefs();
  }
  S.activeId = service.id;
  write("ramerame.lastActive", service.id);
  scheduleSave();
  S.unread.set(service.id, 0);
  renderServices();
  el("welcome").hidden = true;
  el("topSpinner").hidden = false;
  try {
    await invoke("set_service_zoom", { id: service.id, scale: zoomScale(S.zoomByService[service.id], S.zoom) });
    await invoke("switch_service", { id: service.id, url: service.url });
  } catch (error) {
    el("welcome").hidden = false;
    el("welcomeText").textContent = "Gagal membuka " + service.name + ": " + error;
  } finally {
    el("topSpinner").hidden = true;
  }
  updateBadge(service.id);
  if (!service.permAsked) openPermDialog(service);
}

export function renderPicker(filter = "") {
  const grid = el("pickerGrid");
  grid.innerHTML = "";
  for (const item of CATALOG_ITEMS()) {
    if (filter && !item.name.toLowerCase().includes(filter.toLowerCase())) continue;
    grid.appendChild(tile(item, async () => {
      const service = addFromCatalog(item);
      await closePanels();
      if (service) await switchTo(service);
    }));
  }
  if (!grid.children.length) {
    grid.appendChild(emptyState("?", "Layanan tidak ditemukan", "Coba kata kunci lain, atau tambahkan URL sendiri di bawah."));
  }
}

function CATALOG_ITEMS() {
  return window.__RAMERAME_CATALOG__ || [];
}

export function addFromCatalog(catalog) {
  if (!catalog || !validServiceName(catalog.name) || !validServiceUrl(catalog.url)) return null;
  const id = nextId(catalog.id);
  const service = {
    id, name: catalog.name, url: catalog.url, color: catalog.color,
    brand: catalog.brand, iconColor: "#ffffff", group: ""
  };
  S.services.push(service);
  saveServices();
  markOnboarded();
  renderServices();
  saveSplitPrefs();
  return service;
}

export function addCustom(name, url) {
  if (!validServiceName(name) || !validServiceUrl(url)) {
    toast("Nama (maks 80) dan URL http/https (maks 2048) diperlukan.");
    return null;
  }
  const duplicate = duplicateUrlService(S.services, url);
  const service = addFromCatalog({ id: "custom-" + Date.now().toString(36), name, url, color: "#262a33" });
  if (service && duplicate) {
    toast("URL sama dengan layanan " + duplicate.name + "; layanan tetap ditambahkan.");
  }
  return service;
}

export function togglePin(service) {
  if (S.pinned.has(service.id)) S.pinned.delete(service.id);
  else S.pinned.add(service.id);
  savePinned();
  invoke("set_pinned", { id: service.id, pinned: S.pinned.has(service.id) }).catch(() => {});
  renderServices();
}

export function toggleDisabled(service) {
  if (S.disabled.has(service.id)) S.disabled.delete(service.id);
  else S.disabled.add(service.id);
  saveDisabled();
  if (S.disabled.has(service.id)) {
    invoke("close_webview", { id: service.id }).catch(() => {});
    clearServiceSplit(service.id);
  }
  renderServices();
}

/** Clear split references after a service is disabled or removed. */
export function clearServiceSplit(id) {
  let changed = false;
  if (S.companionId === id) {
    S.companionId = "";
    saveSplitPrefs();
    invoke("split_set_companion", { id: null, url: null }).catch(() => {});
    changed = true;
  }
  if (S.activeId === id) {
    S.activeId = null;
    el("welcome").hidden = false;
    if (S.splitOn) {
      S.splitOn = false;
      saveSplitPrefs();
      invoke("split_exit").catch(() => {});
      changed = true;
    }
  }
  if (changed) {
    import("./split.js").then(({ layoutChrome, renderSplitButton }) => {
      layoutChrome();
      renderSplitButton();
    }).catch(() => {});
  }
  return changed;
}

let editing = null;
export function openEditor(service) {
  editing = service;
  el("editName").value = service.name;
  el("editUrl").value = service.url;
  el("editGroup").value = groupOf(service);
  el("editColor").value = /^#[0-9a-fA-F]{3,8}$/.test(service.color || "") ? service.color : "#262a33";
  el("editNotif").value = ["default", "deny"].includes(service.notif) ? service.notif : "allow";
  el("editMedia").value = ["default", "deny"].includes(service.media) ? service.media : "allow";
  el("groupList").innerHTML = "";
  for (const name of uniqueGroups(S.services)) {
    const option = document.createElement("option");
    option.value = name;
    el("groupList").appendChild(option);
  }
  const sizeLabel = el("editProfileSize");
  if (sizeLabel) sizeLabel.textContent = "Menghitung ukuran profil…";
  invoke("profile_size", { id: service.id }).then((bytes) => {
    if (editing !== service) return;
    const total = Number(bytes) || 0;
    if (sizeLabel) sizeLabel.textContent = total > 0
      ? "Ukuran profil sesi: " + formatBytes(total)
      : "Belum ada data profil sesi.";
  }).catch(() => {
    if (editing === service && sizeLabel) sizeLabel.textContent = "Ukuran profil tidak tersedia.";
  });
  openPanel("editPanel");
}

export async function copyEditorUrl() {
  if (!editing) return;
  const copied = await copyTextWithFallback(editing.url);
  toast(copied ? "URL layanan disalin." : "Gagal menyalin URL layanan.");
}

export async function reloadActiveService() {
  if (!S.activeId) {
    toast("Tidak ada layanan aktif untuk dimuat ulang.");
    return false;
  }
  try {
    await invoke("reload_service");
    toast("Layanan aktif dimuat ulang.");
    return true;
  } catch (error) {
    toast("Gagal memuat ulang layanan: " + String((error && error.message) || error));
    return false;
  }
}

export function clearEditorSession() {
  if (!editing) return;
  const service = editing;
  askConfirm("Hapus sesi login",
    "Cookie, cache, dan data login " + service.name + " akan dihapus. Layanan dan tautannya tetap tersimpan.", async () => {
      try {
        await invoke("close_service", { id: service.id });
      } catch (error) {
        toast("Gagal menghapus sesi login: " + String((error && error.message) || error));
        return;
      }
      editing = null;
      if (S.activeId === service.id) {
        await switchTo(service);
      } else if (S.companionId === service.id) {
        clearServiceSplit(service.id);
        renderServices();
      } else {
        renderServices();
      }
      toast("Sesi login " + service.name + " dihapus.");
    });
}

export async function saveEditor() {
  if (!editing) return;
  const target = editing;
  const name = el("editName").value.trim() || editing.name;
  const url = el("editUrl").value.trim();
  const group = el("editGroup").value.trim();
  if (!validServiceName(name) || !validServiceUrl(url) || !validServiceGroup(group)) {
    toast("Nama (maks 80), URL http/https (maks 2048), atau kelompok (maks 80) tidak valid.");
    return;
  }
  const duplicate = duplicateUrlService(S.services, url, editing.id);
  const urlChanged = editing.url !== url;
  editing.name = name;
  editing.url = url;
  editing.group = group;
  editing.color = el("editColor").value;
  editing.notif = el("editNotif").value === "allow" ? undefined : el("editNotif").value;
  editing.media = el("editMedia").value === "allow" ? undefined : el("editMedia").value;
  if (urlChanged) await invoke("close_webview", { id: editing.id }).catch(() => {});
  invoke("set_service_notif", { id: editing.id, mode: el("editNotif").value }).catch(() => {});
  invoke("set_service_media", { id: editing.id, mode: el("editMedia").value }).catch(() => {});
  saveServices();
  saveGroups();
  if (duplicate) toast("URL sama dengan layanan " + duplicate.name + ".");
  editing = null;
  renderServices();
  await closePanels();
  if (urlChanged && S.activeId === target.id) await switchTo(target);
  if (urlChanged && S.companionId === target.id) {
    if (S.splitOn && S.activeId && S.activeId !== target.id && !S.disabled.has(target.id)) {
      await invoke("split_set_companion", { id: target.id, url: target.url }).catch(() => {});
    } else {
      S.companionId = "";
      saveSplitPrefs();
    }
  }
}

function serviceSubtitle(service) {
  const parts = [];
  const group = groupOf(service);
  if (group) parts.push(group);
  else if (hostOf(service.url)) parts.push(hostOf(service.url));
  if (S.disabled.has(service.id)) parts.push("nonaktif");
  return parts.join(" · ");
}

export function renderServiceList(filter = "") {
  const list = el("svcList");
  if (!list) return;
  list.innerHTML = "";
  const query = String(filter || "").trim().toLowerCase();
  const clear = el("svcClearFilter");
  if (clear) clear.hidden = !query;
  const items = S.services.filter((service) => serviceListMatches(service, query));
  let lastGroup = null;
  for (const service of items) {
    const group = groupOf(service);
    if (group && !sameGroupName(group, lastGroup)) {
      const head = document.createElement("div");
      head.className = "svcGroup";
      head.textContent = group;
      list.appendChild(head);
    }
    if (group) lastGroup = group;
    const row = document.createElement("button");
    row.className = "svcRow"
      + (service.id === S.activeId ? " on" : "")
      + (S.disabled.has(service.id) ? " off" : "");
    row.dataset.svc = service.id;
    const av = document.createElement("span");
    av.className = "av";
    av.appendChild(iconVisual(service, 22));
    const text = document.createElement("span");
    text.className = "txt";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = service.name;
    const sub = document.createElement("span");
    sub.className = "sub";
    sub.textContent = serviceSubtitle(service);
    text.append(name, sub);
    const end = document.createElement("span");
    end.className = "end";
    if (S.pinned.has(service.id)) {
      const pin = document.createElement("i");
      pin.className = "pinDot";
      end.appendChild(pin);
    }
    row.append(av, text, end);
    paintBadge(row, S.muteOn ? 0 : (S.unread.get(service.id) || 0), end);
    row.addEventListener("click", () => { switchTo(service); });
    row.addEventListener("contextmenu", (event) => { event.preventDefault(); openContext(service); });
    list.appendChild(row);
  }
  if (!list.children.length) {
    list.appendChild(emptyState("?", S.services.length ? "Layanan tidak ditemukan" : "Belum ada layanan",
      S.services.length ? "Coba kata kunci lain, atau tambah layanan baru di bawah." : "Tambahkan layanan dari katalog untuk mulai."));
  }
}

/** @param {{name?: string, url?: string, group?: string}} service @param {string} query */
function serviceListMatches(service, query) {
  if (!query) return true;
  return [service.name, service.url, service.group].some((value) => String(value || "").toLowerCase().includes(query));
}

export function openServiceList() {
  const filter = el("svcFilter");
  if (filter) filter.value = "";
  renderServiceList("");
  openPanel("svcPanel");
  if (filter) filter.focus();
}

let contextService = null;
export function openContext(service) {
  contextService = service;
  el("ctxTitle").textContent = service.name;
  openPanel("ctxPanel");
}
export function contextAction(action) {
  const service = contextService;
  contextService = null;
  closePanels();
  if (!service) return;
  if (action === "pin") togglePin(service);
  if (action === "edit") openEditor(service);
  if (action === "disable") toggleDisabled(service);
  if (action === "duplicate") {
    const copy = { ...service, id: nextId(service.id), name: duplicateName(service.name) };
    S.services.push(copy);
    saveServices();
    renderServices();
  }
  if (action === "delete") {
    askConfirm("Hapus layanan", "Layanan " + service.name + " dihapus. Sesi login disimpan.", () => {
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
      toastUndo("Layanan " + service.name + " dihapus", "Urungkan", () => {
        S.services.splice(index, 0, service);
        if (wasPinned) invoke("set_pinned", { id: service.id, pinned: true }).catch(() => {});
        if (wasPinned) S.pinned.add(service.id);
        if (wasDisabled) S.disabled.add(service.id);
        saveServices();
        savePinned();
        saveDisabled();
        renderServices();
        toast("Layanan " + service.name + " dikembalikan");
      });
    });
  }
}

let permService = null;
export function openPermDialog(service) {
  permService = service;
  el("permNotif").value = ["default", "deny"].includes(service.notif) ? service.notif : "allow";
  el("permMedia").value = ["default", "deny"].includes(service.media) ? service.media : "allow";
  service.permAsked = true;
  saveServices();
  openPanel("permPanel");
}
export function savePermDialog() {
  if (!permService) { closePanels(); return; }
  permService.notif = el("permNotif").value === "allow" ? undefined : el("permNotif").value;
  permService.media = el("permMedia").value === "allow" ? undefined : el("permMedia").value;
  invoke("set_service_notif", { id: permService.id, mode: el("permNotif").value }).catch(() => {});
  invoke("set_service_media", { id: permService.id, mode: el("permMedia").value }).catch(() => {});
  permService = null;
  saveServices();
  closePanels();
}

export function startGroup(name) {
  const members = S.services.filter((s) => sameGroupName(s.group, name) && !S.disabled.has(s.id));
  for (const service of members) invoke("start_service_hidden", { id: service.id, url: service.url }).catch(() => {});
  if (members.length) switchTo(members[0]);
}
