use crate::bridge;
use crate::core::{
    eviction_victim, id_from_label, is_youtube_host, label_for, parse_unread, valid_id, valid_url,
};
use crate::downloads;
use crate::layout;
use crate::state::AppState;
use std::collections::HashSet;
use std::path::PathBuf;
use tauri::webview::{NewWindowResponse, PermissionKind, PermissionResponse, WebviewBuilder};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, Window};

const BRIDGE_SCRIPT: &str = include_str!("../../bridge/bridge.js");

#[derive(serde::Serialize, serde::Deserialize)]
pub struct WindowState {
    pub width: f64,
    pub height: f64,
    pub x: Option<f64>,
    pub y: Option<f64>,
}

fn window_state_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| d.join("window-state.json"))
}

pub fn load_window_state(app: &AppHandle) -> Option<WindowState> {
    let text = std::fs::read_to_string(window_state_path(app)?).ok()?;
    let saved: WindowState = serde_json::from_str(&text).ok()?;
    if !(900.0..=10_000.0).contains(&saved.width) || !(600.0..=10_000.0).contains(&saved.height) {
        return None;
    }
    if let (Some(x), Some(y)) = (saved.x, saved.y) {
        if !(-10_000.0..=10_000.0).contains(&x) || !(-10_000.0..=10_000.0).contains(&y) {
            return None;
        }
    }
    Some(saved)
}

/// A saved monitor layout may no longer exist (monitor unplugged or
/// changed). Center the window when too little of it is reachable.
pub fn ensure_window_visible(window: &Window) {
    let (Ok(pos), Ok(size), Ok(monitors)) = (
        window.outer_position(),
        window.outer_size(),
        window.available_monitors(),
    ) else {
        return;
    };
    let rects: Vec<(f64, f64, f64, f64)> = monitors
        .iter()
        .map(|m| {
            let p = m.position();
            let s = m.size();
            (p.x as f64, p.y as f64, s.width as f64, s.height as f64)
        })
        .collect();
    if rects.is_empty() {
        return;
    }
    if !crate::core::window_intersects_monitors(
        pos.x as f64,
        pos.y as f64,
        size.width as f64,
        size.height as f64,
        &rects,
    ) {
        let _ = window.center();
        crate::util::log("WARN", "window-state-recentered");
    }
}

pub fn save_window_state(app: &AppHandle, window: &Window) {
    let (Ok(size), Ok(pos)) = (window.inner_size(), window.outer_position()) else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let saved = WindowState {
        width: size.width as f64 / scale,
        height: size.height as f64 / scale,
        x: Some(pos.x as f64 / scale),
        y: Some(pos.y as f64 / scale),
    };
    if let Ok(text) = serde_json::to_string(&saved) {
        let _ = window_state_path(app).map(|p| crate::util::atomic_write(&p, &text));
    }
}

fn permission_response(state: &AppState, id: &str, kind: PermissionKind) -> PermissionResponse {
    let policies = state.policies.lock().unwrap();
    match kind {
        PermissionKind::Notifications => {
            if policies.global_mute {
                return PermissionResponse::Deny;
            }
            match policies.notif.get(id).map(String::as_str) {
                Some("default") => PermissionResponse::Default,
                Some("deny") => PermissionResponse::Deny,
                _ => PermissionResponse::Allow,
            }
        }
        PermissionKind::Microphone | PermissionKind::Camera => {
            match policies.media.get(id).map(String::as_str) {
                Some("default") => PermissionResponse::Default,
                Some("deny") => PermissionResponse::Deny,
                _ => PermissionResponse::Allow,
            }
        }
        _ => PermissionResponse::Default,
    }
}

/// Create one service WebView with its own on-disk profile and handlers.
pub fn create_service(
    app: &AppHandle,
    state: &AppState,
    window: &Window,
    id: &str,
    url: &str,
) -> Result<(), String> {
    let label = label_for(id);
    let profile = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("profiles")
        .join(id);
    std::fs::create_dir_all(&profile).map_err(|e| e.to_string())?;
    let parsed = tauri::Url::parse(url).map_err(|e| e.to_string())?;

    let links_app = app.clone();
    let title_app = app.clone();
    let title_id = id.to_string();
    let perm_id = id.to_string();
    let perm_app = app.clone();

    let mut builder = WebviewBuilder::new(&label, WebviewUrl::External(parsed.clone()))
        .data_directory(profile)
        .disable_drag_drop_handler()
        .on_new_window(move |u, _| {
            let _ = links_app.emit_to("ui", "link-clicked", u.to_string());
            NewWindowResponse::Deny
        })
        .on_download(downloads::handler(
            app.clone(),
            state.downloads.lock().unwrap().dir.clone(),
            id.to_string(),
        ))
        .on_document_title_changed(move |_wv, title| {
            let _ = title_app.emit_to(
                "ui",
                "unread-changed",
                (title_id.clone(), parse_unread(&title)),
            );
        })
        .on_permission_request(move |_wv, kind| {
            let state = perm_app.state::<AppState>();
            permission_response(&state, &perm_id, kind)
        });

    // One init script: bridge first, adblock behind it. Separate calls
    // could replace each other in the locked wry version.
    let mut init = String::from(BRIDGE_SCRIPT);
    if state.adblock.lock().unwrap().enabled {
        if let Some(host) = parsed.host_str() {
            if is_youtube_host(host) {
                let script = state.adblock.lock().unwrap().script.clone();
                if !script.is_empty() {
                    init.push_str(
                        "
;
",
                    );
                    init.push_str(&script);
                }
            }
        }
    }
    builder = builder.initialization_script(init);

    let (w, h) = layout::logical_size(window);
    let (x, y, cw, ch) = crate::core::service_bounds(w, h);
    let wv = window
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(cw, ch),
        )
        .map_err(|e| e.to_string())?;
    bridge::attach(app, &wv, id);
    downloads::attach_observer(app, &wv, id);
    crate::util::log("INFO", "service-created");
    Ok(())
}

pub fn switch_evict(app: &AppHandle, state: &AppState) {
    evict(app, state);
}

fn evict(app: &AppHandle, state: &AppState) {
    evict_with_reserve(app, state, false);
}

fn evict_before_create(app: &AppHandle, state: &AppState) {
    evict_with_reserve(app, state, true);
}

fn evict_with_reserve(app: &AppHandle, state: &AppState, reserve_slot: bool) {
    loop {
        let victim = {
            // Readers use one lock order (layout -> services, as in
            // layout::snapshot). Taking services first and calling into
            // layout deadlocked split view; keep every snapshot local.
            let (max_alive, mru, pinned, protected) = {
                let layout = state.layout.lock().unwrap();
                let services = state.services.lock().unwrap();
                let protected = if layout.split_mode {
                    [services.active.clone(), services.companion.clone()]
                        .into_iter()
                        .flatten()
                        .collect()
                } else {
                    HashSet::new()
                };
                (
                    services.max_alive,
                    services.alive_mru.clone(),
                    services.pinned.clone(),
                    protected,
                )
            };
            let downloading: HashSet<String> = state
                .downloads
                .lock()
                .unwrap()
                .ops
                .values()
                .map(|e| label_for(&e.source))
                .collect();
            if reserve_slot {
                crate::core::eviction_victim_before_create(
                    &mru,
                    &pinned,
                    &protected,
                    &downloading,
                    max_alive,
                )
            } else {
                eviction_victim(&mru, &pinned, &protected, &downloading, max_alive)
            }
        };
        let Some(victim) = victim else { break };
        if let Some(wv) = app.get_webview(&victim) {
            let _ = wv.close();
            crate::util::log("INFO", "service-evicted");
        }
        let id = id_from_label(&victim).to_string();
        let _ = app.emit_to("ui", "unread-changed", (id.clone(), 0usize));
        bridge::clear(state, &id);
        downloads::clear_state(app, &victim, &id);
        state
            .services
            .lock()
            .unwrap()
            .alive_mru
            .retain(|l| l != &victim);
    }
}

pub fn switch(app: &AppHandle, state: &AppState, id: &str, url: &str) -> Result<(), String> {
    if !valid_id(id) || !valid_url(url) {
        return Err("invalid service".into());
    }
    let label = label_for(id);
    let Some(window) = state.window.lock().unwrap().clone() else {
        return Err("main window missing".into());
    };
    if app.get_webview(&label).is_none() {
        let make_room = !state.services.lock().unwrap().pinned.contains(id);
        if make_room {
            // Reserve one slot before creation so peak RAM stays within the
            // configured limit, including the limit of one where max - 1
            // must mean zero existing services rather than "unlimited".
            evict_before_create(app, state);
        }
        create_service(app, state, &window, id, url)?;
    }
    if let Some(wv) = app.get_webview(&label) {
        let zoom = state
            .services
            .lock()
            .unwrap()
            .zoom
            .get(id)
            .copied()
            .unwrap_or(1.0);
        let _ = wv.set_zoom(zoom);
    }
    bridge::ensure_attached(app, state, id);
    {
        let mut guard = state.services.lock().unwrap();
        guard.active = Some(label.clone());
        guard.alive_mru.retain(|l| l != &label);
        guard.alive_mru.insert(0, label.clone());
    }
    layout::apply(app, state);
    if let Some(wv) = app.get_webview(&label) {
        let _ = wv.set_focus();
    }
    evict(app, state);
    Ok(())
}

pub fn start_hidden(app: &AppHandle, state: &AppState, id: &str, url: &str) -> Result<(), String> {
    if !valid_id(id) || !valid_url(url) {
        return Err("invalid service".into());
    }
    let label = label_for(id);
    if app.get_webview(&label).is_some() {
        return Ok(());
    }
    let Some(window) = state.window.lock().unwrap().clone() else {
        return Err("main window missing".into());
    };
    create_service(app, state, &window, id, url)?;
    if let Some(wv) = app.get_webview(&label) {
        let zoom = state
            .services
            .lock()
            .unwrap()
            .zoom
            .get(id)
            .copied()
            .unwrap_or(1.0);
        let _ = wv.set_zoom(zoom);
    }
    state.services.lock().unwrap().alive_mru.push(label);
    // A hidden preload still consumes a WebView slot. Enforce the configured
    // limit here as well so group starts cannot leave unbounded views alive
    // when no later switch happens to run eviction.
    evict(app, state);
    layout::apply(app, state);
    Ok(())
}

pub fn close_service(app: &AppHandle, state: &AppState, id: &str, delete_profile: bool) {
    let label = label_for(id);
    if let Some(wv) = app.get_webview(&label) {
        let _ = wv.close();
    }
    let _ = app.emit_to("ui", "unread-changed", (id.to_string(), 0usize));
    bridge::clear(state, id);
    downloads::clear_state(app, &label, id);
    {
        let mut guard = state.services.lock().unwrap();
        guard.alive_mru.retain(|l| l != &label);
        if guard.active.as_deref() == Some(label.as_str()) {
            guard.active = None;
        }
        if guard.companion.as_deref() == Some(label.as_str()) {
            guard.companion = None;
        }
    }
    if delete_profile && valid_id(id) {
        if let Ok(dir) = app.path().app_data_dir() {
            let profile = dir.join("profiles").join(id);
            if profile.exists() && std::fs::remove_dir_all(&profile).is_err() {
                std::thread::spawn(move || {
                    for _ in 0..5 {
                        std::thread::sleep(std::time::Duration::from_secs(2));
                        if !profile.exists() || std::fs::remove_dir_all(&profile).is_ok() {
                            break;
                        }
                    }
                });
            }
        }
    }
}

pub fn open_popup(app: &AppHandle, state: &AppState, url: &str) -> Result<(), String> {
    if !valid_url(url) {
        return Err("invalid url".into());
    }
    let parsed = tauri::Url::parse(url).map_err(|e| e.to_string())?;
    let Some(window) = state.window.lock().unwrap().clone() else {
        return Err("main window missing".into());
    };
    state
        .link_open_flag
        .store(true, std::sync::atomic::Ordering::SeqCst);
    state
        .downloads
        .lock()
        .unwrap()
        .popup_close_deferred
        .store(false, std::sync::atomic::Ordering::SeqCst);
    layout::apply(app, state);
    let popup_labels = {
        let services = state.services.lock().unwrap();
        crate::core::popup_hidden_labels(services.active.as_deref(), services.companion.as_deref())
    };
    for label in popup_labels {
        if let Some(wv) = app.get_webview(&label) {
            let _ = wv.hide();
        }
    }
    let (w, h) = layout::logical_size(&window);
    let (x, y, pw, ph) = crate::core::popup_bounds(w, h);
    if let Some(wv) = app.get_webview("link-popup") {
        let _ = wv.navigate(parsed);
        let _ = wv.set_position(LogicalPosition::new(x, y));
        let _ = wv.set_size(LogicalSize::new(pw, ph));
        let _ = wv.show();
        return Ok(());
    }
    let profile = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("profiles")
        .join("link-popup");
    std::fs::create_dir_all(&profile).map_err(|e| e.to_string())?;
    let links_app = app.clone();
    let builder = WebviewBuilder::new("link-popup", WebviewUrl::External(parsed))
        .data_directory(profile)
        .disable_drag_drop_handler()
        .on_new_window(move |u, _| {
            let _ = links_app.emit_to("ui", "link-clicked", u.to_string());
            NewWindowResponse::Deny
        })
        .on_download(downloads::handler(
            app.clone(),
            state.downloads.lock().unwrap().dir.clone(),
            "link-popup".to_string(),
        ));
    let wv = window
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(pw, ph),
        )
        .map_err(|e| e.to_string())?;
    downloads::attach_observer(app, &wv, "link-popup");
    Ok(())
}

pub fn close_popup(app: &AppHandle, state: &AppState) {
    state
        .link_open_flag
        .store(false, std::sync::atomic::Ordering::SeqCst);
    let busy = state
        .downloads
        .lock()
        .unwrap()
        .ops
        .values()
        .any(|e| e.source == "link-popup");
    if busy {
        state
            .downloads
            .lock()
            .unwrap()
            .popup_close_deferred
            .store(true, std::sync::atomic::Ordering::SeqCst);
        if let Some(wv) = app.get_webview("link-popup") {
            let _ = wv.hide();
        }
        layout::apply(app, state);
        return;
    }
    if let Some(wv) = app.get_webview("link-popup") {
        let _ = wv.close();
    }
    downloads::clear_state(app, "link-popup", "link-popup");
    layout::apply(app, state);
}

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn tray_menu(
    app: &AppHandle,
    muted: bool,
    lock_on: bool,
) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{CheckMenuItem, MenuBuilder, MenuItem};
    let open = MenuItem::with_id(app, "tray-open", "Buka RameRame", true, None::<&str>)?;
    let mute = CheckMenuItem::with_id(app, "tray-mute", "Mode Senyap", true, muted, None::<&str>)?;
    let lock = MenuItem::with_id(app, "tray-lock", "Kunci RameRame", lock_on, None::<&str>)?;
    let quit = MenuItem::with_id(app, "tray-quit", "Keluar", true, None::<&str>)?;
    MenuBuilder::new(app)
        .item(&open)
        .item(&mute)
        .item(&lock)
        .separator()
        .item(&quit)
        .build()
}

pub fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let menu = tray_menu(app, false, false)?;
    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("RameRame")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray-open" => show_main(app),
            "tray-mute" => {
                let _ = app.emit_to("ui", "mute-toggle", ());
            }
            "tray-lock" => {
                let _ = app.emit_to("ui", "lock-app", ());
            }
            "tray-quit" => shutdown(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

pub fn refresh_tray(app: &AppHandle, state: &AppState) {
    let Some(tray) = app.tray_by_id("main-tray") else {
        return;
    };
    let muted = state.policies.lock().unwrap().global_mute;
    let lock_on = state.lock.lock().unwrap().configured;
    if let Ok(menu) = tray_menu(app, muted, lock_on) {
        let _ = tray.set_menu(Some(menu));
    }
}

pub fn shutdown(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state
        .flags
        .shutting_down
        .swap(true, std::sync::atomic::Ordering::SeqCst)
    {
        return;
    }
    if let Some(window) = app.get_window("main") {
        save_window_state(app, &window);
    }
    crate::util::log("INFO", "shutdown-requested");
    crate::notifications::flush(app, &state);
    for wv in app.webviews().values() {
        let label = wv.label();
        if label.starts_with("service-") || label == "link-popup" {
            let _ = wv.close();
        }
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(1200));
        handle.exit(0);
    });
}
