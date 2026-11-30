use crate::config;
use crate::core::{pin_brake_active, pin_failure_state, valid_pin};
use crate::lifecycle;
use crate::state::AppState;
use crate::util::now_ms;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Serialize, Deserialize)]
struct LockStore {
    v: u32,
    /// DPAPI blob of a 32-byte random token, PIN as entropy.
    pin: String,
    /// Same token wrapped with no entropy; only readable after the OS
    /// consent verifier has succeeded.
    #[serde(default)]
    hello: Option<String>,
    #[serde(default)]
    hello_on: bool,
}

#[derive(Clone, Serialize)]
pub struct LockStatus {
    pub configured: bool,
    pub hello_on: bool,
}

fn read_store(app: &AppHandle) -> Option<LockStore> {
    serde_json::from_value(config::lock_value(app)?).ok()
}

fn write_store(app: &AppHandle, store: Option<&LockStore>) -> Result<(), String> {
    let value = store
        .map(|s| serde_json::to_value(s))
        .transpose()
        .map_err(|e| e.to_string())?;
    config::write_lock_value(app, value)
}

fn b64_encode(data: &[u8]) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let n = ((chunk[0] as u32) << 16)
            | ((*chunk.get(1).unwrap_or(&0) as u32) << 8)
            | *chunk.get(2).unwrap_or(&0) as u32;
        out.push(T[((n >> 18) & 63) as usize] as char);
        out.push(T[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            T[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            T[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn b64_decode(text: &str) -> Option<Vec<u8>> {
    fn val(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a') as u32 + 26),
            b'0'..=b'9' => Some((c - b'0') as u32 + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let bytes: Vec<u8> = text.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if bytes.is_empty() || bytes.len() % 4 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len() / 4 * 3);
    for chunk in bytes.chunks(4) {
        let pad = chunk.iter().filter(|&&c| c == b'=').count();
        if pad > 2 {
            return None;
        }
        let mut n = 0u32;
        for (i, &c) in chunk.iter().enumerate() {
            n |= if c == b'=' {
                0
            } else {
                val(c)? << (18 - 6 * i)
            };
        }
        out.push((n >> 16) as u8);
        if pad < 2 {
            out.push((n >> 8) as u8);
        }
        if pad < 1 {
            out.push(n as u8);
        }
    }
    Some(out)
}

#[cfg(target_os = "windows")]
fn protect(data: &[u8], entropy: Option<&[u8]>) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    unsafe {
        let input = CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr() as *mut u8,
        };
        let entropy_blob = entropy.map(|e| CRYPT_INTEGER_BLOB {
            cbData: e.len() as u32,
            pbData: e.as_ptr() as *mut u8,
        });
        let mut output = CRYPT_INTEGER_BLOB::default();
        CryptProtectData(
            &input,
            windows::core::PCWSTR::null(),
            entropy_blob
                .as_ref()
                .map(|b| b as *const CRYPT_INTEGER_BLOB),
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
        .map_err(|e| e.to_string())?;
        let out = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as *mut core::ffi::c_void)));
        Ok(out)
    }
}

#[cfg(not(target_os = "windows"))]
fn protect(_data: &[u8], _entropy: Option<&[u8]>) -> Result<Vec<u8>, String> {
    Err("DPAPI hanya tersedia di Windows.".to_string())
}

#[cfg(target_os = "windows")]
fn unprotect(blob: &[u8], entropy: Option<&[u8]>) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    unsafe {
        let input = CRYPT_INTEGER_BLOB {
            cbData: blob.len() as u32,
            pbData: blob.as_ptr() as *mut u8,
        };
        let entropy_blob = entropy.map(|e| CRYPT_INTEGER_BLOB {
            cbData: e.len() as u32,
            pbData: e.as_ptr() as *mut u8,
        });
        let mut output = CRYPT_INTEGER_BLOB::default();
        CryptUnprotectData(
            &input,
            None,
            entropy_blob
                .as_ref()
                .map(|b| b as *const CRYPT_INTEGER_BLOB),
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
        .map_err(|e| e.to_string())?;
        let out = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as *mut core::ffi::c_void)));
        Ok(out)
    }
}

#[cfg(not(target_os = "windows"))]
fn unprotect(_blob: &[u8], _entropy: Option<&[u8]>) -> Result<Vec<u8>, String> {
    Err("DPAPI hanya tersedia di Windows.".to_string())
}

#[cfg(target_os = "windows")]
fn random_token() -> Result<Vec<u8>, String> {
    use windows::Win32::Security::Cryptography::{
        BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
    };
    let mut buf = vec![0u8; 32];
    let status = unsafe { BCryptGenRandom(None, &mut buf, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if status.0 < 0 {
        return Err(format!("BCryptGenRandom gagal (0x{:08x})", status.0 as u32));
    }
    Ok(buf)
}

#[cfg(not(target_os = "windows"))]
fn random_token() -> Result<Vec<u8>, String> {
    Err("RNG sistem hanya tersedia di Windows.".to_string())
}

fn unlock(store: &LockStore, pin: &str) -> Option<Vec<u8>> {
    let blob = b64_decode(&store.pin)?;
    let token = unprotect(&blob, Some(pin.as_bytes())).ok()?;
    (token.len() == 32).then_some(token)
}

/// Rust-side brake. The UI has its own 30 s timer, but every verify
/// command goes through this gate too.
fn rate_limit(state: &AppState) -> Result<(), String> {
    use std::sync::atomic::Ordering;
    let until = state
        .lock
        .lock()
        .unwrap()
        .verify_until_ms
        .load(Ordering::SeqCst);
    if pin_brake_active(now_ms(), until) {
        return Err("Terlalu banyak percobaan. Coba lagi nanti.".to_string());
    }
    Ok(())
}

fn note_failure(state: &AppState) {
    use std::sync::atomic::Ordering;
    let lock = state.lock.lock().unwrap();
    loop {
        let fails = lock.verify_failures.load(Ordering::SeqCst);
        let (next, until) = pin_failure_state(fails, now_ms());
        if lock
            .verify_failures
            .compare_exchange(fails, next, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            if until > 0 {
                lock.verify_until_ms.store(until, Ordering::SeqCst);
            }
            return;
        }
    }
}

fn clear_failures(state: &AppState) {
    use std::sync::atomic::Ordering;
    let lock = state.lock.lock().unwrap();
    lock.verify_failures.store(0, Ordering::SeqCst);
    lock.verify_until_ms.store(0, Ordering::SeqCst);
}

#[tauri::command]
pub fn lock_status(app: AppHandle) -> LockStatus {
    match read_store(&app) {
        Some(store) => LockStatus {
            configured: true,
            hello_on: store.hello_on && store.hello.is_some(),
        },
        None => LockStatus {
            configured: false,
            hello_on: false,
        },
    }
}

#[tauri::command]
pub fn lock_setup(app: AppHandle, state: State<'_, AppState>, pin: String) -> Result<(), String> {
    if !valid_pin(&pin) {
        return Err("PIN harus 4–6 digit angka.".to_string());
    }
    if read_store(&app).is_some() {
        return Err("PIN sudah terpasang. Gunakan Ubah PIN.".to_string());
    }
    let token = random_token()?;
    let store = LockStore {
        v: 1,
        pin: b64_encode(&protect(&token, Some(pin.as_bytes()))?),
        hello: None,
        hello_on: false,
    };
    write_store(&app, Some(&store))?;
    state.lock.lock().unwrap().configured = true;
    lifecycle::refresh_tray(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn lock_verify(app: AppHandle, state: State<'_, AppState>, pin: String) -> bool {
    if rate_limit(&state).is_err() {
        return false;
    }
    let ok = read_store(&app).and_then(|s| unlock(&s, &pin)).is_some();
    if ok {
        clear_failures(&state);
    } else {
        note_failure(&state);
    }
    ok
}

#[tauri::command]
pub fn lock_change(
    app: AppHandle,
    state: State<'_, AppState>,
    old_pin: String,
    new_pin: String,
) -> Result<bool, String> {
    rate_limit(&state)?;
    if !valid_pin(&new_pin) {
        return Err("PIN baru harus 4–6 digit angka.".to_string());
    }
    let Some(mut store) = read_store(&app) else {
        return Ok(false);
    };
    let Some(token) = unlock(&store, &old_pin) else {
        note_failure(&state);
        return Ok(false);
    };
    clear_failures(&state);
    store.pin = b64_encode(&protect(&token, Some(new_pin.as_bytes()))?);
    write_store(&app, Some(&store))?;
    Ok(true)
}

#[tauri::command]
pub fn lock_disable(
    app: AppHandle,
    state: State<'_, AppState>,
    pin: String,
) -> Result<bool, String> {
    rate_limit(&state)?;
    let Some(store) = read_store(&app) else {
        return Ok(false);
    };
    if unlock(&store, &pin).is_none() {
        note_failure(&state);
        return Ok(false);
    }
    clear_failures(&state);
    write_store(&app, None)?;
    {
        let mut lock = state.lock.lock().unwrap();
        lock.configured = false;
        lock.app_locked = false;
    }
    lifecycle::refresh_tray(&app, &state);
    Ok(true)
}

fn com_thread<F, T>(f: F) -> Option<T>
where
    F: FnOnce() -> T + Send + 'static,
    T: Send + 'static,
{
    #[cfg(target_os = "windows")]
    {
        std::thread::spawn(move || {
            use windows::Win32::System::Com::{
                CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED,
            };
            let inited = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
            let out = f();
            if inited {
                unsafe { CoUninitialize() };
            }
            out
        })
        .join()
        .ok()
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = f;
        None
    }
}

#[cfg(target_os = "windows")]
fn hello_available() -> bool {
    use windows::Security::Credentials::UI::{
        UserConsentVerifier, UserConsentVerifierAvailability,
    };
    (|| -> windows::core::Result<bool> {
        let result = UserConsentVerifier::CheckAvailabilityAsync()?.join()?;
        Ok(result == UserConsentVerifierAvailability::Available)
    })()
    .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn hello_available() -> bool {
    false
}

#[tauri::command]
pub fn lock_hello_available() -> bool {
    com_thread(hello_available).unwrap_or(false)
}

#[tauri::command]
pub fn lock_hello_setup(
    app: AppHandle,
    state: State<'_, AppState>,
    pin: String,
) -> Result<bool, String> {
    rate_limit(&state)?;
    let Some(mut store) = read_store(&app) else {
        return Ok(false);
    };
    let Some(token) = unlock(&store, &pin) else {
        note_failure(&state);
        return Ok(false);
    };
    clear_failures(&state);
    store.hello = Some(b64_encode(&protect(&token, None)?));
    store.hello_on = true;
    write_store(&app, Some(&store))?;
    Ok(true)
}

#[tauri::command]
pub fn lock_hello_disable(app: AppHandle) -> Result<(), String> {
    if let Some(mut store) = read_store(&app) {
        store.hello = None;
        store.hello_on = false;
        write_store(&app, Some(&store))?;
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn hello_verify(hwnd: windows::Win32::Foundation::HWND) -> bool {
    use windows::Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier};
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows_future::IAsyncOperation;
    (|| -> windows::core::Result<bool> {
        let interop: IUserConsentVerifierInterop =
            windows::core::factory::<UserConsentVerifier, IUserConsentVerifierInterop>()?;
        let message = windows::core::HSTRING::from("Buka kunci RameRame");
        let op: IAsyncOperation<UserConsentVerificationResult> =
            unsafe { interop.RequestVerificationForWindowAsync(hwnd, &message) }?;
        Ok(op.join()? == UserConsentVerificationResult::Verified)
    })()
    .unwrap_or(false)
}

#[tauri::command]
pub fn lock_hello_verify(app: AppHandle, state: State<'_, AppState>) -> bool {
    if rate_limit(&state).is_err() {
        return false;
    }
    let Some(store) = read_store(&app) else {
        return false;
    };
    if !store.hello_on {
        return false;
    }
    let Some(blob_b64) = store.hello.clone() else {
        return false;
    };
    #[cfg(target_os = "windows")]
    {
        let Some(window) = state.window.lock().unwrap().clone() else {
            return false;
        };
        let Ok(hwnd) = window.hwnd() else {
            return false;
        };
        let raw = hwnd.0 as usize;
        let verified = com_thread(move || {
            hello_verify(windows::Win32::Foundation::HWND(
                raw as *mut std::ffi::c_void,
            ))
        })
        .unwrap_or(false);
        if !verified {
            return false;
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        return false;
    }
    let Some(blob) = b64_decode(&blob_b64) else {
        return false;
    };
    unprotect(&blob, None)
        .map(|t| t.len() == 32)
        .unwrap_or(false)
}

#[tauri::command]
pub fn set_lock_idle(state: State<'_, AppState>, minutes: u32) {
    state.lock.lock().unwrap().idle_minutes = minutes;
}

#[tauri::command]
pub fn set_app_locked(state: State<'_, AppState>, locked: bool) {
    state.lock.lock().unwrap().app_locked = locked;
}

#[cfg(target_os = "windows")]
fn idle_seconds() -> u64 {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    unsafe {
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if !GetLastInputInfo(&mut info).as_bool() {
            return 0;
        }
        GetTickCount().wrapping_sub(info.dwTime) as u64 / 1000
    }
}

#[cfg(not(target_os = "windows"))]
fn idle_seconds() -> u64 {
    0
}

pub fn spawn_idle_watcher(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(30));
        let state = app.state::<AppState>();
        let (minutes, configured, locked) = {
            let lock = state.lock.lock().unwrap();
            (lock.idle_minutes, lock.configured, lock.app_locked)
        };
        if minutes == 0 || !configured || locked {
            continue;
        }
        if idle_seconds() >= minutes as u64 * 60 {
            let _ = app.emit_to("ui", "lock-app", ());
        }
    });
}
