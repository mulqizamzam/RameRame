import { el, invoke, invokeSafe, listen, S, scheduleSave, write } from "./store.js";
import { copyTextWithFallback, filterNotices, mergeNotice, mergeNoticeLists, noticeKey } from "./core.js";
import { closeActionMenus, closePanels } from "./panels.js";
import { emptyState, toast, toastUndo } from "./ui.js";
import { renderServices } from "./services.js";

function readKey(note) {
  const key = noticeKey(note);
  return note && note.tag ? key + "\u0000" + String(note.at_ms) : key;
}

function isRead(note) {
  const key = readKey(note);
  if (S.noticeUnreadKeys.has(key)) return false;
  if (S.noticeReadKeys.has(key)) return true;
  return Number(note.at_ms) <= S.inboxSeenAt;
}

function persistNoticeReadState() {
  const current = new Set(S.inboxItems.map(readKey).filter(Boolean));
  const read = [...S.noticeReadKeys].filter((key) => current.has(key)).slice(-200);
  const unread = [...S.noticeUnreadKeys].filter((key) => current.has(key)).slice(-200);
  S.noticeReadKeys = new Set(read);
  S.noticeUnreadKeys = new Set(unread);
  write("ramerame.noticeReadKeys", JSON.stringify(read));
  write("ramerame.noticeUnreadKeys", JSON.stringify(unread));
}

export function setNoticeRead(note, read) {
  const key = readKey(note);
  if (!key) return;
  if (read) {
    S.noticeReadKeys.add(key);
    S.noticeUnreadKeys.delete(key);
  } else {
    S.noticeUnreadKeys.add(key);
    S.noticeReadKeys.delete(key);
  }
  persistNoticeReadState();
  renderInbox();
  renderInboxBadge(false);
}

function unreadCount() {
  if (S.muteOn) return 0;
  return S.inboxItems.filter((note) => !isRead(note)).length;
}

export function renderInboxBadge(pop = false) {
  const button = el("inboxBtn");
  const count = unreadCount();
  button.title = count ? "Notifikasi (" + count + " belum dibaca)" : "Notifikasi";
  button.setAttribute("aria-label", count ? "Notifikasi, " + count + " belum dibaca" : "Notifikasi");
  button.classList.toggle("hasUnread", count > 0 && pop);
  const heading = el("inboxCount");
  if (heading) heading.textContent = count ? count + " belum dibaca" : "";
}

function dayKey(ms) { return new Date(ms).toDateString(); }
function relative(ms) {
  const seconds = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (seconds < 60) return "baru saja";
  if (seconds < 3600) return Math.floor(seconds / 60) + " menit lalu";
  if (seconds < 86400) return Math.floor(seconds / 3600) + " jam lalu";
  return new Date(ms).toLocaleDateString("id-ID");
}

export function renderInbox() {
  const list = el("inboxList");
  list.innerHTML = "";
  const names = new Map(S.services.map((service) => [service.id, service.name]));
  const query = el("inboxFilter") ? el("inboxFilter").value : "";
  const status = el("inboxStatus") ? el("inboxStatus").value : "all";
  const filtered = Boolean(String(query || "").trim()) || status !== "all";
  const clear = el("inboxClearFilter");
  if (clear) clear.hidden = !filtered;
  const notices = filterNotices(S.inboxItems, query,
    (note) => names.get(note.service_id) || note.service_id)
    .filter((note) => status === "unread" ? !isRead(note) : status === "read" ? isRead(note) : true);
  let lastDay = "";
  for (const note of notices) {
    const day = dayKey(note.at_ms);
    if (day !== lastDay) {
      const head = document.createElement("div");
      head.className = "meta";
      head.textContent = new Date(note.at_ms).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
      list.appendChild(head);
      lastDay = day;
    }
    const card = document.createElement("div");
    const read = isRead(note);
    card.className = "card" + (read ? "" : " unread");
    const title = document.createElement("strong");
    title.textContent = note.title || "(tanpa judul)";
    const body = document.createElement("div");
    body.textContent = note.body || "";
    const meta = document.createElement("div");
    meta.className = "meta";
    const service = S.services.find((s) => s.id === note.service_id);
    meta.textContent = (service ? service.name : note.service_id) + " · " + relative(note.at_ms);
    card.append(title, body, meta);
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", "Buka " + (service ? service.name : note.service_id)
      + ": " + (note.title || "notifikasi"));
    const copyButton = document.createElement("button");
    copyButton.className = "subtle";
    copyButton.textContent = "Salin teks";
    copyButton.setAttribute("aria-label", "Salin teks notifikasi " + (note.title || "tanpa judul"));
    copyButton.addEventListener("click", async (event) => {
      event.stopPropagation();
      const text = [note.title, note.body].filter(Boolean).join("\n");
      const copied = await copyTextWithFallback(text);
      toast(copied ? "Teks notifikasi disalin." : "Gagal menyalin teks notifikasi.");
    });
    const toggleButton = document.createElement("button");
    toggleButton.className = "subtle";
    toggleButton.textContent = read ? "Tandai belum dibaca" : "Tandai dibaca";
    toggleButton.setAttribute("aria-label", toggleButton.textContent + " notifikasi " + (note.title || "tanpa judul"));
    toggleButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setNoticeRead(note, !isRead(note));
    });
    card.appendChild(toggleButton);
    card.appendChild(copyButton);
    const open = async () => {
      const target = S.services.find((s) => s.id === note.service_id);
      if (!isRead(note)) setNoticeRead(note, true);
      await closePanels();
      if (target) {
        const { switchTo } = await import("./services.js");
        switchTo(target);
      }
    };
    card.addEventListener("click", open);
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      open();
    });
    list.appendChild(card);
  }
  if (!list.children.length) {
    if (S.inboxItems.length && filtered) {
      list.appendChild(emptyState("\u2600", "Notifikasi tidak ditemukan",
        "Coba kata kunci atau status lain, atau kosongkan filter."));
    } else {
      list.appendChild(emptyState("\u2600", "Belum ada notifikasi", "Notifikasi dari layanan akan muncul di sini, dan dibersihkan otomatis saat Mode Senyap aktif."));
    }
  }
}

export async function openInbox() {
  if (el("inboxFilter")) el("inboxFilter").value = "";
  if (el("inboxStatus")) el("inboxStatus").value = "all";
  renderInbox();
  renderInboxBadge(false);
  const { openPanel } = await import("./panels.js");
  openPanel("inboxPanel");
}

export async function clearInbox() {
  const error = await invokeSafe("menghapus riwayat notifikasi", "notifications_clear");
  if (error) return false;
  S.inboxItems = [];
  S.inboxSeenAt = Date.now();
  S.noticeReadKeys.clear();
  S.noticeUnreadKeys.clear();
  write("ramerame.notifSeenAt", String(S.inboxSeenAt));
  write("ramerame.noticeReadKeys", "[]");
  write("ramerame.noticeUnreadKeys", "[]");
  scheduleSave();
  renderInbox();
  renderInboxBadge(false);
  toast("Riwayat notifikasi dihapus.");
  return true;
}

export function markAllRead() {
  closeActionMenus();
  const previousSeenAt = S.inboxSeenAt;
  const previousUnread = new Set(S.noticeUnreadKeys);
  S.inboxSeenAt = Date.now();
  S.noticeUnreadKeys.clear();
  write("ramerame.notifSeenAt", String(S.inboxSeenAt));
  persistNoticeReadState();
  scheduleSave();
  renderInbox();
  renderInboxBadge(false);
  toastUndo("Semua notifikasi ditandai sudah dibaca", "Urungkan", () => {
    S.inboxSeenAt = previousSeenAt;
    S.noticeUnreadKeys = new Set(previousUnread);
    write("ramerame.notifSeenAt", String(previousSeenAt));
    persistNoticeReadState();
    scheduleSave();
    renderInbox();
    renderInboxBadge(false);
    toast("Status baca notifikasi dikembalikan.");
  });
}

export function wireNotifications() {
  const filter = el("inboxFilter");
  if (filter) filter.addEventListener("input", renderInbox);
  el("inboxStatus")?.addEventListener("change", renderInbox);
  el("inboxClearFilter")?.addEventListener("click", () => {
    if (el("inboxFilter")) el("inboxFilter").value = "";
    if (el("inboxStatus")) el("inboxStatus").value = "all";
    renderInbox();
    el("inboxFilter")?.focus();
  });
  el("inboxMarkRead").addEventListener("click", () => {
    markAllRead();
  });
  listen("notif-added", (event) => {
    const note = event.payload;
    if (!note || typeof note.at_ms !== "number") return;
    S.inboxItems = mergeNotice(S.inboxItems, note);
    if (!el("inboxPanel").hidden) {
      setNoticeRead(note, true);
    }
    renderInboxBadge(true);
  });
  listen("page-pointer", () => {
    if (S.drawerOpen) closePanels();
  });
  invoke("notifications_list").then((list) => {
    S.inboxItems = mergeNoticeLists(list, S.inboxItems);
    renderInboxBadge(false);
  }).catch(() => {});
  invoke("set_drawer_open", { open: false }).catch(() => {});
  renderServices();
}
