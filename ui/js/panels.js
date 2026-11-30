import { el, invoke, S } from "./store.js";

export const PANELS = ["pickerPanel", "ctxPanel", "editPanel", "confirmPanel", "settingsPanel",
  "dlPanel", "inboxPanel", "updatePanel", "quickPanel", "permPanel", "splitPicker"];
let seq = 0;
let lastFocus = null;
let confirmAction = null;

export async function openPanel(id) {
  if (S.appLocked) return;
  const panel = el(id);
  if (!panel) return;
  seq += 1;
  lastFocus = document.activeElement;
  for (const name of PANELS) {
    const other = el(name);
    if (other && other !== panel) { other.hidden = true; }
  }
  el("scrim").hidden = !panel.classList.contains("picker");
  const drawer = id === "inboxPanel" || id === "dlPanel";
  if (drawer && !S.drawerOpen) {
    S.drawerOpen = true;
    await invoke("set_drawer_open", { open: true }).catch(() => {});
  } else if (!drawer && S.drawerOpen) {
    S.drawerOpen = false;
    await invoke("set_drawer_open", { open: false }).catch(() => {});
  } else if (!drawer) {
    await invoke("set_services_visible", { visible: false }).catch(() => {});
  }
  panel.hidden = false;
  const first = panel.querySelector("input:not([type=hidden]), button:not([disabled])");
  if (first) first.focus();
}

export async function closePanels() {
  seq += 1;
  const seen = seq;
  await new Promise((r) => setTimeout(r, 0));
  if (seen !== seq) return;
  for (const name of PANELS) {
    const panel = el(name);
    if (panel) panel.hidden = true;
  }
  el("scrim").hidden = true;
  if (S.linkOpen) {
    S.linkOpen = false;
    invoke("close_link_popup").catch(() => {});
  }
  if (S.drawerOpen) {
    S.drawerOpen = false;
    await invoke("set_drawer_open", { open: false }).catch(() => {});
  }
  if (!S.appLocked) await invoke("set_services_visible", { visible: true }).catch(() => {});
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}

export function askConfirm(title, body, action) {
  el("confirmTitle").textContent = title;
  el("confirmBody").textContent = body;
  confirmAction = action;
  openPanel("confirmPanel");
}
export function confirmOk() {
  const action = confirmAction;
  confirmAction = null;
  closePanels();
  if (action) action();
}

export function wirePanelDismiss() {
  document.addEventListener("click", (event) => {
    const path = event.composedPath ? event.composedPath() : [event.target];
    for (const name of PANELS) {
      const panel = el(name);
      if (!panel || panel.hidden || path.includes(panel)) continue;
      if (path.some((node) => node && node.id === "sidebar")) return;
      closePanels();
      return;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (PANELS.some((name) => !el(name).hidden)) closePanels();
  });
  for (const button of document.querySelectorAll(".closeBtn")) {
    button.addEventListener("click", closePanels);
  }
}
