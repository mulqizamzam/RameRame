use crate::core::{cap_notices, record_notice, Notice, NoticeOutcome, MAX_NOTICES};
use crate::state::AppState;
use crate::util::{atomic_write, debounced, now_ms};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StoredNotice {
    pub service_id: String,
    pub title: String,
    pub body: String,
    pub at_ms: u64,
    #[serde(default)]
    pub tag: String,
}

impl From<StoredNotice> for Notice {
    fn from(n: StoredNotice) -> Self {
        Notice {
            service_id: n.service_id,
            title: n.title,
            body: n.body,
            tag: n.tag,
            at_ms: n.at_ms,
        }
    }
}

impl From<Notice> for StoredNotice {
    fn from(n: Notice) -> Self {
        StoredNotice {
            service_id: n.service_id,
            title: n.title,
            body: n.body,
            tag: n.tag,
            at_ms: n.at_ms,
        }
    }
}

fn path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| d.join("notifications.json"))
}

fn bounded(value: &serde_json::Value, key: &str, max: usize) -> String {
    value
        .get(key)
        .and_then(|v| v.as_str())
        .map(|s| s.chars().take(max).collect())
        .unwrap_or_default()
}

pub fn load(app: &AppHandle) -> Vec<Notice> {
    let Some(text) = path(app).and_then(|p| std::fs::read_to_string(p).ok()) else {
        return Vec::new();
    };
    let Ok(raw) = serde_json::from_str::<Vec<StoredNotice>>(&text) else {
        return Vec::new();
    };
    let mut list = Vec::new();
    for note in raw {
        let _ = record_notice(&mut list, note.into());
    }
    cap_notices(&mut list, MAX_NOTICES);
    list
}

pub fn persist(app: &AppHandle, state: &AppState) {
    let Some(path) = path(app) else { return };
    let stored: Vec<StoredNotice> = state
        .notices
        .lock()
        .unwrap()
        .items
        .iter()
        .cloned()
        .map(StoredNotice::from)
        .collect();
    let text = serde_json::to_string(&stored).unwrap_or_else(|_| "[]".to_string());
    if atomic_write(&path, &text).is_err() {
        crate::util::log("WARN", "notifications-write-failed");
    }
}

/// Cancel pending debounced writes and persist synchronously at exit.
pub fn flush(app: &AppHandle, state: &AppState) {
    state
        .notif_save_gen
        .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    persist(app, state);
}

pub fn schedule_persist(app: &AppHandle, state: &AppState) {
    let handle = app.clone();
    debounced(state.notif_save_gen.clone(), 400, move || {
        let state = handle.state::<AppState>();
        persist(&handle, &state);
    });
}

/// Parse an untrusted bridge message. Only the three documented report
/// shapes are accepted; everything else is ignored without side effects.
pub fn handle_message(app: &AppHandle, state: &AppState, id: &str, text: &str) {
    if text.len() > 8192 {
        return;
    }
    let Ok(v) = serde_json::from_str::<serde_json::Value>(text) else {
        return;
    };
    if v.get("v").and_then(|x| x.as_u64()) != Some(1) {
        return;
    }
    match v.get("t").and_then(|x| x.as_str()) {
        Some("notif") => {
            let note = Notice {
                service_id: id.to_string(),
                title: bounded(&v, "title", 300),
                body: bounded(&v, "body", 1000),
                tag: bounded(&v, "tag", 200),
                at_ms: now_ms(),
            };
            let outcome = {
                let mut guard = state.notices.lock().unwrap();
                let out = record_notice(&mut guard.items, note.clone());
                cap_notices(&mut guard.items, MAX_NOTICES);
                out
            };
            // Added and Replaced both need to reach the UI; a tag update
            // replaces the existing card instead of being silently ignored.
            if outcome != NoticeOutcome::Dropped {
                let _ = app.emit_to(
                    "ui",
                    "notif-added",
                    serde_json::json!({
                        "service_id": &note.service_id,
                        "title": &note.title,
                        "body": &note.body,
                        "at_ms": note.at_ms,
                        "tag": &note.tag,
                    }),
                );
            }
            if outcome != NoticeOutcome::Dropped {
                schedule_persist(app, state);
            }
        }
        Some("hello") => {}
        Some("pagepointer") => {
            if state.layout.lock().unwrap().drawer_open {
                let _ = app.emit_to("ui", "page-pointer", ());
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn notifications_list(state: State<'_, AppState>) -> Vec<StoredNotice> {
    let guard = state.notices.lock().unwrap();
    guard
        .items
        .iter()
        .rev()
        .cloned()
        .map(StoredNotice::from)
        .collect()
}

#[tauri::command]
pub fn notifications_clear(app: AppHandle, state: State<'_, AppState>) {
    state.notices.lock().unwrap().items.clear();
    persist(&app, &state);
}
