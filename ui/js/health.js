import { formatBytes } from "./core.js";

const LEVELS = ["ok", "warn", "fail"];
const ERROR_WINDOW_MS = 15 * 60 * 1000;
const LOG_ROTATE_LIMIT_BYTES = 512 * 1024;

function asSet(value) {
  if (value instanceof Set) return value;
  return new Set(Array.isArray(value) ? value : []);
}

function idFromLabel(label) {
  const text = String(label || "");
  return text.startsWith("service-") ? text.slice("service-".length) : text;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function worstLevel(checks) {
  return checks.reduce((worst, check) => {
    const next = LEVELS.indexOf(check.level);
    return next > LEVELS.indexOf(worst) ? check.level : worst;
  }, "ok");
}

export { idFromLabel };

export function shouldAutoRefreshHealth(input) {
  const data = input && typeof input === "object" ? input : {};
  return !data.panelHidden && !data.documentHidden && data.section === "diagnostik";
}

/** Compact Data-tab summary of revision and save state. */
export function formatStorageStatus(storage, rev, now = Date.now()) {
  const data = storage && typeof storage === "object" ? storage : {};
  const current = Number(now) || Date.now();
  const parts = ["Revisi " + (Number(rev) || 0)];
  if (data.saving) parts.push("menyimpan…");
  else if (data.saveError) parts.push("gagal menyimpan: " + String(data.saveError));
  else if (Number(data.savedAt) > 0) {
    parts.push("tersimpan " + new Date(Number(data.savedAt)).toLocaleTimeString("id-ID"));
  } else parts.push("belum tersimpan");
  if (Number(data.retryAt) > current) {
    parts.push("coba lagi dalam " + Math.ceil((Number(data.retryAt) - current) / 1000) + " dtk");
  }
  if (data.localError) parts.push("penyimpanan lokal gagal: " + String(data.localError));
  return parts.join(" · ");
}

/**
 * Build a bounded, privacy-safe health report from shell facts and local UI
 * state. The input is data only; no DOM or IPC access happens here.
 */
export function buildHealthReport(input) {
  const data = input && typeof input === "object" ? input : {};
  const hasSnapshot = !!data.snapshot && typeof data.snapshot === "object";
  const snapshot = hasSnapshot ? data.snapshot : {};
  const services = Array.isArray(data.services) ? data.services.filter((s) => s && s.id) : [];
  const pinned = asSet(data.pinned);
  const disabled = asSet(data.disabled);
  const downloading = asSet(data.downloading);
  const errors = Array.isArray(data.errors) ? data.errors.filter((e) => e && typeof e === "object") : [];
  const storage = data.storage && typeof data.storage === "object" ? data.storage : {};
  const facts = snapshot.storage && typeof snapshot.storage === "object" ? snapshot.storage : {};
  const logBytes = Number(facts.log_bytes) || 0;
  const configBytes = Number(facts.config_bytes) || 0;
  const notificationsBytes = Number(facts.notifications_bytes) || 0;
  const now = Number(data.now) || Date.now();
  const updateCheck = data.updateCheck && typeof data.updateCheck === "object" ? data.updateCheck : null;
  const adblock = data.adblockInfo && typeof data.adblockInfo === "object" ? data.adblockInfo : null;
  const configRev = Number.isFinite(Number(data.configRev)) ? Number(data.configRev) : null;
  const diskRev = Number.isFinite(Number(snapshot.config_rev)) ? Number(snapshot.config_rev) : null;
  const known = new Set(services.map((service) => service.id));
  const alive = unique((Array.isArray(snapshot.alive_services) ? snapshot.alive_services : [])
    .map(idFromLabel));
  const aliveSet = new Set(alive);
  const active = snapshot.active_service ? idFromLabel(snapshot.active_service)
    : (data.activeId || null);
  const companion = snapshot.companion_service ? idFromLabel(snapshot.companion_service)
    : (data.companionId || null);
  const maxAlive = Number.isFinite(Number(snapshot.max_alive)) ? Number(snapshot.max_alive)
    : (Number(data.maxAlive) || 0);
  const bridgeAttached = Number(snapshot.bridge_attached) || 0;
  const recentErrors = errors.filter((error) => {
    const at = Number(error.at);
    return Number.isFinite(at) && at > 0 && now - at <= ERROR_WINDOW_MS;
  });
  const disabledLive = alive.filter((id) => disabled.has(id));
  const staleLive = alive.filter((id) => !known.has(id));
  const activeMissing = active && known.has(active) && !disabled.has(active) && !aliveSet.has(active);
  const companionMissing = snapshot.split_mode && companion && known.has(companion)
    && !disabled.has(companion) && !aliveSet.has(companion);
  const eligible = alive.filter((id) => !pinned.has(id) && id !== active && id !== companion
    && !downloading.has(id));
  const overBudget = maxAlive > 0 ? Math.max(0, eligible.length - maxAlive) : 0;
  const checks = [];
  const check = (id, level, title, detail) => checks.push({ id, level, title, detail });

  if (!hasSnapshot) {
    check("runtime", "fail", "Shell tidak menjawab",
      "Permintaan app_health gagal atau belum selesai; data runtime mungkin belum lengkap.");
  }
  if (!facts.app_data_dir) {
    check("storage", "fail", "Direktori data tidak tersedia",
      "RameRame tidak dapat menentukan atau membuat lokasi penyimpanan lokal.");
  } else {
    check("storage", "ok", "Penyimpanan lokal tersedia",
      "config " + (Number(facts.config_bytes) || 0) + " B, log "
        + (Number(facts.log_bytes) || 0) + " B.");
  }
  if (storage.localError) {
    check("local-storage", "fail", "Gagal menulis pengaturan lokal",
      String(storage.localError));
  }
  if (storage.saveError) {
    check("config", "fail", "Gagal menyimpan konfigurasi", String(storage.saveError));
  } else if (storage.load === "timeout") {
    check("config", "warn", "Muat konfigurasi terlalu lama",
      "Pembacaan disk melewati batas 800 ms; data lokal dipertahankan.");
  } else if (storage.load === "error") {
    check("config", "warn", "Konfigurasi tidak dapat dibaca",
      "Berkas mungkin rusak; cadangan otomatis akan dicoba saat startup berikutnya.");
  } else if (hasSnapshot && !facts.config && facts.config_backup) {
    check("config", "warn", "Berkas konfigurasi utama tidak ada",
      "Cadangan konfigurasi tersedia dan dapat dipulihkan otomatis.");
  } else if (hasSnapshot && !facts.config && !facts.config_backup) {
    check("config", "ok", "Konfigurasi belum dibuat",
      "Snapshot pertama akan dibuat setelah perubahan pengaturan.");
  } else {
    check("config", "ok", "Konfigurasi tersedia", "Membaca dan menyimpan konfigurasi lokal aktif.");
  }
  if (hasSnapshot && !facts.notifications && facts.notifications_backup) {
    check("notifications", "warn", "Berkas notifikasi utama tidak ada",
      "Cadangan notifikasi tersedia dan dapat dipulihkan otomatis saat startup berikutnya.");
  }
  if (hasSnapshot && configRev !== null && diskRev !== null) {
    if (diskRev > configRev) {
      check("config-rev", "warn", "Konfigurasi disk lebih baru",
        "Revisi disk " + diskRev + " lebih tinggi dari revisi UI " + configRev + ".");
    } else if (configRev > diskRev) {
      check("config-rev", "warn", "Perubahan konfigurasi belum tersimpan",
        "Revisi UI " + configRev + " belum sama dengan revisi disk " + diskRev + ".");
    } else {
      check("config-rev", "ok", "Revisi konfigurasi sinkron",
        "UI dan disk sama-sama di revisi " + configRev + ".");
    }
  }
  if (disabledLive.length) {
    check("disabled-live", "warn", "Layanan nonaktif masih hidup",
      "WebView masih ada untuk: " + disabledLive.join(", ") + ".");
  }
  if (staleLive.length) {
    check("stale-live", "warn", "WebView tanpa entri layanan",
      "Tidak ada di daftar layanan: " + staleLive.join(", ") + ".");
  }
  if (activeMissing) {
    check("active-missing", "warn", "Layanan aktif belum berjalan",
      "WebView untuk " + active + " tidak dilaporkan hidup.");
  }
  if (companionMissing) {
    check("companion-missing", "warn", "Panel pendamping belum berjalan",
      "WebView untuk " + companion + " tidak dilaporkan hidup.");
  }
  if (overBudget > 0) {
    check("budget", "warn", "Melebihi batas Hidup bareng",
      (eligible.length - overBudget) + " dari batas " + maxAlive
        + " layanan non-pin hidup; " + overBudget + " melebihi batas.");
  }
  if (hasSnapshot && !snapshot.tray_ready) {
    check("tray", "warn", "Ikon tray tidak tersedia",
      "Menutup jendela mungkin tidak menyembunyikan aplikasi ke tray.");
  }
  if (hasSnapshot && logBytes > LOG_ROTATE_LIMIT_BYTES) {
    check("log-size", "warn", "Log aplikasi melebihi batas rotasi",
      "Ukuran log " + logBytes + " B melebihi batas " + LOG_ROTATE_LIMIT_BYTES + " B; periksa izin tulis folder data.");
  } else if (hasSnapshot) {
    check("log-size", "ok", "Log aplikasi dalam batas",
      "Ukuran log " + logBytes + " B di bawah batas " + LOG_ROTATE_LIMIT_BYTES + " B.");
  }
  if (hasSnapshot && alive.length > 0 && bridgeAttached === 0) {
    check("bridge", "warn", "Jembatan halaman belum terpasang",
      "Ada " + alive.length + " WebView hidup tetapi belum ada halaman yang terhubung; notifikasi dan tautan mungkin tidak berfungsi.");
  } else if (hasSnapshot && bridgeAttached > 0) {
    check("bridge", "ok", "Jembatan halaman terpasang",
      bridgeAttached + " halaman terhubung ke jembatan lokal.");
  }
  if (recentErrors.length) {
    const last = recentErrors[0];
    check("errors", "warn", recentErrors.length + " kesalahan dalam 15 menit terakhir",
      String(last.scope || "aksi") + ": " + String(last.message || "tidak diketahui"));
  } else {
    check("errors", "ok", "Tidak ada kesalahan baru",
      "Tidak ada kegagalan aksi yang tercatat dalam 15 menit terakhir.");
  }
  if (updateCheck && Number(updateCheck.at) > 0 && updateCheck.ok === false) {
    check("update-check", "warn", "Pemeriksaan pembaruan gagal",
      String(updateCheck.message || "Kesalahan jaringan atau rilis tidak valid."));
  }
  if (adblock && String(adblock.lastError || "").trim()) {
    check("adblock", "warn", "Pemeriksaan adblock gagal",
      String(adblock.lastError).trim().slice(0, 180)
        + (Number(adblock.lastCheck) > 0
          ? " (dicoba " + new Date(Number(adblock.lastCheck)).toLocaleString("id-ID") + ")" : ""));
  } else if (adblock && Number(adblock.lastCheck) > 0) {
    check("adblock", "ok", "Pemeriksaan adblock terakhir berhasil",
      "Versi " + String(adblock.version || "bawaan") + "; dicek "
        + new Date(Number(adblock.lastCheck)).toLocaleString("id-ID") + ".");
  }
  if (hasSnapshot && !staleLive.length && !activeMissing && !companionMissing
    && !disabledLive.length && !overBudget) {
    check("runtime-sync", "ok", "Status WebView sinkron",
      alive.length + " WebView hidup untuk " + services.length + " layanan terdaftar.");
  }

  return {
    generatedAt: now,
    version: String(snapshot.version || data.version || ""),
    overall: worstLevel(checks),
    counts: {
      total: services.length,
      enabled: services.filter((service) => !disabled.has(service.id)).length,
      disabled: services.filter((service) => disabled.has(service.id)).length,
      pinned: services.filter((service) => pinned.has(service.id)).length,
      alive: alive.length,
      staleLive: staleLive.length,
      disabledLive: disabledLive.length,
      activeMissing: activeMissing ? 1 : 0,
      overBudget,
      errors: errors.length,
      recentErrors: recentErrors.length,
      downloads: Number(snapshot.downloads_active) || 0,
      notifications: Number(snapshot.notifications_count) || 0,
      bridge: bridgeAttached,
    },
    checks,
    services: services.map((service) => ({
      id: service.id,
      name: service.name || service.id,
      disabled: disabled.has(service.id),
      pinned: pinned.has(service.id),
      alive: aliveSet.has(service.id),
      active: service.id === active,
      companion: service.id === companion,
    })),
    errors: errors.slice(0, 10),
    storage: {
      appDataDir: !!facts.app_data_dir,
      config: !!facts.config,
      configBackup: !!facts.config_backup,
      notifications: !!facts.notifications,
      notificationsBackup: !!facts.notifications_backup,
      logBytes,
      configBytes,
      notificationsBytes,
    },
    updateCheck: updateCheck ? {
      at: Number(updateCheck.at) || 0,
      ok: updateCheck.ok === true,
      message: String(updateCheck.message || "").slice(0, 180),
    } : null,
  };
}

const LABELS = { ok: "OK", warn: "PERHATIAN", fail: "GAGAL" };

/** Format a report as stable plain text for copying into a bug report. */
export function formatHealthReport(report) {
  const data = report && typeof report === "object" ? report : {};
  const counts = data.counts || {};
  const storage = data.storage || {};
  const exists = (value) => (value ? "ada" : "tidak ada");
  const lines = [
    "RameRame v" + (data.version || "?") + " — " + String(data.overall || "?").toUpperCase(),
    "Waktu: " + new Date(Number(data.generatedAt) || 0).toLocaleString("id-ID"),
    "Layanan: " + (counts.total || 0) + " total, " + (counts.enabled || 0) + " aktif, "
      + (counts.disabled || 0) + " nonaktif, " + (counts.pinned || 0) + " dipin; WebView hidup: "
      + (counts.alive || 0),
    "Unduhan aktif: " + (counts.downloads || 0) + "; notifikasi tersimpan: "
      + (counts.notifications || 0),
    "Penyimpanan: folder data " + exists(storage.appDataDir)
      + "; config " + exists(storage.config)
      + "; cadangan config " + exists(storage.configBackup)
      + "; notifikasi " + exists(storage.notifications)
      + "; cadangan notifikasi " + exists(storage.notificationsBackup)
      + "; ukuran config " + formatBytes(storage.configBytes)
      + "; ukuran notifikasi " + formatBytes(storage.notificationsBytes)
      + "; log " + formatBytes(storage.logBytes),
    ...(data.updateCheck && Number(data.updateCheck.at) > 0
      ? ["Pemeriksaan pembaruan: "
        + (data.updateCheck.ok ? "berhasil" : "gagal")
        + " " + new Date(Number(data.updateCheck.at)).toLocaleString("id-ID")
        + (data.updateCheck.message ? " — " + data.updateCheck.message : "")]
      : []),
    "",
    "Pemeriksaan:",
    ...(Array.isArray(data.checks) ? data.checks : []).map((check) =>
      "- [" + (LABELS[check.level] || "?") + "] " + (check.title || check.id || "?")
        + ": " + (check.detail || "")),
    "",
    "Kesalahan terbaru:",
    ...(Array.isArray(data.errors) && data.errors.length
      ? data.errors.slice(0, 5).map((error) =>
        "- " + new Date(Number(error.at) || 0).toLocaleString("id-ID") + " "
          + (error.scope || "aksi") + ": " + (error.message || "tidak diketahui"))
      : ["- Tidak ada"]),
  ];
  return lines.join("\n");
}
