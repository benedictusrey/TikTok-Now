fn main() {
    for icon in [
        "icons/32x32.png",
        "icons/128x128.png",
        "icons/128x128@2x.png",
        "icons/icon.icns",
        "icons/icon.ico",
    ] {
        println!("cargo:rerun-if-changed={icon}");
    }
    println!("cargo:rerun-if-changed=tauri.conf.json");

    if std::env::var_os("CARGO_FEATURE_TAURI_APP").is_some() {
        tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "open_external_url",
                "open_downloads_folder",
                "open_downloader_window",
                "take_pending_downloader_context",
                "inspect_tiktok_post",
                "submit_downloader_probe",
                "download_post_selection",
                "cancel_download",
                "save_caption_file",
                "adjust_zoom",
                "get_settings",
                "update_settings",
                "window_control",
                "check_for_updates",
                "download_update",
                "restart_app",
                "get_audio_status",
            ]),
        ))
        .expect("failed to run tauri-build");
    }
}
