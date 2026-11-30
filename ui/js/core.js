/* Pure helpers shared by UI modules and Node tests. No DOM, no IPC. */
export const SIDEBAR_W = 76;
export const DIVIDER_W = 6;

export const CFG_KEYS = [
  "ramerame.services", "ramerame.pinned", "ramerame.disabled", "ramerame.groups",
  "ramerame.showNames", "ramerame.lastActive", "ramerame.onboarded", "ramerame.zoom",
  "ramerame.zoomByService", "ramerame.maxAlive", "ramerame.downloads",
  "ramerame.dlSeenAt", "ramerame.lastUpdateCheck", "ramerame.iconSize",
  "ramerame.ytAdblock", "ramerame.ytAdblockInfo", "ramerame.ytAdblockScript",
  "ramerame.splitRatio", "ramerame.splitCompanion", "ramerame.splitOn",
  "ramerame.notifSeenAt", "ramerame.mute", "ramerame.lockAuto"
];
export const MUTE_DEFAULTS = Object.freeze({
  manualUntil: 0, manualOn: false, schedOn: false,
  schedStart: "22:00", schedEnd: "07:00", schedDays: "everyday", schedCustom: [1,2,3,4,5]
});

// PIN gate helpers. Kept here so the DOM lock screen and Node tests
// validate exactly the same input.
/** @param {unknown} value */
export function normalizePin(value) {
  return String(value ?? "").replace(/\D/g, "").slice(0, 6);
}
/** @param {unknown} value */
export function validPinText(value) {
  return /^\d{4,6}$/.test(String(value));
}

// Adblock integrity: one pin for UI updater, import guard and tests.
export const ADBLOCK_VERSION = "1.1.0";
export const ADBLOCK_SHA256 = "bff65e75538e74de1fcbcbc8c49517ab3e01e6282e8e33c09e18ffd00cad123f";
/** @param {unknown} digest */
export function adblockTrusted(digest) {
  return typeof digest === "string" && digest.toLowerCase() === ADBLOCK_SHA256;
}
/** Accept a remote report only when the pin holds; honour a manifest hash when present. */
/** @param {unknown} digest @param {unknown} manifestDigest */
export function adblockReportTrusted(digest, manifestDigest) {
  if (!adblockTrusted(digest)) return false;
  const expected = String(manifestDigest || "").toLowerCase();
  return !expected || digest === expected;
}

// Deleting a service entry must not destroy its WebView2 profile: the
// login session lives there. Only an explicit profile wipe uses close_service.
/** @param {boolean} preserveSession */
export function closeCommand(preserveSession) {
  return preserveSession ? "close_webview" : "close_service";
}

/** @param {unknown} raw */
export function lockIdleMinutes(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 60) : 15;
}

/** @param {unknown} mode */
export function notifModeOf(mode) {
  return mode === "default" || mode === "deny" ? mode : "allow";
}

/** @param {unknown} url */
export function hostOf(url) {
  try { return new URL(String(url)).hostname.replace(/^www\./, ""); } catch { return ""; }
}
/** @param {unknown} a @param {unknown} b */
export function sameGroupName(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}
/** @param {unknown} id */
export function validId(id) { return typeof id === "string" && /^[a-z0-9-]{1,64}$/.test(id); }
/** @param {unknown} url */
export function validUrl(url) { return typeof url === "string" && /^https?:\/\//i.test(url); }
/** @param {unknown} color */
export function validHex(color) { return /^#[0-9a-fA-F]{3,8}$/.test(String(color || "")); }
/** @param {unknown} color @param {string} fallback */
export function safeColor(color, fallback) { return validHex(color) ? color : fallback; }

/** @param {unknown} a @param {unknown} b */
export function compareVersions(a, b) {
  const pa = String(a || "").replace(/^v/, "").split(/[.+-]/).map(Number).filter(Number.isFinite);
  const pb = String(b || "").replace(/^v/, "").split(/[.+-]/).map(Number).filter(Number.isFinite);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** @param {unknown} clock */
function minutes(clock) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(clock || ""));
  return m ? (+m[1] * 60 + +m[2]) % 1440 : 0;
}
/** @param {Record<string, any>} cfg @param {Date} date */
function dayMatches(cfg, date) {
  const day = date.getDay();
  if (cfg.schedDays === "everyday") return true;
  if (cfg.schedDays === "weekdays") return day >= 1 && day <= 5;
  if (cfg.schedDays === "weekend") return day === 0 || day === 6;
  const custom = Array.isArray(cfg.schedCustom) ? cfg.schedCustom : [];
  return custom.includes(day);
}
/** @param {Record<string, any>} cfg @param {Date} now */
function scheduledWindow(cfg, now) {
  if (!cfg.schedOn || !dayMatches(cfg, now)) return { active: false, endAt: 0 };
  const startMin = minutes(cfg.schedStart), endMin = minutes(cfg.schedEnd);
  const span = ((endMin - startMin) + 1440) % 1440 || 1440;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const start = today + startMin * 60000;
  const end = start + span * 60000;
  const active = now.getTime() >= start && now.getTime() < end;
  const next = active ? end : (now.getTime() < start ? start : start + 86400000);
  return { active, endAt: active ? end : next };
}
/** @param {Record<string, any>} cfg @param {Date} [now] */
export function computeMute(cfg, now = new Date()) {
  const manualUntil = Number(cfg.manualUntil) || 0;
  const manualOn = !!cfg.manualOn || manualUntil > now.getTime();
  const sched = scheduledWindow(cfg, now);
  return {
    on: manualOn || sched.active,
    manualOn,
    manualUntil,
    scheduled: sched.active,
    endAt: manualOn ? (manualUntil || 0) : sched.endAt
  };
}

/** @param {unknown} raw */
export function loadMute(raw) {
  const cfg = { ...MUTE_DEFAULTS };
  try { Object.assign(cfg, typeof raw === "string" ? JSON.parse(raw || "{}") : (raw || {})); } catch {}
  cfg.schedCustom = Array.isArray(cfg.schedCustom) ? cfg.schedCustom.map(Number) : [1,2,3,4,5];
  if (!["everyday", "weekdays", "weekend", "custom"].includes(cfg.schedDays)) cfg.schedDays = "everyday";
  return cfg;
}

export const MAX_IMPORT_SERVICES = 200;
export const MAX_SERVICE_NAME_CHARS = 80;
export const MAX_SERVICE_URL_CHARS = 2048;

/** Import guard: same contract as the original, plus script sanitising. */
/** @param {any} snap */
export function validateImport(snap) {
  if (!snap || typeof snap !== "object" || Array.isArray(snap)) throw new Error("shape");
  if (!snap.data || typeof snap.data !== "object" || Array.isArray(snap.data)) throw new Error("data");
  if (snap.rev !== undefined && typeof snap.rev !== "number") throw new Error("rev");
  const raw = snap.data["ramerame.services"];
  if (typeof raw !== "string") throw new Error("services");
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || !list.length || list.length > MAX_IMPORT_SERVICES) throw new Error("services list");
  for (const s of list) {
    if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("entry");
    if (!validId(s.id)) throw new Error("id");
    if (typeof s.name !== "string" || !s.name.trim() || s.name.length > MAX_SERVICE_NAME_CHARS) throw new Error("name");
    if (!validUrl(s.url) || s.url.length > MAX_SERVICE_URL_CHARS) throw new Error("url");
    if (s.group !== undefined && String(s.group).length > MAX_SERVICE_NAME_CHARS) throw new Error("group");
    s.color = validHex(s.color) ? s.color : "#262a33";
    s.iconColor = validHex(s.iconColor) ? s.iconColor : "#ffffff";
  }
  snap.data["ramerame.services"] = JSON.stringify(list);
  return list;
}
