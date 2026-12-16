use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

static WRITE_SEQ: AtomicU64 = AtomicU64::new(0);
static LOG_PATH: OnceLock<Mutex<PathBuf>> = OnceLock::new();

pub const MAX_LOG_BYTES: u64 = 512 * 1024;

pub fn log_path(dir: &Path) -> PathBuf {
    dir.join("ramerame.log")
}
pub fn backup_path(path: &Path) -> PathBuf {
    path.with_extension("bak.json")
}
/// Recursive byte size of a profile directory; symlinks are skipped so a
/// profile entry cannot make the report traverse outside the profile tree.
pub fn directory_size(path: &Path) -> u64 {
    fn walk(dir: &Path) -> u64 {
        let Ok(entries) = std::fs::read_dir(dir) else {
            return 0;
        };
        let mut total = 0u64;
        for entry in entries.flatten() {
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                total = total.saturating_add(walk(&entry.path()));
            } else if kind.is_file() {
                if let Ok(meta) = entry.metadata() {
                    total = total.saturating_add(meta.len());
                }
            }
        }
        total
    }
    if !path.is_dir() {
        return 0;
    }
    walk(path)
}
pub fn should_rotate(bytes: u64) -> bool {
    bytes > MAX_LOG_BYTES
}

fn rotate_log(path: &Path) {
    let rotated = path.with_extension("log.1");
    let _ = std::fs::remove_file(&rotated);
    let _ = std::fs::rename(path, rotated);
}

/// Rotate before an append would push the live log past the cap, so a
/// long-running process stays bounded instead of only rotating at startup.
pub fn append_log_line(path: &Path, line: &str) {
    let current = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    if should_rotate(current.saturating_add(line.len() as u64)) {
        rotate_log(path);
    }
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        let _ = file.write_all(line.as_bytes());
    }
}

/// Bounded, append-only operational log. Events carry no user content.
pub fn init_log(dir: &Path) {
    let _ = std::fs::create_dir_all(dir);
    let path = log_path(dir);
    if let Ok(meta) = std::fs::metadata(&path) {
        if should_rotate(meta.len()) {
            rotate_log(&path);
        }
    }
    let _ = LOG_PATH.set(Mutex::new(path));
}

pub fn log(level: &str, event: &str) {
    let Some(cell) = LOG_PATH.get() else { return };
    let path = cell.lock().unwrap();
    let line = format!("{} {} {}\n", now_ms(), level, event);
    append_log_line(&path, &line);
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Atomic replace: a crash can never leave a half-written config or
/// notification store. Both original stores used this pattern.
pub fn atomic_write(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    // A fixed tmp name races when config and lock writers overlap:
    // one writer can rename another writer's staged bytes.
    let seq = WRITE_SEQ.fetch_add(1, Ordering::SeqCst);
    let tmp = path.with_extension(format!("tmp-{}-{}", std::process::id(), seq));
    std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
    let result = std::fs::rename(&tmp, path).map_err(|e| e.to_string());
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

struct Timer {
    jobs: std::collections::HashMap<usize, (Instant, Box<dyn FnOnce() + Send>)>,
}
type TimerPair = Arc<(Mutex<Timer>, Condvar)>;
static TIMER: OnceLock<TimerPair> = OnceLock::new();

fn timer() -> TimerPair {
    TIMER
        .get_or_init(|| {
            let pair: TimerPair = Arc::new((
                Mutex::new(Timer {
                    jobs: std::collections::HashMap::new(),
                }),
                Condvar::new(),
            ));
            let worker = pair.clone();
            std::thread::spawn(move || loop {
                let (lock, cv) = &*worker;
                let mut state = lock.lock().unwrap();
                while state.jobs.is_empty() {
                    state = cv.wait(state).unwrap();
                }
                let wait = state
                    .jobs
                    .values()
                    .map(|(deadline, _)| deadline.saturating_duration_since(Instant::now()))
                    .min()
                    .unwrap_or(Duration::ZERO);
                if !wait.is_zero() {
                    let (guard, _) = cv
                        .wait_timeout(state, wait)
                        .unwrap_or_else(|poisoned| poisoned.into_inner());
                    state = guard;
                    continue;
                }
                let now = Instant::now();
                let due: Vec<usize> = state
                    .jobs
                    .iter()
                    .filter(|(_, (deadline, _))| *deadline <= now)
                    .map(|(id, _)| *id)
                    .collect();
                let mut run = Vec::with_capacity(due.len());
                for id in due {
                    if let Some((_, job)) = state.jobs.remove(&id) {
                        run.push(job);
                    }
                }
                drop(state);
                for job in run {
                    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(job));
                }
            });
            pair
        })
        .clone()
}

/// Coalescing debounce: only the last call inside the delay runs. Each
/// debouncer stream is keyed by its generation counter so unrelated
/// streams (window resize vs. notification persistence) never overwrite
/// each other's pending jobs. One timer thread serves every caller.
pub fn debounced<F>(generation: Arc<AtomicU64>, delay_ms: u64, f: F)
where
    F: FnOnce() + Send + 'static,
{
    let ticket = generation.fetch_add(1, Ordering::SeqCst) + 1;
    let guard = generation.clone();
    let key = Arc::as_ptr(&generation) as usize;
    let (lock, cv) = &*timer();
    let mut state = lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    state.jobs.insert(
        key,
        (
            Instant::now() + Duration::from_millis(delay_ms),
            Box::new(move || {
                // A caller that bumps the generation (for example
                // notifications::flush) cancels the pending job instead of
                // letting it run after the fact.
                if guard.load(Ordering::SeqCst) == ticket {
                    f();
                }
            }),
        ),
    );
    cv.notify_one();
}

#[cfg(test)]
mod tests {
    use super::*;

    static DEBOUNCE_TEST_LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn concurrent_writes_leave_one_whole_value_and_no_temp_files() {
        let dir = std::env::temp_dir().join(format!(
            "ramerame-atomic-{}-{}",
            std::process::id(),
            now_ms()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("value.json");
        let mut handles = Vec::new();
        for n in 0..16 {
            let target = path.clone();
            handles.push(std::thread::spawn(move || {
                atomic_write(&target, &format!("{{\"n\":{}}}", n)).unwrap();
            }));
        }
        for handle in handles {
            handle.join().unwrap();
        }
        let text = std::fs::read_to_string(&path).unwrap();
        assert!(
            text.starts_with("{\"n\":") && text.ends_with('}'),
            "partial write: {}",
            text
        );
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .filter(|entry| entry.file_name() != "value.json")
            .collect();
        assert!(leftovers.is_empty(), "staged temp file left behind");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn operational_paths_and_rotation_threshold() {
        let dir = std::env::temp_dir().join(format!("ramerame-paths-{}", std::process::id()));
        assert_eq!(log_path(&dir), dir.join("ramerame.log"));
        assert_eq!(
            log_path(&dir).with_extension("log.1"),
            dir.join("ramerame.log.1")
        );
        assert_eq!(
            backup_path(&dir.join("config.json")),
            dir.join("config.bak.json")
        );
        assert!(!should_rotate(MAX_LOG_BYTES));
        assert!(should_rotate(MAX_LOG_BYTES + 1));
    }

    #[test]
    fn runtime_log_rotation_bounds_live_and_rotated_files() {
        let dir = std::env::temp_dir().join(format!(
            "ramerame-log-rotate-{}-{}",
            std::process::id(),
            now_ms()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = log_path(&dir);
        let line = format!("{} INFO service-created\n", "x".repeat(100));
        for _ in 0..6500 {
            append_log_line(&path, &line);
        }
        let live = std::fs::metadata(&path).unwrap().len();
        let rotated = path.with_extension("log.1");
        let previous = std::fs::metadata(&rotated).unwrap().len();
        assert!(live <= MAX_LOG_BYTES, "live log exceeded cap: {}", live);
        assert!(
            previous <= MAX_LOG_BYTES,
            "rotated log exceeded cap: {}",
            previous
        );
        assert!(previous > 0, "rotation must keep the previous segment");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn debounce_runs_only_last_job_and_survives_it() {
        let _guard = DEBOUNCE_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let gen = Arc::new(AtomicU64::new(0));
        let hits = Arc::new(AtomicU64::new(0));
        for _ in 0..50 {
            let hits = hits.clone();
            debounced(gen.clone(), 20, move || {
                hits.fetch_add(1, Ordering::SeqCst);
            });
        }
        std::thread::sleep(Duration::from_millis(120));
        assert_eq!(hits.load(Ordering::SeqCst), 1);
        let hits2 = hits.clone();
        debounced(gen, 20, move || {
            hits2.fetch_add(1, Ordering::SeqCst);
        });
        std::thread::sleep(Duration::from_millis(120));
        assert_eq!(
            hits.load(Ordering::SeqCst),
            2,
            "timer thread must stay alive"
        );
    }

    #[test]
    fn debounce_generation_bump_cancels_pending_job() {
        let _guard = DEBOUNCE_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let gen = Arc::new(AtomicU64::new(0));
        let hits = Arc::new(AtomicU64::new(0));
        let pending = hits.clone();
        debounced(gen.clone(), 30, move || {
            pending.fetch_add(1, Ordering::SeqCst);
        });
        gen.fetch_add(1, Ordering::SeqCst);
        std::thread::sleep(Duration::from_millis(120));
        assert_eq!(
            hits.load(Ordering::SeqCst),
            0,
            "bumping the generation must cancel the pending job"
        );
        let later = hits.clone();
        debounced(gen, 20, move || {
            later.fetch_add(1, Ordering::SeqCst);
        });
        std::thread::sleep(Duration::from_millis(120));
        assert_eq!(hits.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn independent_debouncers_do_not_overwrite_each_other() {
        let _guard = DEBOUNCE_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let first = Arc::new(AtomicU64::new(0));
        let second = Arc::new(AtomicU64::new(0));
        let first_hits = Arc::new(AtomicU64::new(0));
        let second_hits = Arc::new(AtomicU64::new(0));
        let hits = first_hits.clone();
        debounced(first.clone(), 60, move || {
            hits.fetch_add(1, Ordering::SeqCst);
        });
        std::thread::sleep(Duration::from_millis(10));
        let hits = second_hits.clone();
        debounced(second, 20, move || {
            hits.fetch_add(1, Ordering::SeqCst);
        });
        std::thread::sleep(Duration::from_millis(140));
        assert_eq!(
            first_hits.load(Ordering::SeqCst),
            1,
            "a second debouncer must not cancel the first stream's job"
        );
        assert_eq!(second_hits.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn directory_size_counts_only_nested_regular_files() {
        let dir = std::env::temp_dir().join(format!(
            "ramerame-dir-size-{}-{}",
            std::process::id(),
            now_ms()
        ));
        std::fs::create_dir_all(dir.join("nested")).unwrap();
        std::fs::write(dir.join("a.bin"), b"hello").unwrap();
        std::fs::write(dir.join("nested").join("b.bin"), b"1234567").unwrap();
        #[cfg(unix)]
        {
            let link = dir.join("link.bin");
            let _ = std::os::unix::fs::symlink(dir.join("a.bin"), &link);
        }
        assert_eq!(directory_size(&dir), 12);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(directory_size(&dir), 0);
    }
}
