// RameRame YouTube adblock. Injected only on youtube.com hosts.
(function () {
  "use strict";
  var host = location.hostname || "";
  if (host !== "youtube.com" && !/\.youtube\.com$/.test(host)) return;
  if (window.__ramerameYtAdblock) return;
  window.__ramerameYtAdblock = true;

  var HIDDEN = [
    "ytd-display-ad-renderer", "ytd-promoted-sparkles-web-renderer",
    "ytd-promoted-sparkles-text-search-renderer", "ytd-ad-slot-renderer",
    "ytd-in-feed-ad-layout-renderer", "ytd-statement-banner-renderer",
    ".ytd-mealbar-promo-renderer", "#player-ads", "#masthead-ad",
    ".ytp-ad-overlay-container", ".ytp-ad-text-overlay",
    "ytd-enforcement-message-view-model"
  ].join(",") + "{display:none!important}";

  var saved = null;
  function paint() {
    try {
      if (document.getElementById("ramerame-ad-style")) return;
      var style = document.createElement("style");
      style.id = "ramerame-ad-style";
      style.textContent = HIDDEN;
      (document.head || document.documentElement).appendChild(style);
    } catch (_) {}
  }
  function skip() {
    try {
      var player = document.querySelector(".html5-video-player");
      var video = player && player.querySelector("video");
      var showing = !!(player && player.classList.contains("ad-showing"));
      if (!showing) {
        if (saved && video) {
          try { video.playbackRate = saved.rate; } catch (_) {}
          try { video.muted = saved.muted; } catch (_) {}
        }
        saved = null;
        return;
      }
      if (!video) return;
      if (!saved) saved = { rate: video.playbackRate || 1, muted: !!video.muted };
      var button = document.querySelector(
        ".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-skip-ad-button-modern, .ytp-ad-skip-button-container button"
      );
      if (button) { try { button.click(); } catch (_) {} return; }
      try { video.muted = true; } catch (_) {}
      try { video.playbackRate = 16; } catch (_) {}
      if (isFinite(video.duration) && video.duration > 0) {
        try { video.currentTime = video.duration; } catch (_) {}
      }
    } catch (_) {}
  }
  var queued = false;
  function tick() {
    if (queued) return;
    queued = true;
    setTimeout(function () { queued = false; paint(); skip(); }, 200);
  }
  function boot() {
    paint();
    skip();
    try {
      new MutationObserver(tick).observe(document.documentElement, { childList: true, subtree: true });
    } catch (_) {}
    setInterval(skip, 500);
  }
  if (document.documentElement) boot();
  else document.addEventListener("DOMContentLoaded", boot);
})();
