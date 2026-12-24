//! Shared Tauri-free OS, filesystem, and URL helpers used by both the desktop
//! app (`TikTok-Now`) and the headless Linux backend (`tiktok-now-backend`).

use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

static TEMP_SEQ: AtomicU64 = AtomicU64::new(1);

/// Hide child console windows on Windows when spawning `curl.exe` or `ffmpeg.exe`.
pub fn apply_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

/// Resolve the OS-native `curl` binary, avoiding third-party shims on `PATH`.
pub fn system_curl_bin() -> String {
    #[cfg(windows)]
    {
        let root = env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
        format!("{root}\\System32\\curl.exe")
    }
    #[cfg(not(windows))]
    {
        let sys_curl = Path::new("/usr/bin/curl");
        if sys_curl.is_file() {
            return sys_curl.to_string_lossy().into_owned();
        }
        "curl".to_string()
    }
}

/// Return true if `raw` is a clean `https://` URL without control characters.
pub fn is_safe_https_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    if !trimmed.starts_with("https://") || trimmed.chars().any(|c| c.is_control()) {
        return false;
    }
    url::Url::parse(trimmed)
        .map(|u| u.scheme() == "https" && u.host_str().is_some())
        .unwrap_or(false)
}

/// Generate a collision-free temporary file path next to `target`.
pub fn unique_temp_path_near(target: &Path, tag: &str, ext: &str) -> PathBuf {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map(Path::to_path_buf)
        .unwrap_or_else(env::temp_dir);
    dir.join(format!(".ttnow-{tag}-{ts}-{seq}.{ext}"))
}

/// Atomically replace `target_path` with `temp_path`, falling back to backup+copy
/// across filesystems and always removing partial targets before restoring backups.
pub fn replace_file_atomically(temp_path: &Path, target_path: &Path) -> Result<(), String> {
    if fs::rename(temp_path, target_path).is_ok() {
        return Ok(());
    }
    replace_file_via_backup(temp_path, target_path, |src, dst| fs::copy(src, dst))
}

fn replace_file_via_backup<F>(temp_path: &Path, target_path: &Path, copy_fn: F) -> Result<(), String>
where
    F: FnOnce(&Path, &Path) -> std::io::Result<u64>,
{
    let backup = unique_temp_path_near(target_path, "bak", "tmp");
    let had_backup = target_path.exists() && fs::rename(target_path, &backup).is_ok();
    let res = match fs::rename(temp_path, target_path) {
        Ok(()) => Ok(()),
        Err(rename_err) => match copy_fn(temp_path, target_path) {
            Ok(_) => Ok(()),
            Err(copy_err) => {
                // Always clear a partial destination so Windows backup restore never hits ALREADY_EXISTS.
                let _ = fs::remove_file(target_path);
                Err(format!(
                    "Failed to replace destination file ({rename_err}; {copy_err})"
                ))
            }
        },
    };
    let _ = fs::remove_file(temp_path);
    if res.is_ok() {
        if had_backup {
            let _ = fs::remove_file(&backup);
        }
    } else if had_backup {
        let _ = fs::rename(&backup, target_path);
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_restore_clears_partial_target_on_copy_failure() {
        let dir = env::temp_dir().join(format!(
            "ttnow-util-replace-{}-{}",
            std::process::id(),
            TEMP_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let src = dir.join("missing-src.tmp");
        let dst = dir.join("target.json");
        fs::write(&dst, b"original-good").unwrap();

        let err = replace_file_via_backup(&src, &dst, |_from, to| {
            // Simulate partial copy failing halfway through write.
            fs::write(to, b"truncated")?;
            Err(std::io::Error::other("disk full"))
        });
        assert!(err.is_err());
        assert_eq!(fs::read(&dst).unwrap(), b"original-good");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn https_url_validator_rejects_http_and_controls() {
        assert!(is_safe_https_url("https://www.tiktok.com/@a/video/1"));
        assert!(!is_safe_https_url("http://www.tiktok.com/@a/video/1"));
        assert!(!is_safe_https_url("https://www.tiktok.com/\r\nbad"));
        assert!(!is_safe_https_url("javascript:alert(1)"));
    }
}
