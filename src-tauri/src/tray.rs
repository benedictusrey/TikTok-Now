use tauri::{
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager,
};

#[derive(Clone, Copy, PartialEq, Eq)]
enum MenuRow {
    Separator,
    Item(&'static str, &'static str),
    Checkbox(&'static str, &'static str),
    Submenu(&'static str, &'static [MenuRow]),
}

const FEEDS_ITEMS: &[MenuRow] = &[
    MenuRow::Item("for_you", "For You Feed"),
    MenuRow::Item("following", "Following Feed"),
    MenuRow::Item("friends", "Friends Feed"),
    MenuRow::Item("explore", "Explore / Search"),
    MenuRow::Item("live", "Live Stream Feed"),
    MenuRow::Item("messages", "Direct Messages"),
    MenuRow::Item("upload", "Upload Video"),
];

const PLAYBACK_ITEMS: &[MenuRow] = &[
    MenuRow::Item("toggle_play", "Play / Pause (Space)"),
    MenuRow::Item("next_video", "Next Video (J / Down)"),
    MenuRow::Item("prev_video", "Previous Video (K / Up)"),
    MenuRow::Item("seek_back", "Rewind 5s (Left)"),
    MenuRow::Item("seek_forward", "Fast-Forward 5s (Right)"),
    MenuRow::Item("toggle_mute", "Mute / Unmute (M)"),
    MenuRow::Item("toggle_autoscroll", "Toggle Auto-Scroll (A)"),
    MenuRow::Item("toggle_pip", "Picture-in-Picture (P)"),
    MenuRow::Separator,
    MenuRow::Item("speed_10", "1.0x Normal Speed"),
    MenuRow::Item("speed_15", "1.5x Speed"),
    MenuRow::Item("speed_20", "2.0x Speed"),
];

const VIEW_ITEMS: &[MenuRow] = &[
    MenuRow::Item("zoom_in", "Zoom In (D / +)"),
    MenuRow::Item("zoom_out", "Zoom Out (-)"),
    MenuRow::Item("zoom_reset", "Reset Zoom (0)"),
    MenuRow::Separator,
    MenuRow::Checkbox("always_top", "Always on top"),
];

const TOOLS_ITEMS: &[MenuRow] = &[
    MenuRow::Item("open_downloader", "Media Downloader"),
    MenuRow::Item("open_downloads", "Open Downloads Folder"),
    MenuRow::Item("copy_url", "Copy Current Video Link"),
    MenuRow::Item("capture_frame", "Capture Video Frame (S)"),
    MenuRow::Separator,
    MenuRow::Item("compact_memory", "Compact Memory & Cache"),
    MenuRow::Item("clear_cache", "Clear Web Cache & Reload"),
    MenuRow::Separator,
    MenuRow::Checkbox("autostart", "Launch on Startup"),
];

const MENU_LAYOUT: &[MenuRow] = &[
    MenuRow::Item("show_hide", "Show / Hide TikTok-Now"),
    MenuRow::Item("reload_feed", "Refresh Feed"),
    MenuRow::Separator,
    MenuRow::Submenu("TikTok Feeds", FEEDS_ITEMS),
    MenuRow::Submenu("Playback Controls", PLAYBACK_ITEMS),
    MenuRow::Submenu("View", VIEW_ITEMS),
    MenuRow::Submenu("Tools", TOOLS_ITEMS),
    MenuRow::Separator,
    MenuRow::Item("open_settings", "Settings..."),
    MenuRow::Item("check_updates", "Check for Updates..."),
    MenuRow::Separator,
    MenuRow::Item("about", "About TikTok-Now"),
    MenuRow::Separator,
    MenuRow::Item("quit", "Quit TikTok-Now"),
];

#[cfg(test)]
const HANDLED_MENU_IDS: &[&str] = &[
    "show_hide",
    "always_top",
    "reload_feed",
    "for_you",
    "following",
    "friends",
    "explore",
    "live",
    "messages",
    "upload",
    "toggle_play",
    "next_video",
    "prev_video",
    "seek_back",
    "seek_forward",
    "toggle_mute",
    "toggle_autoscroll",
    "toggle_pip",
    "speed_10",
    "speed_15",
    "speed_20",
    "zoom_in",
    "zoom_out",
    "zoom_reset",
    "open_downloader",
    "open_downloads",
    "copy_url",
    "capture_frame",
    "compact_memory",
    "clear_cache",
    "autostart",
    "open_settings",
    "check_updates",
    "about",
    "quit",
];

/// Restore the main window to the front without altering user-chosen size/position.
fn restore_window(main: &tauri::WebviewWindow) {
    let _ = main.unminimize();
    let _ = main.show();
    crate::geometry::fit_window_to_work_area(main);
    let _ = main.set_focus();
    crate::wake_watchdog();
    #[cfg(target_os = "linux")]
    let _ = main.eval("if (window.__resumeIfNeeded) window.__resumeIfNeeded();");
}

/// Hide-to-tray with deterministic pause-first ordering.
pub(crate) fn hide_window_to_tray(main: &tauri::WebviewWindow) {
    let _ = main.eval("if (window.__onWindowHidden) window.__onWindowHidden();");
    let _ = main.hide();
    crate::wake_watchdog();
}

fn toggle_window_visibility(main: &tauri::WebviewWindow) {
    let minimized = main.is_minimized().unwrap_or(false);
    let visible = main.is_visible().unwrap_or(false);
    let focused = main.is_focused().unwrap_or(false);
    if minimized || !visible || !focused {
        restore_window(main);
    } else {
        hide_window_to_tray(main);
    }
}

fn eval_feed_helper(main: &tauri::WebviewWindow, statement: &str) {
    let _ = main.eval(format!(
        "(function(){{ if (window.__tiktoknow_is_dm && window.__tiktoknow_is_dm()) return; {statement} }})()"
    ));
}

fn resolve_autostart_enabled(observed: Option<bool>, fallback: bool) -> bool {
    observed.unwrap_or(fallback)
}

fn post_url_from_main(app: &AppHandle) -> Option<String> {
    app.get_webview_window("main")
        .and_then(|m| m.url().ok())
        .map(|u| u.to_string())
        .filter(|u| {
            u.contains("/video/")
                || u.contains("/photo/")
                || u.contains("/v/")
                || u.contains("item_id=")
        })
}

fn sync_menu_state(
    app: &AppHandle,
    always_top: &tauri::menu::CheckMenuItem<tauri::Wry>,
    autostart: &tauri::menu::CheckMenuItem<tauri::Wry>,
) {
    if let Some(main) = app.get_webview_window("main") {
        let pinned = main.is_always_on_top().unwrap_or(false);
        let _ = always_top.set_checked(pinned);
    }
    use tauri_plugin_autostart::ManagerExt;
    let enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let _ = autostart.set_checked(enabled);
}

fn append_row<M: tauri::menu::ContextMenu + ?Sized>(
    _marker: Option<&M>,
    app: &AppHandle,
    row: &MenuRow,
    always_top_out: &mut Option<tauri::menu::CheckMenuItem<tauri::Wry>>,
    autostart_out: &mut Option<tauri::menu::CheckMenuItem<tauri::Wry>>,
) -> Result<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>, Box<dyn std::error::Error>> {
    match *row {
        MenuRow::Separator => Ok(Box::new(PredefinedMenuItem::separator(app)?)),
        MenuRow::Item(id, text) => Ok(Box::new(MenuItemBuilder::with_id(id, text).build(app)?)),
        MenuRow::Checkbox(id, text) => {
            let checked = match id {
                "always_top" => app
                    .get_webview_window("main")
                    .and_then(|w| w.is_always_on_top().ok())
                    .unwrap_or(false),
                "autostart" => {
                    use tauri_plugin_autostart::ManagerExt;
                    app.autolaunch().is_enabled().unwrap_or(false)
                }
                _ => false,
            };
            let item = CheckMenuItemBuilder::with_id(id, text)
                .checked(checked)
                .build(app)?;
            if id == "always_top" {
                *always_top_out = Some(item.clone());
            } else if id == "autostart" {
                *autostart_out = Some(item.clone());
            }
            Ok(Box::new(item))
        }
        MenuRow::Submenu(sub_label, sub_rows) => {
            let mut sub = SubmenuBuilder::new(app, sub_label);
            for child in sub_rows {
                let item =
                    append_row::<tauri::menu::Submenu<tauri::Wry>>(None, app, child, always_top_out, autostart_out)?;
                sub = sub.item(item.as_ref());
            }
            Ok(Box::new(sub.build()?))
        }
    }
}

pub fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let mut always_top_ref = None;
    let mut autostart_ref = None;
    let mut builder = MenuBuilder::new(app);
    for row in MENU_LAYOUT {
        let item = append_row::<tauri::menu::Menu<tauri::Wry>>(
            None,
            app,
            row,
            &mut always_top_ref,
            &mut autostart_ref,
        )?;
        builder = builder.item(item.as_ref());
    }
    let menu = builder.build()?;
    let always_top = always_top_ref.ok_or("missing always_top tray item")?;
    let autostart = autostart_ref.ok_or("missing autostart tray item")?;
    sync_menu_state(app, &always_top, &autostart);

    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("TikTok-Now bundle is missing its window icon")?;

    let always_top_for_events = always_top.clone();
    let autostart_for_events = autostart.clone();
    let _tray = TrayIconBuilder::new()
        .icon(icon)
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .tooltip("TikTok-Now Desktop")
        .on_menu_event(move |app, event| {
            let id = event.id.as_ref();
            match id {
                "show_hide" => {
                    if let Some(main) = app.get_webview_window("main") {
                        toggle_window_visibility(&main);
                    }
                }
                "always_top" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let current = main.is_always_on_top().unwrap_or(false);
                        let target = !current;
                        if main.set_always_on_top(target).is_ok() {
                            let actual = main.is_always_on_top().unwrap_or(target);
                            let _ = always_top_for_events.set_checked(actual);
                            let _ = main.eval(format!(
                                "if (window.showToast) window.showToast('Always-on-top: {}');",
                                if actual { "ON" } else { "OFF" }
                            ));
                        } else {
                            let _ = always_top_for_events.set_checked(current);
                            let _ = main.eval(
                                "if (window.showToast) window.showToast('Could not update Always-on-top setting');",
                            );
                        }
                    }
                }
                "reload_feed" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let _ = main.eval("window.location.reload();");
                    }
                }
                "for_you" | "following" | "friends" | "explore" | "live" | "messages"
                | "upload" => {
                    if let Some(main) = app.get_webview_window("main") {
                        restore_window(&main);
                        let url = crate::commands::navigation::feed_url(id);
                        let _ = main.eval(format!("window.location.href = '{}';", url));
                    }
                }
                "toggle_play" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(
                            &main,
                            "if (window.togglePlayPause) window.togglePlayPause();",
                        );
                    }
                }
                "next_video" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(
                            &main,
                            "if (window.scrollFeedBy) window.scrollFeedBy(window.innerHeight * 0.85, 'auto');",
                        );
                    }
                }
                "prev_video" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(
                            &main,
                            "if (window.scrollFeedBy) window.scrollFeedBy(-window.innerHeight * 0.85, 'auto');",
                        );
                    }
                }
                "seek_back" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(&main, "if (window.seekBy) window.seekBy(-5);");
                    }
                }
                "seek_forward" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(&main, "if (window.seekBy) window.seekBy(5);");
                    }
                }
                "toggle_mute" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(&main, "if (window.toggleMute) window.toggleMute();");
                    }
                }
                "toggle_autoscroll" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(
                            &main,
                            "if (window.toggleAutoScroll) window.toggleAutoScroll();",
                        );
                    }
                }
                "toggle_pip" => {
                    if let Some(main) = app.get_webview_window("main") {
                        eval_feed_helper(&main, "if (window.togglePip) window.togglePip();");
                    }
                }
                "speed_10" | "speed_15" | "speed_20" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let rate = match id {
                            "speed_15" => "1.5",
                            "speed_20" => "2.0",
                            _ => "1.0",
                        };
                        eval_feed_helper(
                            &main,
                            &format!(
                                "document.querySelectorAll('video').forEach(function(v){{ v.playbackRate = {rate}; }}); if (window.showToast) window.showToast('Playback speed: {rate}x');"
                            ),
                        );
                    }
                }
                "zoom_in" | "zoom_out" | "zoom_reset" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let action = match id {
                            "zoom_in" => crate::zoom::ZoomAction::In,
                            "zoom_out" => crate::zoom::ZoomAction::Out,
                            _ => crate::zoom::ZoomAction::Reset,
                        };
                        let state = app.state::<crate::zoom::ZoomState>();
                        let next = state.apply_action("main", action);
                        let _ = crate::zoom::apply_window_zoom(&main, next, true);
                        if let Ok(dir) = app.path().app_data_dir() {
                            crate::zoom::save_zoom(&dir, next);
                        }
                    }
                }
                "open_downloader" => {
                    let _ = crate::open_downloader_window_internal(
                        app,
                        post_url_from_main(app),
                        None,
                        None,
                        None,
                        None,
                    );
                }
                "open_downloads" => {
                    let _ = crate::downloader::open_downloads_folder(app);
                }
                "copy_url" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let _ = main.eval("if (window.copyCurrentUrl) window.copyCurrentUrl();");
                    }
                }
                "capture_frame" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let _ = main.eval("if (window.captureFrame) window.captureFrame();");
                    }
                }
                "compact_memory" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let _ = main.eval(crate::memory::COMPACT_MEMORY_JS);
                    }
                }
                "clear_cache" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let _ = main.eval(
                            "(function(){ try { localStorage.clear(); sessionStorage.clear(); } catch(e) {} \
                             var tasks = []; \
                             if (window.caches && caches.keys) { tasks.push(caches.keys().then(function(ks){ return Promise.allSettled(ks.map(function(k){ return caches.delete(k); })); })); } \
                             if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) { tasks.push(navigator.serviceWorker.getRegistrations().then(function(rs){ return Promise.allSettled(rs.map(function(r){ return r.unregister(); })); })); } \
                             Promise.allSettled(tasks).finally(function(){ window.location.reload(); }); })();",
                        );
                    }
                }
                "autostart" => {
                    use tauri_plugin_autostart::ManagerExt;
                    let autol = app.autolaunch();
                    let was_enabled = autol.is_enabled().unwrap_or(false);
                    let res = if was_enabled {
                        autol.disable()
                    } else {
                        autol.enable()
                    };
                    let now_enabled =
                        resolve_autostart_enabled(autol.is_enabled().ok(), was_enabled);
                    let _ = autostart_for_events.set_checked(now_enabled);
                    if let Some(main) = app.get_webview_window("main") {
                        let msg = if res.is_err() {
                            "Could not update Launch on Startup setting".to_string()
                        } else {
                            format!("Launch on Startup: {}", if now_enabled { "ON" } else { "OFF" })
                        };
                        let _ = main.eval(format!(
                            "if (window.showToast) window.showToast('{msg}');"
                        ));
                    }
                }
                "open_settings" => {
                    if let Some(main) = app.get_webview_window("main") {
                        restore_window(&main);
                        let _ = main.eval(
                            "if (window.__ttnowOpenSettings) window.__ttnowOpenSettings();",
                        );
                    }
                }
                "check_updates" => {
                    if let Some(main) = app.get_webview_window("main") {
                        restore_window(&main);
                        let _ = main.eval(
                            "if (window.__ttnowOpenSettings) window.__ttnowOpenSettings({ checkUpdates: true });",
                        );
                    }
                }
                "about" => {
                    if let Some(main) = app.get_webview_window("main") {
                        restore_window(&main);
                        let about_js = ABOUT_JS.replace("__VERSION__", env!("CARGO_PKG_VERSION"));
                        let _ = main.eval(about_js);
                    }
                }
                "quit" => {
                    #[cfg(windows)]
                    crate::audio::sync(crate::audio::Mode::Release);
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(main) = app.get_webview_window("main") {
                    toggle_window_visibility(&main);
                }
            }
        })
        .build(app)?;

    Ok(())
}

const ABOUT_JS: &str = r##"
(function() {
  var ID = '__tiktoknow_about';
  var STYLE_ID = '__tiktoknow_about_style';
  var old = document.getElementById(ID);
  if (old) {
    if (old.__ttnowClose) old.__ttnowClose();
    else old.remove();
    return;
  }

  var prevFocus = document.activeElement;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var prevStyle = document.getElementById(STYLE_ID);
  if (prevStyle) prevStyle.remove();
  if (document.head) {
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      '#__tiktoknow_about{--ab-canvas:#08090e;--ab-surface:#0f1119;--ab-well:#151824;--ab-line:rgba(245,247,251,0.08);--ab-line-strong:rgba(245,247,251,0.16);--ab-ink:#f5f7fb;--ab-muted:#a6afc7;--ab-dim:#8d96b2;--ab-accent:#00d4e0;--ab-accent-soft:rgba(0,212,224,0.12);--ab-accent-ink:#061114;--ab-ok:#34d399;--ab-ease:cubic-bezier(0.23,1,0.32,1);position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;z-index:2147483646;background:rgba(6,7,12,0.86);font-family:"Segoe UI Variable Text","Segoe UI","SF Pro Text",-apple-system,BlinkMacSystemFont,Roboto,sans-serif;opacity:1;transition:opacity 160ms var(--ab-ease);}' +
      '#__tiktoknow_about *{box-sizing:border-box;}' +
      '#__tiktoknow_about .tt-about-card{width:min(480px,100%);max-height:90dvh;overflow-y:auto;background:var(--ab-surface);color:var(--ab-ink);border:1px solid var(--ab-line-strong);border-radius:14px;padding:24px;position:relative;outline:none;transform:scale(1) translateY(0);transition:transform 200ms var(--ab-ease);}' +
      '#__tiktoknow_about .tt-about-close{position:absolute;top:16px;right:16px;width:32px;height:32px;border-radius:8px;border:1px solid var(--ab-line) !important;background:transparent;color:var(--ab-muted);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0;outline:none;transition:background-color 120ms var(--ab-ease),color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}' +
      '#__tiktoknow_about .tt-about-head{display:flex;align-items:center;gap:16px;margin-bottom:16px;padding-right:36px;}' +
      '#__tiktoknow_about .tt-about-mark{width:52px;height:52px;border-radius:12px;border:1px solid var(--ab-line-strong);background:var(--ab-canvas);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;}' +
      '#__tiktoknow_about .tt-about-title{margin:0;font-size:20px;font-weight:700;line-height:1.2;letter-spacing:-0.02em;color:var(--ab-ink);}' +
      '#__tiktoknow_about .tt-about-chips{margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;}' +
      '#__tiktoknow_about .tt-about-runtime{display:inline-flex;align-items:center;padding:4px 8px;border-radius:6px;background:var(--ab-accent-soft);color:var(--ab-accent);font-size:12px;font-weight:600;line-height:1;}' +
      '#__tiktoknow_about .tt-about-ver{display:inline-flex;align-items:center;padding:4px 8px;border-radius:6px;border:1px solid var(--ab-line-strong);background:var(--ab-well);color:var(--ab-ink);font-size:12px;font-weight:500;line-height:1;font-variant-numeric:tabular-nums;cursor:pointer;transition:border-color 120ms var(--ab-ease),color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}' +
      '#__tiktoknow_about .tt-about-ver.is-copied{border-color:var(--ab-ok);color:var(--ab-ok);}' +
      '#__tiktoknow_about .tt-about-desc{margin:0 0 16px;font-size:13px;line-height:1.5;color:var(--ab-muted);}' +
      '#__tiktoknow_about .tt-about-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px;border-top:1px solid var(--ab-line);margin-bottom:20px;}' +
      '#__tiktoknow_about .tt-about-feat{display:flex;align-items:center;gap:8px;padding:12px 0;border-bottom:1px solid var(--ab-line);font-size:12.5px;line-height:1.3;color:var(--ab-ink);}' +
      '#__tiktoknow_about .tt-about-feat svg{width:14px;height:14px;color:var(--ab-accent);flex-shrink:0;}' +
      '#__tiktoknow_about .tt-about-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--ab-dim);}' +
      '#__tiktoknow_about .tt-about-actions{display:flex;align-items:center;gap:8px;}' +
      '#__tiktoknow_about .tt-about-link{color:var(--ab-accent);text-decoration:none;font-weight:600;}' +
      '#__tiktoknow_about .tt-about-ghost{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--ab-line-strong);background:transparent;color:var(--ab-muted);font-size:12px;font-weight:600;cursor:pointer;transition:background-color 120ms var(--ab-ease),color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}' +
      '#__tiktoknow_about .tt-about-btn{height:32px;padding:0 16px;border-radius:8px;border:1px solid var(--ab-accent);background:var(--ab-accent);color:var(--ab-accent-ink);font-size:12px;font-weight:600;cursor:pointer;transition:background-color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}' +
      '#__tiktoknow_about .tt-about-close:active,#__tiktoknow_about .tt-about-ver:active,#__tiktoknow_about .tt-about-ghost:active,#__tiktoknow_about .tt-about-btn:active{transform:scale(0.97);}' +
      '#__tiktoknow_about .tt-about-close:focus-visible,#__tiktoknow_about .tt-about-ver:focus-visible,#__tiktoknow_about .tt-about-ghost:focus-visible,#__tiktoknow_about .tt-about-btn:focus-visible,#__tiktoknow_about .tt-about-link:focus-visible{outline:2px solid #00f2fe !important;outline-offset:2px !important;}' +
      '@media (hover:hover) and (pointer:fine){#__tiktoknow_about .tt-about-close:hover,#__tiktoknow_about .tt-about-ghost:hover{background:var(--ab-well);color:var(--ab-ink);}#__tiktoknow_about .tt-about-btn:hover{background:#00e2ee;}#__tiktoknow_about .tt-about-ver:hover:not(.is-copied){border-color:rgba(245,247,251,0.3);}}' +
      '@media (max-width:480px){#__tiktoknow_about .tt-about-grid{grid-template-columns:minmax(0,1fr);}}' +
      '@media (prefers-reduced-motion:reduce){#__tiktoknow_about,#__tiktoknow_about .tt-about-card,#__tiktoknow_about .tt-about-close,#__tiktoknow_about .tt-about-ver,#__tiktoknow_about .tt-about-ghost,#__tiktoknow_about .tt-about-btn{transition:none !important;}}';
    document.head.appendChild(st);
  }

  var overlay = document.createElement('div');
  overlay.id = ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'About TikTok-Now');

  var card = document.createElement('div');
  card.className = 'tt-about-card';
  card.setAttribute('tabindex', '-1');

  function close() {
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    var oldSt = document.getElementById(STYLE_ID);
    if (oldSt) oldSt.remove();
    if (prevFocus && typeof prevFocus.focus === 'function') {
      try { prevFocus.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  overlay.__ttnowClose = close;

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      var list = Array.from(card.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])'))
        .filter(function(el) { return !el.disabled; });
      if (!list.length) return;
      var first = list[0];
      var last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  overlay.addEventListener('click', function(e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);

  var closeX = document.createElement('button');
  closeX.type = 'button';
  closeX.className = 'tt-about-close';
  closeX.setAttribute('aria-label', 'Close About dialog');
  closeX.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  closeX.addEventListener('click', close);
  card.appendChild(closeX);

  var head = document.createElement('div');
  head.className = 'tt-about-head';
  var mark = document.createElement('span');
  mark.className = 'tt-about-mark';
  mark.innerHTML = '<svg width="36" height="36" viewBox="0 0 512 512" aria-hidden="true"><rect x="25" y="25" width="462" height="462" rx="88" fill="#0f1119" stroke="#00d4e0" stroke-width="22"/><path d="M270 115 h50 v230 h-50 z M320 105 h85 v90 h-85 z M145 270 a65 65 0 1 0 130 0 a65 65 0 1 0 -130 0 Z M105 245 h18 v100 h-18 z M137 185 h18 v160 h-18 z M355 225 h18 v120 h-18 z M387 275 h18 v70 h-18 z" fill="#f5f7fb"/></svg>';
  head.appendChild(mark);

  var meta = document.createElement('div');
  var h2 = document.createElement('h2');
  h2.className = 'tt-about-title';
  h2.textContent = 'TikTok-Now';
  var chips = document.createElement('div');
  chips.className = 'tt-about-chips';
  var rt = document.createElement('span');
  rt.className = 'tt-about-runtime';
  rt.textContent = 'Tauri v2';
  var ver = document.createElement('button');
  ver.type = 'button';
  ver.className = 'tt-about-ver';
  ver.textContent = 'v__VERSION__';
  ver.title = 'Copy version';
  var copyTimer = null;
  ver.addEventListener('click', function() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText('TikTok-Now v__VERSION__').catch(function(){});
    }
    ver.textContent = 'Copied';
    ver.classList.add('is-copied');
    if (window.showToast) window.showToast('Copied version v__VERSION__');
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(function() {
      copyTimer = null;
      ver.textContent = 'v__VERSION__';
      ver.classList.remove('is-copied');
    }, 1200);
  });
  chips.appendChild(rt);
  chips.appendChild(ver);
  meta.appendChild(h2);
  meta.appendChild(chips);
  head.appendChild(meta);
  card.appendChild(head);

  var desc = document.createElement('p');
  desc.className = 'tt-about-desc';
  desc.textContent = 'Fast desktop client for TikTok built on a shared Rust engine.';
  card.appendChild(desc);

  var grid = document.createElement('div');
  grid.className = 'tt-about-grid';
  var caps = [
    ['Borderless default window', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>'],
    ['Smart active audio', '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>'],
    ['Stage Media Downloader', '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>'],
    ['Native zoom & shortcuts', '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>'],
    ['SHA-256 verified updates', '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>'],
    ['Zero telemetry', '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><path d="m2 2 20 20"/>']
  ];
  caps.forEach(function(pair) {
    var cell = document.createElement('div');
    cell.className = 'tt-about-feat';
    cell.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + pair[1] + '</svg>';
    var lbl = document.createElement('span');
    lbl.textContent = pair[0];
    cell.appendChild(lbl);
    grid.appendChild(cell);
  });
  card.appendChild(grid);

  var foot = document.createElement('div');
  foot.className = 'tt-about-foot';
  var credit = document.createElement('span');
  var link = document.createElement('a');
  link.className = 'tt-about-link';
  link.href = 'https://github.com/benedictusrey/TikTok-Now';
  link.textContent = '@benedictusrey';
  link.addEventListener('click', function(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (typeof window.__tiktoknow_open === 'function') window.__tiktoknow_open(link.href);
  });
  credit.appendChild(document.createTextNode('Created by '));
  credit.appendChild(link);
  var actions = document.createElement('div');
  actions.className = 'tt-about-actions';
  var upd = document.createElement('button');
  upd.type = 'button';
  upd.className = 'tt-about-ghost';
  upd.textContent = 'Check for Updates';
  upd.addEventListener('click', function() {
    close();
    if (typeof window.__ttnowOpenSettings === 'function') window.__ttnowOpenSettings({checkUpdates:true});
  });
  var done = document.createElement('button');
  done.type = 'button';
  done.className = 'tt-about-btn';
  done.textContent = 'Close';
  done.addEventListener('click', close);
  actions.appendChild(upd);
  actions.appendChild(done);
  foot.appendChild(credit);
  foot.appendChild(actions);
  card.appendChild(foot);

  overlay.appendChild(card);
  if (!reduceMotion) {
    overlay.style.opacity = '0';
    card.style.transform = 'scale(0.96) translateY(6px)';
    document.body.appendChild(overlay);
    requestAnimationFrame(function() {
      overlay.style.opacity = '1';
      card.style.transform = 'scale(1) translateY(0)';
    });
  } else {
    document.body.appendChild(overlay);
  }
  card.focus({ preventScroll: true });
})();
"##;

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn collect_ids(rows: &[MenuRow], out: &mut Vec<&'static str>) {
        for row in rows {
            match *row {
                MenuRow::Separator => {}
                MenuRow::Item(id, _) | MenuRow::Checkbox(id, _) => out.push(id),
                MenuRow::Submenu(_, children) => collect_ids(children, out),
            }
        }
    }

    #[test]
    fn menu_ids_are_unique_and_match_handlers_exactly() {
        assert!(ABOUT_JS.contains("Tauri v2"));
        assert!(ABOUT_JS.contains("Borderless default window"));
        assert!(ABOUT_JS.contains("Check for Updates"));
        assert!(ABOUT_JS.contains("z-index:2147483646"));
        let mut ids = Vec::new();
        collect_ids(MENU_LAYOUT, &mut ids);
        let unique: HashSet<_> = ids.iter().copied().collect();
        assert_eq!(unique.len(), ids.len(), "duplicate tray menu ID found");

        let handled: HashSet<_> = HANDLED_MENU_IDS.iter().copied().collect();
        assert_eq!(unique, handled, "MENU_LAYOUT and HANDLED_MENU_IDS diverged");
    }

    #[test]
    fn settings_and_updates_are_top_level_menu_items() {
        let top_ids: Vec<&str> = MENU_LAYOUT
            .iter()
            .filter_map(|r| match *r {
                MenuRow::Item(id, _) | MenuRow::Checkbox(id, _) => Some(id),
                _ => None,
            })
            .collect();
        assert!(top_ids.contains(&"open_settings"));
        assert!(top_ids.contains(&"check_updates"));
        assert!(top_ids.contains(&"about"));
    }

    #[test]
    fn autostart_resolution_preserves_previous_state_on_error() {
        assert!(resolve_autostart_enabled(None, true));
        assert!(!resolve_autostart_enabled(None, false));
        assert!(resolve_autostart_enabled(Some(true), false));
        assert!(!resolve_autostart_enabled(Some(false), true));
    }
}
