use std::{
    io::{self, BufRead, Write},
    path::Path,
    sync::{Arc, Mutex},
};

use serde_json::{json, Value};
use tiktok_now_lib::{
    commands::auth::validate_external_url,
    downloader,
    geometry::{
        compute_centered_work_area_frame, DEFAULT_INNER_SIZE, MIN_INNER_SIZE,
    },
    settings, updater, zoom,
};

fn opt_str<'a>(params: &'a Value, key: &str) -> Option<&'a str> {
    params.get(key).and_then(|v| v.as_str())
}

fn opt_u64(params: &Value, key: &str) -> Option<u64> {
    params.get(key).and_then(|v| v.as_u64())
}

fn opt_f64(params: &Value, key: &str) -> Option<f64> {
    params.get(key).and_then(|v| v.as_f64())
}

fn opt_bool(params: &Value, key: &str) -> Option<bool> {
    params.get(key).and_then(|v| v.as_bool())
}

#[derive(Default)]
struct BackendState {
    updater: updater::UpdateState,
    cancels: downloader::DownloadCancelState,
}

fn handle_op(
    rt: &tokio::runtime::Runtime,
    state: &BackendState,
    event_out: &Arc<Mutex<io::BufWriter<io::Stdout>>>,
    op: &str,
    params: &Value,
) -> Result<Value, String> {
    match op {
        "ping" => Ok(json!({ "version": env!("CARGO_PKG_VERSION") })),
        "find_ffmpeg" => Ok(json!(
            downloader::find_ffmpeg_binary().map(|p| p.to_string_lossy().into_owned())
        )),
        "video_id_from_url" => {
            let input = opt_str(params, "url").unwrap_or("");
            Ok(json!(downloader::video_id_from_url(input)))
        }
        "sanitize_path_segment" => {
            let raw = opt_str(params, "raw").unwrap_or("");
            Ok(json!(downloader::sanitize_path_segment(raw)))
        }
        "validate_external_url" => {
            let raw = opt_str(params, "url").ok_or_else(|| "url is required".to_string())?;
            let parsed = validate_external_url(raw)?;
            Ok(json!(parsed.as_str()))
        }
        "compute_frame" => {
            let frame = compute_centered_work_area_frame(
                params.get("workX").and_then(|v| v.as_i64()).unwrap_or(0) as i32,
                params.get("workY").and_then(|v| v.as_i64()).unwrap_or(0) as i32,
                opt_u64(params, "workWidth").unwrap_or(1920) as u32,
                opt_u64(params, "workHeight").unwrap_or(1080) as u32,
                opt_u64(params, "overheadWidth").unwrap_or(0) as u32,
                opt_u64(params, "overheadHeight").unwrap_or(0) as u32,
                opt_f64(params, "scale").unwrap_or(1.0),
                opt_f64(params, "defaultWidth").unwrap_or(DEFAULT_INNER_SIZE.0),
                opt_f64(params, "defaultHeight").unwrap_or(DEFAULT_INNER_SIZE.1),
                opt_f64(params, "minWidth").unwrap_or(MIN_INNER_SIZE.0),
                opt_f64(params, "minHeight").unwrap_or(MIN_INNER_SIZE.1),
            );
            serde_json::to_value(frame).map_err(|e| e.to_string())
        }
        "step_zoom" => {
            let current = opt_f64(params, "current").unwrap_or(zoom::DEFAULT_ZOOM);
            let action = zoom::parse_action(opt_str(params, "action").unwrap_or("get"))?;
            Ok(json!(zoom::step_zoom(current, action)))
        }
        "load_zoom" => {
            let dir =
                opt_str(params, "configDir").ok_or_else(|| "configDir is required".to_string())?;
            Ok(json!(zoom::load_saved_zoom(Path::new(dir))))
        }
        "save_zoom" => {
            let dir =
                opt_str(params, "configDir").ok_or_else(|| "configDir is required".to_string())?;
            let factor = opt_f64(params, "zoom").unwrap_or(zoom::DEFAULT_ZOOM);
            zoom::save_zoom(Path::new(dir), factor);
            Ok(json!(zoom::clamp_zoom(factor)))
        }
        "get_settings" => {
            let dir =
                opt_str(params, "configDir").ok_or_else(|| "configDir is required".to_string())?;
            serde_json::to_value(settings::load_settings(Path::new(dir))).map_err(|e| e.to_string())
        }
        "update_settings" => {
            let dir =
                opt_str(params, "configDir").ok_or_else(|| "configDir is required".to_string())?;
            let patch_val = params.get("patch").cloned().unwrap_or_else(|| json!({}));
            let patch: settings::SettingsPatch =
                serde_json::from_value(patch_val).map_err(|e| e.to_string())?;
            let current = settings::load_settings(Path::new(dir));
            let next = settings::apply_patch(current, patch);
            settings::save_settings(Path::new(dir), &next)?;
            serde_json::to_value(next).map_err(|e| e.to_string())
        }
        "extract_post_from_json" => {
            let text = opt_str(params, "text").unwrap_or("");
            let video_id = opt_str(params, "videoId");
            let username_hint = opt_str(params, "usernameHint");
            let has_ffmpeg =
                opt_bool(params, "hasFfmpeg").unwrap_or_else(downloader::ffmpeg_available);
            let post = downloader::extract_post_from_json_text_with_user(
                text,
                video_id,
                username_hint,
                has_ffmpeg,
            );
            serde_json::to_value(post).map_err(|e| e.to_string())
        }
        "extract_post_from_html" => {
            let html = opt_str(params, "html").unwrap_or("");
            let video_id = opt_str(params, "videoId");
            let username_hint = opt_str(params, "usernameHint");
            let has_ffmpeg =
                opt_bool(params, "hasFfmpeg").unwrap_or_else(downloader::ffmpeg_available);
            let post = downloader::extract_post_from_html_with_user(
                html,
                video_id,
                username_hint,
                has_ffmpeg,
            );
            serde_json::to_value(post).map_err(|e| e.to_string())
        }
        "inspect_post" => {
            let url = opt_str(params, "url").ok_or_else(|| "url is required".to_string())?;
            let seed = opt_str(params, "seedPayloadJson");
            let cookie = opt_str(params, "cookieHeader");
            let post = downloader::inspect_post_core(url, seed, cookie)?;
            serde_json::to_value(post).map_err(|e| e.to_string())
        }
        "save_caption_file" => {
            let base_dir = opt_str(params, "downloadsDir")
                .ok_or_else(|| "downloadsDir is required".to_string())?;
            let post_val = params
                .get("post")
                .ok_or_else(|| "post is required".to_string())?;
            let post: downloader::InspectedPost =
                serde_json::from_value(post_val.clone()).map_err(|e| e.to_string())?;
            let saved = downloader::save_caption_file_core(
                Path::new(base_dir),
                &post,
                opt_str(params, "customCaption"),
                opt_str(params, "subfolder"),
                opt_str(params, "fileStem"),
            )?;
            Ok(json!(saved))
        }
        "download_post_selection" => {
            let base_dir = opt_str(params, "downloadsDir")
                .ok_or_else(|| "downloadsDir is required".to_string())?;
            let post_val = params
                .get("post")
                .ok_or_else(|| "post is required".to_string())?;
            let post: downloader::InspectedPost =
                serde_json::from_value(post_val.clone()).map_err(|e| e.to_string())?;
            let item_index = opt_u64(params, "itemIndex").unwrap_or(0) as usize;
            let format_id = opt_str(params, "formatId").map(str::to_string);
            let mode = opt_str(params, "mode").unwrap_or("single").to_string();
            let custom_caption = opt_str(params, "customCaption").map(str::to_string);
            let cookie_header = opt_str(params, "cookieHeader").map(str::to_string);
            let job_id = opt_str(params, "jobId")
                .map(str::to_string)
                .unwrap_or_else(|| "default".to_string());
            let cancel_flag = state.cancels.begin_job(&job_id);
            let out_sink = Arc::clone(event_out);
            let job_for_ev = job_id.clone();
            let progress_cb: Arc<dyn Fn(usize, usize) + Send + Sync> =
                Arc::new(move |completed, total| {
                    let line = json!({
                        "event": "downloader-progress",
                        "payload": {
                            "jobId": job_for_ev,
                            "completed": completed,
                            "total": total,
                        }
                    })
                    .to_string();
                    if let Ok(mut w) = out_sink.lock() {
                        let _ = writeln!(w, "{line}");
                        let _ = w.flush();
                    }
                });
            let res = rt.block_on(downloader::download_post_selection_core(
                Path::new(base_dir),
                post,
                item_index,
                format_id,
                mode,
                custom_caption,
                cookie_header,
                Some(cancel_flag),
                Some(progress_cb),
            ));
            state.cancels.finish_job(&job_id);
            serde_json::to_value(res?).map_err(|e| e.to_string())
        }
        "cancel_download" => {
            let job_id = opt_str(params, "jobId").unwrap_or("default");
            Ok(json!(state.cancels.cancel_job(job_id)))
        }
        "check_for_updates" => {
            let current_version =
                opt_str(params, "currentVersion").unwrap_or(env!("CARGO_PKG_VERSION"));
            let res = updater::check_for_updates_cached(&state.updater, current_version)?;
            serde_json::to_value(res).map_err(|e| e.to_string())
        }
        "download_update" => {
            let updates_dir = opt_str(params, "updatesDir")
                .ok_or_else(|| "updatesDir is required".to_string())?;
            let res = updater::download_cached_update(&state.updater, Path::new(updates_dir))?;
            serde_json::to_value(res).map_err(|e| e.to_string())
        }
        other => Err(format!("Unknown backend op: {other}")),
    }
}

fn handle_rpc_line(
    rt: &tokio::runtime::Runtime,
    state: &BackendState,
    event_out: &Arc<Mutex<io::BufWriter<io::Stdout>>>,
    line: &str,
) -> String {
    let req: Value = match serde_json::from_str(line) {
        Ok(v) => v,
        Err(err) => {
            return json!({ "id": Value::Null, "ok": false, "error": format!("Invalid JSON: {err}") })
                .to_string();
        }
    };
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let op = req.get("op").and_then(|v| v.as_str()).unwrap_or("");
    let params = req.get("params").unwrap_or(&Value::Null);
    match handle_op(rt, state, event_out, op, params) {
        Ok(value) => json!({ "id": id, "ok": true, "value": value }).to_string(),
        Err(error) => json!({ "id": id, "ok": false, "error": error }).to_string(),
    }
}

fn main() {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");
    let state = BackendState::default();
    let stdin = io::stdin();
    let out = Arc::new(Mutex::new(io::BufWriter::new(io::stdout())));
    for line in stdin.lock().lines() {
        let Ok(raw) = line else {
            break;
        };
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let resp = handle_rpc_line(&rt, &state, &out, trimmed);
        if let Ok(mut w) = out.lock() {
            if writeln!(w, "{resp}").is_err() || w.flush().is_err() {
                break;
            }
        } else {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_rt() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
    }

    fn test_out() -> Arc<Mutex<io::BufWriter<io::Stdout>>> {
        Arc::new(Mutex::new(io::BufWriter::new(io::stdout())))
    }

    #[test]
    fn rpc_ping_zoom_and_unknown_op() {
        let rt = test_rt();
        let state = BackendState::default();
        let out = test_out();
        let ping: Value = serde_json::from_str(&handle_rpc_line(
            &rt,
            &state,
            &out,
            r#"{"id":1,"op":"ping"}"#,
        ))
        .unwrap();
        assert_eq!(ping["ok"], true);
        assert_eq!(ping["value"]["version"], env!("CARGO_PKG_VERSION"));

        let zoom_res: Value = serde_json::from_str(&handle_rpc_line(
            &rt,
            &state,
            &out,
            r#"{"id":2,"op":"step_zoom","params":{"current":1.0,"action":"in"}}"#,
        ))
        .unwrap();
        assert_eq!(zoom_res["ok"], true);
        assert_eq!(zoom_res["value"], 1.1);

        let bad: Value = serde_json::from_str(&handle_rpc_line(
            &rt,
            &state,
            &out,
            r#"{"id":3,"op":"bogus"}"#,
        ))
        .unwrap();
        assert_eq!(bad["ok"], false);
    }

    #[test]
    fn rpc_settings_defaults_borderless_and_update_requires_cache() {
        let rt = test_rt();
        let state = BackendState::default();
        let out = test_out();
        let dir =
            std::env::temp_dir().join(format!("ttnow-rpc-settings-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);

        let get_req = json!({
            "id": 4,
            "op": "get_settings",
            "params": { "configDir": dir.to_string_lossy() }
        })
        .to_string();
        let got: Value =
            serde_json::from_str(&handle_rpc_line(&rt, &state, &out, &get_req)).unwrap();
        assert_eq!(got["ok"], true);
        assert_eq!(got["value"]["borderlessTitlebar"], true);

        let dl_req = json!({
            "id": 5,
            "op": "download_update",
            "params": { "updatesDir": dir.to_string_lossy() }
        })
        .to_string();
        let dl: Value =
            serde_json::from_str(&handle_rpc_line(&rt, &state, &out, &dl_req)).unwrap();
        assert_eq!(dl["ok"], false);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
