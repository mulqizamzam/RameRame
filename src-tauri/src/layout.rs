use crate::core::{compute_layout, compute_split_gate, LayoutInput, Placement};
use crate::state::AppState;
use crate::util::debounced;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Window};

pub fn logical_size(window: &Window) -> (f64, f64) {
    let size = window.inner_size().unwrap_or(tauri::PhysicalSize {
        width: 1280,
        height: 800,
    });
    let scale = window.scale_factor().unwrap_or(1.0);
    (size.width as f64 / scale, size.height as f64 / scale)
}

fn monitor_logical_width(window: &Window) -> f64 {
    match window.current_monitor() {
        Ok(Some(monitor)) => {
            let scale = monitor.scale_factor();
            if scale > 0.0 {
                monitor.size().width as f64 / scale
            } else {
                0.0
            }
        }
        _ => 0.0,
    }
}

pub fn gate(window: &Window) -> bool {
    let (w, _) = logical_size(window);
    compute_split_gate(w, monitor_logical_width(window))
}

pub fn schedule_gate_check(app: &AppHandle, state: &AppState) {
    let handle = app.clone();
    debounced(state.gate_gen.clone(), 150, move || {
        let state = handle.state::<AppState>();
        refresh_gate(&handle, &state);
    });
}

pub fn refresh_gate(app: &AppHandle, state: &AppState) {
    let Some(window) = state.window.lock().unwrap().clone() else {
        return;
    };
    let ok = gate(&window);
    let changed = {
        let mut guard = state.layout.lock().unwrap();
        let changed = guard.gate_ok != ok;
        guard.gate_ok = ok;
        changed
    };
    if !changed {
        return;
    }
    if !ok {
        let was_split = {
            let mut guard = state.layout.lock().unwrap();
            let was = guard.split_mode;
            guard.split_mode = false;
            was
        };
        if was_split {
            state.services.lock().unwrap().companion_picking = false;
            apply(app, state);
        }
    }
    let _ = app.emit_to("ui", "split-gate", ok);
}

fn snapshot(state: &AppState, labels: Vec<String>) -> LayoutInput {
    let (inner_w, inner_h) = state
        .window
        .lock()
        .unwrap()
        .as_ref()
        .map(logical_size)
        .unwrap_or((1280.0, 800.0));
    let layout = state.layout.lock().unwrap();
    let services = state.services.lock().unwrap();
    LayoutInput {
        labels,
        active: services.active.clone(),
        companion: services.companion.clone(),
        split_mode: layout.split_mode,
        gate_ok: layout.gate_ok,
        picking: services.companion_picking,
        drawer: layout.drawer_open,
        services_hidden: layout.services_hidden,
        ratio: layout.split_ratio,
        inner_w,
        inner_h,
    }
}

/// The one place that moves native WebViews. Domain decisions live in
/// core::compute_layout; this function only applies them.
pub fn apply(app: &AppHandle, state: &AppState) {
    let labels: Vec<String> = app
        .webviews()
        .values()
        .filter(|wv| wv.label().starts_with("service-"))
        .map(|wv| wv.label().to_string())
        .collect();
    let placements: Vec<Placement> = compute_layout(&snapshot(state, labels));
    for placement in placements {
        if let Some(wv) = app.get_webview(&placement.label) {
            let _ = wv.set_position(LogicalPosition::new(placement.x, placement.y));
            let _ = wv.set_size(LogicalSize::new(placement.w.max(0.0), placement.h.max(0.0)));
            if placement.visible {
                let _ = wv.show();
            } else {
                let _ = wv.hide();
            }
        }
    }
}
