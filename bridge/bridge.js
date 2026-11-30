// RameRame bridge — page side of the host-message channel.
// Reports are data only: {v:1,t:"hello"|"notif"|"pagepointer"}.
(function () {
  "use strict";
  if (window.__ramerameBridge) return;
  window.__ramerameBridge = true;

  function channel() {
    try { return window.chrome && window.chrome.webview ? window.chrome.webview : null; }
    catch (_) { return null; }
  }
  function post(report) {
    var host = channel();
    if (!host) return;
    try { host.postMessage(JSON.stringify(report)); } catch (_) {}
  }
  function cap(value, max) {
    var text = value == null ? "" : String(value);
    return text.length > max ? text.slice(0, max) : text;
  }
  function hello() { post({ v: 1, t: "hello" }); }
  hello();
  document.addEventListener("DOMContentLoaded", hello);

  // Same-page echo suppression; Rust applies the durable 5 s dedupe.
  var lastKey = "", lastAt = 0;
  function report(title, body, tag) {
    title = cap(title, 300);
    body = cap(body, 1000);
    tag = cap(tag, 200);
    var key = title + "\u0000" + body + "\u0000" + tag;
    var now = Date.now();
    if (key === lastKey && now - lastAt < 2000) return;
    lastKey = key;
    lastAt = now;
    post({ v: 1, t: "notif", title: title, body: body, tag: tag });
  }

  // Wrap both page-side doors. Service-worker-only notifications are not
  // observable from the page; that limitation is accepted.
  try {
    var Native = window.Notification;
    if (Native && !Native.__ramerameWrapped) {
      function Wrapped(title, options) {
        try { report(title, options && options.body, options && options.tag); } catch (_) {}
        return new Native(title, options);
      }
      Wrapped.prototype = Native.prototype;
      Object.setPrototypeOf(Wrapped, Native);
      Wrapped.__ramerameWrapped = true;
      window.Notification = Wrapped;
    }
  } catch (_) {}

  try {
    if (window.ServiceWorkerRegistration && ServiceWorkerRegistration.prototype.showNotification) {
      var original = ServiceWorkerRegistration.prototype.showNotification;
      if (!original.__ramerameWrapped) {
        ServiceWorkerRegistration.prototype.showNotification = function (title, options) {
          try { report(title, options && options.body, options && options.tag); } catch (_) {}
          return original.call(this, title, options);
        };
        ServiceWorkerRegistration.prototype.showNotification.__ramerameWrapped = true;
      }
    }
  } catch (_) {}

  // Outside-click signal for right-side drawers. Rust decides whether a
  // drawer is open; the page never learns that state.
  var lastPointer = 0;
  document.addEventListener("pointerdown", function () {
    var now = Date.now();
    if (now - lastPointer < 500) return;
    lastPointer = now;
    post({ v: 1, t: "pagepointer" });
  }, true);
})();
