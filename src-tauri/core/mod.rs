//! Platform-free domain logic for RameRame.
//! Everything here is std-only so it can be tested on any host
//! with rustc --test core/mod.rs, without Tauri or WebView2.

use std::collections::HashSet;

pub const SIDEBAR_W: f64 = 76.0;
pub const TOPBAR_H: f64 = 44.0;
pub const LINKBAR_H: f64 = 40.0;
pub const DIVIDER_W: f64 = 6.0;
pub const MIN_PANE_W: f64 = 400.0;
pub const COMPANION_STRIP_H: f64 = 32.0;
pub const PARK_POS: f64 = -32_000.0;
pub const DRAWER_W: f64 = 380.0;
pub const MAX_NOTICES: usize = 200;
pub const DEDUPE_WINDOW_MS: u64 = 5_000;
pub const MIN_MONITOR_LOGICAL_W: f64 = 1_280.0;
pub const MIN_WINDOW_LOGICAL_W: f64 = 1_180.0;
pub const MIN_VISIBLE_WINDOW_W: f64 = 120.0;
pub const MIN_VISIBLE_WINDOW_H: f64 = 60.0;
pub const PIN_FAILURE_LIMIT: u32 = 5;
pub const PIN_COOLDOWN_MS: u64 = 30_000;

/// Brake window: true while PIN attempts must be refused.
pub fn pin_brake_active(now_ms: u64, until_ms: u64) -> bool {
    now_ms < until_ms
}

/// State after one failed PIN attempt: (failures, cooldown_until_ms).
pub fn pin_failure_state(failures: u32, now_ms: u64) -> (u32, u64) {
    let next = failures.saturating_add(1);
    if next >= PIN_FAILURE_LIMIT {
        (0, now_ms.saturating_add(PIN_COOLDOWN_MS))
    } else {
        (next, 0)
    }
}

pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

pub fn b64_encode(data: &[u8]) -> String {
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

pub fn b64_decode(text: &str) -> Option<Vec<u8>> {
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
    let chunks = bytes.len() / 4;
    let mut out = Vec::with_capacity(chunks * 3);
    for (index, chunk) in bytes.chunks(4).enumerate() {
        let last = index + 1 == chunks;
        let pad = chunk.iter().filter(|&&c| c == b'=').count();
        if pad > 2 || (pad > 0 && !last) {
            return None;
        }
        if pad == 1 && chunk[3] != b'=' {
            return None;
        }
        if pad == 2 && (chunk[2] != b'=' || chunk[3] != b'=') {
            return None;
        }
        let mut n = 0u32;
        for (i, &c) in chunk.iter().enumerate() {
            if c == b'=' {
                continue;
            }
            n |= val(c)? << (18 - 6 * i);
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

pub fn valid_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    let rest = if let Some(rest) = lower.strip_prefix("https://") {
        rest
    } else if let Some(rest) = lower.strip_prefix("http://") {
        rest
    } else {
        return false;
    };
    if rest.is_empty() || rest.starts_with(['/', '?', '#']) {
        return false;
    }
    !url.chars().any(|c| c.is_control() || c.is_whitespace())
}

pub fn valid_pin(pin: &str) -> bool {
    (4..=6).contains(&pin.len()) && pin.bytes().all(|b| b.is_ascii_digit())
}

pub fn is_youtube_host(host: &str) -> bool {
    host.eq_ignore_ascii_case("youtube.com")
        || (host.len() >= 12
            && host.as_bytes()[host.len() - 12..].eq_ignore_ascii_case(b".youtube.com"))
}

pub fn label_for(id: &str) -> String {
    format!("service-{id}")
}

pub fn id_from_label(label: &str) -> &str {
    label.strip_prefix("service-").unwrap_or(label)
}

pub fn parse_unread(title: &str) -> usize {
    // Byte index after 40 chars: same 40-character window as collect(),
    // without allocating a String on every notification event.
    let head_end = title
        .char_indices()
        .nth(40)
        .map(|(i, _)| i)
        .unwrap_or(title.len());
    let head = &title[..head_end];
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

pub fn logical_inner_size(w: f64, h: f64) -> (f64, f64) {
    (w.max(SIDEBAR_W + 100.0), h.max(TOPBAR_H + 100.0))
}

pub fn service_bounds(inner_w: f64, inner_h: f64) -> (f64, f64, f64, f64) {
    let (w, h) = logical_inner_size(inner_w, inner_h);
    (SIDEBAR_W, TOPBAR_H, w - SIDEBAR_W, h - TOPBAR_H)
}

pub fn popup_bounds(inner_w: f64, inner_h: f64) -> (f64, f64, f64, f64) {
    let x = SIDEBAR_W + 24.0;
    let y = TOPBAR_H + LINKBAR_H + 16.0;
    (
        x,
        y,
        (inner_w - x - 24.0).max(200.0),
        (inner_h - y - 24.0).max(200.0),
    )
}

/// Only the active and companion pane cover a link popup; parked
/// services stay shown so their pages keep running unthrottled.
pub fn popup_hidden_labels(active: Option<&str>, companion: Option<&str>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for &label in [active, companion].iter().flatten() {
        if !out.iter().any(|seen| seen == label) {
            out.push(label.to_string());
        }
    }
    out
}

pub fn drawer_width(inner_w: f64) -> f64 {
    DRAWER_W.min(inner_w - SIDEBAR_W - 32.0).max(0.0)
}

pub fn clamp_split_ratio(ratio: f64, content_w: f64) -> f64 {
    let avail = (content_w - DIVIDER_W).max(0.0);
    if avail <= 0.0 {
        return 0.5;
    }
    let min_main = MIN_PANE_W.min(avail / 2.0);
    let main = (avail * ratio).clamp(min_main, avail - min_main);
    main / avail
}

pub fn compute_split_gate(inner_w: f64, monitor_logical_w: f64) -> bool {
    inner_w >= MIN_WINDOW_LOGICAL_W && monitor_logical_w >= MIN_MONITOR_LOGICAL_W
}

/// A window is usable only when enough of it overlaps a current monitor
/// to grab its title bar. Monitor rectangles are physical pixels.
pub fn window_intersects_monitors(
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    monitors: &[(f64, f64, f64, f64)],
) -> bool {
    monitors.iter().any(|&(mx, my, mw, mh)| {
        let visible_w = (x + width).min(mx + mw) - x.max(mx);
        let visible_h = (y + height).min(my + mh) - y.max(my);
        visible_w >= MIN_VISIBLE_WINDOW_W && visible_h >= MIN_VISIBLE_WINDOW_H
    })
}

#[derive(Clone, Debug, PartialEq)]
pub struct Placement {
    pub label: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub visible: bool,
}

#[derive(Clone, Debug, Default)]
pub struct LayoutInput {
    pub labels: Vec<String>,
    pub active: Option<String>,
    pub companion: Option<String>,
    pub split_mode: bool,
    pub gate_ok: bool,
    pub picking: bool,
    pub drawer: bool,
    pub services_hidden: bool,
    pub ratio: f64,
    pub inner_w: f64,
    pub inner_h: f64,
}

pub fn compute_layout(input: &LayoutInput) -> Vec<Placement> {
    let (px, py, cw, ch) = service_bounds(input.inner_w, input.inner_h);
    let split = input.split_mode && input.gate_ok;
    let blocked = input.services_hidden;
    let avail = cw - DIVIDER_W;
    let main_w = avail * clamp_split_ratio(input.ratio, cw);
    let drawer_w = drawer_width(input.inner_w);

    input
        .labels
        .iter()
        .map(|label| {
            let is_active = input.active.as_deref() == Some(label.as_str());
            let is_companion = split
                && !input.picking
                && !input.drawer
                && input.companion.as_deref() == Some(label.as_str());
            let (x, y, w, h) = if is_active {
                if split {
                    (px, py, main_w, ch)
                } else if input.drawer {
                    (px, py, (cw - drawer_w).max(0.0), ch)
                } else {
                    (px, py, cw, ch)
                }
            } else if is_companion {
                (
                    px + main_w + DIVIDER_W,
                    py + COMPANION_STRIP_H,
                    (avail - main_w).max(0.0),
                    (ch - COMPANION_STRIP_H).max(100.0),
                )
            } else {
                (PARK_POS, PARK_POS, cw, ch)
            };
            Placement {
                label: label.clone(),
                x,
                y,
                w,
                h,
                visible: !blocked,
            }
        })
        .collect()
}

/// First victim chosen by LRU eviction, if any.
/// Single entry point used by the platform shell so the decision stays testable.
pub fn eviction_victim(
    mru: &[String],
    pinned: &HashSet<String>,
    protected: &HashSet<String>,
    downloading: &HashSet<String>,
    max: usize,
) -> Option<String> {
    if max == 0 {
        return None;
    }
    eviction_victim_over_limit(mru, pinned, protected, downloading, max)
}

/// Pick a victim while reserving one slot for a service that is about to be
/// created. `max == 0` still means unlimited; unlike the normal helper,
/// reserving the last slot is allowed because limit 0 here is explicit.
pub fn eviction_victim_before_create(
    mru: &[String],
    pinned: &HashSet<String>,
    protected: &HashSet<String>,
    downloading: &HashSet<String>,
    max: usize,
) -> Option<String> {
    if max == 0 {
        return None;
    }
    eviction_victim_over_limit(mru, pinned, protected, downloading, max.saturating_sub(1))
}

fn eviction_victim_over_limit(
    mru: &[String],
    pinned: &HashSet<String>,
    protected: &HashSet<String>,
    downloading: &HashSet<String>,
    max: usize,
) -> Option<String> {
    // plan_eviction takes the reversed eligible list, so its first victim
    // is always the least-recently-used eligible label. Count in one pass
    // and clone only when an eviction is actually due.
    let mut count = 0usize;
    let mut last: Option<&String> = None;
    for label in mru {
        if !pinned.contains(id_from_label(label))
            && !protected.contains(label.as_str())
            && !downloading.contains(label.as_str())
        {
            count += 1;
            last = Some(label);
        }
    }
    if count > max {
        last.cloned()
    } else {
        None
    }
}

/// Exercised by the core tests and `benches/perf.rs`; kept as the pure
/// domain entry point even though today's shell intentionally does not evict
/// in bulk (it asks `eviction_victim` for one label).
#[cfg_attr(not(test), allow(dead_code))]
pub fn plan_eviction(
    mru: &[String],
    pinned: &HashSet<String>,
    protected: &HashSet<String>,
    downloading: &HashSet<String>,
    max: usize,
) -> Vec<String> {
    if max == 0 {
        return Vec::new();
    }
    let eligible: Vec<&String> = mru
        .iter()
        .filter(|label| {
            !pinned.contains(id_from_label(label))
                && !protected.contains(*label)
                && !downloading.contains(*label)
        })
        .collect();
    let excess = eligible.len().saturating_sub(max);
    eligible.into_iter().rev().take(excess).cloned().collect()
}

#[derive(Clone, Debug, PartialEq)]
pub struct Notice {
    pub service_id: String,
    pub title: String,
    pub body: String,
    pub tag: String,
    pub at_ms: u64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum NoticeOutcome {
    Added,
    Replaced,
    Dropped,
}

pub fn record_notice(list: &mut Vec<Notice>, note: Notice) -> NoticeOutcome {
    if !note.tag.is_empty() {
        if let Some(pos) = list
            .iter()
            .rposition(|n| n.service_id == note.service_id && n.tag == note.tag)
        {
            list.remove(pos);
            list.push(note);
            return NoticeOutcome::Replaced;
        }
    }
    let duplicate = list.iter().any(|n| {
        n.service_id == note.service_id
            && n.title == note.title
            && n.body == note.body
            && note.at_ms >= n.at_ms
            && note.at_ms - n.at_ms <= DEDUPE_WINDOW_MS
    });
    if duplicate {
        return NoticeOutcome::Dropped;
    }
    list.push(note);
    NoticeOutcome::Added
}

pub fn cap_notices(list: &mut Vec<Notice>, max: usize) {
    if list.len() > max {
        let excess = list.len() - max;
        list.drain(..excess);
    }
}

#[cfg_attr(not(test), allow(dead_code))]
#[derive(Clone, Debug, PartialEq)]
pub struct Snapshot {
    pub rev: u64,
    pub data: Vec<(String, String)>,
}

/// Revisioned snapshot filter, covered by tests and the bench; the UI now
/// performs the same merge before saving.
#[cfg_attr(not(test), allow(dead_code))]
pub fn newer_snapshot(
    local_rev: u64,
    incoming: &Snapshot,
    managed_keys: &[&str],
) -> Option<Snapshot> {
    if incoming.rev <= local_rev {
        return None;
    }
    let data = managed_keys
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
    Some(Snapshot {
        rev: incoming.rev,
        data,
    })
}

#[cfg_attr(not(test), allow(dead_code))]
pub fn with_preserved_lock(
    data: Vec<(String, String)>,
    existing_lock: Option<String>,
) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = data
        .into_iter()
        .filter(|(k, _)| k != "ramerame.lock")
        .collect();
    if let Some(lock) = existing_lock {
        out.push(("ramerame.lock".to_string(), lock));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_identifiers_and_urls() {
        assert!(valid_id("whatsapp-2"));
        assert!(!valid_id("../evil"));
        assert!(!valid_id("Upper"));
        assert!(!valid_id(""));
        assert!(valid_url("HTTPS://example.com"));
        assert!(valid_url("http://localhost:8080"));
        assert!(valid_url("https://user:pass@example.com/path?q=1#frag"));
        assert!(!valid_url("https://"));
        assert!(!valid_url("https:///x"));
        assert!(!valid_url("https://?q=1"));
        assert!(!valid_url("https://#frag"));
        assert!(!valid_url("https://exa mple.com"));
        assert!(!valid_url("https://exa\tmple.com"));
        assert!(!valid_url("https://example.com/\n"));
        assert!(!valid_url("file:///etc/passwd"));
        assert!(!valid_url("javascript:alert(1)"));
        assert!(is_youtube_host("www.youtube.com"));
        assert!(!is_youtube_host("notyoutube.com"));
        assert_eq!(label_for("x"), "service-x");
        assert_eq!(id_from_label("service-x"), "x");
    }

    #[test]
    fn parses_unread_like_original() {
        assert_eq!(parse_unread("(3) WhatsApp"), 3);
        assert_eq!(parse_unread("Inbox (12) - Gmail"), 12);
        assert_eq!(parse_unread("Kotak Masuk (3) - a@b.com"), 3);
        assert_eq!(parse_unread("(2024) Rekap"), 0);
        assert_eq!(parse_unread("(1000) TooMany"), 0);
        assert_eq!(parse_unread("No badge"), 0);
    }

    #[test]
    fn parse_unread_keeps_40_char_window_and_unicode() {
        assert_eq!(parse_unread(&("x".repeat(37) + "(5)")), 5);
        assert_eq!(parse_unread(&("x".repeat(38) + "(5)")), 0);
        assert_eq!(parse_unread(&("x".repeat(39) + "(5)")), 0);
        assert_eq!(parse_unread(&("😀".repeat(20) + "(3)")), 3);
        assert_eq!(parse_unread(&("😀".repeat(40) + "(3)")), 0);
    }

    #[test]
    fn youtube_suffix_is_case_insensitive_and_anchored() {
        assert!(is_youtube_host("www.youtube.com"));
        assert!(is_youtube_host("WWW.YouTube.COM"));
        assert!(is_youtube_host(".youtube.com"));
        assert!(!is_youtube_host("notyoutube.com"));
        assert!(!is_youtube_host("youtube.com.evil"));
        assert!(!is_youtube_host("x.youtube.com.evil.test"));
    }

    #[test]
    fn eviction_victim_skips_protected_lru_and_keeps_unlimited() {
        let mru = labels(&["service-a", "service-b", "service-c", "service-d"]);
        let none = HashSet::new();
        let protected: HashSet<String> = ["service-d"].iter().map(|s| s.to_string()).collect();
        assert_eq!(
            eviction_victim(&mru, &none, &protected, &none, 2),
            Some("service-c".into())
        );
        assert_eq!(eviction_victim(&mru, &none, &protected, &none, 0), None);
        assert_eq!(eviction_victim(&mru, &none, &protected, &none, 3), None);
    }

    #[test]
    fn eviction_before_create_reserves_the_last_slot() {
        let mru = labels(&["service-a", "service-b"]);
        let none = HashSet::new();
        assert_eq!(
            eviction_victim_before_create(&mru, &none, &none, &none, 1),
            Some("service-b".into()),
            "limit one must free the existing slot before creating the next view"
        );
        assert_eq!(
            eviction_victim_before_create(&mru, &none, &none, &none, 2),
            Some("service-b".into())
        );
        assert_eq!(
            eviction_victim_before_create(&mru, &none, &none, &none, 3),
            None
        );
        assert_eq!(
            eviction_victim_before_create(&mru, &none, &none, &none, 0),
            None,
            "zero remains unlimited"
        );
    }

    #[test]
    fn clamps_split_ratio_and_gate() {
        assert!((clamp_split_ratio(0.5, 1600.0) - 0.5).abs() < 1e-9);
        assert!(clamp_split_ratio(0.01, 1600.0) >= 400.0 / 1594.0 - 1e-9);
        assert_eq!(clamp_split_ratio(0.5, 0.0), 0.5);
        assert!(compute_split_gate(1180.0, 1280.0));
        assert!(compute_split_gate(1366.0, 1366.0));
        assert!(!compute_split_gate(1179.0, 1280.0));
        assert!(!compute_split_gate(1180.0, 1279.0));
        assert!(!compute_split_gate(1180.0, 0.0));
        assert!(drawer_width(1280.0) > 0.0);
    }

    fn labels(names: &[&str]) -> Vec<String> {
        names.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn layout_parks_inactive_and_respects_drawer() {
        let input = LayoutInput {
            labels: labels(&["service-a", "service-b"]),
            active: Some("service-a".into()),
            inner_w: 1280.0,
            inner_h: 800.0,
            ratio: 0.5,
            ..Default::default()
        };
        let p = compute_layout(&input);
        assert_eq!(p[0].x, 76.0);
        assert_eq!(p[0].y, 44.0);
        assert!(p[0].visible);
        assert_eq!(p[1].x, PARK_POS);
        assert!(p[1].visible);
        let drawered = LayoutInput {
            drawer: true,
            ..input.clone()
        };
        assert!(compute_layout(&drawered)[0].w < 1280.0 - 76.0);
        let blocked = LayoutInput {
            services_hidden: true,
            ..input
        };
        assert!(compute_layout(&blocked).iter().all(|p| !p.visible));
    }

    #[test]
    fn layout_places_split_companion_and_parks_it_for_drawer() {
        let input = LayoutInput {
            labels: labels(&["service-a", "service-b"]),
            active: Some("service-a".into()),
            companion: Some("service-b".into()),
            split_mode: true,
            gate_ok: true,
            inner_w: 1920.0,
            inner_h: 1000.0,
            ratio: 0.5,
            ..Default::default()
        };
        let p = compute_layout(&input);
        assert_eq!(p[0].w, p[1].w);
        assert_eq!(p[1].y, 44.0 + COMPANION_STRIP_H);
        let with_drawer = LayoutInput {
            drawer: true,
            ..input
        };
        assert_eq!(compute_layout(&with_drawer)[1].x, PARK_POS);
    }

    #[test]
    fn eviction_exempts_pinned_downloading_and_panes() {
        let mru = labels(&[
            "service-a",
            "service-b",
            "service-c",
            "service-d",
            "service-e",
        ]);
        let pinned: HashSet<String> = ["a"].iter().map(|s| s.to_string()).collect();
        let protected: HashSet<String> = ["service-d"].iter().map(|s| s.to_string()).collect();
        let downloading: HashSet<String> = ["service-c"].iter().map(|s| s.to_string()).collect();
        assert_eq!(
            plan_eviction(&mru, &pinned, &protected, &downloading, 1),
            labels(&["service-e"])
        );
        assert!(
            plan_eviction(&mru, &HashSet::new(), &HashSet::new(), &HashSet::new(), 0).is_empty()
        );
    }

    #[test]
    fn business_flow_evict_notice_and_snapshot() {
        let mru = labels(&[
            "service-wa",
            "service-tg",
            "service-gm",
            "service-yt",
            "service-x",
            "service-last",
        ]);
        let pinned: HashSet<String> = ["wa"].iter().map(|s| s.to_string()).collect();
        let protected: HashSet<String> = ["service-tg"].iter().map(|s| s.to_string()).collect();
        let downloading: HashSet<String> = ["service-gm"].iter().map(|s| s.to_string()).collect();
        assert_eq!(
            plan_eviction(&mru, &pinned, &protected, &downloading, 2),
            labels(&["service-last"])
        );

        let mut notices = Vec::new();
        let first = Notice {
            service_id: "wa".into(),
            title: "m".into(),
            body: "b".into(),
            tag: "t".into(),
            at_ms: 100,
        };
        assert_eq!(
            record_notice(&mut notices, first.clone()),
            NoticeOutcome::Added
        );
        let mut update = first.clone();
        update.body = "b2".into();
        update.at_ms = 200;
        assert_eq!(record_notice(&mut notices, update), NoticeOutcome::Replaced);
        assert_eq!(notices.len(), 1);
        cap_notices(&mut notices, 1);
        assert_eq!(notices.len(), 1);

        let incoming = Snapshot {
            rev: 5,
            data: vec![("a".into(), "1".into()), ("evil".into(), "2".into())],
        };
        let applied = newer_snapshot(4, &incoming, &["a"]).unwrap();
        assert_eq!(applied.data.len(), 1);
        let saved = with_preserved_lock(applied.data, Some("blob".into()));
        assert!(saved
            .iter()
            .any(|(k, v)| k == "ramerame.lock" && v == "blob"));
    }

    #[test]
    fn pin_brake_counts_failures_and_opens_cooldown() {
        assert!(!pin_brake_active(1000, 1000));
        assert!(pin_brake_active(1000, 31_000));
        assert_eq!(pin_failure_state(0, 1000), (1, 0));
        assert_eq!(pin_failure_state(3, 1000), (4, 0));
        assert_eq!(pin_failure_state(4, 1000), (0, 31_000));
        assert_eq!(pin_failure_state(u32::MAX, 1000).0, 0);
    }

    #[test]
    fn popup_hides_only_active_and_companion() {
        assert_eq!(
            popup_hidden_labels(Some("service-a"), Some("service-b")),
            labels(&["service-a", "service-b"])
        );
        assert_eq!(
            popup_hidden_labels(Some("service-a"), Some("service-a")),
            labels(&["service-a"])
        );
        assert!(popup_hidden_labels(None, None).is_empty());
    }

    #[test]
    fn eviction_victim_picks_one_least_recently_used() {
        let mru = labels(&["service-a", "service-b", "service-c"]);
        let none = HashSet::new();
        assert_eq!(
            eviction_victim(&mru, &none, &none, &none, 2),
            Some("service-c".into())
        );
        assert_eq!(eviction_victim(&mru, &none, &none, &none, 3), None);
        assert_eq!(eviction_victim(&mru, &none, &none, &none, 0), None);
    }

    #[test]
    fn notices_dedupe_by_tag_and_identity() {
        let mut list = Vec::new();
        let a = Notice {
            service_id: "wa".into(),
            title: "t".into(),
            body: "b".into(),
            tag: "x".into(),
            at_ms: 1000,
        };
        assert_eq!(record_notice(&mut list, a.clone()), NoticeOutcome::Added);
        let mut update = a.clone();
        update.body = "b2".into();
        update.at_ms = 2000;
        assert_eq!(record_notice(&mut list, update), NoticeOutcome::Replaced);
        assert_eq!(list.len(), 1);
        let plain = Notice {
            service_id: "wa".into(),
            title: "p".into(),
            body: "q".into(),
            tag: String::new(),
            at_ms: 1000,
        };
        assert_eq!(
            record_notice(&mut list, plain.clone()),
            NoticeOutcome::Added
        );
        let mut identical = plain.clone();
        identical.at_ms = 3000;
        assert_eq!(record_notice(&mut list, identical), NoticeOutcome::Dropped);
        let mut later = plain.clone();
        later.at_ms = 9000;
        assert_eq!(record_notice(&mut list, later), NoticeOutcome::Added);
        cap_notices(&mut list, 1);
        assert_eq!(list.len(), 1);
    }

    #[test]
    fn config_snapshots_are_revisioned_and_preserve_lock() {
        let managed = ["a", "b"];
        let incoming = Snapshot {
            rev: 2,
            data: vec![
                ("a".into(), "1".into()),
                ("b".into(), "2".into()),
                ("evil".into(), "x".into()),
            ],
        };
        assert!(newer_snapshot(2, &incoming, &managed).is_none());
        let applied = newer_snapshot(1, &incoming, &managed).unwrap();
        assert_eq!(applied.data.len(), 2);
        assert!(applied
            .data
            .iter()
            .all(|(k, _)| managed.contains(&k.as_str())));
        let saved = with_preserved_lock(applied.data, Some("lockblob".into()));
        assert!(saved
            .iter()
            .any(|(k, v)| k == "ramerame.lock" && v == "lockblob"));
        let without = with_preserved_lock(saved, None);
        assert!(without.iter().all(|(k, _)| k != "ramerame.lock"));
    }

    #[test]
    fn base64_roundtrips_and_rejects_bad_padding() {
        for len in 1..40 {
            let raw: Vec<u8> = (0..len).map(|i| (i * 37) as u8).collect();
            let encoded = b64_encode(&raw);
            assert_eq!(b64_decode(&encoded).unwrap(), raw);
        }
        assert_eq!(b64_encode(b""), "");
        assert_eq!(b64_decode(""), None);
        assert_eq!(b64_decode("SGVsbG8="), Some(b"Hello".to_vec()));
        assert_eq!(b64_decode(" SGVs bG8= "), Some(b"Hello".to_vec()));
        assert_eq!(b64_decode("A=AA"), None);
        assert_eq!(b64_decode("AA=A"), None);
        assert_eq!(b64_decode("===="), None);
        assert_eq!(b64_decode("A==="), None);
        assert_eq!(b64_decode("AAAA===="), None);
        assert_eq!(b64_decode("AA$A"), None);
        assert_eq!(b64_decode("AAA"), None);
    }

    #[test]
    fn detects_windows_outside_every_monitor() {
        let monitors = [(0.0, 0.0, 1920.0, 1080.0), (1920.0, 0.0, 2560.0, 1440.0)];
        assert!(window_intersects_monitors(
            100.0, 100.0, 1280.0, 800.0, &monitors
        ));
        assert!(window_intersects_monitors(
            2500.0, 200.0, 1280.0, 800.0, &monitors
        ));
        assert!(!window_intersects_monitors(
            5000.0, 200.0, 1280.0, 800.0, &monitors
        ));
        assert!(
            !window_intersects_monitors(-1270.0, 100.0, 1280.0, 800.0, &monitors),
            "a 10px sliver is not reachable"
        );
        assert!(
            !window_intersects_monitors(100.0, -770.0, 1280.0, 800.0, &monitors),
            "only the bottom 30px visible is not enough"
        );
        assert!(window_intersects_monitors(
            1500.0, 100.0, 1000.0, 800.0, &monitors
        ));
        assert!(!window_intersects_monitors(0.0, 0.0, 100.0, 100.0, &[]));
    }
}
