import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  ADBLOCK_SHA256, ADBLOCK_VERSION, adblockReportTrusted, adblockTrusted, closeCommand, computeMute, filterDownloads, filterNotices,
  CFG_KEYS, SETTING_LABELS, baseName, capDownloadHistory, compareVersions, copyTextWithFallback, describeImportSummary, duplicateName, duplicateUrlService, formatBytes, hostOf, iconSizeValue, importRevision, installerMatchesAsset, listNavigationIndex, loadMute, manageCountLabel,
  lockIdleMinutes, maxAliveValue,
  manualMuteUntil, mergeNotice, mergeNoticeLists, movedServiceOrder, normalizePin, noticeKey, notifModeOf, pickInstallerAsset, plainObject,
  filterManagedServices, parseImportBackup, quickMatchScore, safeColor, sameGroupName, saveRetryDelay, serviceAriaLabel, splitRatioForKey, splitRatioValue, summarizeImport, themeModeValue, validHttpsUrl, validPinText, validServiceGroup, validServiceName, validServiceUrl, zoomScale,
  validUrl, validateImport, stringList, storedServices
} from "../ui/js/core.js";
import { CATALOG } from "../ui/js/store.js";
import { commands as quickCommands } from "../ui/js/quick.js";
import { ICON_PATHS } from "../ui/icons.js";
import { buildHealthReport, formatHealthReport, formatStorageStatus, shouldAutoRefreshHealth } from "../ui/js/health.js";

assert.equal(hostOf("https://www.youtube.com/watch"), "youtube.com");
assert.equal(hostOf("not a url"), "");
assert.equal(baseName("C:\\Users\\A\\Downloads\\setup.exe"), "setup.exe", "Windows paths need backslash handling");
assert.equal(baseName("/home/a/file.tar.gz"), "file.tar.gz");
assert.equal(baseName("C:\\dir\\"), "");
assert.equal(baseName(""), "");
assert.deepEqual(mergeNotice([], { service_id: "wa", tag: "t", title: "a", at_ms: 1 }).map((n) => n.title), ["a"]);
const replaced = mergeNotice([{ service_id: "wa", tag: "t", title: "a", at_ms: 1 }],
  { service_id: "wa", tag: "t", title: "b", at_ms: 2 });
assert.equal(replaced.length, 1, "same service+tag must replace the card");
assert.equal(replaced[0].title, "b");
const distinct = mergeNotice(replaced, { service_id: "tg", tag: "t", title: "c", at_ms: 3 });
assert.equal(distinct.length, 2, "same tag on another service stays distinct");
assert.equal(distinct[0].service_id, "tg");
assert.equal(mergeNotice(distinct, { service_id: "wa", tag: "", title: "d", at_ms: 4 }).length, 3);
const capped = mergeNotice(
  Array.from({ length: 200 }, (_, i) => ({ service_id: "x", tag: "", title: String(i), at_ms: i })),
  { service_id: "x", tag: "", title: "new", at_ms: 999 });
assert.equal(capped.length, 200, "inbox must stay capped at 200");
assert.equal(capped[0].title, "new");
assert.equal(mergeNotice(null, null).length, 0);
const mergedList = mergeNoticeLists(
  [{ service_id: "wa", tag: "t", title: "old", at_ms: 10 },
    { service_id: "wa", tag: "", title: "same", body: "b", at_ms: 5 }],
  [{ service_id: "wa", tag: "t", title: "new", at_ms: 20 },
    { service_id: "wa", tag: "", title: "same", body: "b", at_ms: 5 }]);
assert.equal(mergedList.length, 2, "initial list and live events must merge without duplicates");
assert.equal(mergedList[0].title, "new", "live tag update wins over stored copy");
assert.equal(mergedList[1].at_ms, 5);
assert.equal(mergeNoticeLists(null, null).length, 0);
const manyNotices = mergeNoticeLists(
  Array.from({ length: 250 }, (_, i) => ({ service_id: "x", tag: "", title: String(i), body: "", at_ms: i })),
  [], 200);
assert.equal(manyNotices.length, 200);
assert.equal(manyNotices[0].at_ms, 249, "newest notifications stay first");
const noticeRows = [
  { service_id: "wa-1", title: "Pesan baru", body: "Dari Budi", at_ms: 2 },
  { service_id: "tg-1", title: "Promo", body: "Diskon", at_ms: 1 },
];
assert.equal(filterNotices(noticeRows, "").length, 2, "empty search keeps every notification");
assert.equal(filterNotices(noticeRows, "budi")[0].service_id, "wa-1", "search must be case-insensitive across body");
assert.equal(filterNotices(noticeRows, "Telegram", (n) => n.service_id === "tg-1" ? "Telegram" : "WhatsApp")[0].service_id,
  "tg-1", "search must also match the resolved service name");
assert.equal(filterNotices(noticeRows, "missing").length, 0);
assert.equal(filterNotices(null, "x").length, 0);
assert.ok(quickMatchScore("wa", "WhatsApp", "https://web.whatsapp.com/")
  > quickMatchScore("wa", "Telegram", "https://web.telegram.org/"),
  "a name prefix must outrank a weak match elsewhere");
assert.ok(quickMatchScore("google", "Google Drive") > quickMatchScore("google", "Drive by Google"),
  "a name prefix must outrank a substring in the name");
assert.ok(quickMatchScore("calendar", "Google Calendar") > quickMatchScore("calendar", "Recalendar"),
  "a word prefix must outrank a plain substring");
assert.ok(quickMatchScore("web", "WhatsApp", "https://web.whatsapp.com/")
  > quickMatchScore("web", "Wunderlist", "https://example.test/"),
  "a keyword substring must outrank a subsequence");
assert.equal(quickMatchScore("zz", "WhatsApp", "https://web.whatsapp.com/"), 0);
const originalClipboard = Object.getOwnPropertyDescriptor(globalThis, "navigator");
if (originalClipboard) Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { clipboard: { writeText: async () => { throw new Error("denied"); } } },
});
assert.equal(await copyTextWithFallback("fallback-value"), false, "headless copy fallback reports failure without a document");
if (originalClipboard) Object.defineProperty(globalThis, "navigator", originalClipboard);
const order = [{ id: "a" }, { id: "b" }, { id: "c" }];
const movedUp = movedServiceOrder(order, "b", -1);
assert.deepEqual(movedUp.map((s) => s.id), ["b", "a", "c"], "moving up must swap with the previous service");
assert.deepEqual(movedServiceOrder(order, "b", 1).map((s) => s.id), ["a", "c", "b"]);
assert.deepEqual(movedServiceOrder(order, "a", -1).map((s) => s.id), ["a", "b", "c"],
  "moving the first service up must be a no-op");
assert.deepEqual(movedServiceOrder(order, "c", 2).map((s) => s.id), ["a", "b", "c"],
  "out-of-range moves must not wrap");
assert.deepEqual(movedServiceOrder(order, "missing", 1).map((s) => s.id), ["a", "b", "c"]);
assert.deepEqual(order.map((s) => s.id), ["a", "b", "c"], "reordering must not mutate the input list");
const currentServices = [
  { id: "wa", name: "WA", url: "https://wa.test/", color: "#262a33", iconColor: "#ffffff" },
  { id: "old", name: "Old", url: "https://old.test/" },
];
const importSnap = { rev: 4, data: {
  "ramerame.services": JSON.stringify([
    { id: "wa", name: "WA", url: "https://wa.test/", color: "#262a33", iconColor: "#ffffff" },
    { id: "tg", name: "Telegram", url: "https://tg.test/" },
  ]),
  "ramerame.maxAlive": "3",
} };
validateImport(importSnap);
const importSummary = summarizeImport(currentServices, { "ramerame.maxAlive": "1" }, importSnap);
assert.equal(importSummary.added, 1);
assert.equal(importSummary.removed, 1);
assert.equal(importSummary.changed, 0);
assert.equal(importSummary.changedKeys, 1);
assert.equal(importSummary.total, 2);
assert.deepEqual(importSummary.addedNames, ["Telegram"], "import preview must name added services");
assert.deepEqual(importSummary.removedNames, ["Old"], "import preview must name removed services");
assert.deepEqual(importSummary.changedKeyLabels, ["Batas Hidup bareng"],
  "import preview must name changed settings");
assert.match(describeImportSummary(importSummary), /Layanan: \+1, -1, ~0 \(baru: Telegram; hilang: Old\)/);
assert.match(describeImportSummary(importSummary), /Pengaturan berubah: 1 \(Batas Hidup bareng\)/);
for (const key of CFG_KEYS) {
  if (key !== "ramerame.services") assert.ok(SETTING_LABELS[key], "missing import label for " + key);
}
const changedSnap = { rev: 5, data: {
  "ramerame.services": JSON.stringify([
    { id: "wa", name: "WhatsApp", url: "https://wa.test/" },
  ]),
} };
validateImport(changedSnap);
const changedSummary = summarizeImport(currentServices, { "ramerame.maxAlive": "3" }, changedSnap);
assert.equal(changedSummary.changed, 1, "edited service must be reported");
assert.equal(changedSummary.removed, 1, "removed service must be reported");
assert.equal(changedSummary.changedKeys, 1, "missing setting key counts as a change");
assert.deepEqual(changedSummary.changedNames, ["WhatsApp"], "edited service must be named");
const downloadRows = [
  { name: "Laporan.pdf", path: "C:\\Unduhan\\Laporan.pdf", source: "wa", status: "downloading" },
  { name: "Arsip.zip", path: "C:\\Unduhan\\Arsip.zip", source: "tg", status: "completed" },
  { name: "Gagal.exe", path: "", source: "github", status: "failed" },
  { name: "Jeda.mp4", path: "D:\\Video\\Jeda.mp4", source: "youtube", status: "paused" },
];
const downloadLabel = (row) => ({ wa: "WhatsApp", tg: "Telegram", youtube: "YouTube" }[row.source] || row.source);
assert.equal(filterDownloads(downloadRows, "", "all").length, 4);
assert.equal(filterDownloads(downloadRows, "", "active").length, 2, "paused downloads belong to the active bucket");
assert.equal(filterDownloads(downloadRows, "", "completed")[0].name, "Arsip.zip");
assert.equal(filterDownloads(downloadRows, "", "problem")[0].name, "Gagal.exe");
assert.equal(filterDownloads(downloadRows, "laporan")[0].source, "wa", "search must match names case-insensitively");
assert.equal(filterDownloads(downloadRows, "youtube", "all", downloadLabel)[0].name, "Jeda.mp4",
  "search must match the resolved service label");
assert.equal(filterDownloads(downloadRows, "video", "all")[0].name, "Jeda.mp4", "search must match paths");
assert.equal(filterDownloads(downloadRows, "", "bogus").length, 4, "unknown status falls back to all");
assert.equal(filterDownloads(null, "x").length, 0);
assert.equal(themeModeValue("dark"), "dark");
assert.equal(themeModeValue("light"), "light");
assert.equal(themeModeValue("auto"), "auto");
assert.equal(themeModeValue("neon"), "auto", "unknown theme modes must fall back to system");
assert.equal(serviceAriaLabel("WhatsApp", false, true, 3), "WhatsApp, dipin, 3 belum dibaca");
assert.equal(serviceAriaLabel("Telegram", true, false, 0), "Telegram, nonaktif");
assert.equal(serviceAriaLabel("", false, false, 0), "Layanan");
const managed = [
  { id: "wa", name: "WhatsApp", url: "https://wa.test/", group: "Chat" },
  { id: "tg", name: "Telegram", url: "https://tg.test/", group: "Chat" },
  { id: "yt", name: "YouTube", url: "https://yt.test/", group: "Video" },
];
const pinned = new Set(["wa"]);
const disabled = new Set(["tg"]);
assert.equal(filterManagedServices(managed, "", "all", pinned, disabled).length, 3);
assert.deepEqual(filterManagedServices(managed, "", "active", pinned, disabled).map((s) => s.id), ["wa", "yt"]);
assert.deepEqual(filterManagedServices(managed, "", "disabled", pinned, disabled).map((s) => s.id), ["tg"]);
assert.deepEqual(filterManagedServices(managed, "", "pinned", pinned, disabled).map((s) => s.id), ["wa"]);
assert.equal(filterManagedServices(managed, "video", "all", pinned, disabled)[0].id, "yt",
  "manager search must match group names");
assert.equal(filterManagedServices(managed, "wa.test", "all", pinned, disabled)[0].id, "wa",
  "manager search must match URLs");
assert.equal(filterManagedServices(managed, "", "bogus", pinned, disabled).length, 3);
assert.deepEqual(filterManagedServices(managed, "", "all", pinned, disabled, "video").map((s) => s.id), ["yt"],
  "group filter narrows to the requested group");
assert.deepEqual(filterManagedServices(managed, "", "all", pinned, disabled, "VIDEO").map((s) => s.id), ["yt"],
  "group filter is case-insensitive");
assert.equal(filterManagedServices(managed, "", "all", pinned, disabled, "all").length, 3);
const duplicatedManaged = [
  { id: "a", name: "A", url: "https://example.test/", group: "" },
  { id: "b", name: "B", url: "https://EXAMPLE.test/", group: "" },
  { id: "c", name: "C", url: "https://other.test/", group: "" },
];
assert.deepEqual(filterManagedServices(duplicatedManaged, "", "duplicate").map((s) => s.id), ["a", "b"],
  "duplicate status filter must find both services sharing one normalized URL");
assert.deepEqual(filterManagedServices(duplicatedManaged, "", "all").map((s) => s.id), ["a", "b", "c"]);
assert.equal(filterManagedServices(null, "x").length, 0);
assert.equal(saveRetryDelay(0), 1000);
assert.equal(saveRetryDelay(1), 2000);
assert.equal(saveRetryDelay(20), 30000, "save retry backoff must stay capped");
assert.equal(saveRetryDelay(-3), 1000);
assert.equal(saveRetryDelay("nonsense"), 1000);
const manyDownloads = Array.from({ length: 70 }, (_, i) => ({ name: "f" + i, path: "/f" + i, status: "completed" }));
const cappedDownloads = capDownloadHistory(manyDownloads, 50);
assert.equal(cappedDownloads.length, 50);
assert.equal(cappedDownloads[0].name, "f0", "download history keeps the newest entries");
assert.equal(cappedDownloads[49].name, "f49");
assert.equal(capDownloadHistory(null).length, 0);
assert.deepEqual(capDownloadHistory([{ name: "ok" }, null, "bad", []], 50), [{ name: "ok" }]);
assert.equal(capDownloadHistory(manyDownloads, 0).length, 50, "invalid cap falls back to the default");
assert.equal(listNavigationIndex("Home", 3, 5), 0);
assert.equal(listNavigationIndex("End", 1, 5), 4);
assert.equal(listNavigationIndex("ArrowDown", 4, 5), 4);
assert.equal(listNavigationIndex("ArrowUp", 0, 5), 0);
assert.equal(listNavigationIndex("ArrowDown", -1, 5), 0);
assert.equal(listNavigationIndex("ArrowUp", 2, 0), -1);
assert.equal(listNavigationIndex("Enter", 2, 5), 2);
assert.equal(splitRatioForKey("ArrowRight", 0.5), 0.52);
assert.equal(splitRatioForKey("ArrowLeft", 0.05), 0.05);
assert.equal(splitRatioForKey("ArrowRight", 0.95), 0.95);
assert.equal(splitRatioForKey("PageUp", 0.5), 0.6);
assert.equal(splitRatioForKey("PageDown", 0.5), 0.4);
assert.equal(splitRatioForKey("Home", 0.5), 0.05);
assert.equal(splitRatioForKey("End", 0.5), 0.95);
assert.equal(splitRatioForKey("Enter", 0.5), null);
const duplicateSource = [{ id: "a", name: "A", url: "https://Example.test/path" }];
assert.equal(duplicateUrlService(duplicateSource, "https://example.test/path")?.id, "a",
  "duplicate URL detection must normalize host casing");
assert.equal(duplicateUrlService(duplicateSource, "https://example.test/path/"), null,
  "different paths are not duplicate endpoints");
assert.equal(duplicateUrlService(duplicateSource, "https://example.test/path", "a"), null,
  "the edited service must be excluded from duplicate detection");
assert.equal(duplicateUrlService(null, "https://example.test/"), null);
const healthServices = [
  { id: "wa", name: "WhatsApp" }, { id: "tg", name: "Telegram" }, { id: "yt", name: "YouTube" },
];
const healthSnapshot = {
  version: "0.16.1",
  config_rev: 0,
  alive_services: ["service-wa", "service-tg"],
  active_service: "service-wa",
  companion_service: "service-tg",
  pinned_count: 1,
  max_alive: 2,
  bridge_attached: 2,
  downloads_active: 1,
  notifications_count: 4,
  tray_ready: true,
  split_mode: true,
  split_gate: true,
  lock_configured: true,
  app_locked: false,
  storage: {
    app_data_dir: true, config: true, config_backup: true,
    notifications: true, notifications_backup: true,
    config_bytes: 100, config_backup_bytes: 90,
    notifications_bytes: 50, notifications_backup_bytes: 40, log_bytes: 200,
  },
};
const healthNow = 1_800_000_000_000;
const healthy = buildHealthReport({
  snapshot: healthSnapshot,
  services: healthServices,
  pinned: new Set(["wa"]),
  disabled: new Set(),
  activeId: "wa",
  companionId: "tg",
  errors: [],
  configRev: 0,
  storage: { load: "loaded", saveError: "" },
  now: healthNow,
});
assert.equal(healthy.overall, "ok", "matching shell and UI state must be healthy");
assert.deepEqual(healthy.counts, {
  total: 3, enabled: 3, disabled: 0, pinned: 1, alive: 2, staleLive: 0, disabledLive: 0,
  activeMissing: 0, overBudget: 0, errors: 0, recentErrors: 0,
  downloads: 1, notifications: 4, bridge: 2,
});
assert.ok(healthy.checks.some((check) => check.id === "runtime-sync" && check.level === "ok"));
assert.equal(healthy.checks.find((check) => check.id === "log-size")?.level, "ok",
  "a log below the rotation cap must be healthy");
assert.equal(healthy.checks.find((check) => check.id === "bridge")?.level, "ok",
  "attached pages are a healthy bridge state");
const recoveredNotices = buildHealthReport({
  snapshot: { ...healthSnapshot, storage: { ...healthSnapshot.storage, notifications: false, notifications_backup: true } },
  services: healthServices,
  pinned: new Set(),
  disabled: new Set(),
  errors: [],
  storage: { load: "loaded", saveError: "" },
  now: healthNow,
});
assert.equal(recoveredNotices.checks.find((check) => check.id === "notifications")?.level, "warn",
  "missing primary notifications with a valid backup must be surfaced");
assert.match(recoveredNotices.checks.find((check) => check.id === "notifications")?.detail || "",
  /dipulihkan otomatis/);
const healthText = formatHealthReport(healthy);
assert.match(healthText, /RameRame v0\.16\.1 — OK/);
assert.match(healthText, /Tidak ada/);
assert.match(healthText, /Penyimpanan: folder data ada; config ada; cadangan config ada; notifikasi ada; cadangan notifikasi ada; ukuran config 100 B; ukuran notifikasi 50 B; log 200 B/);
assert.doesNotMatch(healthText, /https?:\/\//, "health text must not expose service URLs");
assert.equal(formatBytes(0), "0 B");
assert.equal(formatBytes(1023), "1023 B");
assert.equal(formatBytes(2048), "2 KB");
assert.equal(formatBytes(1572864), "1.5 MB");
assert.equal(formatBytes(-1), "?");
assert.equal(formatBytes(undefined), "?");
assert.equal(splitRatioValue("abc"), 0.5);
assert.equal(splitRatioValue(0), 0.05);
assert.equal(splitRatioValue(5), 0.95);
assert.equal(splitRatioValue(0.42), 0.42);
assert.equal(splitRatioValue(undefined), 0.5);
assert.equal(manageCountLabel(0, 0, false), "Belum ada layanan");
assert.equal(manageCountLabel(3, 3, false), "3 layanan");
assert.equal(manageCountLabel(1, 3, true), "Menampilkan 1 dari 3 layanan");
assert.equal(manageCountLabel(-2, 4, true), "Menampilkan 0 dari 4 layanan");
const drift = buildHealthReport({
  snapshot: { ...healthSnapshot, alive_services: ["service-wa", "service-ghost"],
    active_service: "service-tg", companion_service: null, split_mode: false, tray_ready: false },
  services: [{ id: "wa", name: "WhatsApp" }, { id: "tg", name: "Telegram" }],
  pinned: new Set(),
  disabled: new Set(["wa"]),
  errors: [{ scope: "menyimpan", message: "disk penuh", at: healthNow - 1000 }],
  storage: { load: "timeout", saveError: "" },
  now: healthNow,
});
const checkLevel = (report, id) => report.checks.find((check) => check.id === id)?.level;
assert.equal(checkLevel(drift, "disabled-live"), "warn");
assert.equal(checkLevel(drift, "stale-live"), "warn");
assert.equal(checkLevel(drift, "active-missing"), "warn");
assert.equal(checkLevel(drift, "tray"), "warn");
assert.equal(checkLevel(drift, "config"), "warn");
assert.equal(checkLevel(drift, "errors"), "warn");
assert.equal(drift.counts.disabledLive, 1);
assert.equal(drift.counts.staleLive, 1);
assert.equal(drift.counts.activeMissing, 1);
assert.equal(drift.overall, "warn");
const over = buildHealthReport({
  snapshot: { ...healthSnapshot, alive_services: ["service-wa", "service-tg", "service-yt"],
    active_service: "service-wa", companion_service: null, split_mode: false, max_alive: 1 },
  services: healthServices, pinned: new Set(["wa"]), disabled: new Set(),
  storage: { load: "loaded" }, now: healthNow,
});
assert.equal(checkLevel(over, "budget"), "warn");
assert.equal(over.counts.overBudget, 1, "non-pinned non-active WebViews beyond max_alive count as over budget");
const offline = buildHealthReport({ snapshot: null, services: healthServices, errors: [], storage: {} });
assert.equal(offline.overall, "fail");
assert.equal(checkLevel(offline, "runtime"), "fail");
const localFailure = buildHealthReport({
  snapshot: healthSnapshot, services: healthServices, errors: [],
  storage: { load: "loaded", localError: "quota full" }, now: healthNow,
});
assert.equal(checkLevel(localFailure, "local-storage"), "fail");
assert.match(formatHealthReport(localFailure), /quota full/);
const revDrift = buildHealthReport({
  snapshot: { ...healthSnapshot, config_rev: 2 }, services: healthServices, errors: [],
  storage: { load: "loaded" }, configRev: 1, now: healthNow,
});
assert.equal(checkLevel(revDrift, "config-rev"), "warn");
assert.match(formatHealthReport(revDrift), /Revisi disk 2.*revisi UI 1/);
const revSynced = buildHealthReport({
  snapshot: { ...healthSnapshot, config_rev: 2 }, services: healthServices, errors: [],
  storage: { load: "loaded" }, configRev: 2, now: healthNow,
});
assert.equal(checkLevel(revSynced, "config-rev"), "ok");
assert.equal(shouldAutoRefreshHealth({ panelHidden: false, documentHidden: false, section: "diagnostik" }), true);
assert.equal(shouldAutoRefreshHealth({ panelHidden: true, documentHidden: false, section: "diagnostik" }), false);
assert.equal(shouldAutoRefreshHealth({ panelHidden: false, documentHidden: true, section: "diagnostik" }), false);
assert.equal(shouldAutoRefreshHealth({ panelHidden: false, documentHidden: false, section: "data" }), false);
const updateFailure = buildHealthReport({
  snapshot: healthSnapshot, services: healthServices, errors: [],
  storage: { load: "loaded" }, updateCheck: { at: 1, ok: false, message: "http 503" }, now: healthNow,
});
assert.equal(checkLevel(updateFailure, "update-check"), "warn");
assert.match(formatHealthReport(updateFailure), /Pemeriksaan pembaruan gagal: http 503/);
const adblockFailure = buildHealthReport({
  snapshot: healthSnapshot, services: healthServices, errors: [],
  storage: { load: "loaded" }, adblockInfo: { lastCheck: 1, lastError: "offline" }, now: healthNow,
});
assert.equal(checkLevel(adblockFailure, "adblock"), "warn");
assert.match(formatHealthReport(adblockFailure), /Pemeriksaan adblock gagal: offline/);
const adblockHealthy = buildHealthReport({
  snapshot: healthSnapshot, services: healthServices, errors: [],
  storage: { load: "loaded" }, adblockInfo: { lastCheck: 1, lastError: "", version: "2026.1" }, now: healthNow,
});
assert.equal(checkLevel(adblockHealthy, "adblock"), "ok");
const updateHealthy = buildHealthReport({
  snapshot: healthSnapshot, services: healthServices, errors: [],
  storage: { load: "loaded" }, updateCheck: { at: 1, ok: true, message: "Versi terbaru" }, now: healthNow,
});
assert.equal(checkLevel(updateHealthy, "update-check"), undefined,
  "successful update checks should not add a warning");
// The timestamp is locale-formatted (id-ID); match the stable parts only,
// because the exact clock depends on the host time zone.
assert.match(formatHealthReport(updateFailure),
  /Pemeriksaan pembaruan: gagal [^\n]*— http 503/,
  "copied report must carry the explicit update-check timestamp and result");
const bigLog = buildHealthReport({
  snapshot: { ...healthSnapshot, storage: { ...healthSnapshot.storage, log_bytes: 600000 } },
  services: healthServices, errors: [], storage: { load: "loaded" }, now: healthNow,
});
assert.equal(checkLevel(bigLog, "log-size"), "warn");
assert.match(formatHealthReport(bigLog), /Log aplikasi melebihi batas rotasi/);
const detachedBridge = buildHealthReport({
  snapshot: { ...healthSnapshot, bridge_attached: 0 },
  services: healthServices, errors: [], storage: { load: "loaded" }, now: healthNow,
});
assert.equal(checkLevel(detachedBridge, "bridge"), "warn");
assert.match(formatHealthReport(detachedBridge), /Jembatan halaman belum terpasang/);
assert.match(formatStorageStatus({ savedAt: 1000, load: "loaded" }, 7),
  /^Revisi 7 · tersimpan /, "Data status must show revision and last save time");
assert.match(formatStorageStatus({ saveError: "disk penuh", retryAt: 5000 }, 8, 2000),
  /Revisi 8 · gagal menyimpan: disk penuh · coba lagi dalam 3 dtk/);
assert.match(formatStorageStatus({ saving: true, localError: "quota" }, 9),
  /Revisi 9 · menyimpan… · penyimpanan lokal gagal: quota/);
const quickIds = new Set(quickCommands().map((entry) => entry.id));
for (const id of ["settings", "settings-services", "settings-umum", "settings-security", "settings-tampilan", "settings-adblock", "settings-diagnostics", "settings-data", "settings-help", "copy-diagnostics", "mark-read"]) {
  assert.ok(quickIds.has(id), "quick palette must expose command " + id);
}
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /if \(S\.activeId\) push\("copy-url", "Salin URL layanan aktif"[\s\S]{0,420}copyTextWithFallback\(service\.url\)/,
  "quick palette must expose a conditional copy-URL command using the shared clipboard fallback");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /if \(S\.activeId\) \{[\s\S]{0,240}push\("edit-active", "Edit layanan aktif…"[\s\S]{0,200}openEditor\(activeService\)/,
  "quick palette must expose an edit-active-service command only for a resolvable active service");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /push\("pin-active",[\s\S]{0,240}S\.pinned\.has\(activeService\.id\) \? "Lepas pin layanan aktif" : "Pin layanan aktif"[\s\S]{0,260}togglePin\(activeService\)/,
  "quick palette must expose a pin toggle for the active service");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /push\("duplicate-active", "Duplikat layanan aktif"[\s\S]{0,360}duplicateName\(activeService\.name\)[\s\S]{0,240}saveServices\(\)[\s\S]{0,160}renderServices\(\)/,
  "quick palette must duplicate the active service through the existing helpers");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /push\("reset-zoom", "Reset zoom layanan aktif"[\s\S]{0,420}S\.zoomByService\[activeService\.id\] = 1[\s\S]{0,360}set_service_zoom[\s\S]{0,160}scale: 1/,
  "quick palette must reset the active service zoom and notify the shell");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /restoreBackupAvailable\(\)[\s\S]{0,400}push\("restore-backup", "Pulihkan cadangan pemulihan terakhir…"/,
  "quick palette must expose a restore-backup command only when a valid snapshot exists");
assert.match(readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8"),
  /export async function copyDiagnosticsReport\(\)[\s\S]{0,400}formatHealthReport\(lastReport\)/,
  "diagnostics must expose a reusable copy-report action");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /push\("copy-diagnostics", "Salin laporan diagnostik"[\s\S]{0,360}copyDiagnosticsReport\(\)/,
  "quick palette must copy the diagnostics report directly");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /data-section="bantuan"[\s\S]{0,2600}id="helpDocsGuide" data-docs="docs\/user-guide\.id\.md"[\s\S]{0,400}id="helpDocsReference" data-docs="docs\/reference\.id\.md"/,
  "help settings must link to the local user guide and reference docs");
assert.match(readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8"),
  /data-docs[\s\S]{0,400}invoke\("reveal_file"/,
  "diagnostics must offer documentation links that reveal the local docs folder");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /manageDuplicates[\s\S]{0,120}hidden/,
  "the service manager must expose a hidden duplicate-URL summary line");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /URL duplikat terdeteksi/,
  "the service manager must summarise duplicate-URL detections");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /export function clearImportBackup\(\)[\s\S]{0,400}localStorage\.removeItem\("ramerame\.preImportBackup"\)/,
  "settings must offer explicit pre-import backup cleanup");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /lockAutoHint[\s\S]{0,300}terkunci otomatis/,
  "security settings must explain the auto-lock deadline in plain text");
assert.match(readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8"),
  /button\("Hapus", \(\) => forget\(row\.id\)\)/,
  "forgetting a paused download must not route through the failure recorder");
assert.match(readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8"),
  /async function forget\(id\) \{[\s\S]{0,220}invoke\("download_forget"/,
  "forget helper must call download_forget without retiring a failed row");
assert.match(readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8"),
  /dlCount\.textContent = manageCountLabel\(visible\.length, rows\.length, filtered\)\s*\+ " \u00b7 " \+ activeCount \+ " berjalan, " \+ completed \+ " selesai, " \+ problem \+ " bermasalah"/,
  "the download drawer must expose a live status breakdown in its heading");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /push\("split-swap", "Tukar panel kiri\/kanan"[\s\S]{0,600}invoke\("split_swap"\)/,
  "the quick palette must offer a split swap command that keeps UI state in sync");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /if \(S\.splitGate && S\.activeId && S\.splitOn && S\.companionId\) push\("split-swap"/,
  "split swap command must require a companion panel so it cannot blank the active service");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /quickFoot"\)\.textContent = rows\.length \+ " hasil · ↑↓ navigasi \(melingkar\), Home\/End lompat, Enter jalankan, Esc tutup · Alt\+Space buka lagi"/,
  "the quick palette footer must document the full keyboard navigation set");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="lockAutoHint"[\s\S]{0,80}aria-live="polite"/,
  "the auto-lock hint must be announced to assistive tech on change");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /diagHelpDocs[\s\S]{0,300}diagHelpReference/,
  "the diagnostics tab must link troubleshooting, user guide, and technical reference docs");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /event\.key === "Home" \|\| event\.key === "End"[\s\S]{0,220}selected = event\.key === "Home" \? 0 : Math\.max\(0, rows\.length - 1\);[\s\S]{0,120}event\.key === "Enter"/,
  "quick palette must support Home/End plus wrap-around arrow navigation");
assert.ok(validUrl("https://example.com/"), "plain https URL must pass");
assert.ok(validUrl("HTTP://localhost:8080"), "uppercase http URL must pass");
for (const bad of ["https://", "https:///x", "https://?q=1", "https://#frag",
  "https://exa mple.com", "https://exa\tmple.com", "https://example.com/\n",
  "file:///etc/passwd", "javascript:alert(1)"]) {
  assert.ok(!validUrl(bad), "invalid URL must be rejected: " + JSON.stringify(bad));
}
assert.ok(validHttpsUrl("https://github.com/a/b/releases/download/v1/app.exe"));
assert.ok(!validHttpsUrl("http://github.com/a/b"), "updates must use https");
assert.ok(!validHttpsUrl("file:///C:/app.exe"));
assert.ok(!validHttpsUrl("https://"));
assert.equal(pickInstallerAsset([{ name: "notes.txt", browser_download_url: "https://x.test/notes.txt" }]), null);
assert.equal(pickInstallerAsset(null), null);
assert.equal(pickInstallerAsset([{ name: "portable.exe" }]).name, "portable.exe");
assert.equal(pickInstallerAsset([
  { name: "portable.exe", browser_download_url: "https://x.test/portable.exe" },
  { name: "RameRame_0.17.0_x64-setup.exe", browser_download_url: "https://x.test/setup.exe" }
]).name, "RameRame_0.17.0_x64-setup.exe", "setup.exe must be preferred over other executables");
assert.ok(validServiceName("n".repeat(80)));
assert.ok(!validServiceName("n".repeat(81)));
assert.ok(!validServiceName("   "));
assert.ok(validServiceUrl("https://x.test/" + "a".repeat(2048 - 15)));
assert.ok(!validServiceUrl("https://x.test/" + "a".repeat(2049 - 15)));
assert.ok(validServiceGroup(""));
assert.ok(validServiceGroup("g".repeat(80)));
assert.ok(!validServiceGroup("g".repeat(81)));
assert.equal(duplicateName("Work"), "Work (2)");
const longCopy = duplicateName("n".repeat(80));
assert.equal(longCopy.length, 80, "duplicate name must stay within the 80-char limit");
assert.ok(longCopy.endsWith(" (2)"));
assert.ok(validServiceName(longCopy));
assert.equal(zoomScale(undefined, "1.5"), 1.5, "documented default zoom must apply");
assert.equal(zoomScale(1.25, "1.5"), 1.25, "per-service zoom must win over the default");
assert.equal(zoomScale(undefined, "0.2"), 0.5, "default zoom must clamp low");
assert.equal(zoomScale(undefined, "9"), 2, "default zoom must clamp high");
assert.equal(zoomScale(undefined, "not-a-number"), 1);
assert.equal(zoomScale(0, "1.5"), 1.5, "a zero per-service value falls back");
assert.equal(installerMatchesAsset("C:\\Users\\a\\Downloads\\RameRame_0.17.0_x64-setup.exe", "RameRame_0.17.0_x64-setup.exe"), true);
assert.equal(installerMatchesAsset("/tmp/RameRame_0.16.2_x64-setup.exe", "RameRame_0.17.0_x64-setup.exe"), false,
  "an older installer must not be offered for a newer release");
assert.equal(installerMatchesAsset("", "RameRame_0.17.0_x64-setup.exe"), false);
assert.equal(installerMatchesAsset("/tmp/setup.exe", ""), false);
assert.deepEqual(stringList(["a", 1, null, "b"]), ["a", "b"]);
assert.deepEqual(stringList({ 0: "a" }), []);
assert.deepEqual(plainObject({ a: 1 }), { a: 1 });
assert.deepEqual(plainObject([1, 2]), {});
assert.deepEqual(plainObject(null), {});
assert.equal(iconSizeValue("40"), 40);
assert.equal(iconSizeValue("999"), 48);
assert.equal(iconSizeValue("abc"), 48);
assert.equal(storedServices({}), null);
assert.deepEqual(storedServices([]), []);
const kept = storedServices([
  { id: "ok", name: "OK", url: "https://ok.test/" },
  { id: "bad id", name: "Bad", url: "https://x.test/" },
  { id: "file", name: "File", url: "file:///etc/passwd" },
  { id: "dup", name: "One", url: "https://a.test/" },
  { id: "dup", name: "Two", url: "https://b.test/" },
  { id: "long", name: "n".repeat(81), url: "https://long.test/" },
  null
]);
assert.deepEqual(kept.map((s) => s.id), ["ok", "dup"], "stored services must be validated and deduplicated");
assert.ok(sameGroupName("Work", "work"));
assert.equal(safeColor('"><script>', "#ffffff"), "#ffffff");
assert.equal(safeColor("#12ab34", "#ffffff"), "#12ab34");

assert.ok(compareVersions("0.16.1", "0.16.0") > 0);
assert.ok(compareVersions("v0.16.1", "0.16.1") === 0);
assert.ok(compareVersions("0.9.9", "0.10.0") < 0);
// A prerelease build sorts before the release it heads towards: a beta
// channel must not masquerade as "already the latest" for release users.
assert.ok(compareVersions("0.17.0-beta.1", "0.17.0") < 0,
  "prerelease builds must sort before the plain release");
assert.ok(compareVersions("0.17.0", "0.17.0-beta.1") > 0,
  "release must sort after its prerelease");
assert.ok(compareVersions("0.17.0-beta.2", "0.17.0-beta.1") > 0,
  "prerelease builds compare lexicographically among themselves");

const sunNight = new Date(2026, 10, 30, 23, 30, 0); // Sun 2026-11-30 23:30
assert.equal(manualMuteUntil(loadMute({ schedOn: true, schedStart: "22:00", schedEnd: "07:00" }), sunNight),
  new Date(2026, 11, 1, 7, 0, 0, 0).getTime(),
  "an everyday window ends at the next morning, not a hardcoded 7 AM today");
const satNoon = new Date(2026, 11, 5, 12, 0, 0); // Sat 2026-12-05 12:00
assert.equal(manualMuteUntil(loadMute({ schedOn: true, schedDays: "weekdays", schedEnd: "07:00" }), satNoon),
  new Date(2026, 11, 7, 7, 0, 0, 0).getTime(),
  "a weekday-only quiet window must skip the weekend");
assert.equal(manualMuteUntil(loadMute({ schedOn: true, schedDays: "weekdays", schedEnd: "00:00" }), satNoon),
  new Date(2026, 11, 7, 0, 0, 0, 0).getTime(),
  "a midnight end must be honoured, not replaced by the 07:00 fallback");
assert.equal(manualMuteUntil(null, satNoon),
  new Date(2026, 11, 6, 7, 0, 0, 0).getTime(),
  "a missing schedule falls back to the documented everyday 07:00 end");
assert.equal(manualMuteUntil(loadMute({ schedOn: true, schedDays: "custom", schedCustom: [2, 3] }), satNoon),
  satNoon.getTime() + 86400000,
  "no matching quiet day within three days falls back to 24 hours");

const now = new Date(2026, 10, 30, 23, 30, 0);
const quiet = computeMute(loadMute({ schedOn: true, schedStart: "22:00", schedEnd: "07:00" }), now);
assert.equal(quiet.on, true, "overnight window must be active");
const day = new Date(2026, 10, 30, 12, 0, 0);
assert.equal(computeMute(loadMute({ schedOn: true, schedStart: "22:00", schedEnd: "07:00" }), day).on, false);
assert.equal(computeMute(loadMute({ manualUntil: day.getTime() + 1000 }), day).on, true);
const expiredMute = loadMute({ manualOn: true, manualUntil: day.getTime() - 1 });
assert.equal(computeMute(expiredMute, day).on, false, "a timed manual mute must expire");
assert.equal(computeMute(loadMute({ manualOn: true, manualUntil: 0 }), day).on, true,
  "a legacy untimed manual mute stays active");

const snapshot = { rev: 2, data: {
  "ramerame.services": JSON.stringify([{ id: "wa-2", name: "WA", url: "https://web.whatsapp.com/", color: "javascript:alert(1)" }]),
  "ramerame.ytAdblockScript": "alert(1)"
} };
const services = validateImport(snapshot);
assert.equal(services[0].id, "wa-2");
assert.equal(services[0].color, "#262a33", "malformed colour must be coerced");
assert.equal(parseImportBackup(JSON.stringify({ data: { "ramerame.services": "[]" } }))?.serviceCount, 0,
  "pre-import recovery must remain restorable when it contains zero services");
assert.equal(parseImportBackup(JSON.stringify({ data: { "ramerame.services": "[]" } }))?.snap?.data?.["ramerame.services"], "[]");
assert.deepEqual(validateImport({ data: { "ramerame.services": "[]" } }, true), [],
  "automatic backup restore must accept a valid config with zero services");
assert.throws(() => validateImport({ data: { "ramerame.services": "[]" } }),
  "manual import still requires at least one service");
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify([{ id: "../x", name: "x", url: "https://x.test" }]) } }));
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify([{ id: "x", name: "x", url: "file:///etc/passwd" }]) } }));
const many = { data: { "ramerame.services": JSON.stringify(
  Array.from({ length: 201 }, (_, i) => ({ id: "s" + i, name: "S", url: "https://x.test/" }))) } };
assert.throws(() => validateImport(many), "oversized imports must be refused");
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify(
  [{ id: "x", name: "n".repeat(81), url: "https://x.test/" }]) } }), "oversized names must be refused");
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify(
  [{ id: "x", name: "X", url: "https://x.test/" + "a".repeat(2100) }]) } }), "oversized urls must be refused");
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify([
  { id: "dup", name: "A", url: "https://a.test/" },
  { id: "dup", name: "B", url: "https://b.test/" }]) } }), "duplicate service ids must be refused");
assert.throws(() => validateImport({ data: {
  "ramerame.services": JSON.stringify([{ id: "x", name: "X", url: "https://x.test/" }]),
  "ramerame.maxAlive": 5 } }), "non-string snapshot values must be refused");
assert.throws(() => validateImport({ rev: -1, data: {
  "ramerame.services": JSON.stringify([{ id: "x", name: "X", url: "https://x.test/" }]) } }),
  "negative revision must be refused");
assert.throws(() => validateImport({ rev: 1.5, data: {
  "ramerame.services": JSON.stringify([{ id: "x", name: "X", url: "https://x.test/" }]) } }),
  "fractional revision must be refused");
const backup = parseImportBackup(JSON.stringify({ rev: 3, at: 1700000000000, data: {
  "ramerame.services": JSON.stringify([{ id: "wa", name: "WA", url: "https://web.whatsapp.com/" }])
} }));
assert.equal(backup.serviceCount, 1, "recovery snapshot must report its service count");
assert.equal(backup.at, 1700000000000);
assert.equal(parseImportBackup("not-json"), null);
assert.equal(parseImportBackup(JSON.stringify({ rev: 1, at: 1, data: {
  "ramerame.services": JSON.stringify([{ id: "wa", name: "WA", url: "https://web.whatsapp.com/" }]),
  "ramerame.lock": "reserved"
} })), null, "recovery snapshot must not carry reserved keys");
assert.equal(parseImportBackup(JSON.stringify({ rev: 1, at: 1, data: {
  "ramerame.services": JSON.stringify([{ id: "bad id", name: "Bad", url: "https://x.test/" }])
} })), null, "invalid services must invalidate the recovery snapshot");
assert.equal(normalizePin("a1b2c3x4"), "1234");
assert.equal(normalizePin("1234567"), "123456");
assert.ok(validPinText("1234") && validPinText("123456"));
assert.ok(!validPinText("123") && !validPinText("dddd") && !validPinText("12a4"));

// Hash the script as checked out with LF so a CRLF Windows clone still matches.
const bundled = readFileSync(new URL("../adblock/youtube.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const manifest = JSON.parse(readFileSync(new URL("../adblock/manifest.json", import.meta.url), "utf8"));
assert.equal(createHash("sha256").update(bundled).digest("hex"), ADBLOCK_SHA256);
assert.equal(manifest.sha256, ADBLOCK_SHA256);
assert.equal(manifest.version, ADBLOCK_VERSION);
assert.ok(adblockTrusted(ADBLOCK_SHA256.toUpperCase()));
assert.ok(!adblockTrusted("0".repeat(64)));
assert.ok(adblockReportTrusted(ADBLOCK_SHA256, ""), "OLD manifests without sha256 must still work");
assert.ok(adblockReportTrusted(ADBLOCK_SHA256, ADBLOCK_SHA256.toUpperCase()));
assert.ok(!adblockReportTrusted(ADBLOCK_SHA256, "0".repeat(64)));
assert.ok(!adblockReportTrusted("0".repeat(64), ""));

assert.equal(closeCommand(true), "close_webview");
assert.equal(closeCommand(false), "close_service");
for (const name of ["services.js", "settings.js"]) {
  const src = readFileSync(new URL("../ui/js/" + name, import.meta.url), "utf8");
  assert.match(src, /invoke\(closeCommand\(true\), \{ id: service\.id \}\)/,
    name + " must preserve the profile when deleting a service");
}
assert.match(readFileSync(new URL("../ui/js/services.js", import.meta.url), "utf8"),
  /action === "delete"[\s\S]{0,160}askConfirm/, "context delete must confirm");

assert.equal(lockIdleMinutes("15"), 15);
assert.equal(lockIdleMinutes("0"), 0);
assert.equal(lockIdleMinutes("oops"), 15);
const bootSrc = readFileSync(new URL("../ui/js/main.js", import.meta.url), "utf8");
assert.match(bootSrc, /set_lock_idle[\s\S]{0,140}lockIdleMinutes/, "idle lock must be pushed at boot");
assert.match(bootSrc, /markOnboarded/, "closing the first picker must mark onboarding done");
assert.match(readFileSync(new URL("../ui/js/services.js", import.meta.url), "utf8"),
  /addFromCatalog[\s\S]{0,400}markOnboarded/, "adding a service must mark onboarding done");
const weekendCfg = loadMute({ schedOn: true, schedDays: "weekend", schedStart: "22:00", schedEnd: "07:00" });
assert.equal(computeMute(weekendCfg, new Date(2026, 10, 28, 23, 0, 0)).on, true);
assert.equal(computeMute(weekendCfg, new Date(2026, 10, 29, 23, 0, 0)).on, true);
assert.equal(computeMute(weekendCfg, new Date(2026, 10, 24, 23, 0, 0)).on, false);
assert.equal(computeMute(weekendCfg, new Date(2026, 10, 30, 1, 0, 0)).on, true,
  "Monday early morning still belongs to Sunday's weekend window");
assert.equal(computeMute(weekendCfg, new Date(2026, 10, 30, 23, 0, 0)).on, false);
const weekdayCfg = loadMute({ schedOn: true, schedDays: "weekdays", schedStart: "22:00", schedEnd: "07:00" });
assert.equal(computeMute(weekdayCfg, new Date(2026, 10, 27, 23, 0, 0)).on, true);
assert.equal(computeMute(weekdayCfg, new Date(2026, 10, 28, 1, 0, 0)).on, true,
  "Saturday early morning still belongs to Friday's weekday window");
assert.equal(computeMute(weekdayCfg, new Date(2026, 10, 30, 1, 0, 0)).on, false,
  "Monday early morning belongs to Sunday's start and is not a weekday window");
assert.equal(computeMute(weekdayCfg, new Date(2026, 10, 27, 6, 59, 0)).on, true);
assert.equal(computeMute(weekdayCfg, new Date(2026, 10, 27, 7, 0, 0)).on, false);
const customCfg = loadMute({ schedOn: true, schedDays: "custom", schedCustom: [5], schedStart: "22:00", schedEnd: "07:00" });
assert.equal(computeMute(customCfg, new Date(2026, 10, 28, 1, 0, 0)).on, true,
  "custom Friday window covers Saturday early morning");
assert.equal(computeMute(customCfg, new Date(2026, 10, 29, 1, 0, 0)).on, false);
assert.equal(loadMute({ schedDays: "bogus" }).schedDays, "everyday");
const dirtyMute = loadMute({
  manualOn: "false", manualUntil: "5000", schedOn: 1, schedStart: "25:99", schedEnd: "7:30",
  schedDays: "weekend", schedCustom: ["1", 2, 9, -1, 2]
});
assert.equal(dirtyMute.manualOn, false, "string 'false' must not stay truthy");
assert.equal(dirtyMute.manualUntil, 5000);
assert.equal(dirtyMute.schedOn, true);
assert.equal(dirtyMute.schedStart, "22:00", "invalid clocks fall back to defaults");
assert.equal(dirtyMute.schedEnd, "7:30");
assert.deepEqual(dirtyMute.schedCustom, [1, 2], "custom days must be unique valid weekdays");
const noDays = loadMute({ schedOn: true, schedDays: "custom", schedCustom: [] });
assert.equal(computeMute(noDays, new Date(2026, 10, 27, 1, 0, 0)).on, false, "empty custom day list stays empty");
assert.deepEqual(loadMute({ schedCustom: "oops" }).schedCustom, [1, 2, 3, 4, 5]);
assert.ok(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8").includes("muteSchedDays"));

assert.equal(notifModeOf("deny"), "deny");
assert.equal(notifModeOf(undefined), "allow");
assert.equal(maxAliveValue("0"), 0, "unlimited must survive parsing");
assert.equal(maxAliveValue(0), 0, "unlimited may be stored as a number");
assert.equal(maxAliveValue("2"), 2);
assert.equal(maxAliveValue(""), 1);
assert.equal(maxAliveValue("oops"), 1);
assert.equal(maxAliveValue("-1"), 1);
assert.equal(maxAliveValue("1.5"), 1);
assert.equal(importRevision(3, 9), 9);
assert.equal(importRevision(12, 5), 12, "import must not lower the local revision");
assert.equal(importRevision(0, undefined), 0);
assert.equal(importRevision("5", "7.9"), 7);
assert.equal(importRevision("bad", -3), 0);
assert.match(readFileSync(new URL("../ui/js/main.js", import.meta.url), "utf8"),
  /maxAliveValue\(el\("maxAlive"\)\.value\)/, "selector must preserve the unlimited option");
const mainSrc = readFileSync(new URL("../ui/js/main.js", import.meta.url), "utf8");
assert.match(mainSrc, /notifBtn\"\)\.addEventListener/, "notification bell must be wired");
assert.match(mainSrc, /open_link_popup/, "link clicks must open the native popup");
assert.match(mainSrc, /linkCopy/, "link bar must offer copy");

assert.equal(CATALOG.length, 31, "catalog must match OLD's 31 services");
for (const id of ["facebook", "gcal", "pinterest", "blibli", "bukalapak", "threads", "claude"]) {
  assert.ok(CATALOG.some((s) => s.id === id), "missing catalog entry: " + id);
}
for (const [id, brand] of [["discord", "discord"], ["teams", "microsoftteams"], ["gdrive", "googledrive"], ["gemini", "googlegemini"]]) {
  const entry = CATALOG.find((s) => s.id === id);
  assert.equal(entry.brand, brand);
  assert.ok(ICON_PATHS[brand], "missing brand icon: " + brand);
}
const dlSrc = readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8");
assert.match(dlSrc, /name: baseName\(path\)/, "finished downloads must show a basename on every platform");
assert.match(dlSrc, /\[\.\.\.S\.running\.values\(\)\]\.find\(\(row\) => row\.path === pathText\)/,
  "finished downloads must resolve progress rows by path, not by operation id");
assert.match(dlSrc, /if \(existing\) \{[\s\S]{0,400}existing\.status = "completed";[\s\S]{0,180}existing\.reason = "";/,
  "a successful retry must turn an existing failed row into a completed one");
assert.match(dlSrc, /ramerame\.dlSeenAt[\s\S]{0,120}scheduleSave\(\)/, "opening downloads must persist the seen time");
assert.match(dlSrc, /files_exist/, "download drawer must detect stale files");
assert.match(dlSrc, /\/dtk/, "download drawer must show speed");
assert.match(dlSrc, /toLocaleDateString/, "download history must be grouped by day");
assert.match(dlSrc, /filterDownloads\(rows, filterValue, statusValue, \(row\) => nameOf\(row\.source\)\)/,
  "download drawer must filter rows by query, status, and resolved service label");
assert.match(dlSrc, /Tidak ada unduhan yang cocok/,
  "download drawer must distinguish filtered-empty from no history");
assert.ok(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8").includes("inboxMarkRead"));
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"), /id="inboxFilter"/,
  "notification drawer must expose a search field");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"), /<html lang="id" data-theme="auto">/,
  "document must default to the system theme");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="themeMode"[\s\S]{0,320}Gelap[\s\S]{0,220}Terang/,
  "appearance settings must expose system, dark, and light themes");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="manageBulkEnable"[\s\S]{0,220}id="manageBulkDisable"[\s\S]{0,220}id="manageBulkPin"[\s\S]{0,220}id="manageBulkUnpin"/,
  "service manager must expose bulk actions for the filtered set");
const settingsSrc = readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8");
assert.match(settingsSrc, /function setBulkDisabled\(disabled\)[\s\S]{0,700}clearServiceSplit\(service\.id\)[\s\S]{0,500}saveDisabled\(\)/,
  "bulk disable must close webviews, clear split state, and persist disabled flags");
assert.match(settingsSrc, /function setBulkPinned\(pinned\)[\s\S]{0,700}savePinned\(\)/,
  "bulk pin must persist flags");
assert.match(settingsSrc, /function setBulkPinned\(pinned\)[\s\S]{0,400}set_pinned/,
  "bulk pin must sync the shell");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="manageFilter"[\s\S]{0,380}id="manageStatus"[\s\S]{0,320}Nonaktif[\s\S]{0,200}Dipin/,
  "service management must expose search and status controls");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="dlFilter"[\s\S]{0,400}id="dlStatus"[\s\S]{0,500}Berjalan[\s\S]{0,200}Bermasalah/,
  "download drawer must expose search and status controls");
assert.match(readFileSync(new URL("../src-tauri/src/notifications.rs", import.meta.url), "utf8"),
  /outcome != NoticeOutcome::Dropped[\s\S]{0,220}notif-added/, "replaced notifications must reach the UI");
const notifRs = readFileSync(new URL("../src-tauri/src/notifications.rs", import.meta.url), "utf8");
assert.match(notifRs, /fn load_from[\s\S]{0,900}backup_path\(primary\)[\s\S]{0,500}notifications-recovered-from-backup/,
  "notifications must recover from the last valid backup when the primary store is corrupt");
assert.match(notifRs, /pub fn notifications_clear[\s\S]{0,300}remove_file\(backup_path\(&path\)\)/,
  "clearing notifications must remove the stale recovery backup");
assert.match(readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8"),
  /mergeNotice\(S\.inboxItems, note\)/, "UI must merge notification updates by tag");
const notifSrc = readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8");
assert.match(notifSrc, /if \(!el\("inboxPanel"\)\.hidden\) \{[\s\S]{0,120}setNoticeRead\(note, true\)/,
  "live notifications visible in the open inbox must be marked read");
assert.match(notifSrc, /export async function openInbox\(\)[\s\S]{0,260}renderInbox\(\)[\s\S]{0,180}openPanel\("inboxPanel"\)/,
  "opening the inbox must render per-item read state without bulk-clearing it");
assert.match(notifSrc, /export function setNoticeRead\(note, read\)[\s\S]{0,500}S\.noticeReadKeys\.add\(key\)[\s\S]{0,200}S\.noticeUnreadKeys\.add\(key\)/,
  "per-item read/unread overrides must be persisted");
assert.match(notifSrc, /function readKey\(note\)[\s\S]{0,220}note\.tag[\s\S]{0,140}note\.at_ms/,
  "tagged notifications must separate read state per replacement timestamp");
assert.equal(noticeKey({ service_id: "s", tag: "t", at_ms: 1 }), "s\u0000tag\u0000t");
assert.notEqual(noticeKey({ service_id: "s", tag: "", at_ms: 1, title: "a", body: "b" }),
  noticeKey({ service_id: "s", tag: "", at_ms: 2, title: "a", body: "b" }));
assert.match(notifSrc, /toggleButton\.textContent = read \? "Tandai belum dibaca" : "Tandai dibaca"/,
  "notification cards must expose a per-item read toggle");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="inboxStatus"[\s\S]{0,400}Belum dibaca[\s\S]{0,220}Sudah dibaca/,
  "inbox must expose read-status filtering");
assert.match(notifSrc, /status === "unread" \? !isRead\(note\) : status === "read" \? isRead\(note\) : true/,
  "notification status filter must use per-item read state");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="inboxMarkRead"[^>]*>Tandai semua dibaca</,
  "inbox must retain the explicit mark-all-read control");
assert.match(notifSrc, /export async function clearInbox\(\)[\s\S]{0,900}write\("ramerame\.notifSeenAt"[\s\S]{0,300}scheduleSave\(\)/,
  "clearing the inbox must persist the seen timestamp");
assert.match(notifSrc, /mergeNoticeLists\(list, S\.inboxItems\)/,
  "initial inbox load must merge with live events");
assert.match(notifSrc, /filterNotices\(S\.inboxItems, query/,
  "notification drawer must filter rendered cards by the search query");
assert.match(notifSrc, /card\.tabIndex = 0;[\s\S]{0,220}setAttribute\("role", "button"\)[\s\S]{0,2200}event\.key !== "Enter" && event\.key !== " "/,
  "notification cards must be keyboard-operable buttons");
const updaterSrc = readFileSync(new URL("../ui/js/updater.js", import.meta.url), "utf8");
assert.match(updaterSrc, /async function fetchWithTimeout[\s\S]{0,500}controller\.abort\(\)[\s\S]{0,300}fetch\(url/,
  "update and adblock network checks must be bounded by a timeout");
assert.match(updaterSrc, /fetchWithTimeout\(RELEASES/,
  "release check must use the timeout wrapper");
assert.match(updaterSrc, /fetchWithTimeout\(MANIFEST\)/,
  "adblock manifest check must use the timeout wrapper");
assert.match(updaterSrc, /const asset = pickInstallerAsset\(release\.assets\)/,
  "updates must select only an executable installer asset");
assert.match(updaterSrc, /el\("updateDownload"\)\.hidden = !asset/,
  "download button must be hidden when no installer asset exists");
assert.match(updaterSrc, /lastUpdateCheck[\s\S]{0,120}scheduleSave\(\)/, "update check timestamp must persist");
assert.match(updaterSrc, /ytAdblockInfo[\s\S]{0,120}scheduleSave\(\)/, "adblock updates must persist");
assert.match(updaterSrc, /write\("ramerame\.ytAdblock"[\s\S]{0,140}scheduleSave\(\)/, "adblock toggle must persist");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /lastAdblockCheck[\s\S]{0,320}belum pernah dicek/,
  "settings must show the last adblock check time");
assert.match(updaterSrc, /catch \(error\)[\s\S]{0,500}S\.adblockInfo\.lastError = message[\s\S]{0,200}write\("ramerame\.ytAdblockInfo"/,
  "failed adblock checks must persist their error for diagnostics");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /adblockError[\s\S]{0,340}pemeriksaan gagal: /,
  "settings must surface the latest adblock check failure");
assert.match(updaterSrc, /if \(!validHttpsUrl\(asset\.browser_download_url\)\) throw new Error\("bad update url"\)/,
  "update metadata must be validated before use");
assert.match(updaterSrc, /if \(!S\.updateUrl \|\| !validHttpsUrl\(S\.updateUrl\)\)/,
  "update download must re-check the URL");
const panelsSrc = readFileSync(new URL("../ui/js/panels.js", import.meta.url), "utf8");
assert.match(panelsSrc, /export async function openPanel\(id\)[\s\S]{0,1600}split_set_picking/,
  "opening another panel must clear split picking state");
assert.match(panelsSrc, /const seen = \+\+seq;[\s\S]{0,500}split_set_picking[\s\S]{0,120}if \(seen !== seq\) return;[\s\S]{0,900}if \(seen !== seq\) return;[\s\S]{0,80}panel\.hidden = false/,
  "a superseded panel open must not show after a newer panel request");
assert.match(panelsSrc, /export async function closePanels\(\)[\s\S]{0,900}split_set_picking/,
  "closing the split picker must clear split picking state");
assert.match(panelsSrc, /if \(S\.linkOpen\) \{[\s\S]{0,240}await call\("close_link_popup"\)[\s\S]{0,420}set_services_visible", \{ visible: true \}/,
  "closing a link panel must clear the native popup before showing services");
const splitSrc = readFileSync(new URL("../ui/js/split.js", import.meta.url), "utf8");
assert.match(splitSrc, /bar\.hidden = false;/, "split view must keep the companion bar available");
assert.match(splitSrc, /Pilih panel kanan/, "empty companion slot must invite a pick");
assert.match(splitSrc, /divider\.setAttribute\("aria-valuenow", String\(Math\.round\(S\.splitRatio \* 100\)\)\)/,
  "split divider must expose its current percentage");
assert.match(splitSrc, /const ratio = splitRatioForKey\(event\.key, S\.splitRatio\);[\s\S]{0,180}S\.splitRatio = ratio;/,
  "split divider keyboard handling must use the bounded ratio helper");
assert.match(splitSrc, /companionClose"\)\.addEventListener\("click", \(\) => exitSplit\(\)\)/,
  "closing the companion must leave split view");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /export function clearImportBackup\(\)[\s\S]{0,400}localStorage\.removeItem\("ramerame\.preImportBackup"\)/,
  "settings must offer explicit pre-import backup cleanup");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /ramerame\.lockAuto[\s\S]{0,160}scheduleSave\(\)/, "auto-lock setting must persist");
assert.match(readFileSync(new URL("../ui/js/mute.js", import.meta.url), "utf8"),
  /if \(previous !== S\.muteOn\) \{[\s\S]{0,320}renderServices\(\);/,
  "mute ticks must not rebuild the service rail when state is unchanged");
const lockRs = readFileSync(new URL("../src-tauri/src/lock.rs", import.meta.url), "utf8");
assert.match(lockRs, /pub fn lock_hello_disable\([\s\S]{0,700}unlock\(&store, &pin\)/,
  "disabling Hello must require the PIN");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /export function clearImportBackup\(\)[\s\S]{0,400}localStorage\.removeItem\("ramerame\.preImportBackup"\)/,
  "settings must offer explicit pre-import backup cleanup");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /lock_hello_disable", \{ pin: el\("lockOldPin"\)\.value\.trim\(\) \}/,
  "UI must pass the PIN when disabling Hello");
assert.match(lockRs, /pub fn lock_hello_verify\([\s\S]{0,1700}clear_failures\(&state\)/,
  "successful Hello verification must clear PIN failure counters");

assert.match(settingsSrc, /function saveRecoverySnapshot\(\)[\s\S]{0,220}ramerame\.preImportBackup[\s\S]{0,120}localConfigData\(\)/,
  "recovery snapshot helper must capture managed config before replacing it");
assert.match(settingsSrc, /export async function restoreBackup\(\)[\s\S]{0,900}saveRecoverySnapshot\(\)[\s\S]{0,300}await applySnapshotState\(backup\.snap\)/,
  "restoring a recovery snapshot must first save the current config");
assert.match(settingsSrc, /export async function restoreAutoBackup\(\)[\s\S]{0,1400}saveRecoverySnapshot\(\)[\s\S]{0,300}await applySnapshotState\(snap\)/,
  "restoring automatic config backup must first save the current config");
assert.match(settingsSrc, /ramerame\.preImportBackup/, "import must keep a recovery snapshot");
assert.match(settingsSrc, /restoreBackup[\s\S]{0,200}parseImportBackup/,
  "settings must validate and expose the pre-import recovery snapshot");
assert.match(settingsSrc, /export async function restoreBackup\(\)[\s\S]{0,900}await applySnapshotState/,
  "restoring the recovery snapshot must reuse the import reconciliation path");
assert.match(settingsSrc, /movedServiceOrder\(S\.services, service\.id, delta\)/,
  "service management must reorder through the pure helper");
assert.match(settingsSrc, /Naikkan " \+ service\.name[\s\S]{0,500}Turunkan " \+ service\.name/,
  "service management must expose up and down reorder controls");
assert.match(settingsSrc, /summarizeImport\(S\.services, localConfigData\(\), snap\)/,
  "import confirmation must summarize the actual changes");
assert.match(settingsSrc, /summarizeImport\(S\.services, localConfigData\(\), backup\.snap\)/,
  "restore confirmation must summarize the actual changes");
assert.match(settingsSrc, /filterManagedServices\(S\.services, query, status, S\.pinned, S\.disabled, group\)/,
  "service management must filter through the pure helper");
assert.match(settingsSrc, /toastUndo\("Layanan " \+ service\.name \+ " dihapus"[\s\S]{0,700}S\.services\.splice\(Math\.max\(0, index\), 0, service\)/,
  "manager deletion must offer undo that restores the service at its old position");
assert.match(settingsSrc, /Layanan tidak ditemukan/,
  "service management must distinguish filtered-empty from no services");
assert.match(settingsSrc, /dataset\.theme = S\.themeMode[\s\S]{0,120}write\("ramerame\.theme", S\.themeMode\)/,
  "theme selection must apply immediately and persist locally");
assert.match(readFileSync(new URL("../ui/js/main.js", import.meta.url), "utf8"),
  /hydrate\(\);\s*document\.documentElement\.dataset\.theme = S\.themeMode/,
  "boot must apply the saved theme before rendering");
assert.match(readFileSync(new URL("../ui/style.css", import.meta.url), "utf8"),
  /:root\[data-theme="light"\][\s\S]{0,800}:root\[data-theme="auto"\]/,
  "explicit light and system-following themes must both have CSS tokens");
assert.match(settingsSrc, /pinned: false/, "import must unpin removed services in Rust");
assert.match(settingsSrc, /split_set_companion/, "import must clear a stale companion");
assert.ok(settingsSrc.indexOf("const oldIds") < settingsSrc.indexOf("hydrate();"), "old service map must be captured before apply");
assert.match(settingsSrc, /importRevision\(S\.cfgRev, snap\.rev\)/, "import must keep revisions monotonic");
assert.match(settingsSrc, /paintSettings\(\);\s*scheduleSave\(\);\s*toast\("Konfigurasi diimpor\."\)/,
  "import must persist the applied snapshot");
assert.match(settingsSrc, /button\.tabIndex = active \? 0 : -1;/,
  "settings tabs must use roving tabindex");
assert.match(settingsSrc, /pane\.setAttribute\("role", "tabpanel"\);\s*pane\.setAttribute\("aria-labelledby", "setTab-" \+ pane\.dataset\.section\);/,
  "settings panes must be labelled tabpanels");
assert.match(settingsSrc, /event\.key === "ArrowDown" \|\| event\.key === "ArrowRight"[\s\S]{0,500}event\.key === "Home"[\s\S]{0,120}event\.key === "End"[\s\S]{0,200}selectSection\(tabs\[next\]\.dataset\.section, true\)/,
  "settings tabs must support arrow, Home, and End navigation");
assert.match(settingsSrc, /activeUrlChanged = true[\s\S]{0,500}await switchTo\(activeService\)/,
  "import must reopen the active service when its URL changed");
assert.match(settingsSrc, /S\.disabled\.has\(S\.companionId\)/,
  "import must clear a disabled companion");
assert.match(settingsSrc, /S\.disabled\.has\(id\)[\s\S]{0,200}close_webview/,
  "import must close webviews for disabled services");
assert.match(settingsSrc, /if \(!S\.splitOn \|\| !S\.activeId \|\| !S\.splitGate\)[\s\S]{0,350}split_exit[\s\S]{0,350}split_enter[\s\S]{0,450}split_set_companion[\s\S]{0,200}layoutChrome\(\);[\s\S]{0,100}renderSplitButton\(\)/,
  "import must reconcile native split mode and companion with the imported snapshot");
assert.match(settingsSrc, /askConfirm\("Hapus layanan"[\s\S]{0,900}savePinned\(\)[\s\S]{0,200}saveDisabled\(\)/,
  "settings delete must clean up pin and disabled state");
assert.match(settingsSrc, /askConfirm\("Hapus layanan"[\s\S]{0,900}clearServiceSplit\(service\.id\)/,
  "settings delete must clear stale split references");
const servicesSrc = readFileSync(new URL("../ui/js/services.js", import.meta.url), "utf8");
assert.match(servicesSrc, /name: duplicateName\(service\.name\)/, "duplicate action must respect the name limit");
assert.match(servicesSrc, /button\.setAttribute\("aria-label", serviceAriaLabel\(service\.name/,
  "service rail buttons must expose an accessible label");
assert.match(servicesSrc, /paintBadge\(button, count, button\);[\s\S]{0,220}setAttribute\("aria-label", serviceAriaLabel/,
  "unread badge updates must refresh the accessible label");
assert.match(servicesSrc, /export function toggleDisabled[\s\S]{0,600}clearServiceSplit\(service\.id\)/,
  "disabling a companion must clear and persist split state");
assert.match(servicesSrc, /S\.companionId = "";[\s\S]{0,180}split_set_companion", \{ id: null, url: null \}/,
  "disabling a companion must clear the native companion pane");
assert.match(servicesSrc, /if \(S\.activeId === id\)[\s\S]{0,180}if \(S\.splitOn\)[\s\S]{0,240}split_exit/,
  "disabling the active split service must leave split mode");
assert.match(servicesSrc, /if \(changed\)[\s\S]{0,300}layoutChrome\(\);[\s\S]{0,120}renderSplitButton\(\)/,
  "disabling a service must refresh split chrome");
assert.match(servicesSrc, /action === "delete"[\s\S]{0,1400}saveDisabled\(\)/,
  "context delete must persist the disabled set");
assert.match(servicesSrc, /action === "delete"[\s\S]{0,1200}set_pinned", \{ id: service\.id, pinned: false \}/,
  "context delete must clear the native pin flag");
assert.match(settingsSrc, /askConfirm\("Hapus layanan"[\s\S]{0,700}set_pinned", \{ id: service\.id, pinned: false \}/,
  "settings delete must clear the native pin flag");
assert.match(servicesSrc, /action === "delete"[\s\S]{0,1000}clearServiceSplit\(service\.id\)/,
  "context delete must clear stale split references");
assert.match(servicesSrc, /write\("ramerame\.lastActive", service\.id\);\s*scheduleSave\(\)/,
  "switching services must persist lastActive");
assert.match(servicesSrc, /if \(urlChanged\) await invoke\("close_webview"[\s\S]{0,500}switchTo\(target\)/,
  "editing the active service URL must reopen the service");
assert.match(servicesSrc, /if \(urlChanged && S\.companionId === target\.id\)[\s\S]{0,300}split_set_companion/,
  "editing the companion URL must reopen the companion pane");
assert.match(readFileSync(new URL("../ui/js/main.js", import.meta.url), "utf8"),
  /el\("svcMenuBtn"\)\.addEventListener\("click"/,
  "the service drawer manage button must not be dead");
assert.match(servicesSrc, /validServiceName\(name\)[\s\S]{0,160}validServiceUrl\(url\)/,
  "manual service add must enforce the import field limits");
assert.match(servicesSrc, /saveEditor\(\)[\s\S]{0,900}validServiceGroup\(group\)/,
  "service edit must enforce the import field limits");
const html = readFileSync(new URL("../ui/index.html", import.meta.url), "utf8");
assert.match(html, /class="settingsNav" role="tablist" aria-label="Bagian pengaturan" aria-orientation="vertical"/,
  "settings navigation must expose a vertical tablist");
assert.match(html, /id="editName"[^>]*maxlength="80"/, "edit name input must cap length");
assert.match(html, /id="editUrl"[^>]*maxlength="2048"/, "edit URL input must cap length");
assert.match(servicesSrc, /set_service_zoom[\s\S]{0,120}zoomScale\(S\.zoomByService\[service\.id\], S\.zoom\)/,
  "new webviews must use the stored default zoom");
assert.match(readFileSync(new URL("../ui/js/store.js", import.meta.url), "utf8"),
  /S\.zoom = zoomScale\(undefined, read\("ramerame\.zoom"/,
  "hydration must load the documented default zoom");
assert.match(updaterSrc, /installerMatchesAsset\(S\.installerPath, nextAsset\)/,
  "the installer button must match the advertised release asset");
assert.match(updaterSrc, /let nextUrl = ""[\s\S]{0,500}S\.updateAsset = nextAsset;[\s\S]{0,120}S\.updateUrl = nextUrl;[\s\S]{0,80}S\.latest = latest;/,
  "invalid release metadata must not partially overwrite the known update");
assert.match(updaterSrc, /if \(!S\.linkOpen\) \{[\s\S]{0,500}updateInstall/,
  "a background update check must not overwrite link mode controls");
assert.match(updaterSrc, /compareVersions\(latest, appVersion\) <= 0[\s\S]{0,650}if \(!S\.linkOpen\) \{[\s\S]{0,320}el\("updateBrowser"\)\.hidden = true/,
  "a no-longer-available update must clear stale update controls outside link mode");
assert.match(updaterSrc, /el\("updateBody"\)\.textContent = String\(release\.body[\s\S]{0,240}el\("updateBrowser"\)\.hidden = false/,
  "a newer release must restore the browser action hidden by an earlier check");
assert.match(bootSrc, /el\("updateBrowser"\)\.hidden = false;[\s\S]{0,120}el\("linkCopy"\)\.hidden = false/,
  "link mode must restore its browser action after a no-update check");
assert.match(readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8"),
  /install\.hidden = S\.linkOpen \|\| !installerMatchesAsset\(S\.installerPath, S\.updateAsset\)/,
  "a finished installer download must respect link mode and asset identity");
assert.match(readFileSync(new URL("../src-tauri/src/lock.rs", import.meta.url), "utf8"),
  /pub fn lock_hello_verify[\s\S]{0,1800}if !verified \{\s*note_failure\(&state\);[\s\S]{0,80}return false;/,
  "a failed Hello consent must count toward the unlock brake");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /if \(!S\.trayReady\)[\s\S]{0,160}window\.close\(\)/,
  "the tray command must not quit when no tray exists");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /S\.services\.filter\(\(s\) => !S\.disabled\.has\(s\.id\)\)\.map/,
  "quick switch must not offer disabled services that cannot open");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /quickMatchScore\(query, entry\.label, entry\.keywords \|\| ""\)[\s\S]{0,500}b\.strength - a\.strength \|\| Number\(b\.pinned\) - Number\(a\.pinned\)/,
  "quick switch must rank matches by relevance and use pin state as a tie-breaker");
assert.match(html, /<input id="quickInput"[\s\S]{0,240}role="combobox"[\s\S]{0,240}aria-controls="quickList">/,
  "quick palette input must expose combobox semantics");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /input\.setAttribute\("aria-activedescendant", active\.id\)[\s\S]{0,180}active\.scrollIntoView\(\{ block: "nearest" \}\)/,
  "quick palette must keep the selected option visible and announced");
const notificationsSrcA11y = readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8");
assert.match(notificationsSrcA11y, /button\.setAttribute\("aria-label", count \? "Notifikasi, " \+ count \+ " belum dibaca" : "Notifikasi"\)/,
  "notification badge must announce unread count");
assert.match(readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8"),
  /button\.setAttribute\("aria-label", count \? "Unduhan, " \+ count \+ " baru" : "Unduhan"\)/,
  "download badge must announce new count");
assert.match(readFileSync(new URL("../ui/js/mute.js", import.meta.url), "utf8"),
  /button\.setAttribute\("aria-pressed", S\.muteOn \? "true" : "false"\)/,
  "mute toggle must expose pressed state");
assert.match(readFileSync(new URL("../ui/js/split.js", import.meta.url), "utf8"),
  /button\.setAttribute\("aria-pressed", S\.splitOn \? "true" : "false"\)/,
  "split toggle must expose pressed state");
assert.match(html, /id="toast" role="status" aria-live="polite" aria-atomic="true"/,
  "toast must be an atomic polite live region");
assert.match(readFileSync(new URL("../src-tauri/src/commands.rs", import.meta.url), "utf8"),
  /pub fn tray_ready\(state: State<'_, AppState>\) -> bool/,
  "UI must be able to query tray availability");
assert.match(readFileSync(new URL("../src-tauri/src/config.rs", import.meta.url), "utf8"),
  /fn merge_snapshot_for_save[\s\S]{0,500}obj\.remove\(LOCK_KEY\)/,
  "UI snapshots must not add or replace the reserved lock key");
assert.ok(bootSrc.indexOf("await initGate();") > bootSrc.indexOf("async function boot()"),
  "startup must resolve the lock gate inside boot");
assert.ok(bootSrc.indexOf("await initGate();") < bootSrc.indexOf("wireChrome();"),
  "startup must resolve the lock gate before wiring UI interactions");
assert.match(bootSrc, /S\.lockReady = true;[\s\S]{0,120}S\.trayReady = await invoke\("tray_ready"\)/,
  "startup interactions must stay disabled until the lock gate is ready");
assert.match(bootSrc, /el\("inboxClear"\)\.addEventListener\("click", \(\) => \{[\s\S]{0,260}askConfirm\("Hapus semua notifikasi"[\s\S]{0,180}clearInbox\(\)/,
  "clearing notification history must require confirmation");
assert.match(readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8"),
  /export async function clearInbox\(\)[\s\S]{0,220}invokeSafe\("menghapus riwayat notifikasi", "notifications_clear"\)[\s\S]{0,100}if \(error\) return false;/,
  "notification cleanup must report native failures and skip local clearing");
assert.match(bootSrc, /listen\("link-clicked", \(event\) => \{\s*if \(S\.appLocked\) return;/,
  "link events must not open panels before unlock");
assert.match(bootSrc, /listen\("mute-toggle"[\s\S]{0,320}applyMute\(\);[\s\S]{0,160}if \(S\.muteOn && S\.muteCfg\.manualOn\) setManual\(0\); else setManual\(60\);/,
  "tray mute must evaluate current mute state before toggling");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /export function clearImportBackup\(\)[\s\S]{0,400}localStorage\.removeItem\("ramerame\.preImportBackup"\)/,
  "settings must offer explicit pre-import backup cleanup");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /listen\("lock-app", \(\) => \{\s*if \(!S\.lockReady \|\| S\.appLocked\) return;/,
  "tray lock events must wait for gate readiness");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /export function clearImportBackup\(\)[\s\S]{0,400}localStorage\.removeItem\("ramerame\.preImportBackup"\)/,
  "settings must offer explicit pre-import backup cleanup");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /export async function initGate\(\)[\s\S]{0,320}cannot be read/,
  "init gate must fail closed when lock status cannot be read");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /export function clearImportBackup\(\)[\s\S]{0,400}localStorage\.removeItem\("ramerame\.preImportBackup"\)/,
  "settings must offer explicit pre-import backup cleanup");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /export async function unlockApp\(\)[\s\S]{0,240}catch \{[\s\S]{0,140}message\("Gagal membuka kunci\."\);[\s\S]{0,100}return;/,
  "unlock must keep the lock screen when native unlock fails");
const lifecycleRs = readFileSync(new URL("../src-tauri/src/lifecycle.rs", import.meta.url), "utf8");
assert.match(lifecycleRs, /pub fn shutdown\(app: &AppHandle\)[\s\S]{0,900}save_window_state\(app, &window\)/,
  "tray quit must save the latest window state");
assert.match(readFileSync(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8"),
  /let window = builder\.build\(\)\?;\s*lifecycle::ensure_window_visible\(&window\)/,
  "startup must recover an off-screen window position");
assert.match(splitSrc, /if \(!S\.splitGate \|\| !S\.activeId\) \{[\s\S]{0,220}S\.splitOn = false;[\s\S]{0,120}saveSplitPrefs\(\)/,
  "an unusable restored split state must be cleared and persisted");
assert.match(splitSrc, /else if \(S\.companionId\) \{[\s\S]{0,200}split_set_companion/,
  "an invalid companion must be cleared in Rust");
assert.match(splitSrc, /export async function exitSplit\(\)[\s\S]{0,420}catch \{[\s\S]{0,260}S\.splitOn = wasOn;[\s\S]{0,180}toast\("Gagal keluar dari split view\."\)/,
  "a failed native split exit must restore the UI state");
assert.match(splitSrc, /export async function setCompanion\(service\)[\s\S]{0,700}catch \{[\s\S]{0,240}S\.companionId = previous;[\s\S]{0,220}toast\("Gagal mengganti panel pendamping\."\)/,
  "a failed companion switch must restore the previous companion");
assert.match(html, /data-section="diagnostik"[\s\S]{0,1800}id="diagRefresh"[\s\S]{0,300}id="diagCopy"[\s\S]{0,500}id="diagSummary"[\s\S]{0,500}id="diagChecks"[\s\S]{0,500}id="diagServices"[\s\S]{0,500}id="diagErrors"/,
  "settings must expose a diagnostics tab with refresh, copy, and report sections");
const diagnosticsSrc = readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8");
assert.match(diagnosticsSrc, /invoke\("app_health"\)[\s\S]{0,1500}errors: S\.errors,[\s\S]{0,220}storage: S\.storage,/,
  "diagnostics UI must consume authoritative shell facts and local error/storage state");
const coreSrcForCopy = readFileSync(new URL("../ui/js/core.js", import.meta.url), "utf8");
assert.match(coreSrcForCopy, /export async function copyTextWithFallback\(text\)[\s\S]{0,900}document\.execCommand\("copy"\)[\s\S]{0,160}area\.remove\(\)/,
  "diagnostics copy must fall back to a temporary textarea when the Clipboard API is unavailable");
assert.match(settingsSrc, /const storedSection = read\(SECTION_KEY, "layanan"\)[\s\S]{0,180}rememberSection\(name\)[\s\S]{0,160}write\(SECTION_KEY, name\)/,
  "settings must remember the last selected section locally");
assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="zoomReset"[^>]*>Reset semua ukuran teks ke 100%/,
  "appearance settings must expose a reset-all zoom control");
assert.match(html, /id="autostartOn" type="checkbox"/,
  "Umum settings must expose the autostart checkbox");
assert.match(html, /id="autostartHint"/,
  "Umum settings must expose autostart status feedback");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /el\("autostartOn"\)\.addEventListener\("change"[\s\S]{0,500}invoke\("set_autostart", \{ enabled: wanted \}\)[\s\S]{0,300}invoke\("autostart_status"\)[\s\S]{0,260}box\.checked = enabled/,
  "autostart toggle must write the shell state and re-read status");
assert.match(html, /id="updateSkip"[^>]*>Lewati versi ini</,
  "update panel must expose skip-this-version action");
assert.match(readFileSync(new URL("../ui/js/updater.js", import.meta.url), "utf8"),
  /const skipped = !manual && S\.skippedUpdateVersion === latest;[\s\S]{0,220}el\("updateDot"\)\.hidden = skipped;[\s\S]{0,800}export function skipUpdateVersion\(\)[\s\S]{0,260}S\.skippedUpdateVersion = S\.latest[\s\S]{0,180}write\("ramerame\.skippedUpdateVersion", S\.latest\)[\s\S]{0,160}el\("updateDot"\)\.hidden = true/,
  "skip-version must suppress background update dots and persist the skipped version");
assert.match(html, /id="diagRetrySave"[^>]*>Coba simpan sekarang</,
  "diagnostics must expose an explicit retry-save control");
assert.match(readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8"),
  /export async function retrySaveNow\(\)[\s\S]{0,900}await flushSave\(\)[\s\S]{0,300}Konfigurasi tersimpan/,
  "diagnostics retry-save must await flushSave and report the result");
assert.match(readFileSync(new URL("../ui/js/store.js", import.meta.url), "utf8"),
  /export function flushSave\(\)[\s\S]{0,400}return performSave\(\)/,
  "flushSave must return the save promise for awaited recovery");
assert.match(html, /id="diagReloadConfig"[^>]*>Muat ulang konfigurasi</,
  "diagnostics must expose a config reload recovery action");
assert.match(readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8"),
  /export async function openDataFolder\(\)[\s\S]{0,450}invoke\("open_data_dir"\)/,
  "diagnostics must share a reusable data-folder opener");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /push\("open-data-dir", "Buka folder data"[\s\S]{0,350}openDataFolder/,
  "quick palette must expose the data-folder opener");
assert.match(readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8"),
  /export async function reloadConfigFromDisk\(\)[\s\S]{0,400}await applyDiskConfig\(\)[\s\S]{0,900}hydrate\(\)[\s\S]{0,800}Konfigurasi dimuat ulang dari disk/,
  "diagnostics config reload must retry applyDiskConfig, rehydrate, and report success");
assert.match(readFileSync(new URL("../ui/js/store.js", import.meta.url), "utf8"),
  /const wasBlocked = S\.storage\.load === "timeout" \|\| S\.storage\.load === "error";[\s\S]{0,1400}if \(wasBlocked && saveDirty\) scheduleSave\(\);/,
  "config reload must resume saves deferred while loading was blocked");
assert.match(html, /id="diagOpenData"[^>]*>Buka folder data</,
  "diagnostics must expose the app data folder action");
assert.match(readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8"),
  /el\("diagOpenData"\)\.addEventListener\("click", openDataFolder\);/,
  "diagnostics data-folder action must delegate to the shared opener");
assert.match(readFileSync(new URL("../ui/js/diagnostics.js", import.meta.url), "utf8"),
  /export async function openDataFolder\(\)[\s\S]{0,300}invoke\("open_data_dir"\)[\s\S]{0,220}Folder data dibuka/,
  "data-folder opener must invoke open_data_dir with feedback");
assert.match(html, /id="restoreAutoBackup"[^>]*>Pulihkan cadangan otomatis \(config\.bak\.json\)/,
  "data settings must expose automatic config backup restore");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /export async function restoreAutoBackup\(\)[\s\S]{0,900}invoke\("read_config_backup"\)[\s\S]{0,800}validateImport\(snap, true\)[\s\S]{0,600}askConfirm\("Pulihkan cadangan otomatis"[\s\S]{0,800}applySnapshotState\(snap\)[\s\S]{0,300}scheduleSave\(\)/,
  "automatic backup restore must read, validate, confirm, apply, and save");
assert.match(html, /id="zoomDefault"[\s\S]{0,900}id="zoomReset"/,
  "appearance settings must expose the default zoom control");
assert.match(settingsSrc, /el\("zoomDefault"\)\?\.addEventListener\("change"[\s\S]{0,500}S\.zoom = scale[\s\S]{0,300}write\("ramerame\.zoom", String\(scale\)\)[\s\S]{0,500}set_service_zoom/,
  "default zoom control must persist the managed key and update services without own zoom");
assert.match(settingsSrc, /el\("zoomReset"\)[\s\S]{0,700}S\.zoomByService = \{\}[\s\S]{0,600}set_service_zoom/,
  "reset-all zoom must clear per-service values and notify the shell");
assert.match(settingsSrc, /if \(section === "diagnostik"\) refreshDiagnostics\(\)/,
  "opening the diagnostics tab must refresh its report");
assert.match(settingsSrc, /wireDiagnostics\(\);/,
  "settings wiring must connect diagnostic refresh and copy controls");
const serviceSrcForSearch = readFileSync(new URL("../ui/js/services.js", import.meta.url), "utf8");
assert.match(serviceSrcForSearch, /serviceListMatches\(service, query\)/,
  "service drawer must filter through the field-safe matcher");
assert.match(serviceSrcForSearch,
  /\/\*\* @param \{\{name\?: string, url\?: string, group\?: string\}\} service @param \{string\} query \*\/\s*function serviceListMatches\(service, query\) \{\s*if \(!query\) return true;\s*return \[service\.name, service\.url, service\.group\]\.some\(\(value\) => String\(value \|\| ""\)\.toLowerCase\(\)\.includes\(query\)\);/,
  "service drawer search must match name, URL, and group without crashing on missing fields");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /manageClearFilter[\s\S]{0,360}el\("manageFilter"\)\.value = ""[\s\S]{0,160}el\("manageStatus"\)\.value = "all"[\s\S]{0,220}el\("manageGroup"\)\.value = "all"[\s\S]{0,160}el\("manageFilter"\)\?\.focus\(\)/,
  "service manager clear filter must reset search and status then focus search");
const downloadsSrcForStale = readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8");
assert.match(downloadsSrcForStale,
  /stalePaths = Array\.isArray\(found\)\s*\? new Set\(paths\.filter\(\(path, i\) => found\[i\] === false\)\)\s*: new Set\(\);/,
  "downloads must not keep stale file markers after a failed existence check");
assert.match(downloadsSrcForStale, /const pathText = String\(path\);\s*stalePaths\.delete\(pathText\);/,
  "a freshly finished download must clear any stale marker for that path");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /if \(done\) toast\("Konfigurasi diekspor\."\);\s*else toast\("Ekspor dibatalkan atau gagal\."\);/,
  "config export must report a cancelled or failed export instead of staying silent");
assert.match(serviceSrcForSearch,
  /export async function copyEditorUrl\(\) \{\s*if \(!editing\) return;\s*const copied = await copyTextWithFallback\(editing\.url\);\s*toast\(copied \? "URL layanan disalin\." : "Gagal menyalin URL layanan\."\);/,
  "the service editor must expose a copy-URL action with explicit feedback");
assert.match(html, /id="editCopyUrl"[\s\S]{0,160}id="editSave"/,
  "the service editor must render the copy-URL button next to Save");
assert.match(html, /id="editCopyUrl"[\s\S]{0,240}id="editClearSession"[\s\S]{0,120}id="editSave"/,
  "the service editor must render the session-reset button next to Save");
assert.match(readFileSync(new URL("../ui/js/services.js", import.meta.url), "utf8"),
  /export function clearEditorSession\(\)[\s\S]{0,320}askConfirm\("Hapus sesi login"[\s\S]{0,500}invoke\("close_service", \{ id: service\.id \}\)[\s\S]{0,300}if \(S\.activeId === service\.id\)[\s\S]{0,80}await switchTo\(service\)/,
  "session reset must confirm, delete the profile with close_service, and reconnect the active service");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /open\.setAttribute\("aria-label", "Buka " \+ service\.name\)[\s\S]{0,700}await closePanels\(\)[\s\S]{0,160}await switchTo\(service\)/,
  "managed rows must offer an open action that closes settings and switches to the service");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /edit\.setAttribute\("aria-label", "Edit " \+ service\.name\)[\s\S]{0,900}del\.setAttribute\("aria-label", "Hapus " \+ service\.name\)/,
  "managed service row actions must include the service name in their accessible labels");
assert.match(readFileSync(new URL("../ui/js/main.js", import.meta.url), "utf8"),
  /boot\(\)\.catch\(\(error\) => \{\s*const detail = String\(\(error && error\.message\) \|\| error \|\| "tidak diketahui"\);\s*toast\("Aplikasi gagal dimuat sepenuhnya: " \+ detail, "Kesalahan"\);\s*\}\);/,
  "startup must surface a boot failure instead of leaving an unhandled rejection");
assert.match(readFileSync(new URL("../ui/js/main.js", import.meta.url), "utf8"),
  /el\("svcClearFilter"\)\.addEventListener\("click", \(\) => \{\s*el\("svcFilter"\)\.value = "";\s*renderServiceList\(""\);\s*el\("svcFilter"\)\.focus\(\);/,
  "service drawer search must have a one-click reset that returns focus");
assert.match(downloadsSrcForStale,
  /el\("dlClearFilter"\)\?\.addEventListener\("click",[\s\S]{0,260}el\("dlStatus"\)\.value = "all"[\s\S]{0,120}el\("dlFilter"\)\?\.focus\(\)/,
  "download filters must have a one-click reset that returns focus");
assert.match(readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8"),
  /el\("inboxClearFilter"\)\?\.addEventListener\("click",[\s\S]{0,160}el\("inboxFilter"\)\.value = ""[\s\S]{0,120}el\("inboxFilter"\)\?\.focus\(\)/,
  "inbox search must have a one-click reset that returns focus");
assert.match(downloadsSrcForStale,
  /if \(row\.path\) actions\.appendChild\(button\("Salin path", async \(\) => \{\s*const copied = await copyTextWithFallback\(row\.path\);\s*toast\(copied \? "Path unduhan disalin\." : "Gagal menyalin path unduhan\."\);/,
  "download rows with a path must offer copy-path with explicit feedback");
assert.match(downloadsSrcForStale,
  /function sourceService\(source\)[\s\S]{0,800}function openDownloadSource[\s\S]{0,300}switchTo\(service\)/,
  "download history must resolve an existing source service and switch to it");
assert.match(downloadsSrcForStale,
  /if \(sourceService\(row\.source\)\) actions\.appendChild\(button\("Buka layanan"/,
  "download history rows must offer an open-source-service action");
assert.match(panelsSrc, /const open = PANELS\.some[\s\S]{0,180}if \(!open\) lastFocus = document\.activeElement;/,
  "opening a replacement panel must keep the original focus trigger");
assert.match(panelsSrc,
  /if \(path\.some\(\(node\) => node && node\.classList\s*&& \(node\.classList\.contains\("picker"\) \|\| node\.classList\.contains\("drawer"\)\)\)\) return;/,
  "a click inside a panel must not dismiss a replacement panel opened by that click");
assert.match(panelsSrc, /const focusTarget = lastFocus;\s*lastFocus = null;[\s\S]{0,1600}focusTarget\.focus\(\)/,
  "closing panels must restore and consume the saved focus trigger");
assert.match(panelsSrc, /export function closeActionMenus\(except = ""\)[\s\S]{0,700}aria-expanded", "false"/,
  "action menus must have one shared dismissal path that resets trigger state");
assert.match(panelsSrc, /export async function closePanels\(\)[\s\S]{0,2600}closeActionMenus\(\);/,
  "closing a panel must dismiss any open action menu");
assert.match(bootSrc, /function setMenuOpen\(menu, open\)[\s\S]{0,400}closeActionMenus\(menu\.id\)/,
  "menu triggers must close sibling menus and update aria-expanded");
assert.match(bootSrc, /let dismiss = false;[\s\S]{0,500}if \(dismiss\) closeActionMenus\(\);/,
  "outside clicks must dismiss the open action menu");
assert.match(bootSrc, /document\.addEventListener\("keydown", \(event\) => \{\s*if \(event\.key === "Escape"\) closeActionMenus\(\);/,
  "Escape must dismiss action menus");
assert.match(bootSrc, /window\.addEventListener\("pagehide", flushSave\);[\s\S]{0,220}document\.addEventListener\("visibilitychange"[\s\S]{0,120}document\.visibilityState === "hidden"[\s\S]{0,40}flushSave\(\);/,
  "hiding or unloading the page must flush pending configuration changes");
const healthRs = readFileSync(new URL("../src-tauri/src/health.rs", import.meta.url), "utf8");
assert.match(healthRs, /pub fn storage_for\(dir: &Path\) -> StorageHealth[\s\S]{0,900}log_bytes: file_len\(&log_path\(dir\)\)/,
  "shell health must report local storage presence and bounded sizes");
assert.match(healthRs, /pub fn snapshot\(app: &AppHandle, state: &AppState\) -> HealthSnapshot[\s\S]{0,3000}app_locked,\s*storage,/,
  "shell health must snapshot live service, bridge, download, lock, and storage state");
assert.match(readFileSync(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8"),
  /commands::app_health,/,
  "the app_health command must be registered");
assert.match(readFileSync(new URL("../ui/js/store.js", import.meta.url), "utf8"),
  /S\.storage\.saveError = message/,
  "configuration save failures must be observable to diagnostics");
console.log("ok - browser-side pure logic matches original behavioral cases");

assert.match(readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8"),
  /toastUndo\("Riwayat unduhan dihapus", "Urungkan"[\s\S]{0,400}S\.downloads\.splice\(Math\.max\(0, index\), 0, removed\)/,
  "deleting a download history row must offer an in-place undo");

assert.match(readFileSync(new URL("../ui/js/services.js", import.meta.url), "utf8"),
  /export async function reloadActiveService\(\)[\s\S]{0,400}invoke\("reload_service"\)[\s\S]{0,350}Gagal memuat ulang layanan/,
  "reload helper must report command failures");

assert.match(readFileSync(new URL("../ui/js/services.js", import.meta.url), "utf8"),
  /invoke\("profile_size", \{ id: service\.id \}\)[\s\S]{0,500}Ukuran profil sesi/,
  "service editor must display the shell-computed profile size");
assert.match(readFileSync(new URL("../src-tauri/src/commands.rs", import.meta.url), "utf8"),
  /pub fn profile_size\(app: AppHandle, id: String\)[\s\S]{0,700}directory_size\(&profile\)/,
  "profile_size must validate the id and sum the bounded profile directory");

assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="dlRecheck">Periksa ulang berkas</,
  "download menu must expose stale-file recheck");
assert.match(readFileSync(new URL("../ui/js/downloads.js", import.meta.url), "utf8"),
  /export async function recheckDownloadFiles\(\)[\s\S]{0,900}Semua berkas unduhan masih ada/,
  "download recheck must report fresh file existence");

assert.match(readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8"),
  /export function markAllRead\(\)[\s\S]{0,1500}const previousUnread = new Set\(S\.noticeUnreadKeys\)[\s\S]{0,1700}Semua notifikasi ditandai sudah dibaca[\s\S]{0,900}S\.noticeUnreadKeys = new Set\(previousUnread\)/,
  "mark-all-read must restore the previous unread snapshot from its undo toast");

assert.match(readFileSync(new URL("../ui/js/panels.js", import.meta.url), "utf8"),
  /PREFERRED_FOCUS = \{ inboxPanel: "inboxFilter", dlPanel: "dlFilter", svcPanel: "svcFilter" \}[\s\S]{0,1800}const preferred = PREFERRED_FOCUS\[id\] \? el\(PREFERRED_FOCUS\[id\]\) : null/,
  "drawers must focus their search field instead of the header menu button");

assert.doesNotMatch(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /markAllRead\(\);\s*toast\(/,
  "quick mark-read must preserve markAllRead's undo toast instead of replacing it");

assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /RECENT_COMMANDS_KEY = "ramerame\.recentCommands"[\s\S]{0,900}RECENT_COMMANDS_MAX = 5/,
  "quick palette must persist a bounded recent-command list");
assert.match(readFileSync(new URL("../ui/js/quick.js", import.meta.url), "utf8"),
  /else if \(commandMode\) \{\s*matched\.sort\(\(a, b\) => \{[\s\S]{0,300}return a\.recent - b\.recent;/,
  "empty command query must rank recent commands first");

assert.match(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /id="storageStatus"[\s\S]{0,220}id="dataRetrySave"[^>]*>Coba simpan sekarang</,
  "Data tab must expose a retry-save action next to storage status");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /function paintStorageStatus\(\)[\s\S]{0,220}retry\.hidden = !hasPendingSave\(\)/,
  "Data storage status must track whether a save is pending");
assert.match(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /el\("dataRetrySave"\)\?\.addEventListener\("click"[\s\S]{0,220}retrySaveNow\(\)/,
  "Data retry-save must reuse the diagnostics retry flow");

assert.doesNotMatch(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8"),
  /cadangan sebelum impor/i, "recovery UI must describe the snapshot accurately");
assert.doesNotMatch(readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8"),
  /cadangan sebelum impor/i, "recovery toasts and labels must describe the snapshot accurately");
