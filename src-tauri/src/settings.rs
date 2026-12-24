//! Persistent user settings stored as `settings.json` in the app data directory.

use std::{fs, path::Path, sync::Mutex};

use serde::{Deserialize, Serialize};

pub const SETTINGS_FILE_NAME: &str = "settings.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub borderless_titlebar: bool,
    pub show_download_button: bool,
    pub mute_videos_by_default: bool,
    pub mute_app_audio: bool,
    pub appearance: String,
    pub auto_check_updates: bool,
    pub last_update_check_at: u64,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            borderless_titlebar: true,
            show_download_button: true,
            mute_videos_by_default: false,
            mute_app_audio: false,
            appearance: "match".to_string(),
            auto_check_updates: true,
            last_update_check_at: 0,
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SettingsPatch {
    pub borderless_titlebar: Option<bool>,
    pub show_download_button: Option<bool>,
    pub mute_videos_by_default: Option<bool>,
    pub mute_app_audio: Option<bool>,
    pub appearance: Option<String>,
    pub auto_check_updates: Option<bool>,
    pub last_update_check_at: Option<u64>,
}

pub fn normalize_appearance(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "graphite" => "graphite".to_string(),
        "amoled" => "amoled".to_string(),
        _ => "match".to_string(),
    }
}

pub fn sanitize_settings(mut settings: AppSettings) -> AppSettings {
    settings.appearance = normalize_appearance(&settings.appearance);
    settings
}

pub fn apply_patch(mut current: AppSettings, patch: SettingsPatch) -> AppSettings {
    if let Some(v) = patch.borderless_titlebar {
        current.borderless_titlebar = v;
    }
    if let Some(v) = patch.show_download_button {
        current.show_download_button = v;
    }
    if let Some(v) = patch.mute_videos_by_default {
        current.mute_videos_by_default = v;
    }
    if let Some(v) = patch.mute_app_audio {
        current.mute_app_audio = v;
    }
    if let Some(v) = patch.appearance {
        current.appearance = normalize_appearance(&v);
    }
    if let Some(v) = patch.auto_check_updates {
        current.auto_check_updates = v;
    }
    if let Some(v) = patch.last_update_check_at {
        current.last_update_check_at = v;
    }
    sanitize_settings(current)
}

pub fn load_settings(dir: &Path) -> AppSettings {
    let path = dir.join(SETTINGS_FILE_NAME);
    let Ok(raw) = fs::read_to_string(path) else {
        return AppSettings::default();
    };
    serde_json::from_str::<AppSettings>(&raw)
        .map(sanitize_settings)
        .unwrap_or_default()
}

pub fn save_settings(dir: &Path, settings: &AppSettings) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let clean = sanitize_settings(settings.clone());
    let path = dir.join(SETTINGS_FILE_NAME);
    let tmp = dir.join(format!("{SETTINGS_FILE_NAME}.tmp"));
    let body = serde_json::to_string_pretty(&clean).map_err(|e| e.to_string())?;
    fs::write(&tmp, body).map_err(|e| e.to_string())?;
    crate::util::replace_file_atomically(&tmp, &path)
}

pub fn settings_init_js(settings: &AppSettings) -> String {
    let json = serde_json::to_string(&sanitize_settings(settings.clone()))
        .unwrap_or_else(|_| "{}".to_string());
    format!("window.__TT_SETTINGS__ = {json};")
}

/// Compare only fields that affect live UI rendering so background update-check
/// timestamp updates never trigger unnecessary frontend style/DOM churn.
pub fn ui_fields_differ(a: &AppSettings, b: &AppSettings) -> bool {
    a.borderless_titlebar != b.borderless_titlebar
        || a.show_download_button != b.show_download_button
        || a.mute_videos_by_default != b.mute_videos_by_default
        || a.mute_app_audio != b.mute_app_audio
        || a.appearance != b.appearance
        || a.auto_check_updates != b.auto_check_updates
}

#[derive(Default)]
pub struct SettingsState {
    inner: Mutex<AppSettings>,
}

impl SettingsState {
    pub fn get(&self) -> AppSettings {
        self.inner.lock().unwrap_or_else(|p| p.into_inner()).clone()
    }

    pub fn set(&self, next: AppSettings) -> AppSettings {
        let clean = sanitize_settings(next);
        *self.inner.lock().unwrap_or_else(|p| p.into_inner()) = clean.clone();
        clean
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_and_partial_patch_preserve_other_fields() {
        let base = AppSettings::default();
        assert!(base.borderless_titlebar);
        assert!(base.show_download_button);
        assert!(!base.mute_videos_by_default);
        assert!(!base.mute_app_audio);
        assert_eq!(base.appearance, "match");
        assert!(base.auto_check_updates);

        let patched = apply_patch(
            base,
            SettingsPatch {
                borderless_titlebar: Some(false),
                show_download_button: Some(false),
                appearance: Some("AMOLED".to_string()),
                ..Default::default()
            },
        );
        assert!(!patched.borderless_titlebar);
        assert!(!patched.show_download_button);
        assert_eq!(patched.appearance, "amoled");

        let invalid = apply_patch(
            patched,
            SettingsPatch {
                appearance: Some("neon-slop".to_string()),
                ..Default::default()
            },
        );
        assert_eq!(invalid.appearance, "match");
    }

    #[test]
    fn timestamp_only_change_does_not_mark_ui_dirty() {
        let a = AppSettings::default();
        let b = apply_patch(
            a.clone(),
            SettingsPatch {
                last_update_check_at: Some(1_800_000_000),
                ..Default::default()
            },
        );
        assert!(!ui_fields_differ(&a, &b));
        let c = apply_patch(
            b.clone(),
            SettingsPatch {
                mute_app_audio: Some(true),
                ..Default::default()
            },
        );
        assert!(ui_fields_differ(&b, &c));
    }

    #[test]
    fn round_trips_settings_json_to_disk() {
        let dir = std::env::temp_dir().join(format!("ttnow-settings-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let original = AppSettings {
            borderless_titlebar: true,
            show_download_button: false,
            mute_videos_by_default: true,
            mute_app_audio: true,
            appearance: "graphite".to_string(),
            auto_check_updates: false,
            last_update_check_at: 1_700_000_000,
        };
        save_settings(&dir, &original).expect("save settings");
        let loaded = load_settings(&dir);
        assert_eq!(loaded, original);
        assert!(settings_init_js(&loaded).contains("\"borderlessTitlebar\":true"));
        assert!(settings_init_js(&loaded).contains("window.__TT_SETTINGS__"));
        let _ = fs::remove_dir_all(&dir);
    }
}
