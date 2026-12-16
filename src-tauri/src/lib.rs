//! RameRame — modular Tauri 2 shell.
//!
//! The public surface (command names, event names, config schema and
//! bridge protocol) matches the original Sodium; domain decisions live
//! in the std-only core module so they can be tested without Windows.

#[path = "../core/mod.rs"]
mod core;

mod bridge;
mod commands;
mod config;
mod downloads;
mod health;
mod layout;
mod lifecycle;
mod lock;
mod notifications;
mod shortcuts;
mod state;
mod util;

use state::AppState;
use tauri::webview::{PermissionKind, PermissionResponse, WebviewBuilder};
use tauri::{LogicalPosition, Manager, WebviewUrl, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            lifecycle::show_main(app);
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(shortcuts::dispatch)
                .build(),
        )
        .manage(AppState::default())
        .setup(|app| {
            use tauri_plugin_global_shortcut::GlobalShortcutExt;
            if let Ok(dir) = app.path().app_data_dir() {
                crate::util::init_log(&dir);
            }
            crate::util::log("INFO", "startup");
            crate::util::log(
                "INFO",
                if config::load_value(app.handle()).is_object() {
                    "health-config-ok"
                } else {
                    "health-config-empty"
                },
            );

            // A plain Window, not WebviewWindow: only Window supports
            // add_child for native service WebViews.
            let mut builder = tauri::window::WindowBuilder::new(app, "main")
                .title("RameRame")
                .inner_size(1280.0, 800.0)
                .min_inner_size(900.0, 600.0)
                // Matches --bg in ui/style.css so the window never flashes white.
                .background_color(tauri::window::Color(15, 17, 21, 255));
            if let Some(saved) = lifecycle::load_window_state(app.handle()) {
                builder = builder.inner_size(saved.width, saved.height);
                if let (Some(x), Some(y)) = (saved.x, saved.y) {
                    builder = builder.position(x, y);
                }
            }
            let window = builder.build()?;
            lifecycle::ensure_window_visible(&window);
            let _ = app
                .handle()
                .global_shortcut()
                .register_multiple(shortcuts::list());

            let state = app.state::<AppState>();
            state.layout.lock().unwrap().gate_ok = layout::gate(&window);
            let saved = notifications::load(app.handle());
            crate::util::log(
                "INFO",
                if saved.is_empty() {
                    "health-notices-empty"
                } else {
                    "health-notices-loaded"
                },
            );
            if !saved.is_empty() {
                state.notices.lock().unwrap().items = saved;
            }

            // Local UI WebView: the only webview with IPC permission.
            let ui_builder = WebviewBuilder::new("ui", WebviewUrl::App("index.html".into()))
                .on_download(downloads::handler(
                    app.handle().clone(),
                    state.downloads.lock().unwrap().dir.clone(),
                    "ramerame-update".to_string(),
                ));
            let (w, h) = layout::logical_size(&window);
            let ui = window.add_child(
                ui_builder,
                LogicalPosition::new(0.0, 0.0),
                tauri::LogicalSize::new(w, h),
            )?;
            downloads::attach_observer(app.handle(), &ui, "ramerame-update");
            *state.window.lock().unwrap() = Some(window);
            if let Ok(dir) = app.path().download_dir() {
                *state.downloads.lock().unwrap().dir.lock().unwrap() = dir;
            }
            if lifecycle::build_tray(app.handle()).is_ok() {
                state
                    .flags
                    .tray_ready
                    .store(true, std::sync::atomic::Ordering::Relaxed);
            }
            if lock::lock_status(app.handle().clone()).configured {
                state.lock.lock().unwrap().configured = true;
                lifecycle::refresh_tray(app.handle(), &state);
            }
            lock::spawn_idle_watcher(app.handle().clone());
            Ok(())
        })
        .on_permission_request(|_app, kind| match kind {
            PermissionKind::Notifications => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .invoke_handler(tauri::generate_handler![
            commands::switch_service,
            commands::start_service_hidden,
            commands::set_services_visible,
            commands::set_drawer_open,
            commands::close_service,
            commands::close_webview,
            commands::set_pinned,
            commands::set_max_alive,
            commands::set_service_zoom,
            commands::set_service_notif,
            commands::set_service_media,
            commands::set_global_mute,
            commands::split_enter,
            commands::split_exit,
            commands::split_set_companion,
            commands::split_set_picking,
            commands::split_swap,
            commands::split_set_ratio,
            commands::split_drag_start,
            commands::split_gate,
            commands::open_link_popup,
            commands::close_link_popup,
            commands::open_external,
            commands::run_installer,
            commands::alive_services,
            commands::tray_ready,
            commands::reload_service,
            commands::reveal_file,
            commands::open_file,
            downloads::download_cancel,
            downloads::download_pause,
            downloads::download_resume,
            downloads::download_live_ids,
            downloads::download_forget,
            downloads::files_exist,
            commands::app_health,
            commands::set_adblock_script,
            commands::set_adblock_enabled,
            commands::load_config,
            commands::save_config,
            commands::export_config,
            commands::import_config,
            commands::read_config_backup,
            commands::open_data_dir,
            commands::profile_size,
            commands::autostart_status,
            commands::set_autostart,
            notifications::notifications_list,
            notifications::notifications_clear,
            lock::lock_status,
            lock::lock_setup,
            lock::lock_verify,
            lock::lock_change,
            lock::lock_disable,
            lock::lock_hello_available,
            lock::lock_hello_setup,
            lock::lock_hello_disable,
            lock::lock_hello_verify,
            lock::set_lock_idle,
            lock::set_app_locked
        ])
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            use tauri_plugin_global_shortcut::GlobalShortcutExt;
            match event {
                WindowEvent::Focused(true) => {
                    let _ = window
                        .app_handle()
                        .global_shortcut()
                        .register_multiple(shortcuts::list());
                }
                WindowEvent::Focused(false) => {
                    let _ = window
                        .app_handle()
                        .global_shortcut()
                        .unregister_multiple(shortcuts::list());
                }
                WindowEvent::CloseRequested { api, .. } => {
                    lifecycle::save_window_state(&window.app_handle(), window);
                    let handle = window.app_handle();
                    if handle
                        .state::<AppState>()
                        .flags
                        .tray_ready
                        .load(std::sync::atomic::Ordering::Relaxed)
                    {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                _ => {}
            }
            if let WindowEvent::Resized(_) = event {
                let state = window.app_handle().state::<AppState>();
                let (w, h) = layout::logical_size(window);
                if let Some(ui) = window.app_handle().get_webview("ui") {
                    let _ = ui.set_position(LogicalPosition::new(0.0, 0.0));
                    let _ = ui.set_size(tauri::LogicalSize::new(w, h));
                }
                if let Some(popup) = window.app_handle().get_webview("link-popup") {
                    let (x, y, pw, ph) = core::popup_bounds(w, h);
                    let _ = popup.set_position(LogicalPosition::new(x, y));
                    let _ = popup.set_size(tauri::LogicalSize::new(pw, ph));
                }
                layout::apply(&window.app_handle(), &state);
                layout::schedule_gate_check(&window.app_handle(), &state);
            }
            if let WindowEvent::Moved(_) = event {
                let state = window.app_handle().state::<AppState>();
                layout::schedule_gate_check(&window.app_handle(), &state);
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to build RameRame")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                let state = app.state::<AppState>();
                if !state
                    .flags
                    .shutting_down
                    .load(std::sync::atomic::Ordering::SeqCst)
                {
                    api.prevent_exit();
                    lifecycle::shutdown(app);
                }
            }
        });
}
