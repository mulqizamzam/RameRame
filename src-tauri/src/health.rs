use crate::core::id_from_label;
use crate::state::AppState;
use crate::util::{backup_path, log_path};
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Manager};

/// Bounded, local-only health facts. No page content, URLs, or credentials.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct StorageHealth {
    pub app_data_dir: bool,
    pub config: bool,
    pub config_backup: bool,
    pub notifications: bool,
    pub notifications_backup: bool,
    pub config_bytes: u64,
    pub config_backup_bytes: u64,
    pub notifications_bytes: u64,
    pub notifications_backup_bytes: u64,
    pub log_bytes: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct HealthSnapshot {
    pub version: String,
    pub config_rev: u64,
    pub alive_services: Vec<String>,
    pub active_service: Option<String>,
    pub companion_service: Option<String>,
    pub pinned_count: usize,
    pub max_alive: usize,
    pub bridge_attached: usize,
    pub downloads_active: usize,
    pub notifications_count: usize,
    pub tray_ready: bool,
    pub split_mode: bool,
    pub split_gate: bool,
    pub lock_configured: bool,
    pub app_locked: bool,
    pub storage: StorageHealth,
}

fn file_len(path: &Path) -> u64 {
    std::fs::metadata(path).map(|meta| meta.len()).unwrap_or(0)
}

fn config_revision(text: Option<&str>) -> u64 {
    text.map(crate::config::revision).unwrap_or(0)
}

pub fn storage_for(dir: &Path) -> StorageHealth {
    let config = dir.join("config.json");
    let config_backup = backup_path(&config);
    let notifications = dir.join("notifications.json");
    let notifications_backup = backup_path(&notifications);
    StorageHealth {
        app_data_dir: dir.is_dir(),
        config: config.is_file(),
        config_backup: config_backup.is_file(),
        notifications: notifications.is_file(),
        notifications_backup: notifications_backup.is_file(),
        config_bytes: file_len(&config),
        config_backup_bytes: file_len(&config_backup),
        notifications_bytes: file_len(&notifications),
        notifications_backup_bytes: file_len(&notifications_backup),
        log_bytes: file_len(&log_path(dir)),
    }
}

/// Read authoritative shell state without mutating files or emitting events.
pub fn snapshot(app: &AppHandle, state: &AppState) -> HealthSnapshot {
    let (alive_services, active_service, companion_service, pinned_count, max_alive) = {
        let guard = state.services.lock().unwrap();
        (
            guard
                .alive_mru
                .iter()
                .map(|label| id_from_label(label).to_string())
                .collect(),
            guard
                .active
                .as_deref()
                .map(|label| id_from_label(label).to_string()),
            guard
                .companion
                .as_deref()
                .map(|label| id_from_label(label).to_string()),
            guard.pinned.len(),
            guard.max_alive,
        )
    };
    let bridge_attached = state.bridge.lock().unwrap().attached.len();
    let downloads_active = state.downloads.lock().unwrap().ops.len();
    let notifications_count = state.notices.lock().unwrap().items.len();
    let (split_mode, split_gate) = {
        let guard = state.layout.lock().unwrap();
        (guard.split_mode, guard.gate_ok)
    };
    let (lock_configured, app_locked) = {
        let guard = state.lock.lock().unwrap();
        (guard.configured, guard.app_locked)
    };
    let storage = app
        .path()
        .app_data_dir()
        .ok()
        .map(|dir| storage_for(&dir))
        .unwrap_or_default();
    let config_rev = config_revision(crate::config::load_text(app).as_deref());
    HealthSnapshot {
        version: env!("CARGO_PKG_VERSION").to_string(),
        config_rev,
        alive_services,
        active_service,
        companion_service,
        pinned_count,
        max_alive,
        bridge_attached,
        downloads_active,
        notifications_count,
        tray_ready: state
            .flags
            .tray_ready
            .load(std::sync::atomic::Ordering::Relaxed),
        split_mode,
        split_gate,
        lock_configured,
        app_locked,
        storage,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_health_reports_presence_and_sizes() {
        let dir = std::env::temp_dir().join(format!(
            "ramerame-health-{}-{}",
            std::process::id(),
            crate::util::now_ms()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("config.json"), "abc").unwrap();
        std::fs::write(backup_path(&dir.join("config.json")), "backup").unwrap();
        std::fs::write(log_path(&dir), "x").unwrap();
        let facts = storage_for(&dir);
        assert!(facts.app_data_dir);
        assert!(facts.config);
        assert!(facts.config_backup);
        assert_eq!(facts.config_bytes, 3);
        assert_eq!(facts.config_backup_bytes, 6);
        assert!(!facts.notifications);
        assert!(!facts.notifications_backup);
        assert_eq!(facts.log_bytes, 1);
        let _ = std::fs::remove_dir_all(&dir);
        assert!(!storage_for(&dir).app_data_dir);
    }

    #[test]
    fn config_revision_reads_valid_snapshots() {
        assert_eq!(config_revision(None), 0);
        assert_eq!(config_revision(Some("not json")), 0);
        assert_eq!(config_revision(Some(r#"{"rev":12,"data":{}}"#)), 12);
    }
}
