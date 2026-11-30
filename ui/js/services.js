import { closeCommand, hostOf, sameGroupName, validUrl } from "./core.js";
import { el, invoke, markOnboarded, nextId, read, S, saveDisabled, saveGroups, savePinned, saveServices, saveSplitPrefs, write } from "./store.js";
import { askConfirm, closePanels, openPanel } from "./panels.js";
import { iconVisual, tile, toast, uniqueGroups } from "./ui.js";

export function groupOf(service) { return String((service && service.group) || "").trim(); }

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
    button.appendChild(iconVisual(service, 28));
    if (S.pinned.has(service.id)) {
      const pin = document.createElement("i");
      pin.className = "pin";
      button.appendChild(pin);
    }
    const count = S.muteOn ? 0 : (S.unread.get(service.id) || 0);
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
  document.body.classList.toggle("showNames", S.showNames);
  el("activeName").textContent = S.services.find((s) => s.id === S.activeId)?.name || "Sodium";
}

export function updateBadge(id) {
  const button = el("services").querySelector('.svc[data-svc="' + CSS.escape(id) + '"]');
  if (!button) return;
  let badge = button.querySelector(".badge");
  const count = S.muteOn ? 0 : (S.unread.get(id) || 0);
  if (!count) { if (badge) badge.remove(); return; }
  if (!badge) { badge = document.createElement("span"); badge.className = "badge"; button.appendChild(badge); }
  badge.textContent = count > 99 ? "99+" : String(count);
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
  write("sodium.lastActive", service.id);
  S.unread.set(service.id, 0);
  renderServices();
  el("welcome").hidden = true;
  try {
    await invoke("set_service_zoom", { id: service.id, scale: S.zoomByService[service.id] || 1 });
    await invoke("switch_service", { id: service.id, url: service.url });
  } catch (error) {
    el("welcome").hidden = false;
    el("welcomeText").textContent = "Gagal membuka " + service.name + ": " + error;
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
}

function CATALOG_ITEMS() {
  return window.__SODIUM_CATALOG__ || [];
}

export function addFromCatalog(catalog) {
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
  if (!validUrl(url) || !name) { toast("Nama dan URL http/https diperlukan."); return null; }
  const service = addFromCatalog({ id: "custom-" + Date.now().toString(36), name, url, color: "#262a33" });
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
  if (S.disabled.has(service.id)) invoke("close_webview", { id: service.id }).catch(() => {});
  if (S.activeId === service.id && S.disabled.has(service.id)) {
    S.activeId = null;
    el("welcome").hidden = false;
  }
  renderServices();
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
  openPanel("editPanel");
}

export function saveEditor() {
  if (!editing || !validUrl(el("editUrl").value)) { toast("URL tidak valid."); return; }
  const urlChanged = editing.url !== el("editUrl").value;
  editing.name = el("editName").value.trim() || editing.name;
  editing.url = el("editUrl").value;
  editing.group = el("editGroup").value.trim();
  editing.color = el("editColor").value;
  editing.notif = el("editNotif").value === "allow" ? undefined : el("editNotif").value;
  editing.media = el("editMedia").value === "allow" ? undefined : el("editMedia").value;
  if (urlChanged) invoke("close_webview", { id: editing.id }).catch(() => {});
  invoke("set_service_notif", { id: editing.id, mode: el("editNotif").value }).catch(() => {});
  invoke("set_service_media", { id: editing.id, mode: el("editMedia").value }).catch(() => {});
  saveServices();
  saveGroups();
  editing = null;
  renderServices();
  closePanels();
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
    const copy = { ...service, id: nextId(service.id), name: service.name + " (2)" };
    S.services.push(copy);
    saveServices();
    renderServices();
  }
  if (action === "delete") {
    askConfirm("Hapus layanan", "Layanan " + service.name + " dihapus. Sesi login disimpan.", () => {
      invoke(closeCommand(true), { id: service.id }).catch(() => {});
      S.services = S.services.filter((s) => s.id !== service.id);
      S.pinned.delete(service.id);
      S.disabled.delete(service.id);
      if (S.companionId === service.id) S.companionId = "";
      saveServices();
      savePinned();
      if (S.activeId === service.id) { S.activeId = null; el("welcome").hidden = false; }
      renderServices();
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
