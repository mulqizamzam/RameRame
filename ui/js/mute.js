import { computeMute } from "./core.js";
import { el, invoke, S, saveMute } from "./store.js";
import { renderServices } from "./services.js";

export function applyMute() {
  const previous = S.muteOn;
  const state = computeMute(S.muteCfg, new Date());
  S.muteOn = state.on;
  if (previous !== S.muteOn) {
    invoke("set_global_mute", { muted: S.muteOn }).catch(() => {});
  }
  const button = el("muteBtn");
  button.title = S.muteOn ? "Mode Senyap aktif — klik untuk menghentikan" : "Nyalakan Mode Senyap";
  button.classList.toggle("on", S.muteOn);
  renderServices();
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
