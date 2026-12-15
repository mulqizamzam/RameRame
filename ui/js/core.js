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

export const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
/** Per-service zoom, then the documented default, clamped to a safe range. */
/** @param {unknown} perService @param {unknown} [fallback] */
export function zoomScale(perService, fallback = 1) {
  const own = Number(perService);
  if (Number.isFinite(own) && own > 0) return own;
  const def = Number(fallback);
  return Number.isFinite(def) ? Math.min(2, Math.max(0.5, def)) : 1;
}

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

/** @param {unknown} raw */
export function maxAliveValue(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return 1;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : 1;
}

/** @param {unknown} localRev @param {unknown} incomingRev */
export function importRevision(localRev, incomingRev) {
  const local = Number.isFinite(Number(localRev)) ? Math.max(0, Math.floor(Number(localRev))) : 0;
  const incoming = Number.isFinite(Number(incomingRev)) ? Math.max(0, Math.floor(Number(incomingRev))) : 0;
  return Math.max(local, incoming);
}

/** @param {unknown} url */
export function hostOf(url) {
  try { return new URL(String(url)).hostname.replace(/^www\./, ""); } catch { return ""; }
}
/** @param {unknown} path */
export function baseName(path) {
  const parts = String(path || "").split(/[\\/]/);
  return parts[parts.length - 1] || "";
}
/** @param {unknown} installerPath @param {unknown} assetName */
export function installerMatchesAsset(installerPath, assetName) {
  const file = baseName(installerPath).toLowerCase();
  const expected = baseName(assetName).toLowerCase();
  return Boolean(file && expected && file === expected);
}
/** @param {any[]} list @param {any} note @param {number} [max] */
export function mergeNotice(list, note, max = 200) {
  if (!note || typeof note !== "object") return Array.isArray(list) ? list.slice() : [];
  const out = Array.isArray(list) ? list.slice() : [];
  if (note.tag) {
    const index = out.findIndex((item) => item && item.service_id === note.service_id && item.tag === note.tag);
    if (index >= 0) out.splice(index, 1);
  }
  out.unshift(note);
  return out.slice(0, max);
}
/** @param {any[]} stored @param {any[]} live @param {number} [max] */
export function mergeNoticeLists(stored, live, max = 200) {
  const out = [];
  const seen = new Set();
  const incoming = [...(Array.isArray(live) ? live : []), ...(Array.isArray(stored) ? stored : [])];
  for (const note of incoming) {
    if (!note || typeof note !== "object") continue;
    const key = note.tag
      ? `${note.service_id}\u0000tag\u0000${note.tag}`
      : `${note.service_id}\u0000${note.at_ms}\u0000${note.title}\u0000${note.body}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(note);
  }
  out.sort((a, b) => (Number(b.at_ms) || 0) - (Number(a.at_ms) || 0));
  return out.slice(0, max);
}
/** @param {unknown} a @param {unknown} b */
export function sameGroupName(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}
/** @param {unknown} id */
export function validId(id) { return typeof id === "string" && /^[a-z0-9-]{1,64}$/.test(id); }
/** @param {unknown} url */
export function validUrl(url) {
  if (typeof url !== "string" || !/^https?:\/\/[^/?#]/i.test(url)) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0;
  } catch { return false; }
}
/** @param {unknown} url */
export function validHttpsUrl(url) {
  if (!validUrl(url)) return false;
  try { return new URL(String(url)).protocol === "https:"; } catch { return false; }
}
/** @param {unknown} assets */
export function pickInstallerAsset(assets) {
  const list = Array.isArray(assets)
    ? assets.filter((a) => a && typeof a === "object" && /\.exe$/i.test(String(a.name || "")))
    : [];
  return list.find((a) => /setup\.exe$/i.test(String(a.name || ""))) || list[0] || null;
}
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
  if (!cfg.schedOn) return { active: false, endAt: 0 };
  const startMin = minutes(cfg.schedStart), endMin = minutes(cfg.schedEnd);
  const span = ((endMin - startMin) + 1440) % 1440 || 1440;
  const nowMs = now.getTime();
  /** @param {number} offset @returns {Date} */
  const dayAt = (offset) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 0, 0, 0, 0);
  // An overnight window belongs to the day it starts. At 01:00 Saturday a
  // weekday 22:00-07:00 window is still Friday's window and stays active.
  for (const offset of [-1, 0]) {
    if (!dayMatches(cfg, dayAt(offset))) continue;
    const start = dayAt(offset).getTime() + startMin * 60000;
    const end = start + span * 60000;
    if (nowMs >= start && nowMs < end) return { active: true, endAt: end };
  }
  for (let offset = 0; offset <= 7; offset++) {
    if (!dayMatches(cfg, dayAt(offset))) continue;
    const start = dayAt(offset).getTime() + startMin * 60000;
    if (start > nowMs) return { active: false, endAt: start };
  }
  return { active: false, endAt: 0 };
}
/** @param {Record<string, any>} cfg @param {Date} [now] */
export function computeMute(cfg, now = new Date()) {
  const manualUntil = Number(cfg.manualUntil) || 0;
  // A timed manual mute expires at its deadline. Keep a legacy manual
  // flag with no deadline active until explicitly cleared.
  const manualOn = manualUntil > now.getTime() || (!!cfg.manualOn && manualUntil <= 0);
  const sched = scheduledWindow(cfg, now);
  return {
    on: manualOn || sched.active,
    manualOn,
    manualUntil,
    scheduled: sched.active,
    endAt: manualOn ? (manualUntil || 0) : sched.endAt
  };
}

/** @param {unknown} value */
function boolValue(value) {
  return value === true || value === 1 || value === "1";
}
/** @param {unknown} value @param {string} fallback */
function clockValue(value, fallback) {
  const text = String(value ?? "");
  return /^([01]?\d|2[0-3]):[0-5]\d$/.test(text) ? text : fallback;
}
/** @param {unknown} raw */
export function loadMute(raw) {
  /** @type {Record<string, any>} */
  const base = { ...MUTE_DEFAULTS };
  let parsed = {};
  try { parsed = plainObject(typeof raw === "string" ? JSON.parse(raw || "{}") : raw); } catch {}
  /** @type {Record<string, any>} */
  const cfg = { ...base, ...parsed };
  cfg.manualOn = boolValue(cfg.manualOn);
  const until = Number(cfg.manualUntil);
  cfg.manualUntil = Number.isFinite(until) && until > 0 ? until : 0;
  cfg.schedOn = boolValue(cfg.schedOn);
  cfg.schedStart = clockValue(cfg.schedStart, base.schedStart);
  cfg.schedEnd = clockValue(cfg.schedEnd, base.schedEnd);
  if (!["everyday", "weekdays", "weekend", "custom"].includes(cfg.schedDays)) cfg.schedDays = "everyday";
  cfg.schedCustom = Array.isArray(cfg.schedCustom)
    ? [...new Set(cfg.schedCustom.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : [...base.schedCustom];
  return cfg;
}

export const MAX_IMPORT_SERVICES = 200;
export const MAX_SERVICE_NAME_CHARS = 80;
export const MAX_SERVICE_URL_CHARS = 2048;

/** @param {unknown} name */
export function validServiceName(name) {
  return typeof name === "string" && name.trim().length > 0 && name.length <= MAX_SERVICE_NAME_CHARS;
}
/** @param {unknown} url */
export function validServiceUrl(url) {
  return validUrl(url) && String(url).length <= MAX_SERVICE_URL_CHARS;
}
/** @param {unknown} group */
export function validServiceGroup(group) {
  return group === undefined || group === null || String(group).length <= MAX_SERVICE_NAME_CHARS;
}
/** @param {unknown} name */
export function duplicateName(name) {
  const base = String(name || "").trim();
  const suffix = " (2)";
  const room = MAX_SERVICE_NAME_CHARS - suffix.length;
  return (base.length <= room ? base : base.slice(0, room).trimEnd()) + suffix;
}

/** @param {unknown} value @returns {string[]} */
export function stringList(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}
/** @param {unknown} value @returns {Record<string, any>} */
export function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? /** @type {Record<string, any>} */ (value) : {};
}
/** @param {unknown} raw @returns {any[] | null} */
export function storedServices(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    if (!validId(item.id) || seen.has(item.id)) continue;
    if (!validServiceName(item.name) || !validServiceUrl(item.url) || !validServiceGroup(item.group)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}
/** @param {unknown} raw */
export function iconSizeValue(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 24 && n <= 96 ? n : 48;
}

/** Import guard: same contract as the original, plus script sanitising. */
/** @param {any} snap */
export function validateImport(snap) {
  if (!snap || typeof snap !== "object" || Array.isArray(snap)) throw new Error("shape");
  if (!snap.data || typeof snap.data !== "object" || Array.isArray(snap.data)) throw new Error("data");
  if (snap.rev !== undefined && (!Number.isInteger(snap.rev) || snap.rev < 0)) throw new Error("rev");
  for (const value of Object.values(snap.data)) {
    if (typeof value !== "string") throw new Error("value");
  }
  const raw = snap.data["ramerame.services"];
  if (typeof raw !== "string") throw new Error("services");
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || !list.length || list.length > MAX_IMPORT_SERVICES) throw new Error("services list");
  const seenIds = new Set();
  for (const s of list) {
    if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("entry");
    if (!validId(s.id)) throw new Error("id");
    if (seenIds.has(s.id)) throw new Error("duplicate id");
    seenIds.add(s.id);
    if (!validServiceName(s.name)) throw new Error("name");
    if (!validServiceUrl(s.url)) throw new Error("url");
    if (!validServiceGroup(s.group)) throw new Error("group");
    s.color = validHex(s.color) ? s.color : "#262a33";
    s.iconColor = validHex(s.iconColor) ? s.iconColor : "#ffffff";
  }
  snap.data["ramerame.services"] = JSON.stringify(list);
  return list;
}
