use std::{
    collections::{HashMap, HashSet},
    path::Path,
    time::SystemTime,
};

pub type FileFingerprint = (u64, Option<SystemTime>);
pub type DownloadSnapshot = HashMap<String, FileFingerprint>;

pub struct DownloadsWatcher {
    known: HashSet<String>,
    pending: HashMap<String, (FileFingerprint, u8)>,
    enabled: bool,
}

impl DownloadsWatcher {
    pub fn new(initial: &DownloadSnapshot) -> Self {
        Self {
            known: initial.keys().cloned().collect(),
            pending: HashMap::new(),
            enabled: false,
        }
    }

    pub fn update(&mut self, enabled: bool, current: &DownloadSnapshot) -> Vec<String> {
        if !enabled || !self.enabled {
            self.known = current.keys().cloned().collect();
            self.pending.clear();
            self.enabled = enabled;
            return Vec::new();
        }

        self.known.retain(|path| current.contains_key(path));
        self.pending.retain(|path, _| current.contains_key(path));
        let mut ready = Vec::new();

        for (path, fingerprint) in current {
            if self.known.contains(path) { continue; }
            if !is_download_candidate(Path::new(path)) {
                self.known.insert(path.clone());
                continue;
            }
            match self.pending.get_mut(path) {
                Some((previous, stable_checks)) if previous == fingerprint => {
                    *stable_checks = stable_checks.saturating_add(1);
                    if *stable_checks >= 1 { ready.push(path.clone()); }
                }
                Some((previous, stable_checks)) => {
                    *previous = *fingerprint;
                    *stable_checks = 0;
                }
                None => {
                    self.pending.insert(path.clone(), (*fingerprint, 0));
                }
            }
        }
        ready
    }

    pub fn mark_handled(&mut self, path: &str) {
        self.known.insert(path.to_string());
        self.pending.remove(path);
    }
}

pub fn is_download_candidate(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|value| value.to_str()) else { return false; };
    if name.starts_with('.') { return false; }
    !matches!(
        path.extension().and_then(|value| value.to_str()).map(str::to_lowercase).as_deref(),
        Some("crdownload" | "download" | "part" | "partial" | "tmp" | "temp" | "filepart" | "opdownload" | "aria2")
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(items: &[(&str, u64)]) -> DownloadSnapshot {
        items.iter().map(|(path, size)| ((*path).into(), (*size, None))).collect()
    }

    #[test]
    fn enabling_uses_current_files_as_the_baseline() {
        let initial = snapshot(&[("/Downloads/old.pdf", 10)]);
        let mut watcher = DownloadsWatcher::new(&initial);
        let enabled = snapshot(&[("/Downloads/old.pdf", 10), ("/Downloads/existing.pdf", 20)]);
        assert!(watcher.update(true, &enabled).is_empty());
        assert!(watcher.update(true, &enabled).is_empty());
    }

    #[test]
    fn a_new_file_must_be_stable_for_two_scans() {
        let initial = snapshot(&[("/Downloads/old.pdf", 10)]);
        let mut watcher = DownloadsWatcher::new(&initial);
        assert!(watcher.update(true, &initial).is_empty());
        let first = snapshot(&[("/Downloads/old.pdf", 10), ("/Downloads/new.pdf", 20)]);
        assert!(watcher.update(true, &first).is_empty());
        assert_eq!(watcher.update(true, &first), vec!["/Downloads/new.pdf"]);
        watcher.mark_handled("/Downloads/new.pdf");
        assert!(watcher.update(true, &first).is_empty());
    }

    #[test]
    fn changing_downloads_wait_until_the_size_stops_changing() {
        let initial = DownloadSnapshot::new();
        let mut watcher = DownloadsWatcher::new(&initial);
        assert!(watcher.update(true, &initial).is_empty());
        assert!(watcher.update(true, &snapshot(&[("/Downloads/new.pdf", 20)])).is_empty());
        assert!(watcher.update(true, &snapshot(&[("/Downloads/new.pdf", 30)])).is_empty());
        assert_eq!(
            watcher.update(true, &snapshot(&[("/Downloads/new.pdf", 30)])),
            vec!["/Downloads/new.pdf"],
        );
    }

    #[test]
    fn temporary_download_files_are_never_enqueued() {
        let initial = DownloadSnapshot::new();
        let mut watcher = DownloadsWatcher::new(&initial);
        assert!(watcher.update(true, &initial).is_empty());
        let current = snapshot(&[
            ("/Downloads/file.crdownload", 20),
            ("/Downloads/file.partial", 20),
            ("/Downloads/file.aria2", 20),
            ("/Downloads/.hidden.pdf", 20),
        ]);
        assert!(watcher.update(true, &current).is_empty());
        assert!(watcher.update(true, &current).is_empty());
    }

    #[test]
    fn completed_regular_files_are_candidates() {
        assert!(is_download_candidate(Path::new("/Downloads/report.pdf")));
        assert!(is_download_candidate(Path::new("/Downloads/archive.zip")));
        assert!(!is_download_candidate(Path::new("/Downloads/.DS_Store")));
        assert!(!is_download_candidate(Path::new("/Downloads/video.mp4.part")));
    }

    #[test]
    fn disabling_refreshes_the_next_baseline() {
        let initial = DownloadSnapshot::new();
        let mut watcher = DownloadsWatcher::new(&initial);
        assert!(watcher.update(true, &initial).is_empty());
        let while_disabled = snapshot(&[("/Downloads/while-disabled.pdf", 20)]);
        assert!(watcher.update(false, &while_disabled).is_empty());
        assert!(watcher.update(true, &while_disabled).is_empty());
        assert!(watcher.update(true, &while_disabled).is_empty());
    }
}
