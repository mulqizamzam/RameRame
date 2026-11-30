import { DIVIDER_W, SIDEBAR_W } from "./core.js";
import { el, invoke, listen, S, saveSplitPrefs } from "./store.js";
import { closePanels, openPanel } from "./panels.js";
import { switchTo, renderServices } from "./services.js";
import { tile } from "./ui.js";

export function layoutChrome() {
  if (!S.splitOn || !S.splitGate) {
    el("splitDivider").hidden = true;
    el("companionBar").hidden = true;
    return;
  }
  const available = Math.max(0, window.innerWidth - SIDEBAR_W - DIVIDER_W);
  const minMain = Math.min(400, available / 2);
  const main = Math.min(available - minMain, Math.max(minMain, available * S.splitRatio));
  const divider = el("splitDivider");
  divider.hidden = false;
  divider.style.left = (SIDEBAR_W + main) + "px";
  const bar = el("companionBar");
  bar.hidden = !S.companionId;
  bar.style.left = (SIDEBAR_W + main + DIVIDER_W) + "px";
  bar.style.width = Math.max(0, available - main) + "px";
  const service = S.services.find((s) => s.id === S.companionId);
  el("companionName").textContent = service ? service.name : "";
  el("companionIcon").textContent = service ? (service.name || "?").slice(0, 2) : "";
}

export async function enterSplit() {
  S.splitGate = await invoke("split_gate").catch(() => false);
  if (!S.splitGate || !S.activeId) return;
  S.splitOn = true;
  saveSplitPrefs();
  await invoke("split_enter", { ratio: S.splitRatio });
  const companion = S.services.find((s) => s.id === S.companionId && s.id !== S.activeId && !S.disabled.has(s.id));
  if (companion) await invoke("split_set_companion", { id: companion.id, url: companion.url });
  layoutChrome();
  renderSplitButton();
}

export async function exitSplit() {
  S.splitOn = false;
  saveSplitPrefs();
  await invoke("split_exit");
  layoutChrome();
  renderSplitButton();
  closePanels();
}

export async function setCompanion(service) {
  S.companionId = service ? service.id : "";
  saveSplitPrefs();
  if (service) await invoke("split_set_companion", { id: service.id, url: service.url });
  else await invoke("split_set_companion", { id: null, url: null });
  layoutChrome();
  closePanels();
}

export function renderSplitButton() {
  el("splitBtn").classList.toggle("on", S.splitOn);
  el("splitBtn").title = S.splitGate ? (S.splitOn ? "Keluar split view" : "Split view") : "Split view butuh layar lebih lebar";
}

export function renderSplitPicker() {
  const grid = el("splitGrid");
  grid.innerHTML = "";
  for (const service of S.services) {
    if (service.id === S.activeId || S.disabled.has(service.id)) continue;
    grid.appendChild(tile(service, () => setCompanion(service)));
  }
}

export function wireSplit() {
  listen("split-gate", (event) => {
    S.splitGate = !!event.payload;
    if (!S.splitGate && S.splitOn) { S.splitOn = false; saveSplitPrefs(); }
    renderSplitButton();
    layoutChrome();
  });
  listen("split-ratio", (event) => {
    S.splitRatio = Number(event.payload) || S.splitRatio;
    layoutChrome();
  });
  listen("split-drag-end", (event) => {
    S.splitRatio = Number(event.payload) || S.splitRatio;
    saveSplitPrefs();
    layoutChrome();
  });
  el("splitBtn").addEventListener("click", () => S.splitOn ? exitSplit() : enterSplit());
  el("companionSwap").addEventListener("click", async () => {
    await invoke("split_set_picking", { picking: true });
    renderSplitPicker();
    openPanel("splitPicker");
  });
  el("companionClose").addEventListener("click", () => setCompanion(null));
  el("splitPickCancel").addEventListener("click", async () => {
    await invoke("split_set_picking", { picking: false });
    closePanels();
  });
  el("splitDivider").addEventListener("pointerdown", () => invoke("split_drag_start").catch(() => {}));
  el("splitDivider").addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowLeft" ? -0.02 : 0.02;
    S.splitRatio = Math.min(0.95, Math.max(0.05, S.splitRatio + step));
    invoke("split_set_ratio", { ratio: S.splitRatio }).catch(() => {});
    layoutChrome();
    saveSplitPrefs();
  });
  window.addEventListener("resize", layoutChrome);
}
