import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  ADBLOCK_SHA256, ADBLOCK_VERSION, adblockReportTrusted, adblockTrusted, closeCommand, computeMute,
  compareVersions, hostOf, loadMute, lockIdleMinutes, normalizePin, notifModeOf,
  safeColor, sameGroupName, validPinText, validateImport
} from "../ui/js/core.js";
import { CATALOG } from "../ui/js/store.js";
import { ICON_PATHS } from "../ui/icons.js";

assert.equal(hostOf("https://www.youtube.com/watch"), "youtube.com");
assert.equal(hostOf("not a url"), "");
assert.ok(sameGroupName("Work", "work"));
assert.equal(safeColor('"><script>', "#ffffff"), "#ffffff");
assert.equal(safeColor("#12ab34", "#ffffff"), "#12ab34");

assert.ok(compareVersions("0.16.1", "0.16.0") > 0);
assert.ok(compareVersions("v0.16.1", "0.16.1") === 0);
assert.ok(compareVersions("0.9.9", "0.10.0") < 0);

const now = new Date(2026, 10, 30, 23, 30, 0);
const quiet = computeMute(loadMute({ schedOn: true, schedStart: "22:00", schedEnd: "07:00" }), now);
assert.equal(quiet.on, true, "overnight window must be active");
const day = new Date(2026, 10, 30, 12, 0, 0);
assert.equal(computeMute(loadMute({ schedOn: true, schedStart: "22:00", schedEnd: "07:00" }), day).on, false);
assert.equal(computeMute(loadMute({ manualUntil: day.getTime() + 1000 }), day).on, true);

const snapshot = { rev: 2, data: {
  "ramerame.services": JSON.stringify([{ id: "wa-2", name: "WA", url: "https://web.whatsapp.com/", color: "javascript:alert(1)" }]),
  "ramerame.ytAdblockScript": "alert(1)"
} };
const services = validateImport(snapshot);
assert.equal(services[0].id, "wa-2");
assert.equal(services[0].color, "#262a33", "malformed colour must be coerced");
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify([{ id: "../x", name: "x", url: "https://x.test" }]) } }));
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify([{ id: "x", name: "x", url: "file:///etc/passwd" }]) } }));
const many = { data: { "ramerame.services": JSON.stringify(
  Array.from({ length: 201 }, (_, i) => ({ id: "s" + i, name: "S", url: "https://x.test/" }))) } };
assert.throws(() => validateImport(many), "oversized imports must be refused");
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify(
  [{ id: "x", name: "n".repeat(81), url: "https://x.test/" }]) } }), "oversized names must be refused");
assert.throws(() => validateImport({ data: { "ramerame.services": JSON.stringify(
  [{ id: "x", name: "X", url: "https://x.test/" + "a".repeat(2100) }]) } }), "oversized urls must be refused");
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
  assert.ok(!src.includes('"close_service"'), name + " must not destroy the profile on delete");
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
assert.equal(loadMute({ schedDays: "bogus" }).schedDays, "everyday");
assert.ok(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8").includes("muteSchedDays"));

assert.equal(notifModeOf("deny"), "deny");
assert.equal(notifModeOf(undefined), "allow");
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
assert.match(dlSrc, /files_exist/, "download drawer must detect stale files");
assert.match(dlSrc, /\/dtk/, "download drawer must show speed");
assert.match(dlSrc, /toLocaleDateString/, "download history must be grouped by day");
assert.ok(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8").includes("inboxMarkRead"));
const settingsSrc = readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8");
assert.match(settingsSrc, /ramerame\.preImportBackup/, "import must keep a recovery snapshot");
assert.match(settingsSrc, /pinned: false/, "import must unpin removed services in Rust");
assert.match(settingsSrc, /split_set_companion/, "import must clear a stale companion");
assert.ok(settingsSrc.indexOf("const oldIds") < settingsSrc.indexOf("hydrate();"), "old service map must be captured before apply");
console.log("ok - browser-side pure logic matches original behavioral cases");
