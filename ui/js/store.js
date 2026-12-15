import {
  CFG_KEYS, MUTE_DEFAULTS, iconSizeValue, loadMute, maxAliveValue, plainObject, storedServices, zoomScale,
  stringList, themeModeValue, validId, validUrl
} from "./core.js";

export const invoke = (name, args = {}) => window.__TAURI__.core.invoke(name, args);
export const listen = (name, fn) => window.__TAURI__.event.listen(name, fn);
export const el = (id) => document.getElementById(id);
export const read = (key, fallback = null) => {
  try { const v = localStorage.getItem(key); return v === null ? fallback : v; }
  catch { return fallback; }
};
export const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
export const readJson = (key, fallback) => {
  try { return JSON.parse(read(key, "null")) ?? fallback; } catch { return fallback; }
};

export const S = {
  services: [], pinned: new Set(), disabled: new Set(), groups: [],
  activeId: null, unread: new Map(),
  muteCfg: { ...MUTE_DEFAULTS }, muteOn: false,
  maxAlive: 1, iconSize: 48, showNames: false, themeMode: "auto",
  splitOn: false, splitGate: false, splitRatio: 0.5, companionId: null,
  drawerOpen: false, linkOpen: false, appLocked: false, lockConfigured: false, lockReady: false,
  lockHello: false, cfgRev: 0, applying: false, zoom: 1, zoomByService: {},
  downloads: [], inboxItems: [], dlSeenAt: 0, inboxSeenAt: 0,
  running: new Map(), adblockEnabled: true, adblockInfo: {},
  updateUrl: "", installerPath: "", latest: "", updateAsset: "", trayReady: false,
  errors: [],
  storage: { load: "unknown", savedAt: 0, saveError: "" },
};

export const CATALOG = [
  { id: "whatsapp", name: "WhatsApp", url: "https://web.whatsapp.com/", brand: "whatsapp", color: "#1faa55" },
  { id: "telegram", name: "Telegram", url: "https://web.telegram.org/k/", brand: "telegram", color: "#229ed9" },
  { id: "instagram", name: "Instagram", url: "https://www.instagram.com/", brand: "instagram", color: "#c13584" },
  { id: "messenger", name: "Messenger", url: "https://www.messenger.com/", brand: "messenger", color: "#0084ff" },
  { id: "discord", name: "Discord", url: "https://discord.com/channels/@me", brand: "discord", color: "#5865f2" },
  { id: "gmail", name: "Gmail", url: "https://mail.google.com/", brand: "gmail", color: "#d93025" },
  { id: "facebook", name: "Facebook", url: "https://www.facebook.com/", brand: "facebook", color: "#1877f2" },
  { id: "tiktok", name: "TikTok", url: "https://www.tiktok.com/", brand: "tiktok", color: "#161823" },
  { id: "youtube", name: "YouTube", url: "https://www.youtube.com/", brand: "youtube", color: "#ff0000" },
  { id: "x", name: "X (Twitter)", url: "https://x.com/", brand: "x", color: "#14171a" },
  { id: "slack", name: "Slack", url: "https://app.slack.com/client", brand: "slack", color: "#611f69" },
  { id: "teams", name: "Microsoft Teams", url: "https://teams.microsoft.com/", brand: "microsoftteams", color: "#4b53bc" },
  { id: "gcal", name: "Google Calendar", url: "https://calendar.google.com/", brand: "googlecalendar", color: "#4285f4" },
  { id: "spotify", name: "Spotify", url: "https://open.spotify.com/", brand: "spotify", color: "#1db954" },
  { id: "github", name: "GitHub", url: "https://github.com/", brand: "github", color: "#24292e" },
  { id: "linkedin", name: "LinkedIn", url: "https://www.linkedin.com/", brand: "linkedin", color: "#0a66c2" },
  { id: "reddit", name: "Reddit", url: "https://www.reddit.com/", brand: "reddit", color: "#ff4500" },
  { id: "pinterest", name: "Pinterest", url: "https://www.pinterest.com/", brand: "pinterest", color: "#e60023" },
  { id: "netflix", name: "Netflix", url: "https://www.netflix.com/", brand: "netflix", color: "#b20710" },
  { id: "tokopedia", name: "Tokopedia", url: "https://www.tokopedia.com/", glyph: "bag", color: "#42b549" },
  { id: "shopee", name: "Shopee", url: "https://shopee.co.id/", brand: "shopee", color: "#ee4d2d" },
  { id: "lazada", name: "Lazada", url: "https://www.lazada.co.id/", glyph: "bag", color: "#0f146d" },
  { id: "blibli", name: "Blibli", url: "https://www.blibli.com/", brand: "blibli", color: "#0072ff" },
  { id: "bukalapak", name: "Bukalapak", url: "https://www.bukalapak.com/", brand: "bukalapak", color: "#e31e52" },
  { id: "threads", name: "Threads", url: "https://www.threads.net/", brand: "threads", color: "#14171a" },
  { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/", glyph: "chat", color: "#10a37f" },
  { id: "gemini", name: "Google Gemini", url: "https://gemini.google.com/", brand: "googlegemini", color: "#8e75b2" },
  { id: "claude", name: "Claude", url: "https://claude.ai/", brand: "claude", color: "#d97757" },
  { id: "notion", name: "Notion", url: "https://www.notion.so/", brand: "notion", color: "#14161a" },
  { id: "zoom", name: "Zoom", url: "https://zoom.us/", brand: "zoom", color: "#2d8cff" },
  { id: "gdrive", name: "Google Drive", url: "https://drive.google.com/", brand: "googledrive", color: "#0066da" },
];

const DEFAULT_SERVICES = [{ id: "whatsapp", name: "WhatsApp", url: "https://web.whatsapp.com/", brand: "whatsapp", color: "#1faa55", iconColor: "#ffffff" }];
let saveTimer = null;

export function hydrate() {
  const stored = storedServices(readJson("ramerame.services", null));
  S.services = stored === null ? structuredClone(DEFAULT_SERVICES) : stored;
  const known = new Set(S.services.map((service) => service.id));
  S.pinned = new Set(stringList(readJson("ramerame.pinned", [])).filter((id) => known.has(id)));
  S.disabled = new Set(stringList(readJson("ramerame.disabled", [])).filter((id) => known.has(id)));
  S.groups = stringList(readJson("ramerame.groups", []));
  S.cfgRev = Number(read("ramerame.cfgRev", "0")) || 0;
  S.muteCfg = loadMute(read("ramerame.mute", "{}"));
  S.maxAlive = maxAliveValue(read("ramerame.maxAlive", "1"));
  S.iconSize = iconSizeValue(read("ramerame.iconSize", "48"));
  S.showNames = read("ramerame.showNames", "0") === "1";
  S.themeMode = themeModeValue(read("ramerame.theme", "auto"));
  S.splitRatio = Number(read("ramerame.splitRatio", "0.5")) || 0.5;
  S.splitOn = read("ramerame.splitOn", "0") === "1";
  S.companionId = read("ramerame.splitCompanion", "");
  S.zoomByService = plainObject(readJson("ramerame.zoomByService", {}));
  S.zoom = zoomScale(undefined, read("ramerame.zoom", "1"));
  const storedDownloads = readJson("ramerame.downloads", []);
  S.downloads = Array.isArray(storedDownloads)
    ? storedDownloads.filter((item) => item && typeof item === "object" && !Array.isArray(item))
    : [];
  S.dlSeenAt = Number(read("ramerame.dlSeenAt", "")) || Date.now();
  S.inboxSeenAt = Number(read("ramerame.notifSeenAt", "0")) || 0;
  S.adblockEnabled = read("ramerame.ytAdblock", "1") !== "0";
  S.adblockInfo = plainObject(readJson("ramerame.ytAdblockInfo", {}));
}

export function markOnboarded() { write("ramerame.onboarded", "1"); }

export function reportError(scope, error) {
  const message = String((error && error.message) || error || "tidak diketahui");
  const entry = { scope, message, at: Date.now() };
  S.lastError = entry;
  S.errors.unshift(entry);
  S.errors = S.errors.slice(0, 20);
  window.dispatchEvent(new CustomEvent("ramerame-error", { detail: S.lastError }));
  return message;
}

export async function invokeSafe(scope, name, args = {}) {
  try {
    await invoke(name, args);
    return null;
  } catch (error) {
    return reportError(scope, error);
  }
}

export function scheduleSave() {
  if (S.applying) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    S.cfgRev += 1;
    write("ramerame.cfgRev", String(S.cfgRev));
    const data = {};
    for (const key of CFG_KEYS) {
      const value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    }
    invoke("save_config", { data: JSON.stringify({ rev: S.cfgRev, data }) })
      .then(() => {
        S.storage.savedAt = Date.now();
        S.storage.saveError = "";
      })
      .catch((error) => {
        const message = reportError("menyimpan pengaturan", error);
        S.storage.saveError = message;
      });
  }, 250);
}

export async function applyDiskConfig() {
  let timedOut = false;
  let text;
  try {
    text = await Promise.race([
      invoke("load_config"),
      new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(null); }, 800)),
    ]);
  } catch {
    S.storage.load = "error";
    S.applying = false;
    return;
  }
  // A slow read is not the same as an empty config. Writing local defaults
  // here would replace a newer on-disk snapshot with a lower revision.
  if (timedOut) { S.storage.load = "timeout"; return; }
  if (!text) { S.storage.load = "empty"; scheduleSave(); return; }
  try {
    const snap = JSON.parse(text);
    if (!snap || !snap.data) { S.storage.load = "error"; return; }
    if (!(snap.rev > S.cfgRev)) { S.storage.load = "loaded"; return; }
    S.applying = true;
    for (const key of CFG_KEYS) {
      if (key in snap.data) write(key, snap.data[key]);
      else localStorage.removeItem(key);
    }
    S.cfgRev = snap.rev;
    write("ramerame.cfgRev", String(snap.rev));
    S.applying = false;
    S.storage.load = "loaded";
    hydrate();
  } catch {
    S.storage.load = "error";
    S.applying = false;
  }
}

export function saveServices() { write("ramerame.services", JSON.stringify(S.services)); scheduleSave(); }
export function savePinned() { write("ramerame.pinned", JSON.stringify([...S.pinned])); scheduleSave(); }
export function saveDisabled() { write("ramerame.disabled", JSON.stringify([...S.disabled])); scheduleSave(); }
export function saveGroups() { write("ramerame.groups", JSON.stringify(S.groups)); scheduleSave(); }
export function saveDownloads() { write("ramerame.downloads", JSON.stringify(S.downloads.slice(0, 50))); scheduleSave(); }
export function saveMute() { write("ramerame.mute", JSON.stringify(S.muteCfg)); scheduleSave(); }
export const saveSplitPrefs = () => saveSplit();

export function saveSplit() {
  write("ramerame.splitRatio", String(S.splitRatio));
  write("ramerame.splitOn", S.splitOn ? "1" : "0");
  write("ramerame.splitCompanion", S.companionId || "");
  scheduleSave();
}

export function pushPolicies() {
  for (const s of S.services) {
    const mode = (v) => (v === "default" || v === "deny") ? v : "allow";
    invoke("set_service_notif", { id: s.id, mode: mode(s.notif) }).catch(() => {});
    invoke("set_service_media", { id: s.id, mode: mode(s.media) }).catch(() => {});
  }
}
export function pushPinned() {
  for (const id of S.pinned) invoke("set_pinned", { id, pinned: true }).catch(() => {});
}
export function pushMaxAlive() { invoke("set_max_alive", { max: S.maxAlive }).catch(() => {}); }
export function pushZoom(id) { invoke("set_service_zoom", { id, scale: zoomScale(S.zoomByService[id], S.zoom) }).catch(() => {}); }

export function nextId(base) {
  const ids = new Set(S.services.map((s) => s.id));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(base + "-" + n)) n += 1;
  return base + "-" + n;
}
export function addService(catalog) {
  if (!validUrl(catalog.url)) return null;
  const service = {
    id: nextId(validId(catalog.id) ? catalog.id : "custom-" + Date.now().toString(36)),
    name: catalog.name || "Layanan", url: catalog.url,
    color: catalog.color || "#262a33", iconColor: catalog.iconColor || "#ffffff",
    brand: catalog.brand, group: catalog.group || ""
  };
  S.services.push(service);
  saveServices();
  return service;
}
