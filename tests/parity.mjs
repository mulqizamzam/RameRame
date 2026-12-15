import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  ADBLOCK_SHA256, ADBLOCK_VERSION, adblockReportTrusted, adblockTrusted, closeCommand, computeMute,
  baseName, compareVersions, duplicateName, hostOf, iconSizeValue, importRevision, installerMatchesAsset, loadMute,
  lockIdleMinutes, maxAliveValue,
  mergeNotice, mergeNoticeLists, normalizePin, notifModeOf, pickInstallerAsset, plainObject,
  safeColor, sameGroupName, validHttpsUrl, validPinText, validServiceGroup, validServiceName, validServiceUrl, zoomScale,
  validUrl, validateImport, stringList, storedServices
} from "../ui/js/core.js";
import { CATALOG } from "../ui/js/store.js";
import { ICON_PATHS } from "../ui/icons.js";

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
assert.ok(readFileSync(new URL("../ui/index.html", import.meta.url), "utf8").includes("inboxMarkRead"));
assert.match(readFileSync(new URL("../src-tauri/src/notifications.rs", import.meta.url), "utf8"),
  /outcome != NoticeOutcome::Dropped[\s\S]{0,220}notif-added/, "replaced notifications must reach the UI");
assert.match(readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8"),
  /mergeNotice\(S\.inboxItems, note\)/, "UI must merge notification updates by tag");
const notifSrc = readFileSync(new URL("../ui/js/notifications.js", import.meta.url), "utf8");
assert.match(notifSrc, /S\.inboxSeenAt = Math\.max[\s\S]{0,160}scheduleSave\(\)/, "live seen updates must persist");
assert.match(notifSrc, /export async function openInbox\(\)[\s\S]{0,300}scheduleSave\(\)/,
  "opening the inbox must persist the seen timestamp");
assert.match(notifSrc, /export async function clearInbox\(\)[\s\S]{0,300}scheduleSave\(\)/,
  "clearing the inbox must persist the seen timestamp");
assert.match(notifSrc, /mergeNoticeLists\(list, S\.inboxItems\)/,
  "initial inbox load must merge with live events");
const updaterSrc = readFileSync(new URL("../ui/js/updater.js", import.meta.url), "utf8");
assert.match(updaterSrc, /const asset = pickInstallerAsset\(release\.assets\)/,
  "updates must select only an executable installer asset");
assert.match(updaterSrc, /el\("updateDownload"\)\.hidden = !asset/,
  "download button must be hidden when no installer asset exists");
assert.match(updaterSrc, /lastUpdateCheck[\s\S]{0,120}scheduleSave\(\)/, "update check timestamp must persist");
assert.match(updaterSrc, /ytAdblockInfo[\s\S]{0,120}scheduleSave\(\)/, "adblock updates must persist");
assert.match(updaterSrc, /write\("ramerame\.ytAdblock"[\s\S]{0,140}scheduleSave\(\)/, "adblock toggle must persist");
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
assert.match(splitSrc, /companionClose"\)\.addEventListener\("click", \(\) => exitSplit\(\)\)/,
  "closing the companion must leave split view");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /ramerame\.lockAuto[\s\S]{0,160}scheduleSave\(\)/, "auto-lock setting must persist");
assert.match(readFileSync(new URL("../ui/js/mute.js", import.meta.url), "utf8"),
  /if \(previous !== S\.muteOn\) \{[\s\S]{0,320}renderServices\(\);/,
  "mute ticks must not rebuild the service rail when state is unchanged");
const lockRs = readFileSync(new URL("../src-tauri/src/lock.rs", import.meta.url), "utf8");
assert.match(lockRs, /pub fn lock_hello_disable\([\s\S]{0,700}unlock\(&store, &pin\)/,
  "disabling Hello must require the PIN");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /lock_hello_disable", \{ pin: el\("lockOldPin"\)\.value\.trim\(\) \}/,
  "UI must pass the PIN when disabling Hello");
assert.match(lockRs, /pub fn lock_hello_verify\([\s\S]{0,1700}clear_failures\(&state\)/,
  "successful Hello verification must clear PIN failure counters");
const settingsSrc = readFileSync(new URL("../ui/js/settings.js", import.meta.url), "utf8");
assert.match(settingsSrc, /ramerame\.preImportBackup/, "import must keep a recovery snapshot");
assert.match(settingsSrc, /pinned: false/, "import must unpin removed services in Rust");
assert.match(settingsSrc, /split_set_companion/, "import must clear a stale companion");
assert.ok(settingsSrc.indexOf("const oldIds") < settingsSrc.indexOf("hydrate();"), "old service map must be captured before apply");
assert.match(settingsSrc, /importRevision\(S\.cfgRev, snap\.rev\)/, "import must keep revisions monotonic");
assert.match(settingsSrc, /paintSettings\(\);\s*scheduleSave\(\);\s*toast\("Konfigurasi diimpor\."\)/,
  "import must persist the applied snapshot");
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
assert.match(bootSrc, /listen\("link-clicked", \(event\) => \{\s*if \(S\.appLocked\) return;/,
  "link events must not open panels before unlock");
assert.match(bootSrc, /listen\("mute-toggle"[\s\S]{0,320}applyMute\(\);[\s\S]{0,160}if \(S\.muteOn && S\.muteCfg\.manualOn\) setManual\(0\); else setManual\(60\);/,
  "tray mute must evaluate current mute state before toggling");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /listen\("lock-app", \(\) => \{\s*if \(!S\.lockReady \|\| S\.appLocked\) return;/,
  "tray lock events must wait for gate readiness");
assert.match(readFileSync(new URL("../ui/js/lock.js", import.meta.url), "utf8"),
  /export async function initGate\(\)[\s\S]{0,320}cannot be read/,
  "init gate must fail closed when lock status cannot be read");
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
console.log("ok - browser-side pure logic matches original behavioral cases");
