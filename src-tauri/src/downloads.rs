use crate::state::AppState;
use crate::util::now_ms;
use serde::Serialize;
use tauri::webview::DownloadEvent;
use tauri::{AppHandle, Emitter, Manager, State, Webview};

#[cfg(target_os = "windows")]
pub struct DlOperation(
    pub webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2DownloadOperation,
);
#[cfg(target_os = "windows")]
unsafe impl Send for DlOperation {}
#[cfg(target_os = "windows")]
unsafe impl Sync for DlOperation {}

#[cfg(not(target_os = "windows"))]
pub struct DlOperation;
#[cfg(not(target_os = "windows"))]
unsafe impl Send for DlOperation {}
#[cfg(not(target_os = "windows"))]
unsafe impl Sync for DlOperation {}

pub struct DlOp {
    pub op: DlOperation,
    pub source: String,
    pub last_emit_ms: u64,
    pub last_received: i64,
}

#[derive(Clone, Serialize)]
pub struct Progress {
    pub id: String,
    pub source: String,
    pub name: String,
    pub path: String,
    pub received: i64,
    pub total: i64,
    pub status: String,
    pub can_resume: bool,
    pub reason: String,
}

/// Native Save As is the only writer of a final path. The observer below
/// never calls SetResultFilePath/SetHandled/SetCancel.
pub fn handler(
    app: AppHandle,
    dir: std::sync::Arc<std::sync::Mutex<std::path::PathBuf>>,
    source: String,
) -> impl Fn(tauri::Webview, DownloadEvent) -> bool + Send + Sync + 'static {
    move |_webview, event| match event {
        DownloadEvent::Requested { destination, .. } => {
            let suggested = destination
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| "ramerame-download".to_string());
            let mut dialog = rfd::FileDialog::new().set_file_name(&suggested);
            let start = dir.lock().unwrap().clone();
            if !start.as_os_str().is_empty() {
                dialog = dialog.set_directory(&start);
            }
            match dialog.save_file() {
                Some(path) => {
                    if let Some(parent) = path.parent() {
                        *dir.lock().unwrap() = parent.to_path_buf();
                    }
                    let name = path
                        .file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or(suggested);
                    *destination = path;
                    let _ = app.emit_to("ui", "download-started", name);
                    true
                }
                None => false,
            }
        }
        DownloadEvent::Finished { path, success, .. } => {
            let saved = if success {
                path.as_ref().map(|p| p.to_string_lossy().into_owned())
            } else {
                None
            };
            let _ = app.emit_to("ui", "download-finished", (saved, source.clone(), success));
            true
        }
        _ => true,
    }
}

#[cfg(target_os = "windows")]
pub fn attach_observer(app: &AppHandle, webview: &Webview, source: &str) {
    use webview2_com::DownloadStartingEventHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2, ICoreWebView2_4};
    use windows::core::Interface;

    let label = webview.label().to_string();
    let state = app.state::<AppState>();
    {
        let mut guard = state.downloads.lock().unwrap();
        if !guard.observed.insert(label.clone()) {
            return;
        }
    }
    let handler_app = app.clone();
    let handler_source = source.to_string();
    let _ = webview.with_webview(move |platform| {
        let controller = platform.controller();
        let core: ICoreWebView2 = match unsafe { controller.CoreWebView2() } {
            Ok(core) => core,
            Err(_) => {
                handler_app
                    .state::<AppState>()
                    .downloads
                    .lock()
                    .unwrap()
                    .observed
                    .remove(&label);
                return;
            }
        };
        let core4: ICoreWebView2_4 = match core.cast() {
            Ok(core4) => core4,
            Err(_) => {
                handler_app
                    .state::<AppState>()
                    .downloads
                    .lock()
                    .unwrap()
                    .observed
                    .remove(&label);
                return;
            }
        };
        let fail_app = handler_app.clone();
        let handler = DownloadStartingEventHandler::create(Box::new(move |_sender, args| {
            let Some(args) = args else { return Ok(()) };
            let op = unsafe { args.DownloadOperation() }?;
            register(&handler_app, &handler_source, op);
            Ok(())
        }));
        let mut token = Default::default();
        if unsafe { core4.add_DownloadStarting(&handler, &mut token) }.is_err() {
            fail_app
                .state::<AppState>()
                .downloads
                .lock()
                .unwrap()
                .observed
                .remove(&label);
        }
    });
}

#[cfg(not(target_os = "windows"))]
pub fn attach_observer(_app: &AppHandle, _webview: &Webview, _source: &str) {}

#[cfg(target_os = "windows")]
fn register(
    app: &AppHandle,
    source: &str,
    op: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2DownloadOperation,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::{BytesReceivedChangedEventHandler, StateChangedEventHandler};
    use windows::core::BOOL;

    let state = app.state::<AppState>();
    let id = {
        let mut guard = state.downloads.lock().unwrap();
        let seq = guard.seq.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
        let id = format!("dl-{seq}");
        guard.ops.insert(
            id.clone(),
            DlOp {
                op: DlOperation(op.clone()),
                source: source.to_string(),
                last_emit_ms: 0,
                last_received: -1,
            },
        );
        id
    };
    let progress_app = app.clone();
    let progress_id = id.clone();
    let progress = BytesReceivedChangedEventHandler::create(Box::new(move |sender, _args| {
        if sender.is_some() {
            emit_progress(&progress_app, &progress_id, false);
        }
        Ok(())
    }));
    let mut token = Default::default();
    let _ = unsafe { op.add_BytesReceivedChanged(&progress, &mut token) };

    let state_app = app.clone();
    let state_id = id.clone();
    let on_state = StateChangedEventHandler::create(Box::new(move |sender, _args| {
        let Some(op) = sender else { return Ok(()) };
        let mut st = COREWEBVIEW2_DOWNLOAD_STATE::default();
        if unsafe { op.State(&mut st) }.is_err() {
            return Ok(());
        }
        if st == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS {
            emit_progress(&state_app, &state_id, false);
            return Ok(());
        }
        emit_progress(&state_app, &state_id, true);
        if st == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED {
            remove(&state_app, &state_id);
            settle_popup_close(&state_app);
            return Ok(());
        }
        let mut reason = Default::default();
        let _ = unsafe { op.InterruptReason(&mut reason) };
        if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED {
            remove(&state_app, &state_id);
        } else if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED {
            // Keep the handle: Lanjut resumes this exact operation.
        } else {
            let mut can = BOOL::default();
            let _ = unsafe { op.CanResume(&mut can) };
            if !can.as_bool() {
                remove(&state_app, &state_id);
            }
        }
        settle_popup_close(&state_app);
        Ok(())
    }));
    let mut token = Default::default();
    let _ = unsafe { op.add_StateChanged(&on_state, &mut token) };
}

pub fn remove(app: &AppHandle, id: &str) {
    app.state::<AppState>()
        .downloads
        .lock()
        .unwrap()
        .ops
        .remove(id);
}

/// A deferred popup close completes when its last download leaves ops.
pub fn settle_popup_close(app: &AppHandle) {
    let state = app.state::<AppState>();
    // One critical section: three separate locks here only added
    // contention on the download-event thread.
    let should_close = {
        let guard = state.downloads.lock().unwrap();
        if !guard
            .popup_close_deferred
            .load(std::sync::atomic::Ordering::SeqCst)
        {
            false
        } else if guard.ops.values().any(|e| e.source == "link-popup") {
            false
        } else {
            guard
                .popup_close_deferred
                .store(false, std::sync::atomic::Ordering::SeqCst);
            true
        }
    };
    if !should_close {
        return;
    }
    if let Some(wv) = app.get_webview("link-popup") {
        let _ = wv.close();
    }
    clear_state(app, "link-popup", "link-popup");
}

/// Drop every operation belonging to a destroyed WebView and tell the UI,
/// so no drawer row can sit on a handle that no longer exists.
pub fn clear_state(app: &AppHandle, label: &str, source: &str) {
    let state = app.state::<AppState>();
    let mut guard = state.downloads.lock().unwrap();
    guard.observed.remove(label);
    let dropped: Vec<String> = guard
        .ops
        .iter()
        .filter(|(_, e)| e.source == source)
        .map(|(id, _)| id.clone())
        .collect();
    guard.ops.retain(|_, e| e.source != source);
    drop(guard);
    for id in dropped {
        let _ = app.emit_to("ui", "download-orphaned", id);
    }
}

#[cfg(target_os = "windows")]
fn emit_progress(app: &AppHandle, id: &str, force: bool) {
    use webview2_com::take_pwstr;
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use windows::core::{BOOL, PWSTR};

    let state = app.state::<AppState>();
    let op_and_source = {
        state
            .downloads
            .lock()
            .unwrap()
            .ops
            .get(id)
            .map(|e| (e.op.0.clone(), e.source.clone()))
    };
    let Some((op, source)) = op_and_source else {
        return;
    };
    let mut received: i64 = 0;
    let mut total: i64 = -1;
    let mut st = COREWEBVIEW2_DOWNLOAD_STATE::default();
    let mut reason = Default::default();
    let mut can = BOOL::default();
    let mut raw = PWSTR::null();
    unsafe {
        let _ = op.BytesReceived(&mut received);
        let _ = op.TotalBytesToReceive(&mut total);
        let _ = op.State(&mut st);
        let _ = op.InterruptReason(&mut reason);
        let _ = op.CanResume(&mut can);
        let _ = op.ResultFilePath(&mut raw);
    }
    let path = take_pwstr(raw);
    let status = if st == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS {
        "downloading"
    } else if st == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED {
        "completed"
    } else if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED {
        "paused"
    } else if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED {
        "cancelled"
    } else {
        "interrupted"
    };
    let now = now_ms();
    {
        let mut guard = state.downloads.lock().unwrap();
        let Some(entry) = guard.ops.get_mut(id) else {
            return;
        };
        if !force && now.saturating_sub(entry.last_emit_ms) < 240 && received != total {
            return;
        }
        entry.last_emit_ms = now;
        entry.last_received = received;
    }
    let name = std::path::Path::new(&path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let _ = app.emit_to(
        "ui",
        "download-progress",
        Progress {
            id: id.to_string(),
            source,
            name,
            path,
            received,
            total,
            status: status.to_string(),
            can_resume: can.as_bool(),
            reason: if status == "interrupted" {
                reason_label(reason)
            } else {
                String::new()
            },
        },
    );
}

#[cfg(target_os = "windows")]
fn reason_label(
    reason: webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON,
) -> String {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    let text = if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NETWORK_DISCONNECTED
        || reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NETWORK_FAILED
        || reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NETWORK_SERVER_DOWN
        || reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_NETWORK_TIMEOUT
    {
        "Jaringan bermasalah"
    } else if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_FILE_NO_SPACE {
        "Ruang disk habis"
    } else if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_FILE_ACCESS_DENIED {
        "Akses berkas ditolak"
    } else if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_FILE_MALICIOUS {
        "Diblokir pemeriksaan keamanan"
    } else {
        "Terputus"
    };
    text.to_string()
}

#[cfg(target_os = "windows")]
fn with_op<F>(state: &AppState, id: &str, f: F) -> Result<(), String>
where
    F: Fn(
        &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2DownloadOperation,
    ) -> Result<(), String>,
{
    let op = state
        .downloads
        .lock()
        .unwrap()
        .ops
        .get(id)
        .map(|e| e.op.0.clone());
    match op {
        Some(op) => f(&op),
        None => Err("Unduhan sudah tidak berjalan.".to_string()),
    }
}

/// A failed COM call means no terminal event will arrive: drop the entry
/// and settle a deferred popup close in the same place.
fn finish_failure(app: &AppHandle, id: &str, result: Result<(), String>) -> Result<(), String> {
    if result.is_err() {
        remove(app, id);
        settle_popup_close(app);
    }
    result
}

#[tauri::command]
pub fn download_cancel(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let result = with_op(&state, &id, |op| {
            unsafe { op.Cancel() }.map_err(|e| e.to_string())
        });
        finish_failure(&app, &id, result)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state, id);
        Err("Unduhan tidak didukung di platform ini.".to_string())
    }
}

#[tauri::command]
pub fn download_pause(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let result = with_op(&state, &id, |op| {
            unsafe { op.Pause() }.map_err(|e| e.to_string())
        });
        finish_failure(&app, &id, result)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state, id);
        Err("Unduhan tidak didukung di platform ini.".to_string())
    }
}

#[tauri::command]
pub fn download_resume(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let result = with_op(&state, &id, |op| {
            unsafe { op.Resume() }.map_err(|e| e.to_string())
        });
        finish_failure(&app, &id, result)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state, id);
        Err("Unduhan tidak didukung di platform ini.".to_string())
    }
}

#[tauri::command]
pub fn download_live_ids(state: State<'_, AppState>) -> Vec<String> {
    state
        .downloads
        .lock()
        .unwrap()
        .ops
        .keys()
        .cloned()
        .collect()
}

#[tauri::command]
pub fn download_forget(app: AppHandle, state: State<'_, AppState>, id: String) {
    if state.downloads.lock().unwrap().ops.remove(&id).is_some() {
        let _ = app.emit_to("ui", "download-orphaned", id);
        settle_popup_close(&app);
    }
}

#[tauri::command]
pub fn files_exist(paths: Vec<String>) -> Vec<bool> {
    paths
        .iter()
        .map(|p| std::path::Path::new(p).is_file())
        .collect()
}
