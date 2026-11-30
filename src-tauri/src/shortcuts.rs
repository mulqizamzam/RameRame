use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut, ShortcutState};

/// Shortcuts are registered only while RameRame is focused: service pages
/// receive their own keystrokes, so DOM listeners in the UI cannot see
/// these combinations.
pub fn list() -> Vec<Shortcut> {
    let mut out: Vec<Shortcut> = [
        Code::Digit1,
        Code::Digit2,
        Code::Digit3,
        Code::Digit4,
        Code::Digit5,
        Code::Digit6,
        Code::Digit7,
        Code::Digit8,
        Code::Digit9,
    ]
    .into_iter()
    .map(|code| Shortcut::new(Some(Modifiers::CONTROL), code))
    .collect();
    out.push(Shortcut::new(Some(Modifiers::ALT), Code::Space));
    out.push(Shortcut::new(Some(Modifiers::CONTROL), Code::Comma));
    out.push(Shortcut::new(
        Some(Modifiers::ALT | Modifiers::SHIFT),
        Code::KeyL,
    ));
    out
}

pub fn digit_index(code: Code) -> Option<usize> {
    match code {
        Code::Digit1 => Some(0),
        Code::Digit2 => Some(1),
        Code::Digit3 => Some(2),
        Code::Digit4 => Some(3),
        Code::Digit5 => Some(4),
        Code::Digit6 => Some(5),
        Code::Digit7 => Some(6),
        Code::Digit8 => Some(7),
        Code::Digit9 => Some(8),
        _ => None,
    }
}

pub fn dispatch(
    app: &tauri::AppHandle,
    shortcut: &Shortcut,
    event: tauri_plugin_global_shortcut::ShortcutEvent,
) {
    if event.state() != ShortcutState::Pressed {
        return;
    }
    use tauri::Emitter;
    let _ = if shortcut.key == Code::Space && shortcut.mods == Modifiers::ALT {
        app.emit_to("ui", "quick-switch", ())
    } else if shortcut.key == Code::Comma && shortcut.mods == Modifiers::CONTROL {
        app.emit_to("ui", "shortcut-settings", ())
    } else if shortcut.key == Code::KeyL && shortcut.mods == (Modifiers::ALT | Modifiers::SHIFT) {
        app.emit_to("ui", "lock-app", ())
    } else if let Some(index) = digit_index(shortcut.key) {
        app.emit_to("ui", "shortcut-switch", index)
    } else {
        Ok(())
    };
}
