use crate::core::Notice;
use crate::downloads::DlOp;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64};
use std::sync::{Arc, Mutex};

#[derive(Default)]
pub struct Services {
    /// Most-recently-used first, native WebView labels.
    pub alive_mru: Vec<String>,
    pub pinned: HashSet<String>,
    /// 0 means unlimited. Default is the memory-saving 1.
    pub max_alive: usize,
    pub zoom: HashMap<String, f64>,
    pub active: Option<String>,
    pub companion: Option<String>,
    pub companion_picking: bool,
}

#[derive(Default)]
pub struct Policies {
    pub notif: HashMap<String, String>,
    pub media: HashMap<String, String>,
    pub global_mute: bool,
}

#[derive(Default)]
pub struct Bridge {
    /// Labels with a registered WebMessageReceived handler.
    pub attached: HashSet<String>,
    pub contacts: HashMap<String, Contact>,
}

#[derive(Clone, Default)]
pub struct Contact {
    pub count: u64,
    pub last_ms: u64,
}

#[derive(Default)]
pub struct Layout {
    pub split_mode: bool,
    pub gate_ok: bool,
    pub split_ratio: f64,
    pub services_hidden: bool,
    pub drawer_open: bool,
    pub split_dragging: std::sync::Arc<AtomicBool>,
    pub gate_gen: AtomicU64,
}

#[derive(Default)]
pub struct Notifications {
    pub items: Vec<Notice>,
}

#[derive(Default)]
pub struct Downloads {
    pub ops: HashMap<String, DlOp>,
    pub seq: AtomicU64,
    pub observed: HashSet<String>,
    pub dir: Arc<Mutex<PathBuf>>,
    pub popup_close_deferred: AtomicBool,
}

#[derive(Default)]
pub struct Lock {
    pub configured: bool,
    pub idle_minutes: u32,
    pub app_locked: bool,
    /// Rust-side brake, independent of the UI's 30 s timer.
    pub verify_failures: AtomicU32,
    pub verify_until_ms: AtomicU64,
}

/// Bundled at compile time so adblock works on a fresh install or
/// offline, without waiting for the UI to push a downloaded script.
pub const BUNDLED_ADBLOCK: &str = include_str!("../../adblock/youtube.js");

#[derive(Default)]
pub struct Adblock {
    pub script: String,
    pub enabled: bool,
}

#[derive(Default)]
pub struct AppFlags {
    pub tray_ready: AtomicBool,
    pub shutting_down: AtomicBool,
}

pub struct AppState {
    pub window: Mutex<Option<tauri::Window>>,
    pub services: Mutex<Services>,
    pub policies: Mutex<Policies>,
    pub bridge: Mutex<Bridge>,
    pub layout: Mutex<Layout>,
    pub notices: Mutex<Notifications>,
    pub downloads: Mutex<Downloads>,
    pub lock: Mutex<Lock>,
    pub adblock: Mutex<Adblock>,
    pub flags: AppFlags,
    pub notif_save_gen: std::sync::Arc<AtomicU64>,
    pub gate_gen: std::sync::Arc<AtomicU64>,
    pub link_open_flag: AtomicBool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            window: Mutex::new(None),
            services: Mutex::new(Services {
                max_alive: 1,
                ..Default::default()
            }),
            policies: Mutex::new(Policies::default()),
            bridge: Mutex::new(Bridge::default()),
            layout: Mutex::new(Layout {
                split_ratio: 0.5,
                ..Default::default()
            }),
            notices: Mutex::new(Notifications::default()),
            downloads: Mutex::new(Downloads::default()),
            lock: Mutex::new(Lock::default()),
            adblock: Mutex::new(Adblock {
                script: BUNDLED_ADBLOCK.to_string(),
                enabled: true,
            }),
            flags: AppFlags::default(),
            notif_save_gen: std::sync::Arc::new(AtomicU64::new(0)),
            gate_gen: std::sync::Arc::new(AtomicU64::new(0)),
            link_open_flag: AtomicBool::new(false),
        }
    }
}
