import { el, invoke, S } from "./store.js";

export const PANELS = ["pickerPanel", "ctxPanel", "editPanel", "confirmPanel", "settingsPanel",
  "dlPanel", "inboxPanel", "svcPanel", "updatePanel", "quickPanel", "permPanel", "splitPicker"];
export const ACTION_MENUS = [
  ["muteMenu", "muteBtn"], ["notifMenu", "notifBtn"],
  ["inboxMenu", "inboxMenuBtn"], ["dlMenu", "dlMenuBtn"],
];
let seq = 0;
const PREFERRED_FOCUS = { inboxPanel: "inboxFilter", dlPanel: "dlFilter", svcPanel: "svcFilter" };
const call = async (name, args) => { try { await invoke(name, args); } catch {} };
let lastFocus = null;
let confirmAction = null;

export function closeActionMenus(except = "") {
  for (const [menuId, buttonId] of ACTION_MENUS) {
    if (menuId === except) continue;
    const menu = el(menuId);
    if (menu) menu.hidden = true;
    const button = el(buttonId);
    if (button) button.setAttribute("aria-expanded", "false");
  }
}

export async function openPanel(id) {
  if (S.appLocked) return;
  const panel = el(id);
  if (!panel) return;
  closeActionMenus();
  const dropPicking = id !== "splitPicker" && !el("splitPicker").hidden;
  if (!panel.hasAttribute("role")) panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  const seen = ++seq;
  const open = PANELS.some((name) => {
    const node = el(name);
    return node && !node.hidden;
  });
  if (!open) lastFocus = document.activeElement;
  for (const name of PANELS) {
    const other = el(name);
    if (other && other !== panel) { other.hidden = true; }
  }
  if (dropPicking) await call("split_set_picking", { picking: false });
  if (seen !== seq) return;
  el("scrim").hidden = !panel.classList.contains("picker");
  const drawer = id === "inboxPanel" || id === "dlPanel" || id === "svcPanel";
  if (drawer && !S.drawerOpen) {
    S.drawerOpen = true;
    await call("set_drawer_open", { open: true });
  } else if (!drawer && S.drawerOpen) {
    S.drawerOpen = false;
    await call("set_drawer_open", { open: false });
  } else if (!drawer) {
    await call("set_services_visible", { visible: false });
  }
  if (seen !== seq) return;
  panel.hidden = false;
  const preferred = PREFERRED_FOCUS[id] ? el(PREFERRED_FOCUS[id]) : null;
  const first = preferred || panel.querySelector("input:not([type=hidden]), button:not([disabled])");
  if (first) first.focus();
}

export async function closePanels() {
  seq += 1;
  const seen = seq;
  await new Promise((r) => setTimeout(r, 0));
  if (seen !== seq) return;
  const focusTarget = lastFocus;
  lastFocus = null;
  closeActionMenus();
  const dropPicking = !el("splitPicker").hidden;
  for (const name of PANELS) {
    const panel = el(name);
    if (panel) panel.hidden = true;
  }
  if (dropPicking) await call("split_set_picking", { picking: false });
  el("scrim").hidden = true;
  if (S.linkOpen) {
    S.linkOpen = false;
    // Wait for Rust to clear link_open_flag before services become visible;
    // otherwise set_services_visible can observe the old flag and hide them.
    await call("close_link_popup");
  }
  if (S.drawerOpen) {
    S.drawerOpen = false;
    await call("set_drawer_open", { open: false });
  }
  if (!S.appLocked) await call("set_services_visible", { visible: true });
  if (focusTarget && document.contains(focusTarget)) focusTarget.focus();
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
    // A click inside a panel may be the trigger that opened a replacement
    // panel (edit/confirm from the service manager); that new panel must stay
    // open even though the original panel was hidden during the same click.
    if (path.some((node) => node && node.classList
      && (node.classList.contains("picker") || node.classList.contains("drawer")))) return;
    for (const name of PANELS) {
      const panel = el(name);
      if (!panel || panel.hidden || path.includes(panel)) continue;
      if (path.some((node) => node && node.id === "sidebar")) return;
      closePanels();
      return;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (PANELS.some((name) => !el(name).hidden)) closePanels();
      return;
    }
    if (event.key !== "Tab") return;
    const panel = PANELS.map(el).find((node) => node && !node.hidden);
    if (!panel) return;
    const items = [...panel.querySelectorAll('button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
      .filter((node) => node.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  for (const button of document.querySelectorAll(".closeBtn")) {
    button.addEventListener("click", closePanels);
  }
}
