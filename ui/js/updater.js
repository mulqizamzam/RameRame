import { ADBLOCK_VERSION, adblockReportTrusted, adblockTrusted, compareVersions, installerMatchesAsset, pickInstallerAsset, validHttpsUrl } from "./core.js";
import { el, invoke, read, S, scheduleSave, write } from "./store.js";
import { openPanel, closePanels } from "./panels.js";
import { toast } from "./ui.js";

const RELEASES = "https://api.github.com/repos/Mulqizamzam/RameRame/releases/latest";
const MANIFEST = "https://raw.githubusercontent.com/Mulqizamzam/RameRame/main/adblock/manifest.json";
const SCRIPT = "https://raw.githubusercontent.com/Mulqizamzam/RameRame/main/adblock/youtube.js";

export let appVersion = "";
export function setAppVersion(value) { appVersion = value; }

function recordUpdateCheck(ok, message) {
  S.updateCheck = { at: Date.now(), ok, message: String(message || "").slice(0, 180) };
}

export async function hash(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// After a failed check, avoid hammering the release endpoint for 10 minutes.
const FAILURE_COOLDOWN_MS = 10 * 60 * 1000;
const NETWORK_TIMEOUT_MS = 15000;

async function fetchWithTimeout(url, options = {}) {
  if (typeof AbortController !== "function") return fetch(url, options);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkUpdate(manual = false) {
  if (!manual && !S.updateCheck.ok
    && Date.now() - Number(S.updateCheck.at) < FAILURE_COOLDOWN_MS) {
    return; // still cooling down from a recent failure
  }
  try {
    const response = await fetchWithTimeout(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error("http " + response.status);
    const release = await response.json();
    write("ramerame.lastUpdateCheck", new Date().toDateString());
    scheduleSave();
    const latest = String(release.tag_name || "").replace(/^v/, "");
    if (!latest || !appVersion) throw new Error("no version");
    if (compareVersions(latest, appVersion) <= 0) {
      recordUpdateCheck(true, "Versi terbaru");
      S.latest = "";
      S.updateAsset = "";
      S.installerPath = "";
      el("updateDot").hidden = true;
      el("updateInstall").hidden = true;
      el("updateDownload").hidden = true;
      el("updateSkip").hidden = true;
      el("updateSkipNote").hidden = true;
      if (!S.linkOpen) {
        S.updateUrl = "";
        el("updateTitle").textContent = "Pembaruan";
        el("updateBody").textContent = "RameRame v" + appVersion + " sudah versi terbaru.";
        el("updateBrowser").hidden = true;
        el("linkCopy").hidden = true;
      }
      if (manual) toast("RameRame sudah versi terbaru (v" + appVersion + ").");
      return;
    }
    const asset = pickInstallerAsset(release.assets);
    const nextAsset = asset ? String(asset.name || "") : "";
    const installerReady = Boolean(asset && installerMatchesAsset(S.installerPath, nextAsset));
    let nextUrl = "";
    if (asset) {
      if (!validHttpsUrl(asset.browser_download_url)) throw new Error("bad update url");
      nextUrl = asset.browser_download_url;
    } else {
      if (!validHttpsUrl(release.html_url)) throw new Error("bad update url");
      nextUrl = release.html_url;
    }
    // Publish the release only after every field validates, so a broken
    // release cannot partially overwrite a previously known update.
    S.updateAsset = nextAsset;
    if (!installerReady) S.installerPath = "";
    S.updateUrl = nextUrl;
    S.latest = latest;
    const skipped = !manual && S.skippedUpdateVersion === latest;
    recordUpdateCheck(true, skipped ? "Pembaruan tersedia (dilewati): v" + latest : "Pembaruan tersedia: v" + latest);
    el("updateDot").hidden = skipped;
    if (!S.linkOpen) {
      el("updateTitle").textContent = "RameRame v" + latest + " tersedia";
      el("updateBody").textContent = String(release.body || "").trim() || "Catatan rilis tidak tersedia.";
      el("updateDownload").hidden = !asset;
      el("updateBrowser").hidden = false;
      el("linkCopy").hidden = true;
      el("updateInstall").hidden = !installerReady;
      el("updateSkip").hidden = false;
      el("updateSkipNote").hidden = !skipped;
      if (manual) openPanel("updatePanel");
    }
  } catch (error) {
    recordUpdateCheck(false, (error && error.message) || "tidak diketahui");
    if (manual) toast("Gagal memeriksa update — periksa koneksi internet.");
  }
}

export function skipUpdateVersion() {
  if (!S.latest) return;
  S.skippedUpdateVersion = S.latest;
  write("ramerame.skippedUpdateVersion", S.latest);
  el("updateDot").hidden = true;
  el("updateSkipNote").hidden = false;
  closePanels();
  toast("Versi v" + S.latest + " dilewati. Pemeriksaan manual tetap menampilkannya.");
}

export function scheduleUpdateChecks() {
  setTimeout(() => checkUpdate(false), 5000);
  setInterval(() => checkUpdate(false), 6 * 60 * 60 * 1000);
}

/** Only a script whose digest matches the pinned value reaches Rust. */
export async function pushAdblockToRust() {
  await invoke("set_adblock_enabled", { enabled: S.adblockEnabled }).catch(() => {});
  const script = read("ramerame.ytAdblockScript", "");
  if (script && adblockTrusted(await hash(script))) {
    await invoke("set_adblock_script", { script }).catch(() => {});
  }
}

export async function checkAdblock(manual = false) {
  try {
    const response = await fetchWithTimeout(MANIFEST);
    if (!response.ok) throw new Error("http " + response.status);
    const manifest = await response.json();
    const version = String(manifest.version || "").trim();
    if (!version) throw new Error("no version");
    S.adblockInfo.lastCheck = Date.now();
    S.adblockInfo.lastError = "";
    if (compareVersions(version, S.adblockInfo.version || ADBLOCK_VERSION) > 0) {
      const scriptResponse = await fetchWithTimeout(SCRIPT);
      if (!scriptResponse.ok) throw new Error("http " + scriptResponse.status);
      const script = await scriptResponse.text();
      const digest = await hash(script);
      // OLD manifests omit sha256; the pinned digest is still mandatory.
      if (!script.includes("youtube.com") || !adblockReportTrusted(digest, manifest.sha256)) {
        throw new Error("hash mismatch");
      }
      write("ramerame.ytAdblockScript", script);
      S.adblockInfo.version = version;
      S.adblockInfo.source = "Unduhan";
      S.adblockInfo.sha256 = digest;
      write("ramerame.ytAdblockInfo", JSON.stringify(S.adblockInfo));
      await invoke("set_adblock_script", { script });
      if (manual) toast("Adblock YouTube diperbarui ke v" + version + ".");
    }
    write("ramerame.ytAdblockInfo", JSON.stringify(S.adblockInfo));
    scheduleSave();
  } catch (error) {
    const message = String((error && error.message) || error || "tidak diketahui");
    S.adblockInfo.lastCheck = Date.now();
    S.adblockInfo.lastError = message;
    write("ramerame.ytAdblockInfo", JSON.stringify(S.adblockInfo));
    scheduleSave();
    if (manual) toast("Gagal memperbarui adblock: " + message);
  }
}

export function scheduleAdblockCheck() {
  const last = Number(S.adblockInfo.lastCheck) || 0;
  if (Date.now() - last < 86400000) return;
  setTimeout(() => checkAdblock(false), 7000);
}

export function wireUpdater() {
  el("updateBtn").addEventListener("click", () => S.latest ? openPanel("updatePanel") : checkUpdate(true));
  el("updateLater").addEventListener("click", closePanels);
  el("updateSkip").addEventListener("click", skipUpdateVersion);
  el("updateBrowser").addEventListener("click", () => {
    if (S.updateUrl && validHttpsUrl(S.updateUrl)) invoke("open_external", { url: S.updateUrl }).catch(() => {});
    closePanels();
  });
  el("updateDownload").addEventListener("click", () => {
    if (!S.updateUrl || !validHttpsUrl(S.updateUrl)) { toast("Tautan update tidak valid."); return; }
    const anchor = document.createElement("a");
    anchor.href = S.updateUrl;
    anchor.download = "";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  });
  el("updateInstall").addEventListener("click", () => {
    if (S.installerPath) invoke("run_installer", { path: S.installerPath }).catch((e) => toast(String(e)));
  });
  el("adblockCheck").addEventListener("click", () => checkAdblock(true));
  el("adblockOn").addEventListener("change", () => {
    S.adblockEnabled = el("adblockOn").checked;
    write("ramerame.ytAdblock", S.adblockEnabled ? "1" : "0");
    scheduleSave();
    invoke("set_adblock_enabled", { enabled: S.adblockEnabled }).catch(() => {});
  });
}
