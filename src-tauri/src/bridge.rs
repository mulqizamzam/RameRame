use crate::core::label_for;
use crate::notifications;
use crate::state::{AppState, Contact};
use crate::util::now_ms;
use tauri::{AppHandle, Manager, Webview};

fn claim(state: &AppState, label: &str) -> bool {
    state
        .bridge
        .lock()
        .unwrap()
        .attached
        .insert(label.to_string())
}

fn unclaim(state: &AppState, label: &str) {
    state.bridge.lock().unwrap().attached.remove(label);
}

#[cfg(target_os = "windows")]
pub fn attach(app: &AppHandle, webview: &Webview, id: &str) {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2;
    use webview2_com::{take_pwstr, WebMessageReceivedEventHandler};
    use windows::core::PWSTR;

    let label = label_for(id);
    if !claim(&app.state::<AppState>(), &label) {
        return;
    }
    let handler_app = app.clone();
    let handler_id = id.to_string();
    let _ = webview.with_webview(move |platform| {
        let controller = platform.controller();
        let core: ICoreWebView2 = match unsafe { controller.CoreWebView2() } {
            Ok(core) => core,
            Err(_) => {
                unclaim(&handler_app.state::<AppState>(), &label);
                return;
            }
        };
        let fail_app = handler_app.clone();
        let handler = WebMessageReceivedEventHandler::create(Box::new(move |_sender, args| {
            // Count raw contact before parsing: the channel, not the
            // payload, is what liveness measures.
            {
                let state = handler_app.state::<AppState>();
                let mut guard = state.bridge.lock().unwrap();
                let contact = guard
                    .contacts
                    .entry(handler_id.clone())
                    .or_insert_with(Contact::default);
                contact.count += 1;
                contact.last_ms = now_ms();
            }
            let Some(args) = args else { return Ok(()) };
            let mut raw = PWSTR::null();
            if unsafe { args.TryGetWebMessageAsString(&mut raw) }.is_err() {
                return Ok(());
            }
            let text = take_pwstr(raw);
            notifications::handle_message(
                &handler_app,
                &handler_app.state::<AppState>(),
                &handler_id,
                &text,
            );
            Ok(())
        }));
        let mut token = Default::default();
        if unsafe { core.add_WebMessageReceived(&handler, &mut token) }.is_err() {
            unclaim(&fail_app.state::<AppState>(), &label);
        }
    });
}

#[cfg(not(target_os = "windows"))]
pub fn attach(_app: &AppHandle, _webview: &Webview, _id: &str) {}

/// Retry insurance: a label already claimed is never attached twice.
pub fn ensure_attached(app: &AppHandle, state: &AppState, id: &str) {
    let label = label_for(id);
    if state.bridge.lock().unwrap().attached.contains(&label) {
        return;
    }
    if let Some(wv) = app.get_webview(&label) {
        attach(app, &wv, id);
    }
}

pub fn clear(state: &AppState, id: &str) {
    let mut guard = state.bridge.lock().unwrap();
    guard.attached.remove(&label_for(id));
    guard.contacts.remove(id);
}
