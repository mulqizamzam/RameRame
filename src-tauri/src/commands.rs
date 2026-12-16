use crate::config;
use crate::core::{clamp_split_ratio, label_for, valid_id, valid_url, DIVIDER_W, SIDEBAR_W};
use crate::layout;
use crate::lifecycle;
use crate::state::AppState;
use tauri::{AppHandle, Emitter, Manager, State};

#[tauri::command]
pub async fn switch_service(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    url: String,
) -> Result<(), String> {
    lifecycle::switch(&app, &state, &id, &url)
}

#[tauri::command]
pub async fn start_service_hidden(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    url: String,
) -> Result<(), String> {
    lifecycle::start_hidden(&app, &state, &id, &url)
}

#[tauri::command]
pub fn set_services_visible(app: AppHandle, state: State<'_, AppState>, visible: bool) {
    state.layout.lock().unwrap().services_hidden = !visible;
    let link_open = state
        .link_open_flag
        .load(std::sync::atomic::Ordering::SeqCst);
    if !visible || link_open {
        for wv in app.webviews().values() {
            let label = wv.label();
            if label.starts_with("service-") {
                let _ = wv.hide();
            } else if label == "link-popup" {
                if visible && link_open {
                    let _ = wv.show();
                } else {
                    let _ = wv.hide();
                }
            }
        }
        return;
    }
    layout::apply(&app, &state);
}

#[tauri::command]
pub fn set_drawer_open(app: AppHandle, state: State<'_, AppState>, open: bool) {
    state.layout.lock().unwrap().drawer_open = open;
    layout::apply(&app, &state);
}

#[tauri::command]
pub fn close_service(app: AppHandle, state: State<'_, AppState>, id: String) {
    lifecycle::close_service(&app, &state, &id, true);
}

#[tauri::command]
pub fn close_webview(app: AppHandle, state: State<'_, AppState>, id: String) {
    lifecycle::close_service(&app, &state, &id, false);
}

#[tauri::command]
pub fn set_pinned(app: AppHandle, state: State<'_, AppState>, id: String, pinned: bool) {
    {
        let mut guard = state.services.lock().unwrap();
        if pinned {
            guard.pinned.insert(id);
        } else {
            guard.pinned.remove(&id);
        }
    }
    if !pinned {
        lifecycle::switch_evict(&app, &state);
    }
}

#[tauri::command]
pub fn set_max_alive(app: AppHandle, state: State<'_, AppState>, max: usize) {
    state.services.lock().unwrap().max_alive = max;
    lifecycle::switch_evict(&app, &state);
}

#[tauri::command]
pub fn set_service_zoom(app: AppHandle, state: State<'_, AppState>, id: String, scale: f64) {
    state
        .services
        .lock()
        .unwrap()
        .zoom
        .insert(id.clone(), scale);
    if let Some(wv) = app.get_webview(&label_for(&id)) {
        let _ = wv.set_zoom(scale);
    }
}

#[tauri::command]
pub fn set_service_notif(state: State<'_, AppState>, id: String, mode: String) {
    let mode = match mode.as_str() {
        "default" | "deny" => mode,
        _ => "allow".to_string(),
    };
    state.policies.lock().unwrap().notif.insert(id, mode);
}

#[tauri::command]
pub fn set_service_media(state: State<'_, AppState>, id: String, mode: String) {
    let mode = match mode.as_str() {
        "default" | "deny" => mode,
        _ => "allow".to_string(),
    };
    state.policies.lock().unwrap().media.insert(id, mode);
}

#[tauri::command]
pub fn set_global_mute(app: AppHandle, state: State<'_, AppState>, muted: bool) {
    let flipped = {
        let mut guard = state.policies.lock().unwrap();
        let flipped = guard.global_mute != muted;
        guard.global_mute = muted;
        flipped
    };
    if flipped {
        lifecycle::refresh_tray(&app, &state);
    }
}

#[tauri::command]
pub fn split_enter(app: AppHandle, state: State<'_, AppState>, ratio: f64) {
    let mut layout_guard = state.layout.lock().unwrap();
    layout_guard.split_ratio = ratio;
    layout_guard.split_mode = true;
    state.services.lock().unwrap().companion_picking = false;
    drop(layout_guard);
    layout::apply(&app, &state);
}

#[tauri::command]
pub fn split_exit(app: AppHandle, state: State<'_, AppState>) {
    state.layout.lock().unwrap().split_mode = false;
    state.services.lock().unwrap().companion_picking = false;
    layout::apply(&app, &state);
}

#[tauri::command]
pub async fn split_set_companion(
    app: AppHandle,
    state: State<'_, AppState>,
    id: Option<String>,
    url: Option<String>,
) -> Result<(), String> {
    let Some(window) = state.window.lock().unwrap().clone() else {
        return Err("main window missing".into());
    };
    if let (Some(id), Some(url)) = (id, url) {
        if !valid_id(&id) || !valid_url(&url) {
            return Err("invalid service".into());
        }
        let label = label_for(&id);
        if app.get_webview(&label).is_none() {
            lifecycle::create_service(&app, &state, &window, &id, &url)?;
            if let Some(wv) = app.get_webview(&label) {
                let zoom = state
                    .services
                    .lock()
                    .unwrap()
                    .zoom
                    .get(&id)
                    .copied()
                    .unwrap_or(1.0);
                let _ = wv.set_zoom(zoom);
            }
        }
        crate::bridge::ensure_attached(&app, &state, &id);
        let mut guard = state.services.lock().unwrap();
        guard.companion = Some(label.clone());
        guard.companion_picking = false;
        guard.alive_mru.retain(|l| l != &label);
        guard.alive_mru.insert(0, label);
    } else {
        state.services.lock().unwrap().companion = None;
        state.services.lock().unwrap().companion_picking = false;
    }
    layout::apply(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn split_set_picking(app: AppHandle, state: State<'_, AppState>, picking: bool) {
    state.services.lock().unwrap().companion_picking = picking;
    layout::apply(&app, &state);
}

#[tauri::command]
pub fn split_swap(app: AppHandle, state: State<'_, AppState>) {
    let (active, companion) = {
        let guard = state.services.lock().unwrap();
        (guard.active.clone(), guard.companion.clone())
    };
    if let (Some(a), Some(c)) = (active, companion) {
        let mut guard = state.services.lock().unwrap();
        guard.active = Some(c);
        guard.companion = Some(a);
        guard.companion_picking = false;
    }
    layout::apply(&app, &state);
}

#[tauri::command]
pub fn split_set_ratio(app: AppHandle, state: State<'_, AppState>, ratio: f64) {
    state.layout.lock().unwrap().split_ratio = ratio.clamp(0.05, 0.95);
    layout::apply(&app, &state);
}

#[tauri::command]
pub fn split_gate(state: State<'_, AppState>) -> bool {
    state
        .window
        .lock()
        .unwrap()
        .as_ref()
        .map(layout::gate)
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn left_button_down() -> bool {
    extern "system" {
        fn GetAsyncKeyState(v_key: i32) -> i16;
    }
    const VK_LBUTTON: i32 = 0x01;
    (unsafe { GetAsyncKeyState(VK_LBUTTON) } as u16 & 0x8000) != 0
}

#[cfg(not(target_os = "windows"))]
fn left_button_down() -> bool {
    false
}

/// Poll at 30 ms rather than every frame: native WebViews swallow the
/// pointer-up, so the global key state is still the only reliable end.
#[tauri::command]
pub fn split_drag_start(app: AppHandle, state: State<'_, AppState>) {
    let dragging = {
        let guard = state.layout.lock().unwrap();
        if guard
            .split_dragging
            .swap(true, std::sync::atomic::Ordering::SeqCst)
        {
            return;
        }
        guard.split_dragging.clone()
    };
    std::thread::spawn(move || {
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(120);
        loop {
            std::thread::sleep(std::time::Duration::from_millis(30));
            let state = app.state::<AppState>();
            let stop = !dragging.load(std::sync::atomic::Ordering::SeqCst)
                || !left_button_down()
                || !state.layout.lock().unwrap().split_mode
                || std::time::Instant::now() > deadline;
            if stop {
                dragging.store(false, std::sync::atomic::Ordering::SeqCst);
                let ratio = state.layout.lock().unwrap().split_ratio;
                let _ = app.emit_to("ui", "split-drag-end", ratio);
                return;
            }
            let Some(window) = state.window.lock().unwrap().clone() else {
                continue;
            };
            let Ok(pos) = window.cursor_position() else {
                continue;
            };
            let scale = window.scale_factor().unwrap_or(1.0);
            if scale <= 0.0 {
                continue;
            }
            let (inner_w, _) = layout::logical_size(&window);
            let content_w = inner_w - SIDEBAR_W;
            if content_w <= DIVIDER_W + 2.0 {
                continue;
            }
            let x = pos.x as f64 / scale - SIDEBAR_W;
            let ratio = clamp_split_ratio(x / (content_w - DIVIDER_W), content_w);
            let changed = {
                let mut guard = state.layout.lock().unwrap();
                let changed = (guard.split_ratio - ratio).abs() > 0.0005;
                if changed {
                    guard.split_ratio = ratio;
                }
                changed
            };
            if changed {
                layout::apply(&app, &state);
                let _ = app.emit_to("ui", "split-ratio", ratio);
            }
        }
    });
}

#[tauri::command]
pub async fn open_link_popup(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
) -> Result<(), String> {
    lifecycle::open_popup(&app, &state, &url)
}

#[tauri::command]
pub fn close_link_popup(app: AppHandle, state: State<'_, AppState>) {
    lifecycle::close_popup(&app, &state);
}

#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|e| e.to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("only http/https links can be opened externally".into());
    }
    std::process::Command::new("explorer")
        .arg(parsed.as_str())
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn run_installer(app: AppHandle, path: String) -> Result<(), String> {
    let p = std::path::PathBuf::from(&path);
    let is_exe = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("exe"))
        .unwrap_or(false);
    if !is_exe || !p.is_file() {
        return Err("installer file not found".into());
    }
    if let Some(window) = app.get_window("main") {
        lifecycle::save_window_state(&app, &window);
    }
    std::process::Command::new(&p)
        .spawn()
        .map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub fn alive_services(state: State<'_, AppState>) -> Vec<String> {
    state.services.lock().unwrap().alive_mru.clone()
}

#[tauri::command]
pub fn tray_ready(state: State<'_, AppState>) -> bool {
    state
        .flags
        .tray_ready
        .load(std::sync::atomic::Ordering::Relaxed)
}

#[tauri::command]
pub fn reload_service(app: AppHandle, state: State<'_, AppState>) {
    if let Some(label) = state.services.lock().unwrap().active.clone() {
        if let Some(wv) = app.get_webview(&label) {
            let _ = wv.reload();
        }
    }
}

#[tauri::command]
pub fn reveal_file(path: String) -> Result<(), String> {
    std::process::Command::new("explorer")
        .arg(format!("/select,\"{path}\""))
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn open_file(path: String) -> Result<(), String> {
    let p = std::path::PathBuf::from(&path);
    if !p.is_file() {
        return Err("file not found".into());
    }
    #[cfg(target_os = "windows")]
    {
        use windows::core::{w, PCWSTR};
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        let result = unsafe {
            ShellExecuteW(
                None,
                w!("open"),
                PCWSTR(wide.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        if (result.0 as isize) <= 32 {
            return Err("could not open file".into());
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = p;
        Err("windows only".into())
    }
}

#[tauri::command]
pub fn set_adblock_script(state: State<'_, AppState>, script: String) {
    state.adblock.lock().unwrap().script = script;
}

#[tauri::command]
pub fn set_adblock_enabled(state: State<'_, AppState>, enabled: bool) {
    state.adblock.lock().unwrap().enabled = enabled;
}

#[tauri::command]
pub fn load_config(app: AppHandle) -> Option<String> {
    config::load_text(&app)
}

#[tauri::command]
pub fn save_config(app: AppHandle, data: String) -> Result<(), String> {
    config::save_snapshot(&app, &data)
}

#[tauri::command]
pub fn export_config(data: String) -> Result<bool, String> {
    let Some(path) = rfd::FileDialog::new()
        .set_file_name("ramerame-config.json")
        .add_filter("JSON", &["json"])
        .save_file()
    else {
        return Ok(false);
    };
    std::fs::write(path, data).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub fn import_config() -> Result<Option<String>, String> {
    let Some(path) = rfd::FileDialog::new()
        .add_filter("JSON", &["json"])
        .pick_file()
    else {
        return Ok(None);
    };
    let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    if size > 16 * 1024 * 1024 {
        return Err("Berkas terlalu besar (maks 16 MB).".to_string());
    }
    std::fs::read_to_string(path)
        .map(Some)
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
const AUTOSTART_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(target_os = "windows")]
const AUTOSTART_VALUE: &str = "RameRame";

#[tauri::command]
pub fn autostart_status() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let output = std::process::Command::new("reg")
            .args(["query", AUTOSTART_KEY, "/v", AUTOSTART_VALUE])
            .output()
            .map_err(|e| e.to_string())?;
        Ok(output.status.success())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let value = format!("\"{}\"", exe.display());
            let status = std::process::Command::new("reg")
                .args([
                    "add",
                    AUTOSTART_KEY,
                    "/v",
                    AUTOSTART_VALUE,
                    "/t",
                    "REG_SZ",
                    "/d",
                    &value,
                    "/f",
                ])
                .status()
                .map_err(|e| e.to_string())?;
            if !status.success() {
                return Err("Gagal menulis entri autostart.".to_string());
            }
            crate::util::log("INFO", "autostart-enabled");
        } else {
            let output = std::process::Command::new("reg")
                .args(["delete", AUTOSTART_KEY, "/v", AUTOSTART_VALUE, "/f"])
                .output()
                .map_err(|e| e.to_string())?;
            if !output.status.success() && autostart_status()? {
                return Err("Gagal menghapus entri autostart.".to_string());
            }
            crate::util::log("INFO", "autostart-disabled");
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Err("Mulai otomatis hanya tersedia di Windows.".to_string())
    }
}

#[tauri::command]
pub fn read_config_backup(app: AppHandle) -> Result<Option<String>, String> {
    let Some(primary) = crate::config::path(&app) else {
        return Ok(None);
    };
    let backup = crate::util::backup_path(&primary);
    let text = match std::fs::read_to_string(&backup) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.to_string()),
    };
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|_| "Cadangan konfigurasi tidak valid.".to_string())?;
    if value
        .get("data")
        .and_then(|data| data.as_object())
        .is_none()
    {
        return Err("Cadangan konfigurasi tidak memiliki data.".to_string());
    }
    Ok(Some(text))
}

#[tauri::command]
pub fn open_data_dir(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "Folder data aplikasi tidak tersedia.".to_string())?;
    if !dir.is_dir() {
        return Err("Folder data aplikasi belum tersedia.".to_string());
    }
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut command = std::process::Command::new("explorer");
        command.arg(&dir);
        command
    };
    #[cfg(not(target_os = "windows"))]
    let mut command = {
        let mut command = std::process::Command::new("xdg-open");
        command.arg(&dir);
        command
    };
    command.spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn profile_size(app: AppHandle, id: String) -> Result<u64, String> {
    if !valid_id(&id) {
        return Err("Id layanan tidak valid.".to_string());
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "Folder data aplikasi tidak tersedia.".to_string())?;
    let profile = dir.join("profiles").join(&id);
    if !profile.is_dir() {
        return Ok(0);
    }
    Ok(crate::util::directory_size(&profile))
}

#[tauri::command]
pub fn app_health(app: AppHandle, state: State<'_, AppState>) -> crate::health::HealthSnapshot {
    crate::health::snapshot(&app, &state)
}
