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
  "ramerame.notifSeenAt", "ramerame.mute", "ramerame.lockAuto", "ramerame.theme"
];
/** @type {Readonly<Record<string, string>>} */
export const SETTING_LABELS = Object.freeze({
  "ramerame.pinned": "Pin layanan",
  "ramerame.disabled": "Status nonaktif",
  "ramerame.groups": "Kelompok layanan",
  "ramerame.showNames": "Tampilkan nama",
  "ramerame.lastActive": "Layanan terakhir aktif",
  "ramerame.onboarded": "Status pengenalan",
  "ramerame.zoom": "Ukuran teks",
  "ramerame.zoomByService": "Ukuran teks per layanan",
  "ramerame.maxAlive": "Batas Hidup bareng",
  "ramerame.downloads": "Riwayat unduhan",
  "ramerame.dlSeenAt": "Penanda unduhan",
  "ramerame.lastUpdateCheck": "Pemeriksaan pembaruan",
  "ramerame.iconSize": "Ukuran ikon",
  "ramerame.ytAdblock": "Adblock YouTube",
  "ramerame.ytAdblockInfo": "Info adblock",
  "ramerame.ytAdblockScript": "Skrip adblock",
  "ramerame.splitRatio": "Rasio split",
  "ramerame.splitCompanion": "Pendamping split",
  "ramerame.splitOn": "Split view",
  "ramerame.notifSeenAt": "Penanda notifikasi",
  "ramerame.mute": "Jadwal Tenang",
  "ramerame.lockAuto": "Kunci otomatis",
  "ramerame.theme": "Mode tema",
});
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
/** @param {unknown} raw */
export function themeModeValue(raw) {
  return raw === "dark" || raw === "light" ? raw : "auto";
}
/**
 * Build the accessible rail label for a service button.
 * @param {unknown} name @param {unknown} disabled @param {unknown} pinned @param {unknown} unread
 */
export function serviceAriaLabel(name, disabled = false, pinned = false, unread = 0) {
  const parts = [String(name || "Layanan")];
  if (disabled) parts.push("nonaktif");
  if (pinned) parts.push("dipin");
  const count = Number(unread) || 0;
  if (count > 0) parts.push(count + " belum dibaca");
  return parts.join(", ");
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

/**
 * Capped exponential backoff for retrying a failed configuration save.
 * @param {unknown} attempt zero-based failure count
 */
export function saveRetryDelay(attempt) {
  const value = Number.isFinite(Number(attempt)) ? Math.max(0, Math.floor(Number(attempt))) : 0;
  return Math.min(30000, 1000 * (2 ** Math.min(value, 5)));
}

/**
 * Keep the in-memory download history aligned with its persisted bound.
 * @param {any[]} list @param {unknown} [max]
 */
export function capDownloadHistory(list, max = 50) {
  const limit = Number.isFinite(Number(max)) && Number(max) > 0 ? Math.floor(Number(max)) : 50;
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && typeof item === "object" && !Array.isArray(item)).slice(0, limit);
}

/**
 * Resolve vertical list navigation keys into a bounded row index.
 * @param {string} key @param {number} current @param {number} length
 */
export function listNavigationIndex(key, current, length) {
  const count = Number.isFinite(Number(length)) ? Math.max(0, Math.floor(Number(length))) : 0;
  if (!count) return -1;
  const index = Number.isFinite(Number(current)) ? Math.floor(Number(current)) : -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowDown") return index < 0 ? 0 : Math.min(count - 1, index + 1);
  if (key === "ArrowUp") return index <= 0 ? 0 : index - 1;
  return index;
}

/**
 * Resolve keyboard changes for the split separator ratio.
 * @param {string} key @param {number} current
 * @returns {number|null} clamped ratio, or null when the key is not handled
 */
export function splitRatioForKey(key, current) {
  const raw = Number(current);
  const ratio = Number.isFinite(raw) ? Math.min(0.95, Math.max(0.05, raw)) : 0.5;
  if (key === "ArrowLeft" || key === "PageDown") {
    return Math.min(0.95, Math.max(0.05, ratio - (key === "PageDown" ? 0.1 : 0.02)));
  }
  if (key === "ArrowRight" || key === "PageUp") {
    return Math.min(0.95, Math.max(0.05, ratio + (key === "PageUp" ? 0.1 : 0.02)));
  }
  if (key === "Home") return 0.05;
  if (key === "End") return 0.95;
  return null;
}

/** @param {unknown} raw */
export function splitRatioValue(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0.5;
  return Math.min(0.95, Math.max(0.05, n));
}

/** @param {unknown} url */
export function hostOf(url) {
  try { return new URL(String(url)).hostname.replace(/^www\./, ""); } catch { return ""; }
}
/** Canonical enough to warn about duplicate service endpoints without network access. @param {unknown} value */
export function normalizedUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try { return new URL(raw).href; } catch { return raw.toLowerCase(); }
}
/** Return another service using the same normalized URL, if any. @param {any[]} services @param {unknown} url @param {unknown} [exceptId] */
export function duplicateUrlService(services, url, exceptId = "") {
  const target = normalizedUrl(url);
  if (!target) return null;
  const list = Array.isArray(services) ? services : [];
  return list.find((service) => service && service.id !== exceptId
    && normalizedUrl(service.url) === target) || null;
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
/** @param {any} note */
export function noticeKey(note) {
  if (!note || typeof note !== "object") return "";
  return note.tag
    ? `${note.service_id}\u0000tag\u0000${note.tag}`
    : `${note.service_id}\u0000${note.at_ms}\u0000${note.title}\u0000${note.body}`;
}
/** @param {any[]} stored @param {any[]} live @param {number} [max] */
export function mergeNoticeLists(stored, live, max = 200) {
  const out = [];
  const seen = new Set();
  const incoming = [...(Array.isArray(live) ? live : []), ...(Array.isArray(stored) ? stored : [])];
  for (const note of incoming) {
    if (!note || typeof note !== "object") continue;
    const key = noticeKey(note);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(note);
  }
  out.sort((a, b) => (Number(b.at_ms) || 0) - (Number(a.at_ms) || 0));
  return out.slice(0, max);
}
/** @param {any[]} list @param {unknown} query @param {(note: any) => string} [label] */
export function filterNotices(list, query, label = () => "") {
  const q = String(query || "").trim().toLowerCase();
  if (!Array.isArray(list)) return [];
  if (!q) return list.slice();
  return list.filter((note) => {
    if (!note || typeof note !== "object") return false;
    return [note.title, note.body, note.service_id, label(note)]
      .some((value) => String(value || "").toLowerCase().includes(q));
  });
}
/**
 * Relevance score for quick-switch and command-palette searches. Higher is
 * better; zero means no match. Exact names beat prefixes, then word starts,
 * substrings, keyword matches, and finally subsequence matches.
 * @param {unknown} query @param {unknown} label @param {unknown} [keywords]
 */
export function quickMatchScore(query, label, keywords = "") {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return 0;
  const name = String(label || "").toLowerCase();
  const extra = String(keywords || "").toLowerCase();
  if (name === q) return 1000;
  if (name.startsWith(q)) return 900;
  if (name.split(/\s+/).some((word) => word.startsWith(q))) return 800;
  if (name.includes(q)) return 700;
  if (extra.includes(q)) return 500;
  /** @param {string} needle @param {string} haystack */
  const subsequence = (needle, haystack) => {
    let at = 0;
    for (const char of haystack) {
      if (char === needle[at]) at += 1;
      if (at === needle.length) return true;
    }
    return false;
  };
  if (subsequence(q, name)) return 300;
  if (subsequence(q, extra)) return 200;
  return 0;
}

/** Copy text with a temporary textarea fallback for WebViews without Clipboard API. */
/** @param {string} text */
export async function copyTextWithFallback(text) {
  /** @type {string} */
  const value = String(text);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {}
  }
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = value;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch {}
  area.remove();
  return copied;
}

/** @param {number|string|null|undefined} value */
export function formatBytes(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return "?";
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(0) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}

/** @param {number} visible @param {number} total @param {boolean} filtered */
export function manageCountLabel(visible, total, filtered) {
  const shown = Math.max(0, Number(visible) || 0);
  const all = Math.max(0, Number(total) || 0);
  if (!all) return "Belum ada layanan";
  return filtered ? "Menampilkan " + shown + " dari " + all + " layanan" : all + " layanan";
}
/**
 * Return a copy of the service list with one entry moved by delta positions.
 * Missing ids and out-of-range moves leave the order unchanged.
 * @param {any[]} services @param {unknown} id @param {number} delta
 */
export function movedServiceOrder(services, id, delta) {
  const list = Array.isArray(services) ? services.slice() : [];
  const index = list.findIndex((service) => service && service.id === id);
  const target = index + Number(delta);
  if (index < 0 || !Number.isInteger(delta) || target < 0 || target >= list.length || target === index) {
    return list;
  }
  const [service] = list.splice(index, 1);
  list.splice(target, 0, service);
  return list;
}
/**
 * Compare the current managed settings and services with a validated import
 * snapshot so the confirmation dialog can describe the real changes.
 * @param {any[]} currentServices @param {Record<string, string>} currentData @param {any} snap
 */
export function summarizeImport(currentServices, currentData, snap) {
  /** @type {any[]} */
  const currentList = Array.isArray(currentServices) ? currentServices : [];
  /** @type {any[]} */
  let importedList = [];
  try {
    importedList = JSON.parse(snap.data["ramerame.services"]);
  } catch {}
  const currentById = new Map(currentList.filter((s) => s && s.id).map((s) => [s.id, s]));
  const importedById = new Map(importedList.filter((s) => s && s.id).map((s) => [s.id, s]));
  let added = 0;
  let removed = 0;
  let changed = 0;
  const addedNames = [];
  const removedNames = [];
  const changedNames = [];
  for (const [id, service] of importedById) {
    if (!currentById.has(id)) {
      added += 1;
      addedNames.push(String(service.name || id));
    } else if (JSON.stringify(currentById.get(id)) !== JSON.stringify(service)) {
      changed += 1;
      changedNames.push(String(service.name || id));
    }
  }
  for (const [id, service] of currentById) {
    if (!importedById.has(id)) {
      removed += 1;
      removedNames.push(String(service.name || id));
    }
  }
  const beforeData = currentData && typeof currentData === "object" ? currentData : {};
  let changedKeys = 0;
  const changedKeyLabels = [];
  for (const key of CFG_KEYS) {
    if (key === "ramerame.services") continue;
    const before = Object.prototype.hasOwnProperty.call(beforeData, key) ? beforeData[key] : null;
    const after = Object.prototype.hasOwnProperty.call(snap.data, key) ? snap.data[key] : null;
    if (before !== after) {
      changedKeys += 1;
      changedKeyLabels.push(SETTING_LABELS[key] || key);
    }
  }
  return {
    added, removed, changed, changedKeys, total: importedById.size,
    addedNames, removedNames, changedNames, changedKeyLabels,
  };
}

/** @param {unknown} names @param {number} [max] */
function previewNames(names, max = 4) {
  const items = Array.isArray(names) ? names.filter(Boolean).map(String) : [];
  if (!items.length) return "";
  if (items.length <= max) return items.join(", ");
  return items.slice(0, max).join(", ") + ", dan " + (items.length - max) + " lainnya";
}

/** Human-readable import/restore preview using counts and affected names. @param {any} summary */
export function describeImportSummary(summary) {
  const data = summary && typeof summary === "object" ? summary : {};
  const added = Number(data.added) || 0;
  const removed = Number(data.removed) || 0;
  const changed = Number(data.changed) || 0;
  const changedKeys = Number(data.changedKeys) || 0;
  if (!added && !removed && !changed && !changedKeys) {
    return " Tidak ada perbedaan dengan konfigurasi saat ini.";
  }
  const parts = [];
  if (added || removed || changed) {
    const detail = [];
    if (added) detail.push("baru: " + previewNames(data.addedNames));
    if (removed) detail.push("hilang: " + previewNames(data.removedNames));
    if (changed) detail.push("diubah: " + previewNames(data.changedNames));
    parts.push("Layanan: +" + added + ", -" + removed + ", ~" + changed
      + (detail.filter((entry) => !entry.endsWith(": ")).length ? " (" + detail.filter((entry) => !entry.endsWith(": ")).join("; ") + ")" : ""));
  }
  if (changedKeys) {
    const labels = previewNames(data.changedKeyLabels);
    parts.push("Pengaturan berubah: " + changedKeys + (labels ? " (" + labels + ")" : ""));
  }
  return " " + parts.join("; ") + ".";
}
/**
 * Filter download rows by a free-text query and status bucket. Running,
 * paused, and interrupted rows share the "active" bucket.
 * @param {any[]} rows @param {unknown} query @param {unknown} status
 * @param {(row: any) => string} [label]
 */
export function filterDownloads(rows, query, status = "all", label = () => "") {
  const q = String(query || "").trim().toLowerCase();
  const statusKey = String(status || "all");
  const wanted = ["all", "active", "completed", "problem"].includes(statusKey) ? statusKey : "all";
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => {
    if (!row || typeof row !== "object") return false;
    const value = String(row.status || "completed");
    const bucket = value === "downloading" || value === "paused" || value === "interrupted"
      ? "active"
      : value === "completed" ? "completed" : "problem";
    if (wanted !== "all" && bucket !== wanted) return false;
    if (!q) return true;
    return [row.name, row.path, row.source, label(row)]
      .some((item) => String(item || "").toLowerCase().includes(q));
  });
}
/**
 * Filter the Settings service manager by text and membership status.
 * @param {any[]} services @param {unknown} query @param {unknown} status
 * @param {Set<string>} [pinned] @param {Set<string>} [disabled] @param {unknown} [group]
 */
export function filterManagedServices(services, query = "", status = "all",
  pinned = new Set(), disabled = new Set(), group = "all") {
  const q = String(query || "").trim().toLowerCase();
  const statusKey = String(status || "all");
  const wanted = ["all", "active", "disabled", "pinned", "duplicate"].includes(statusKey) ? statusKey : "all";
  const groupKey = String(group || "all").trim().toLowerCase();
  const wantedGroup = groupKey === "all" ? "" : groupKey;
  if (!Array.isArray(services)) return [];
  return services.filter((service) => {
    if (!service || typeof service !== "object") return false;
    const isPinned = pinned instanceof Set && pinned.has(service.id);
    const isDisabled = disabled instanceof Set && disabled.has(service.id);
    if (wanted === "active" && isDisabled) return false;
    if (wanted === "disabled" && !isDisabled) return false;
    if (wanted === "pinned" && !isPinned) return false;
    if (wanted === "duplicate" && !duplicateUrlService(services, service.url, service.id)) return false;
    if (wantedGroup && String(service.group || "").trim().toLowerCase() !== wantedGroup) return false;
    if (!q) return true;
    return [service.name, service.url, service.group]
      .some((value) => String(value || "").toLowerCase().includes(q));
  });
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

/**
 * Compare two version strings. Core numeric segments compare left-to-right;
 * when all numeric segments tie, an explicit prerelease suffix (anything
 * after "-" in the last segment, e.g. "1.2.3-beta.1") sorts before the
 * plain release, matching semver's rule that 1.2.3-beta < 1.2.3.
 * @param {unknown} a @param {unknown} b
 */
export function compareVersions(a, b) {
  /** @param {unknown} value */
  const parse = (value) => {
    const text = String(value || "").replace(/^v/, "");
    const prerelease = /-(.+)$/.exec(text);
    const numbers = prerelease ? text.slice(0, prerelease.index) : text;
    const segments = numbers.split(/[.+]/).map(Number).filter(Number.isFinite);
    return { segments, prerelease: prerelease ? prerelease[1] : "" };
  };
  const va = parse(a);
  const vb = parse(b);
  for (let i = 0; i < Math.max(va.segments.length, vb.segments.length); i++) {
    const x = va.segments[i] || 0;
    const y = vb.segments[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  if (va.prerelease === vb.prerelease) return 0;
  if (!va.prerelease) return 1;
  if (!vb.prerelease) return -1;
  // Both prerelease: compare lexicographically as a stable tie-breaker.
  return va.prerelease < vb.prerelease ? -1 : 1;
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

/**
 * The "Sampai besok pagi" manual mute must wake at the end of the user's
 * configured quiet window (default 07:00), not at a hardcoded 7 AM that
 * ignores the schedule. Returns the timestamp of the next quiet-window end.
 * @param {Record<string, any>} cfg @param {Date} [now]
 */
export function manualMuteUntil(cfg, now = new Date()) {
  const dayMs = 24 * 60 * 60 * 1000;
  const settings = loadMute(cfg && cfg.schedDays !== undefined ? cfg : { ...cfg });
  const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // loadMute guarantees a parseable clock; minutes() === 0 is a real "00:00",
  // so only fall back to 07:00 when the value is unusable.
  const endMin = /^([01]?\d|2[0-3]):[0-5]\d$/.test(settings.schedEnd)
    ? minutes(settings.schedEnd)
    : 420;
  const ends = [];
  for (let offset = 0; offset <= 2; offset++) {
    // Same local-clock day math as scheduledWindow (DST-safe on the
    // multi-argument constructor; ms arithmetic would drift across DST).
    const dayStart = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + offset, 0, 0, 0, 0);
    if (!dayMatches(settings, dayStart)) continue;
    ends.push(dayStart.getTime() + endMin * 60000);
  }
  const next = ends.find((end) => end > now.getTime());
  return next || now.getTime() + dayMs;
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
export function validateImport(snap, allowEmpty = false) {
  if (!snap || typeof snap !== "object" || Array.isArray(snap)) throw new Error("shape");
  if (!snap.data || typeof snap.data !== "object" || Array.isArray(snap.data)) throw new Error("data");
  if (snap.rev !== undefined && (!Number.isInteger(snap.rev) || snap.rev < 0)) throw new Error("rev");
  for (const value of Object.values(snap.data)) {
    if (typeof value !== "string") throw new Error("value");
  }
  const raw = snap.data["ramerame.services"];
  if (typeof raw !== "string") throw new Error("services");
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || (!allowEmpty && !list.length) || list.length > MAX_IMPORT_SERVICES) throw new Error("services list");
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

/**
 * Validate the local pre-import recovery snapshot. It is written by the app
 * from managed keys only, so unknown or reserved keys invalidate it.
 * @param {unknown} raw
 */
export function parseImportBackup(raw) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw || ""));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (!parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) return null;
  if (Object.keys(parsed.data).some((key) => !CFG_KEYS.includes(key))) return null;
  try {
    validateImport(parsed, true);
  } catch {
    return null;
  }
  const at = Number(parsed.at);
  let serviceCount = 0;
  try {
    serviceCount = JSON.parse(parsed.data["ramerame.services"]).length;
  } catch {}
  return {
    snap: parsed,
    at: Number.isFinite(at) && at > 0 ? at : 0,
    serviceCount,
  };
}
