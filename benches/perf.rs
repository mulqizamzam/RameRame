#![allow(dead_code)]
// std-only microbenchmarks for SodiumNext hot paths.
#[path = "../src-tauri/core/mod.rs"]
mod core;
#[path = "../src-tauri/src/util.rs"]
mod util;

use std::hint::black_box;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

#[derive(Clone)]
struct Stored {
    service_id: String,
    title: String,
    body: String,
    tag: String,
    at_ms: u64,
}
impl From<Stored> for core::Notice {
    fn from(s: Stored) -> Self {
        core::Notice {
            service_id: s.service_id,
            title: s.title,
            body: s.body,
            tag: s.tag,
            at_ms: s.at_ms,
        }
    }
}
impl From<core::Notice> for Stored {
    fn from(n: core::Notice) -> Self {
        Stored {
            service_id: n.service_id,
            title: n.title,
            body: n.body,
            tag: n.tag,
            at_ms: n.at_ms,
        }
    }
}

fn timed<T>(f: impl FnOnce() -> T) -> (T, Duration) {
    let start = Instant::now();
    let out = f();
    (out, start.elapsed())
}

fn notice_bench() {
    let stored: Vec<Stored> = (0..200)
        .map(|i| Stored {
            service_id: "wa".into(),
            title: format!("old-{i}"),
            body: "b".into(),
            tag: String::new(),
            at_ms: 1000 + i,
        })
        .collect();
    let reports: Vec<core::Notice> = (0..20_000)
        .map(|i| core::Notice {
            service_id: "wa".into(),
            title: format!("n-{i}"),
            body: "b".into(),
            tag: String::new(),
            at_ms: 2000 + i,
        })
        .collect();
    let (mut legacy, old) = timed(|| {
        let mut list = stored.clone();
        for note in &reports {
            let mut domain: Vec<core::Notice> =
                list.iter().cloned().map(core::Notice::from).collect();
            core::record_notice(&mut domain, note.clone());
            core::cap_notices(&mut domain, 200);
            list = domain.into_iter().map(Stored::from).collect();
        }
        list
    });
    let mut live: Vec<core::Notice> = stored.into_iter().map(core::Notice::from).collect();
    let (_, new) = timed(|| {
        for note in &reports {
            core::record_notice(&mut live, note.clone());
            core::cap_notices(&mut live, 200);
        }
    });
    black_box(&mut legacy);
    black_box(&mut live);
    println!(
        "notices 20k x 200 rows: clone-convert {:?}, in-place {:?}",
        old, new
    );
}

fn threads() -> usize {
    std::fs::read_to_string("/proc/self/status")
        .ok()
        .and_then(|s| {
            s.lines()
                .find(|l| l.starts_with("Threads:"))
                .map(|l| l.to_string())
        })
        .and_then(|l| l.split_whitespace().nth(1).and_then(|n| n.parse().ok()))
        .unwrap_or(0)
}

fn debounce_bench() {
    let gen = Arc::new(AtomicU64::new(0));
    let hits = Arc::new(AtomicU32::new(0));
    let before = threads();
    let (_, call_time) = timed(|| {
        for _ in 0..500 {
            let hits = hits.clone();
            util::debounced(gen.clone(), 80, move || {
                hits.fetch_add(1, Ordering::SeqCst);
            });
        }
    });
    let peak = threads();
    std::thread::sleep(Duration::from_millis(250));
    println!(
        "debounce 500 calls: dispatch {:?}, threads {} -> {}, callbacks {}",
        call_time,
        before,
        peak,
        hits.load(Ordering::SeqCst)
    );
}

fn main() {
    notice_bench();
    debounce_bench();
}
