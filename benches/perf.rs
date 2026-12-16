#![allow(dead_code)]
// std-only microbenchmarks for RameRame hot paths.
#[path = "../src-tauri/core/mod.rs"]
mod core;
#[path = "../src-tauri/src/util.rs"]
mod util;

use std::collections::{HashMap, HashSet};
use std::hint::black_box;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::sync::Mutex;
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

// Frozen copies of pre-optimization code: every run compares old vs live.
fn legacy_parse_unread(title: &str) -> usize {
    let head: String = title.chars().take(40).collect();
    let Some(open) = head.find('(') else { return 0 };
    let Some(close) = head[open + 1..].find(')') else {
        return 0;
    };
    let inner = &head[open + 1..open + 1 + close];
    if inner.is_empty() || !inner.bytes().all(|b| b.is_ascii_digit()) {
        return 0;
    }
    inner.parse().ok().filter(|&n| n <= 999).unwrap_or(0)
}
fn legacy_is_youtube_host(host: &str) -> bool {
    host.eq_ignore_ascii_case("youtube.com") || host.to_ascii_lowercase().ends_with(".youtube.com")
}
fn legacy_victim(
    mru: &[String],
    pinned: &HashSet<String>,
    protected: &HashSet<String>,
    downloading: &HashSet<String>,
    max: usize,
) -> Option<String> {
    if max == 0 {
        return None;
    }
    let eligible: Vec<&String> = mru
        .iter()
        .filter(|label| {
            !pinned.contains(core::id_from_label(label))
                && !protected.contains(*label)
                && !downloading.contains(*label)
        })
        .collect();
    let excess = eligible.len().saturating_sub(max);
    eligible.into_iter().rev().take(excess).cloned().next()
}
fn legacy_snapshot(
    local_rev: u64,
    incoming: &core::Snapshot,
    keys: &[&str],
) -> Option<core::Snapshot> {
    if incoming.rev <= local_rev {
        return None;
    }
    let data = keys
        .iter()
        .filter_map(|key| {
            incoming
                .data
                .iter()
                .find(|(k, _)| k == *key)
                .cloned()
                .map(|(_, v)| ((*key).to_string(), v))
        })
        .collect();
    Some(core::Snapshot {
        rev: incoming.rev,
        data,
    })
}

/// Alternate order and keep the best round: scheduler noise otherwise
/// swamps differences of a few milliseconds.
fn duel<T>(
    rounds: usize,
    mut old: impl FnMut() -> T,
    mut live: impl FnMut() -> T,
) -> (Duration, Duration) {
    let (mut do_, mut dn) = (Duration::MAX, Duration::MAX);
    for i in 0..rounds {
        if i % 2 == 0 {
            let t = Instant::now();
            black_box(old());
            do_ = do_.min(t.elapsed());
            let t = Instant::now();
            black_box(live());
            dn = dn.min(t.elapsed());
        } else {
            let t = Instant::now();
            black_box(live());
            dn = dn.min(t.elapsed());
            let t = Instant::now();
            black_box(old());
            do_ = do_.min(t.elapsed());
        }
    }
    (do_, dn)
}

fn parse_unread_bench() {
    let titles: Vec<String> = (0..100_000)
        .map(|i| format!("Inbox ({}) - Gmail notifikasi {}", i % 500, i % 7))
        .collect();
    let (old, live) = duel(
        7,
        || {
            let mut s = 0usize;
            for t in &titles {
                s += legacy_parse_unread(t);
            }
            s
        },
        || {
            let mut s = 0usize;
            for t in &titles {
                s += core::parse_unread(t);
            }
            s
        },
    );
    println!(
        "parse_unread 100k titles (best of 7): old {:?}, live {:?}",
        old, live
    );
}

fn youtube_host_bench() {
    let hosts: Vec<String> = (0..200_000)
        .map(|i| match i % 4 {
            0 => "youtube.com".to_string(),
            1 => "YouTube.COM".to_string(),
            2 => "m.youtube.com".to_string(),
            _ => "notyoutube.com.evil.test".to_string(),
        })
        .collect();
    let (old, live) = duel(
        7,
        || {
            let mut n = 0usize;
            for h in &hosts {
                if legacy_is_youtube_host(h) {
                    n += 1;
                }
            }
            n
        },
        || {
            let mut n = 0usize;
            for h in &hosts {
                if core::is_youtube_host(h) {
                    n += 1;
                }
            }
            n
        },
    );
    println!(
        "is_youtube_host 200k (best of 7): old {:?}, live {:?}",
        old, live
    );
}

fn eviction_bench() {
    let mru: Vec<String> = (0..8).map(|i| core::label_for(&format!("s{i}"))).collect();
    let pinned: HashSet<String> = ["s0"].iter().map(|s| s.to_string()).collect();
    let protected: HashSet<String> = ["service-s1"].iter().map(|s| s.to_string()).collect();
    let downloading: HashSet<String> = ["service-s2"].iter().map(|s| s.to_string()).collect();
    let (old, live) = duel(
        7,
        || {
            for _ in 0..100_000 {
                black_box(legacy_victim(&mru, &pinned, &protected, &downloading, 2));
            }
        },
        || {
            for _ in 0..100_000 {
                black_box(core::eviction_victim(
                    &mru,
                    &pinned,
                    &protected,
                    &downloading,
                    2,
                ));
            }
        },
    );
    println!(
        "eviction_victim 100k x 8 services (best of 7): old {:?}, live {:?}",
        old, live
    );
}

fn snapshot_bench() {
    let keys: Vec<&str> = (0..23).map(|_| "ramerame.services").collect();
    let incoming = core::Snapshot {
        rev: 10,
        data: (0..200)
            .map(|i| (format!("ramerame.key-{i}"), format!("value-{i}")))
            .collect(),
    };
    let (old, live) = duel(
        5,
        || {
            for _ in 0..20_000 {
                black_box(legacy_snapshot(9, &incoming, &keys));
            }
        },
        || {
            for _ in 0..20_000 {
                black_box(core::newer_snapshot(9, &incoming, &keys));
            }
        },
    );
    println!(
        "newer_snapshot 20k x 23 keys / 200 rows (tested core API, unused by shell): old {:?}, live {:?}",
        old, live
    );
}
// Same lock pattern as downloads::settle_popup_close, without Tauri types.
struct FakeDownloads {
    deferred: AtomicBool,
    ops: HashMap<String, String>,
}
fn legacy_settle(state: &Mutex<FakeDownloads>) -> bool {
    if !state.lock().unwrap().deferred.load(Ordering::SeqCst) {
        return false;
    }
    if state
        .lock()
        .unwrap()
        .ops
        .values()
        .any(|s| s == "link-popup")
    {
        return false;
    }
    state
        .lock()
        .unwrap()
        .deferred
        .store(false, Ordering::SeqCst);
    true
}
fn live_settle(state: &Mutex<FakeDownloads>) -> bool {
    let guard = state.lock().unwrap();
    if !guard.deferred.load(Ordering::SeqCst) {
        return false;
    }
    if guard.ops.values().any(|s| s == "link-popup") {
        return false;
    }
    guard.deferred.store(false, Ordering::SeqCst);
    true
}
fn lock_bench() {
    let state = Mutex::new(FakeDownloads {
        deferred: AtomicBool::new(true),
        ops: HashMap::from([("dl-1".to_string(), "service-wa".to_string())]),
    });
    let (old, live) = duel(
        7,
        || {
            for _ in 0..200_000 {
                state.lock().unwrap().deferred.store(true, Ordering::SeqCst);
                black_box(legacy_settle(&state));
            }
        },
        || {
            for _ in 0..200_000 {
                state.lock().unwrap().deferred.store(true, Ordering::SeqCst);
                black_box(live_settle(&state));
            }
        },
    );
    println!(
        "settle_popup_close lock pattern 200k (best of 7): old {:?}, live {:?}",
        old, live
    );
}
fn main() {
    notice_bench();
    parse_unread_bench();
    youtube_host_bench();
    debounce_bench();
    eviction_bench();
    snapshot_bench();
    lock_bench();
}
