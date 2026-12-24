# Changelog — TikTok-Now

All notable changes to **TikTok-Now** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [Unreleased]

---

## [2.3.1] — 2026-12-24

> **v2.3.1** re-architects the **Media Downloader** into a **borderless Studio Deck** (`1040×720` landscape cinema layout with a `36px` integrated borderless titlebar matching the main window's exact minimize, maximize/restore, and close SVGs, floating Command Omnibox inside the full-height Cinema Stage, and editorial Studio Rail with live-synced Format Preset pills), adds **parallel prefetch & instant auto-inspect** when clicking the Download button (cutting cold-open fetch latency across Rust and Linux Electron), redesigns **Settings** into a compact **2-pane tabbed workbench**, and unifies **Tauri / Linux Electron About parity** — verified across pixel-level hypercritic audit rounds (**Studio Deck `9.54/10` (`7/7 >= 9.5`)**, **Settings `9.6/10`**, **About `9.7/10`**), zero `sloplint` or `impeccable detect` issues, and live Windows + Linux E2E runs.

### ✨ Redesigned UI & UX
- **Media Downloader — Borderless Studio Deck Re-Architecture (`frontend/downloader.html`, `frontend/downloader.js`, `frontend/tiktok-tools.js`, `src-tauri/src/geometry.rs`, `src-tauri/src/lib.rs`, `src-tauri/capabilities/downloader.json`, `electron-linux/main.js`, `electron-linux/preload-downloader.js`)**:
  - Made the Downloader a **native borderless window** by default across Tauri v2 (`.decorations(!saved_settings.borderless_titlebar)`) and Linux Electron (`frame: !cachedSettings.borderlessTitlebar`), sharing the **exact `minimize`, `maximize`, pixel-crisp `restore`, and `close` 12×12 SVGs** from `tiktok-tools.js` (`window_control` + `get_settings` allowlisted in both runtimes, live `borderlessTitlebar` sync, `1px` perimeter frame removed edge-to-edge when maximized).
  - Replaced the old 4-band stacked form and cramped `780×860` portrait frame with a **`1040×720` landscape cinema deck** (work-area clamped): **`36px` integrated draggable titlebar**, full-height 60% Cinema Stage (`599×626px` preview box at `1040×720`) with a **floating Command Omnibox pill** (borderless inline `Paste`, Electric Cyan `Inspect` / `Cancel`, tightened `14px` right-edge URL fade mask), dual static atmospheric blooms (Electric Cyan + Signal Rose), bespoke layered 9:16 creator reel SVG illustration, frame-anchored `MP4`/`JPG`/`GIF` badge (`positionPreviewTag()`), floating bottom Cinema Dock (SVG `−`/`+`, custom dark range slider, `52×52` carousel thumbnails with outer cyan ring), and a full-height 40% editorial Studio Rail with flush right edges and live-synced Format Preset pills.
  - Purposeful color & contrast: solid Ruby-Rose hero `Download` (`#cf1642 → #b8144a`, `5.08:1+` contrast), calm neutral secondary `Audio Only` / `Save Full Post` with semantic Amber / Emerald icon strokes, neutral muted disabled buttons and chevrons (`#7c88b0` ink passing `sloplint`), drag-and-drop URL inspection, inline `Copied` pop, zero dead `<`/`>` steppers on single-item/filmstrip posts, compact `600×640` single-line titlebar + pinned action/status dock (`footerBottom: 639 / vh: 640`, `noX: true`, `152px` loaded preview + `40×40` thumbs), and refined `?` shortcuts dialog with `--dialog-shadow` elevation and split `<kbd>` keycaps (`9.5/10`).
- **Instant Auto-Inspect & Parallel Prefetch (`src-tauri/src/downloader.rs`, `src-tauri/src/lib.rs`, `electron-linux/main.js`, `frontend/downloader.js`)**:
  - Clicking the stage Download button (`open_downloader_window`) now immediately starts inspecting the post in parallel with spawning/focusing the Downloader window via a bounded 45s-TTL cache (`MAX_PREFETCH_ENTRIES = 12`, deduplicating in-flight requests via `tokio::sync::watch` in Rust and shared promise cache in Electron; errors are never cached).
  - `take_pending_downloader_context` attaches `prefetchedPost` directly when already resolved so `downloader.js` renders frame 1 synchronously (`Ready ... (instant)`) with zero duplicate `inspect_tiktok_post` IPC call; in-flight prefetches join the existing task and display elapsed `ms` once ready.
- **Settings — 2-Pane Tabbed Workbench (`frontend/tiktok-tools.js`)**:
  - Replaced the vertical scroll wall with a compact `680×368` 2-pane workbench (`General`, `Audio`, `Appearance`, `Updates`, `Shortcuts`) collapsing to a horizontal tab strip below `600px`, keeping all 5 `.ttnow-settings-toggle` inputs mounted across `[hidden]` panels for instant switching and zero poll restarts.
  - Added 3 distinct visual theme surface swatch cards (`Match TikTok`, `Dark Graphite`, `AMOLED Black`) with `role="radiogroup"` / `aria-checked` and rollback on IPC rejection, a 16-segment discrete LED peak meter (reads `0` lit segments whenever muted — zero fractional bars), `Restart Now` banner, `opts.checkUpdates` auto-switching to `Updates`, aligned `52px` left/right header row, and `outline: none !important` on the non-interactive modal container to block host TikTok coral focus bleed.
- **Unified About Dialog (`src-tauri/src/tray.rs`, `electron-linux/backend.js`)**:
  - Brought Linux Electron (`Electron + Rust` chip) to full visual and functional parity with Tauri (`Tauri v2` chip): `52×52` icon medallion, clickable version copy pill (`Copied` flash), 6-item borderless hairline capability ledger with monoline SVGs, `@benedictusrey` link, ghost `Check for Updates` action opening Settings straight on the `Updates` tab, `Tab` trap, `Escape` close, focus restore, and uniform `24px` padding.
  - Unified cross-modal close chrome and moved initial modal focus to each dialog container (`tabindex="-1"`, keyboard-only cyan `:focus-visible`) to remove loud auto-focused rings on open.

### 🧪 Verification
- **54 Rust unit tests** (52 lib + 2 headless backend), **33 Node tests** (26 frontend + 7 `electron-linux`), zero Clippy warnings (`-D warnings`).
- Hallmark `sloplint`: **`0 FAIL, 0 REFLEX, 0 WARN`**; `impeccable detect`: **`[]`**.
- Hypercritic visual pixel audits: **Borderless Studio Deck Downloader `9.54/10` (`7/7 >= 9.5`)**, **Settings `9.6/10`**, **About `9.7/10`**; live Windows WebView2 and Linux WSLg Electron CDP E2E passed.

---

## [2.3.0] — 2026-12-24

> **v2.3.0** makes **borderless window mode the default**, adjusts the stage **Download button** to clear the top-right borderless controls capsule cleanly, adopts a **Rust-dominant hybrid architecture** (Windows/macOS on **Rust + Tauri v2**, Linux on a thin **Electron** shell powered by the shared `tiktok-now-backend` Rust binary), adds the in-app **Settings** menu (`Ctrl/Cmd + ,`) and SHA-256-verified updater, resolves every Must-fix/key Should-fix finding from a fresh Rust + frontend audit, and polishes UI, contrast, and accessibility across every surface.

### ✨ Added
- **Borderless Window Default & Controls Capsule Clearance** — `borderlessTitlebar` now defaults to `true` across Rust (`settings.rs`), frontend (`tiktok-tools.js`), and Linux Electron (`electron-linux/`); the stage-anchored `.ttnow-download-btn` dynamically calculates `--ttnow-dl-top` (e.g., `44px` below the `32px` controls capsule with `12px` clearance) and `--ttnow-dl-right` when overlapping, resets to `12px` when Comments open, and removes nested duplicate stage buttons.
- **Rust-Dominant Hybrid Architecture (`src-tauri/src/util.rs`, `src-tauri/src/backend_bin.rs`, `electron-linux/`)** — extracted shared Tauri-free helpers (`util.rs`), switched `downloader.rs` from `tauri::Url` to `url::Url`, feature-gated GUI crates behind `default = ["tauri-app"]`, and exposed the headless `tiktok-now-backend` JSON-lines RPC binary (1.3 MB on Linux) with live `downloader-progress` event streaming. Windows and macOS ship **Rust + Tauri v2**; Linux ships a thin `electron-linux/` AppImage client delegating inspection, download, cancel, settings, zoom, updater, URL checks, and work-area geometry to `tiktok-now-backend`.
- **macOS-Only Release CI Split (`.github/workflows/release.yml`)** — GitHub Actions builds and publishes **macOS Universal** (`TikTok-Now_${TAG}_macos-universal` + `checksums-macos.txt`) after running both `cargo test --locked` and `cargo test --no-default-features --example tiktok-now-backend --locked`; Windows and Linux release installers are built and verified locally.
- **In-App Settings Menu (`Ctrl/Cmd + ,`, tray `Settings...`)** — persisted atomically in `settings.json` (`settings.rs`), synced across page reloads via `on_page_load(Finished)` (and `did-finish-load` on Electron), with rollback on IPC failure:
  - **Window & Controls**: Borderless title bar mode (SVG window controls, single drag path per runtime, live `is_maximized` sync, conditional `Restart Now` prompt) and **Show download button on posts** toggle (`html.ttnow-hide-dl`).
  - **Audio**: **Start videos muted**, **Mute TikTok-Now audio** (syncs player + OS session), and a live OS peak meter polled every 600 ms strictly while Settings is open (`get_audio_status`, zero polling after close).
  - **Appearance & Zoom**: Theme surface switcher (`Match TikTok`, `Dark Graphite`, `AMOLED Black`) and native page zoom controls (`zoom.rs`, `zoom.json`, `Ctrl/Cmd + =/+/-/0` plus bare `D`/`+`/`=`/`-`; bare `A` stays bound to Auto-Scroll).
  - **Updates & Reference**: **Check for updates automatically** (24 h throttle, stamps timestamp only on success), **Check for Updates**, and a keyboard shortcut reference grid.
- **Verified In-App Updater (`updater.rs`)** — checks `benedictusrey/TikTok-Now` GitHub Releases over HTTPS only (`--proto =https --proto-redir =https`, `--max-filesize 262144000`), caches `UpdateCheckResult` in `UpdateState` (rejects caller-supplied URLs/hashes; `download_update` takes zero args from JS), validates pure-Rust FIPS 180-4 SHA-256 against `checksums.txt`, sets `0o755` on Unix (`_amd64.AppImage` preferred on Linux), and saves atomically to `Downloads/TikTok-Now/Updates`.
- **Memory & Tray Enhancements (`memory.rs`, `tray.rs`)** — added `Compact Memory & Cache`, `View` submenu (`Zoom In`, `Zoom Out`, `Reset Zoom`, `Always on top`), unified `append_row` tray handling with `MENU_LAYOUT` / `HANDLED_MENU_IDS` lockstep tests, promoted `Settings...` and `Check for Updates...` above `About TikTok-Now`, and fixed `clear_cache` reload sequencing (`Promise.allSettled(...).finally(reload)`).
- **Automated Test Suites** — 50 Rust unit tests (48 lib + 2 headless backend) and 24 Node tests (18 frontend + 6 `electron-linux` incl. live RPC & crash recovery).

### 🐛 Bug Fixes & Hardening
- **Manual Cookie-Safe Redirects & Job Cancellation (`downloader.rs`, `downloader.js`)** — replaced automatic curl redirects with a manual redirect loop that drops `Cookie:` headers whenever redirecting off `tiktok.com` / `*.tiktok.com`; added `DownloadCancelState` (`AtomicBool` cancel flag) and `jobId`-filtered `downloader-progress` events; fixed `item.index` naming in `single`/`audio` modes, removed dead `mode == "gif"`, normalized HLS output via `normalize_video_mp4`, and refused empty bundle folders.
- **Audio (`audio.rs`) & Frontend Playback (`tiktok-tools.js`)** — separated `HIDDEN_MUTED` / `USER_MUTED` atomics and fixed `set_user_muted` + `register_app_sessions_with_mute(true)` `muted_by_us` tracking; removed `brand_audio_session` from `get_audio_status`; fixed async `volumechange` poisoning (`ignoreVolumeChangeUntil` + `try/finally`), `maybeStartupUnmute` honoring `ttnowUserAudio`, `__resumeIfNeeded` clearing `_mutedByHide` and respecting `state.settingsModal`, off-screen `<video>` unmuting, multi-column grid autoplay exclusion, and `seekBy`/`togglePip`/`captureFrame` active-video targeting.
- **Titlebar, Electron & Reload Sync (`tiktok-tools.js`, `lib.rs`, `preload-tiktok.js`)** — fixed Electron read-only `window.__TT_SETTINGS__` `TypeError` caught during live WSLg E2E (writable preamble + guarded write); gated `data-electron-drag="1"` CSS drag to Electron only; stopped `elementsFromPoint` hit-testing at `#ttnow-titlebar-overlay`, `.ttnow-settings-modal`, `#__tiktoknow_about`, and `[role="dialog"]` backdrops so overlay clicks never misfire Downloader; fired `openNativeDownloader` on `click` only; fixed carousel `d.bailed` drag guard and `pointercancel` `pointerId` check; re-pushed live `SettingsState` on reload; removed `#tiktok-now-dark-canvas` when returning to `match`; fixed `probePostForDownloader` HTTPS TikTok-only validation; removed `window.__tiktoknow_typing` freeze; kept `window.__tiktoknow_open` fail-closed.
- **Window Geometry & Atomic Writes (`geometry.rs`, `util.rs`, `zoom.rs`, `settings.rs`)** — tracked last applied size alongside position so right/bottom resizes stop geometry retries; latched `FITTED` only after valid Win32/DWM queries; deleted partial target files before restoring backups in `util::replace_file_atomically`.
- **Security & Cleanup** — tightened local CSP (removed unused `https:` from `connect-src`), cleaned 4 stale autogenerated permission `.toml` files, added `allow-cancel-download` to `capabilities/downloader.json` only, removed duplicate remote host match & unused `nav_app` / `AudioStatusResponse` / `is_local_host`, fixed OAuth scheme validation, and guarded `configure_linux_runtime_env` behind `#[cfg(target_os = "linux")]`.

### 🎨 UI & Accessibility Polish
- Refined `.ttnow-download-btn` (`rgba(15, 17, 25, 0.86)`, `1px solid rgba(255, 255, 255, 0.14)`, cyan hover ring, `:active` `scale(0.95)`, `:focus-visible`) to harmonize with TikTok's native feed buttons while staying unmistakably crisp beneath the borderless controls capsule.
- Unified dark-slate/cyan styling across Splash (`frontend/index.html`, `css/style.css`, `js/app.js`), About (`tray.rs`, `electron-linux/backend.js`), Settings (`tiktok-tools.js`), and Downloader (`downloader.html`, `downloader.js`); zero `impeccable detect` findings (`[]`).
- Added Downloader Cancel (`opGen` + `cancel_download`), `resetPostView()` (resets `engineBadge`), strict `URL`-based `isTikTokPostLink`, `captionInput` busy lock (leaving Copy enabled), `saveCaptionBtn` `opGen` guard, `#shortcuts-modal` `Tab` trap, `820px` responsive breakpoint, `role="progressbar"` `aria-valuenow`, and `prefers-reduced-motion` support.

---

## [2.2.0] — 2026-11-27

> **v2.2.0** resolves the Windows TikTok access denial bug (Issue #1), introduces a built-in Media Downloader for videos, photo carousels, audio, GIFs, and full post bundles, fixes double-click selection and Windows Volume Mixer branding, and refines performance across Windows, macOS, and Linux.

### 🐛 Bug Fixes
- **Fixed Issue #1 ("Access to www.tiktok.com was denied" HTTP 403 on Windows)** — removed the stale hardcoded `Chrome/126.0.0.0` `.user_agent(...)` override from both main and popup `WebviewWindowBuilder`s, restored `wry` default WebView2 features (`msWebOOUI,msPdfOOUI,msSmartScreenProtection`) alongside `CalculateNativeWinOcclusion`, `--disable-direct-composition-video-overlays`, and `--autoplay-policy=no-user-gesture-required` in `DEFAULT_WEBVIEW_BROWSER_ARGS`, and removed `<meta name="referrer" content="no-referrer">` from `frontend/index.html`.
- **Fixed double-click-to-like full-viewport blue selection overlay** — applied targeted `user-select: none` on video and player containers (`video`, `DivPlayerContainer`, `DivVideoWrapper`, `DivBasicPlayerWrapper`, `[data-e2e="feed-video"]`) while preserving `user-select: text` on inputs, comments, captions, and Direct Messages, reinforced by capture-phase `selectstart` prevention and `dblclick` selection range clearing.

### ⬇️ Media Downloader
- **Standalone Media Downloader (`downloader.html`) & stage-anchored Download button** — injected a top-right Download icon button anchored inside the active video/photo stage container (`.ttnow-media-host` / `.ttnow-download-btn`) with native top-right button collision shifting and `_carouselDrag` exemption so it stays clear when the Comments drawer opens and tracks scrolled For You videos with Comments open or closed (via fetch/XHR feed cache + stage DOM/React fiber resolution with orphan pruning). Added a **"⬇️ Media Downloader"** tray entry and moved `#tiktok-now-toast` to bottom-center.
- **Authentic original-resolution downloads & exports** — inspects posts via HTTP cascade (`__UNIVERSAL_DATA_FOR_REHYDRATION__`, `SIGI_STATE`, `aweme_detail`, `/embed/v2/`, `oembed`, shortlink resolution) with live WebView probe fallback:
  - **Videos**: parses DASH manifests, `bitrateInfo`, `downloadAddr`, and `playAddr`, strips MSE/DASH byte-range query parameters, ranks codecs (`H.264` > `HEVC` > `VP9` > `AV1`; `AAC` > `Opus`) highest resolution first, supports HLS `.m3u8` and CDN `fallback_urls`, automatically muxes `music.playUrl` audio for video-only streams, and stream-copies `H.264 + yuv420p + AAC + faststart` (or transcodes cleanly when `ffmpeg` is available).
  - **Photo Carousels**: extracts slideshow images, sniffs `JPG`/`PNG`/`GIF`/`WebP`/`AVIF`/`HEIC` magic bytes, saves `JPG`/`PNG`/`GIF` verbatim, and normalizes `WebP`/`AVIF`/`HEIC` via optional `ffmpeg` only when needed.
  - **Audio `.m4a` & Animated GIF**: extracts stereo `AAC 192k` `.m4a` (including slideshow background music) and exports `.gif` using a 256-color diff palette with Floyd-Steinberg dithering.
  - **Full Post Bundles**: saves media, `caption.txt`, and `metadata.json` into `Downloads/TikTok-Now/<stem>/` concurrently with live `downloader-progress` updates.
- **Strict TikTok-only cookie isolation & validation** — transfers via system `curl` (`System32\curl.exe` on Windows, `/usr/bin/curl` on Unix) passing headers through `--config -` stdin; cookies are never sent outside `tiktok.com` / `*.tiktok.com` (rejecting userinfo `@` bypasses). Validates MP4/image magic bytes, rejects HTML error responses, writes atomically, and sanitizes Windows reserved filenames.
- **Scoped capability model** — split Tauri permissions across `capabilities/default.json` (local `main`), `capabilities/remote.json` (remote `main`), and `capabilities/downloader.json` (local `downloader`) covering 12 registered commands.

### 🔊 Windows Volume Mixer & Audio
- **Fixed Windows Volume Mixer branding & keepalive (`audio.rs`)** — replaced generic process branding with `"TikTok-Now"` display name, `"{exe},0"` icon path, and shared grouping GUID via `AudioSessionKeepAlive` across all active render endpoints (`EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)` with hotplug refresh, `RPC_E_CHANGED_MODE`-safe COM, and clean handle release before `CoUninitialize`).
- **Crash-safe mute recovery & foreground readiness** — added an `audio-muted.flag` persistence marker (`Mode::Hidden`, `Mode::Visible`, `Mode::Release` on tray Quit and `RunEvent::Exit`), wired `ensure_foreground_audio_ready()` and `__tiktoknowEnsureForegroundAudio()` on foreground focus transitions, and made `maybeStartupUnmute` non-fighting.

### ⚡ Performance & Cross-Platform
- **Scrolling, animations & DOM efficiency** — added targeted `window.scrollFeedBy` container scrolling, `prefers-reduced-motion` support for splash animations and feed scrolling, a 1,500 ms video mount visibility guard, adaptive idle polling (`1s`/`5s`/`15s`/`30s`), `captureFrame` CORS fallback, `TTNOWBG:r,g,b` native window background sync, and eliminated `document.body.innerText` layout reflows in `MutationObserver`.
- **Linux WebKitGTK & Wayland runtime** — added `configure_linux_runtime_env()` (`GDK_BACKEND=x11` on Wayland+X11, targeted `WEBKIT_DISABLE_DMABUF_RENDERER=1` on WSLg/NVIDIA/no-DRI3/no-renderD via `x11-dl`, Skia CPU thread & GStreamer tuning), enabled `CacheModel::WebBrowser`, smooth scrolling, and `HardwareAccelerationPolicy::Always`, fixed Wayland `is_window_hidden_state`, skipped `set_position` on Wayland, and stripped heavy `blur`/`backdrop-filter` rules on WebKitGTK.
- **macOS Dock reopen & OAuth popups** — handled `RunEvent::Reopen` when no visible windows exist and returned `NewWindowResponse::Allow` on non-Windows OAuth popups so `WKWebView` preserves `relatedView`/`window.opener`.
- **Cross-OS work-area clamping & Windows WebView2 sleep** — clamped the `1326 × 1032` default frame to monitor work areas on all platforms (`geometry.rs`), added `webview_sleep.rs` (`TrySuspend`/`Resume` + low/normal memory target levels when hidden/restored), switched the watchdog to a condvar (`WATCHDOG_WAKE`) that exits cleanly when `main` closes, and moved `tauri/devtools` behind an optional Cargo feature.

---

## [2.1.0] — 2026-09-18

> **v2.1.0** is the audit release: a full pass over the v2.0.0 code — faster cold launch, removal of every dead dependency and code path, closure of real security/leakage findings, and a first-class, DM-safe **Messages** experience.

### 🚀 Performance — initial loading page
- **Near-instant launch** — the splash now redirects after **350 ms** (was 2,200 ms) via `location.replace`, so the splash page never pollutes history (Back can never strand you on a dead splash loop).
- **Connection pre-warming** — `preconnect`/`dns-prefetch` to `www.tiktok.com` open the TLS+DNS path while the splash animates, so the real navigation reuses a warm socket.
- **Offline auto-recovery** — an offline start now auto-redirects the moment the OS reports connectivity back (`online` event); the retry button is still there and reacts instantly instead of waiting a blind second.
- **Compositor-only splash animations** — the equalizer bars animate via `transform: scaleY` instead of `height`, eliminating per-frame layout work on low-end machines.

### 💬 Messages (Direct Messages) — audited & first-class
- **"💬 Direct Messages" tray entry** navigates to TikTok's DM page (`/messages`) with the same audited whitelist path as every other feed.
- **DM-aware playback engine** — on the Messages page the app no longer fires synthetic play/pause center-clicks (they could scroll the chat or activate a focused message action), never auto-scrolls, and Play/Next/Prev/seek/speed tray actions are safely inert.
- **No more keyboard leakage into the composer** — shortcuts are skipped while a modifier key is held (Ctrl+R / Ctrl+F stay native), while typing in ANY of TikTok's inputs — `INPUT`, `TEXTAREA`, `SELECT`, `contenteditable` widgets — including a new persistent typing guard. `Esc` deliberately blurs the field; nothing else is hijacked.
- **Carousel drag logic never claims DM gestures** — dragging images/emoji in a chat is left entirely to TikTok.

### 🔒 Security & privacy fixes (audit findings)
- **`jump_to_external` hardened** — the command used to forward ANY string to the OS shell opener. It now parses the URL and enforces an allowlist (`http`, `https`, `mailto` only) — `javascript:`, `data:`, `file:` etc. are refused.
- **OAuth host matching fixed** — the popup interceptor matched any hostname *containing* the substring `live` (so `liveweb.example.com` became a "sign-in window"). It now matches only the real provider domains (Google, Apple, Facebook, Twitter/X, Microsoft/Live) plus TikTok's own login/passport routes.
- **Release builds no longer emit diagnostics** — v2.0.0 streamed a forensic stderr log (current URLs, page titles with your handle, playback states) in RELEASE builds. All watchdog/audio tracing is now debug-build-only.
- **CSP enforced on local pages** — the splash and About pages previously had `csp: null`; a strict Content-Security-Policy now applies (scripts/styles from `self` only, no remote connections), and their inline code was externalized to comply.
- **Dead attack/maintenance surface removed** — the never-registered `tauri-plugin-shell` and three registered-but-unused plugins (`http`, `store`, `notification`) are gone, along with `rusqlite`+`moka`, the unused `db`/`state` modules, and the dead `check_auth` command and its ACL permission. Remote capability grants are now TikTok-only (was: Google/Facebook/Twitter appleid included regardless of use).

### ✨ UX fixes (audit findings)
- **No more fake "📋 URL copied"** — the toast now reflects the REAL clipboard outcome (async API result + fallback verification) instead of claiming success on failure.
- **Restoring from the tray no longer resizes your window** — v2.0.0 forced 1250×900 + re-center on every restore; your size and position are now preserved.
- **Honest, stateful tray menu** — "Pin Always-On-Top" and "Launch on Startup" labels now stay in sync with reality, and both show an in-page toast on change (the pin used to be a silent toggle).
- **Feed jumps from the tray now reveal the window** — previously they navigated a hidden window and nothing appeared to happen.
- **"Clear Web Cache" actually clears everything** — Cache Storage + service workers are now cleared along with local/session storage, then the page reloads.
- **About dialog version is compile-time generated** — the hardcoded `v2.0.0` string can never drift from the real version again.
- **For You tray entry lands on the actual For You feed** — the menu ID had drifted from the internal URL table, so it silently fell back to the generic root page.
- **Smallest possible remote API** — two IPC commands that existed but were never called (`navigate_to`, `get_app_info`) were removed along with their ACL grants; TikTok pages can now reach exactly one audited command (`jump_to_external`).

### 🪟 Window geometry
- **New default window: 1326 × 1032** — the visible frame (title bar included) fits **exactly** between the screen's top edge and the Windows taskbar on the reference machine (1920×1080 @ 100 % DPI), horizontally centered as before. The work area is **measured at runtime** (`Monitor::work_area` + DWM extended frame bounds), so every other setup — 125 %/150 % DPI, different taskbar sizes, multi-monitor — gets its own exact fit instead of a stale hardcoded height. Hidden `--minimized` autostarts are fitted on first restore (never-shown windows give unreliable DWM measurements), and the fit settles while the splash is still painting its first frame, so it is imperceptible. The fit is applied exactly **once** per launch (an internal latch — restoring from the tray never overrides a size you chose yourself), and a bounded verify loop re-applies both size and position from fresh DWM measurements until the visible frame is exactly on target.
- **No more white/black flashes on navigation and launch** — two root causes found and fixed: (1) the dark-canvas style was applied at DOMContentLoaded, i.e. *after* the first white paint of every new document (splash→feed, tray feed jumps, sign-in popups); it now paints at true document-start via a MutationObserver, before any frame is committed. (2) the geometry verify loop could fire corrective resizes while the webview was crossing documents; its first check now waits until after the splash redirect commits, so in the normal case **zero** extra resizes ever occur.
- **Screen-time passcode box is typeable again** — TikTok's "Ready to close TikTok?" dialog inherits `user-select: none` from the app's captcha-slider CSS (its container carries a `verify`-family class), which made the input unable to accept typed text. Form controls now always keep native text selection/typing, the captcha selectors are scoped to never match form controls, and the carousel click-suppression never engages on a text field — so no other dialog, search box, or composer can be affected the same way.

### 🧹 Code health
- The 1,262-line `lib.rs` window-builder monolith was refactored into auditable constants (`INIT_JS`, `TITLE_JS`, `POPUP_INIT_JS`) plus shared helpers; `eval_quiet` documents the callback-less path; local-origin detection (`127.0.0.1`, `[::1]`, `ipc.localhost` added) and TikTok-host detection are single functions used everywhere.
- The OAuth popup init script no longer dies pre-DOM (head/documentElement can both be null at injection time — the old script threw and silently disabled its own auto-close interval).
- Six dead dependencies removed; binary and build get leaner again.
- `cargo clippy` is now **zero-warning** across the codebase.

---

## [2.0.0] — 2026-08-07

> **v2.0.0** is the milestone release: everything since the v1.0.0 initial commit — three rounds of fixes and improvements — consolidated and polished. The headline fix below completes the photo-post experience.

### Fixed
- **Photo-post dragging no longer pauses the post or selects the image** (the "weird" behavior) —
  - **Multi-image posts**: dragging left/right still flips slides with visual feedback, but the release click that used to toggle TikTok's slideshow pause is now **suppressed** — dragging never pauses anymore.
  - **Single-photo posts (smart handling)**: a drag attempt is detected within 6 px of movement, so the image is never selected or dragged as a native HTML element, and no pause click fires. A clean tap (no movement) still behaves exactly like TikTok intended — the "delay" the fix needs is built in.
  - **Vertical drags** that start on a photo (normal feed scrolling) also no longer pause the post on release.
  - **Video posts are completely untouched** — every previously fixed behavior is preserved.
- **Sound on every fresh launch — the real fix.** Two root causes, both fixed:
  1. **TikTok's player re-mutes after its own init** — during a **60-second startup grace window**, every `play` event plus a 1-second interval re-enforces unmuted + 50% volume on the *active* video (guarded so it never fights the pause-on-minimize mute-backup).
  2. **Windows persists the app's audio-session mute across restarts** (per-app Volume Mixer store). If the previous session exited while muted (pause-on-minimize), the next cold start began OS-muted — and with no hidden→visible transition ever firing, nothing unmuted it: the video played fine while the OS muted the sound. The watchdog now **retries an OS-level unmute every 800 ms from ~2.4 s after launch** until the WebView2 session exists and is cleared (capped at ~32 s; skipped when autostarting hidden).
  Diagnostics prove audio actually flows on cold start: the playing video reports `mediaMuted:false` / `mediaVolume:0.5` and the Windows session reports `muted=no` with a **peak meter above zero** (`peak=0.18` observed).
- **Minimize → restore also recovers audio-only feeds** — TikTok sometimes serves a state with an `<audio>` element and no `<video>`; the resume path now brings the audio back on restore (previously the app could come back silent).
- **macOS/Linux CI builds fixed** — the `windows` dependency (Core Audio session mute, `audio.rs`) was declared unconditionally, so its transitive `windows-future 0.2.1` compiled on macOS/Linux where it fails (`windows_core::imp::IMarshal` only exists on Windows). The dependency and `audio.rs` are now properly `cfg(windows)`-gated — identical to how Tauri itself gates it — and the Windows audio features are unchanged.

### All changes since v1.0.0 (cumulative)
- 🔇 **Pause on minimize & close** — audio stops the instant the window is hidden and resumes where you left off on restore (page pause + TikTok state-machine sync + Rust watchdog + OS-level Core Audio session mute = guaranteed silence).
- 🖱️ **Tray-icon restore** — clicking the tray icon always restores the app to the front as the active window, even from minimized (was: taskbar button vanished).
- 🔉 **Autoplay with sound** — the first video of a fresh launch plays **unmuted at 50% volume** (WebView2 autoplay policy + startup grace enforcement + OS-session mute cleared at launch).
- 🖼️ **Photo-post drag navigation** — swipe through multi-image carousels, smart single-photo handling, `←`/`→` keys flip photo slides too.
- 🧩 **Close-to-tray reliability** — closing always parks the app in the tray (paused) instead of occasionally quitting.
- 🚀 **Launch on Startup actually works** — the tray toggle really enables/disables OS autostart; autostart opens hidden to the tray.
- ⌨️ **All tray-advertised shortcuts now work** — `M` mute, `P` picture-in-picture, `S` capture frame, `←`/`→` seek ±5 s, `A` auto-scroll, `R` refresh, Space with button-focus guard.
- 📋 **Capture Video Frame & Copy Video Link** implemented (previously dead menu entries).
- ⚡ **Engineering fixes** — init-script root cause (WebView2 injects before the DOM exists — now deferred with a safety net); watchdog state polling; OAuth popup no longer killed by title churn; mute only affects the active video; live streams seek-safe.
- 🪶 **Leaner binary** — removed 9 unused dependencies (`tokio`, `reqwest`, `chrono`, `uuid`, `anyhow`, `log`, `env_logger`, `serde_json`, `url`), trimming size and build time.
- 📦 **Cross-platform publishing** — GitHub Actions builds and publishes Windows, macOS (universal), and Linux assets; manual-dispatch tag bug fixed.

---

## [1.6.0] — 2026-08-07

### Added
- **Drag to browse photo carousels** — on multi-image posts, drag horizontally (left = next image, right = previous) instead of aiming for TikTok's small arrow buttons. The images follow your cursor while dragging; releasing past the threshold snaps to the next/previous slide by clicking TikTok's own arrows, so the site's animation and counters stay consistent. Vertical drags are untouched (feed scrolling preserved), small drags and drags on video posts do nothing.
- **`←` / `→` keys navigate photo posts too** — when the current post is a carousel (no video to seek), the arrow keys flip between images.

### Fixed
- *(No fixes in this release — see 1.5.0.)*

---

## [1.5.0] — 2026-08-07

### Fixed
- **Autoplay with sound on launch** — the first video now autoplays **unmuted** (previously every fresh launch started muted because WebView2 blocks audible autoplay until a user gesture, and TikTok's own player initializes the first video muted). Two layers: `--autoplay-policy=no-user-gesture-required` in the webview launch args, plus a one-time startup unmute on the session's first `play` event (after that, the user's own mute/volume choices are never touched).
- **Pause on minimize & close** — the playing video/post pauses instantly when the window is minimized or closed-to-tray, and resumes where it left off when the window is restored. Previously the clip kept playing (with audio) in the background. Root cause: the page-side script was dying at injection time (WebView2 runs it before the DOM exists), so none of the playback helpers ever loaded on TikTok pages — the script now defers to `DOMContentLoaded` with a safety net, and a Rust watchdog polls the real window state, a synthetic center-click syncs TikTok's own player state machine, and `<audio>` elements are covered too.
- **Guaranteed silence** — while hidden, the app also mutes its own Windows audio sessions (Core Audio, covering the WebView2 child processes), so no sound can escape even if every page-side mechanism fails; sessions unmute on restore.
- **Tray icon restore** — clicking the tray icon while the window is minimized now restores it to the front as the active window (unminimize + show + focus). Previously `is_visible()` reported a minimized window as "visible", so the toggle hid it and removed its taskbar button. Rule: restore when minimized/hidden/unfocused; hide only when visible **and** focused.
- **Close-to-tray reliability** — closing the window always parks it in the system tray (paused) instead of occasionally quitting the app entirely.
- **Launch on Startup** — the tray toggle now actually enables/disables OS autostart (was a no-op); autostart launches the app hidden to the tray (`--minimized`).
- **Keyboard shortcuts** — tray-advertised keys now work: `M` mute/unmute, `P` picture-in-picture, `S` capture frame, `←` / `→` rewind/forward 5 s.
- **Capture Video Frame & Copy Video Link** — implemented (previously dead menu entries that called undefined functions).
- **Mute & seek refinements** — mute affects only the active video instead of flipping every `<video>` on the page; live streams (infinite duration) are no longer seeked into invalid positions; Space no longer hijacks focused buttons (Like/Comment keep native keyboard activation).
- **OAuth re-login** — in-progress login popups are no longer closed by background title changes; the title extractor no longer rewrites the page title every second.
- **Leaner binary** — removed unused dependencies (`tokio`, `reqwest`, `chrono`, `uuid`, `anyhow`, `log`, `env_logger`, `serde_json`, `url`), trimming binary size and build time.

---

## [1.0.0] — 2026-08-07

### Added
- Initial public release of **TikTok-Now** desktop application for Windows, macOS, and Linux.
- **Tauri v2 + Rust architecture**: Sub-10 MB standalone executable binary targeting `https://www.tiktok.com/`.
- **IntersectionObserver Autoplay Engine**: Automatic playback of focused feed videos; background videos pause to conserve resources.
- **Official TikTok Buttons Integration**: Native integration with official TikTok video controls (Like, Comment, Bookmark, Share).
- **Floating Toast Notifications**: Action feedback overlaid on-screen.
- **System Tray**: Always-running tray icon with full feed navigation submenu (For You, Following, Friends, Explore, Live, Upload), playback controls, and settings.
- **OAuth Popup Auto-Close**: Login flow opens a slim popup that closes automatically once the user is authenticated; main window reloads.
- **Seamless About Modal**: In-page overlay (not a separate window) with app info and author credits, launched from the tray.
- **Default Window Size**: 1250 × 900, centered on launch.
- **Always-on-Top Pin**: Toggle from tray menu.
- **Picture-in-Picture**: Via tray menu or `P` key.
- **Auto-Scroll Mode**: Automatically scrolls to next video; toggle via `A` key or tray.
- **Playback Speed Control**: 1.0×, 1.5×, 2.0× from tray submenu.
- **URL Copy**: Copy current video URL from tray.
- **Cache Clear**: Reset localStorage + sessionStorage from tray.
- **Minimize-to-Tray on Close**: Window hides on close (stays alive in background); left-click tray icon to restore.
- **Clean Desktop CSS**: Injects styles to remove mobile download banners and app-install overlays.
- **Cross-platform Builds**: Supports Windows (x86_64), macOS (Universal — Intel + Apple Silicon), and Linux (x86_64).
- **GitHub Actions CI/CD**: `release.yml` workflow builds and publishes release assets for all 3 platforms on version tag push.

---

*Authored and maintained with ❤️ by **Benedictus Reynaldo Hartanto** ([@benedictusrey](https://github.com/benedictusrey))*

