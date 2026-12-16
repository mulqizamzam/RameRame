import { computeMute } from "./core.js";
import { el, invoke, S, saveMute } from "./store.js";
import { renderServices } from "./services.js";

export function applyMute() {
  const previous = S.muteOn;
  const state = computeMute(S.muteCfg, new Date());
  if (!state.manualOn && S.muteCfg.manualOn) {
    // Drop expired manual state so later toggles do not treat an old mute
    // as still active.
    S.muteCfg.manualOn = false;
    S.muteCfg.manualUntil = 0;
    saveMute();
  }
  S.muteOn = state.on;
  const button = el("muteBtn");
  button.title = S.muteOn ? "Mode Senyap aktif — klik untuk menghentikan" : "Nyalakan Mode Senyap";
  button.classList.toggle("on", S.muteOn);
  button.setAttribute("aria-pressed", S.muteOn ? "true" : "false");
  if (previous !== S.muteOn) {
    invoke("set_global_mute", { muted: S.muteOn }).catch(() => {});
    // Only badge visibility changes with mute state; rebuilding the rail on
    // every 30 s tick would drop keyboard focus from the active service.
    renderServices();
  }
  return state;
}

export function setManual(minutes) {
  if (!minutes) {
    S.muteCfg.manualUntil = 0;
    S.muteCfg.manualOn = false;
  } else {
    S.muteCfg.manualUntil = Date.now() + minutes * 60000;
    S.muteCfg.manualOn = true;
  }
  saveMute();
  applyMute();
}

export function toggleSchedule() {
  S.muteCfg.schedOn = !S.muteCfg.schedOn;
  saveMute();
  applyMute();
}

/** Called from a 30 s tick and whenever settings change. */
export function startMuteTicker() {
  setInterval(applyMute, 30_000);
}
