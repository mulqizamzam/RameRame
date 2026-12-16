import { DIVIDER_W, SIDEBAR_W, splitRatioForKey } from "./core.js";
import { el, invoke, listen, S, saveSplitPrefs } from "./store.js";
import { closePanels, openPanel } from "./panels.js";
import { switchTo, renderServices } from "./services.js";
import { tile, toast } from "./ui.js";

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
  divider.setAttribute("aria-label", "Ubah lebar panel kiri");
  divider.setAttribute("aria-valuemin", "5");
  divider.setAttribute("aria-valuemax", "95");
  divider.setAttribute("aria-valuenow", String(Math.round(S.splitRatio * 100)));
  divider.setAttribute("aria-valuetext", "Panel kiri " + Math.round(S.splitRatio * 100) + " persen");
  divider.style.left = (SIDEBAR_W + main) + "px";
  const bar = el("companionBar");
  // Keep the strip available even before a companion is chosen. Without
  // it, starting split from an empty companion slot leaves no way to
  // open the picker at all.
  bar.hidden = false;
  bar.style.left = (SIDEBAR_W + main + DIVIDER_W) + "px";
  bar.style.width = Math.max(0, available - main) + "px";
  const service = S.services.find((s) => s.id === S.companionId);
  el("companionName").textContent = service ? service.name : "Pilih panel kanan";
  el("companionIcon").textContent = service ? (service.name || "?").slice(0, 2) : "+";
}

export async function enterSplit() {
  S.splitGate = await invoke("split_gate").catch(() => false);
  if (!S.splitGate || !S.activeId) {
    if (S.splitOn) {
      S.splitOn = false;
      saveSplitPrefs();
      layoutChrome();
      renderSplitButton();
    }
    return;
  }
  S.splitOn = true;
  saveSplitPrefs();
  try {
    await invoke("split_enter", { ratio: S.splitRatio });
  } catch {
    S.splitOn = false;
    saveSplitPrefs();
    layoutChrome();
    renderSplitButton();
    toast("Gagal membuka split view.");
    return;
  }
  const companion = S.services.find((s) => s.id === S.companionId && s.id !== S.activeId && !S.disabled.has(s.id));
  if (companion) {
    try {
      await invoke("split_set_companion", { id: companion.id, url: companion.url });
    } catch {
      S.companionId = "";
      saveSplitPrefs();
      invoke("split_set_companion", { id: null, url: null }).catch(() => {});
      toast("Panel pendamping gagal dibuka; pilih layanan lain.");
    }
  }
  else if (S.companionId) {
    S.companionId = "";
    saveSplitPrefs();
    await invoke("split_set_companion", { id: null, url: null }).catch(() => {});
  }
  layoutChrome();
  renderSplitButton();
}

export async function exitSplit() {
  const wasOn = S.splitOn;
  S.splitOn = false;
  saveSplitPrefs();
  try {
    await invoke("split_exit");
  } catch {
    S.splitOn = wasOn;
    saveSplitPrefs();
    layoutChrome();
    renderSplitButton();
    toast("Gagal keluar dari split view.");
    return;
  }
  layoutChrome();
  renderSplitButton();
  closePanels();
}

export async function setCompanion(service) {
  const previous = S.companionId;
  S.companionId = service ? service.id : "";
  saveSplitPrefs();
  try {
    if (service) await invoke("split_set_companion", { id: service.id, url: service.url });
    else await invoke("split_set_companion", { id: null, url: null });
  } catch {
    S.companionId = previous;
    saveSplitPrefs();
    layoutChrome();
    toast("Gagal mengganti panel pendamping.");
    return;
  }
  layoutChrome();
  closePanels();
}

export function renderSplitButton() {
  const button = el("splitBtn");
  button.classList.toggle("on", S.splitOn);
  button.setAttribute("aria-pressed", S.splitOn ? "true" : "false");
  button.title = S.splitGate ? (S.splitOn ? "Keluar split view" : "Split view") : "Split view butuh layar lebih lebar";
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
  el("companionClose").addEventListener("click", () => exitSplit());
  el("splitPickCancel").addEventListener("click", async () => {
    await invoke("split_set_picking", { picking: false });
    closePanels();
  });
  el("splitDivider").addEventListener("pointerdown", () => invoke("split_drag_start").catch(() => {}));
  el("splitDivider").addEventListener("keydown", (event) => {
    const ratio = splitRatioForKey(event.key, S.splitRatio);
    if (ratio === null) return;
    event.preventDefault();
    S.splitRatio = ratio;
    invoke("split_set_ratio", { ratio: S.splitRatio }).catch(() => {});
    layoutChrome();
    saveSplitPrefs();
  });
  window.addEventListener("resize", layoutChrome);
}
