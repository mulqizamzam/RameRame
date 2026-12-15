use crate::core::{newer_snapshot, Snapshot};
use crate::util::{atomic_write, backup_path};
use std::sync::{Mutex, MutexGuard};
use tauri::{AppHandle, Manager};

// save_snapshot and write_lock_value both read-modify-write config.json.
// Serializing them prevents one writer from dropping the other's newer field.
static CONFIG_IO_LOCK: Mutex<()> = Mutex::new(());

fn lock_config() -> MutexGuard<'static, ()> {
    CONFIG_IO_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Exact on-disk contract: config.json is { rev, data: { key: string } }.
/// The lock credential lives under the reserved top-level key and is
/// never part of the UI's key mirror.
pub const CFG_KEYS: &[&str] = &[
    "ramerame.services",
    "ramerame.pinned",
    "ramerame.disabled",
    "ramerame.groups",
    "ramerame.showNames",
    "ramerame.lastActive",
    "ramerame.onboarded",
    "ramerame.zoom",
    "ramerame.zoomByService",
    "ramerame.maxAlive",
    "ramerame.downloads",
    "ramerame.dlSeenAt",
    "ramerame.lastUpdateCheck",
    "ramerame.iconSize",
    "ramerame.ytAdblock",
    "ramerame.ytAdblockInfo",
    "ramerame.ytAdblockScript",
    "ramerame.splitRatio",
    "ramerame.splitCompanion",
    "ramerame.splitOn",
    "ramerame.notifSeenAt",
    "ramerame.mute",
    "ramerame.lockAuto",
];

pub const LOCK_KEY: &str = "ramerame.lock";

pub fn path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| d.join("config.json"))
}

pub fn load_text(app: &AppHandle) -> Option<String> {
    let primary = path(app)?;
    // Prefer the primary, but recover from the last known-good backup
    // when it is missing or corrupted.
    let backup = backup_path(&primary);
    let primary_ok = std::fs::read_to_string(&primary)
        .ok()
        .filter(|text| serde_json::from_str::<serde_json::Value>(text).is_ok());
    if let Some(text) = primary_ok {
        return Some(text);
    }
    let recovered = std::fs::read_to_string(&backup)
        .ok()
        .filter(|text| serde_json::from_str::<serde_json::Value>(text).is_ok());
    if recovered.is_some() {
        crate::util::log("WARN", "config-recovered-from-backup");
    }
    recovered
}

fn backup_existing(path: &std::path::Path) {
    if let Ok(text) = std::fs::read_to_string(path) {
        if serde_json::from_str::<serde_json::Value>(&text).is_ok()
            && atomic_write(&backup_path(path), &text).is_err()
        {
            crate::util::log("WARN", "config-backup-failed");
        }
    }
}

pub fn load_value(app: &AppHandle) -> serde_json::Value {
    load_text(app)
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or(serde_json::Value::Null)
}

pub fn revision(text: &str) -> u64 {
    serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|v| v.get("rev").and_then(|r| r.as_u64()))
        .unwrap_or(0)
}

fn pairs(value: &serde_json::Value) -> Vec<(String, String)> {
    value
        .as_object()
        .map(|obj| {
            obj.iter()
                .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

/// Apply a remote snapshot only when it is genuinely newer; strip keys
/// that are not part of the managed contract.
pub fn apply_snapshot(local_rev: u64, incoming: &str) -> Option<Snapshot> {
    let value: serde_json::Value = serde_json::from_str(incoming).ok()?;
    let snap = Snapshot {
        rev: value.get("rev").and_then(|v| v.as_u64()).unwrap_or(0),
        data: pairs(value.get("data").unwrap_or(&serde_json::Value::Null)),
    };
    newer_snapshot(local_rev, &snap, CFG_KEYS)
}

/// UI snapshots never carry ramerame.lock; carry the existing one over.
fn merge_snapshot_for_save(
    mut incoming: serde_json::Value,
    existing_lock: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let obj = incoming.as_object_mut().ok_or("config must be an object")?;
    obj.remove(LOCK_KEY);
    if let Some(lock) = existing_lock {
        obj.insert(LOCK_KEY.to_string(), lock);
    }
    Ok(incoming)
}

/// A save from the UI may never add or replace the lock credential.
pub fn save_snapshot(app: &AppHandle, data: &str) -> Result<(), String> {
    let _guard = lock_config();
    let value: serde_json::Value = serde_json::from_str(data).map_err(|e| e.to_string())?;
    let existing = load_value(app);
    let lock = existing.get(LOCK_KEY).cloned();
    let out = merge_snapshot_for_save(value, lock)?;
    let text = serde_json::to_string(&out).map_err(|e| e.to_string())?;
    let target = path(app).ok_or("app data dir unavailable")?;
    backup_existing(&target);
    atomic_write(&target, &text)
}

pub fn lock_value(app: &AppHandle) -> Option<serde_json::Value> {
    load_value(app).get(LOCK_KEY).cloned()
}

pub fn write_lock_value(app: &AppHandle, value: Option<serde_json::Value>) -> Result<(), String> {
    let _guard = lock_config();
    let mut cfg = load_value(app);
    if !cfg.is_object() {
        cfg = serde_json::json!({});
    }
    let obj = cfg.as_object_mut().expect("config object");
    match value {
        Some(v) => {
            obj.insert(LOCK_KEY.to_string(), v);
        }
        None => {
            obj.remove(LOCK_KEY);
        }
    }
    let text = serde_json::to_string(&cfg).map_err(|e| e.to_string())?;
    let target = path(app).ok_or("app data dir unavailable")?;
    backup_existing(&target);
    atomic_write(&target, &text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ui_save_cannot_add_or_replace_the_lock() {
        let existing = serde_json::json!({"rev": 1, "kind": "dpapi"});
        let incoming = serde_json::json!({"rev": 2, "data": {"ramerame.lock": "evil"}});
        let saved = merge_snapshot_for_save(incoming.clone(), Some(existing.clone())).unwrap();
        assert_eq!(saved[LOCK_KEY], existing, "existing lock must win");
        assert_eq!(
            saved["data"][LOCK_KEY], "evil",
            "data payload is left to validation"
        );

        let saved = merge_snapshot_for_save(incoming, None).unwrap();
        assert!(
            saved.get(LOCK_KEY).is_none(),
            "a UI save must not invent a lock"
        );
    }
}
