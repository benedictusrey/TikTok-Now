# 🎬 Release Notes — TikTok-Now 2.3.0

<p align="center">
  <img src="docs/assets/icon.png" width="96" height="96" alt="TikTok-Now Icon"><br>
  <strong>TikTok-Now v2.3.0</strong><br>
  <em>Borderless Default, Polished Download Button, Settings Menu, Full Audit Fixes, and Rust-Backed Linux Electron.</em>
</p>

<p align="center">
  <img src="docs/assets/TikTok-Now%20Hero.png" width="860" alt="TikTok-Now v2.3.0 Hero Showcase">
</p>

---

🎉 **TikTok-Now 2.3.0** makes **borderless window mode the default**, adjusts the stage **Download button** so it cleanly clears the top-right controls capsule, adopts a **Rust-dominant hybrid architecture** (Windows/macOS on **Rust + Tauri v2**, Linux on a thin **Electron** AppImage backed by `tiktok-now-backend`), adds an in-app **Settings** menu (`Ctrl/Cmd + ,`) and cached SHA-256-verified updater, and resolves a full Rust + frontend audit verified end-to-end on Windows and Linux.

---

## 🚀 What's New in 2.3.0

### 🪟 Borderless Default & Hybrid Architecture
- **Borderless by Default**: `borderlessTitlebar` defaults to `true` across Rust, frontend, and Linux Electron, with crisp SVG window controls and runtime-specific drag handling (`data-electron-drag="1"` CSS drag on Electron, native drag IPC on Tauri).
- **Download Button Clearance**: `.ttnow-download-btn` uses refined dark translucent surfaces (`rgba(15, 17, 25, 0.86)`) and dynamically calculates `--ttnow-dl-top` (e.g., `44px`, giving `12px` clearance below the `32px` controls capsule) and `--ttnow-dl-right`, resetting to `12px` when Comments open.
- **Rust-Dominant Backend (`tiktok-now-backend`)**: Windows and macOS ship **Rust + Tauri v2**; Linux ships a thin `electron-linux/` **AppImage** sharing the headless 1.3 MB Rust RPC binary (`src-tauri/src/backend_bin.rs`) with live `downloader-progress` events.
- **Release Split**: GitHub Actions (`.github/workflows/release.yml`) builds **macOS Universal** only; Windows and Linux installers are built and verified locally.

### ⚙️ In-App Settings Menu (`Ctrl/Cmd + ,`)
- **Window & Controls**: Borderless title bar mode (SVG window controls, drag strip, live maximize state sync, conditional `Restart Now` prompt) and **Show download button on posts** toggle (`html.ttnow-hide-dl`).
- **Audio**: **Start videos muted**, **Mute TikTok-Now audio**, and a live Windows Core Audio peak meter polled every 600 ms strictly while Settings is open (`get_audio_status`).
- **Appearance & Zoom**: Theme surface switcher (`Match TikTok`, `Dark Graphite`, `AMOLED Black`) and persisted page zoom controls (`zoom.rs` / `zoom.json`; bare `A` stays bound to Auto-Scroll).
- **Updates & Persistence**: Atomic `settings.json` persistence synced on every reload (`on_page_load(Finished)` / `did-finish-load`), rollback on IPC failure, 24 h auto-update checks (stamped only on success), and an in-modal shortcut reference.

### 🔄 Verified In-App Updater (`updater.rs`)
- Checks `benedictusrey/TikTok-Now` GitHub Releases over HTTPS only (`--proto =https --proto-redir =https`, `--max-filesize 262144000`), caches `UpdateCheckResult` in `UpdateState` (`download_update` takes zero URL/hash args from JS), validates pure-Rust FIPS 180-4 SHA-256 against `checksums.txt`, prefers `_amd64.AppImage` on Linux, sets `0o755` on Unix, and saves atomically to `Downloads/TikTok-Now/Updates`.

### 🛠️ Audit Fixes & Hardening
- **Downloader Security & Cancel (`downloader.rs`, `downloader.js`)**: Manual redirect loop drops `Cookie:` headers off `tiktok.com` / `*.tiktok.com`; `DownloadCancelState` (`AtomicBool`) + `jobId`-filtered progress events abort jobs cleanly; fixes `item.index` naming, removes dead `mode == "gif"`, normalizes HLS output, and refuses empty bundle folders.
- **Audio, Hit-Testing & Electron Fixes**: Separated `HIDDEN_MUTED` / `USER_MUTED` atomics and fixed `register_app_sessions_with_mute(true)` tracking (`audio.rs`); fixed Electron read-only `window.__TT_SETTINGS__` `TypeError`; stopped `elementsFromPoint` at titlebar/modals so overlay clicks never misfire Downloader; fixed carousel `d.bailed` drag guard and `click`-only Downloader launch; fixed `util::replace_file_atomically` partial-target cleanup before backup restore.
- **Tests & CI**: 50 Rust unit tests (48 lib + 2 backend) + 24 Node tests (18 frontend + 6 `electron-linux`), zero Clippy warnings, zero `impeccable detect` findings (`[]`), and live Windows WebView2 + Linux WSLg Electron E2E runs.

### 🎨 UI & Accessibility Polish
- Unified dark-slate/cyan styling across Splash, About, Settings, and Downloader; eliminated `gradient-text` warnings and `low-contrast` advisories (`--dim: #8c95ae`, 5.35:1 on `--well`; `impeccable detect` returns `[]`).
- Added Downloader Cancel (`opGen` abort), `resetPostView()`, full busy input locking, `?` shortcuts dialog (`Esc` + focus restore), inline `#ffmpeg-hint`, persistent completion progress bar, clamped zoom/pan, and `prefers-reduced-motion` support.

---

## 🛤️ Everything Changed Since v1.0.0

| Since v1.0.0 | What changed |
|---|---|
| 🌐 **No 403 blocks (2.2.0)** | Removed stale `Chrome/126` UA override, restored WebView2 defaults, and removed `no-referrer` on splash so TikTok loads reliably on Windows. |
| ⬇️ **Media Downloader (2.2.0)** | Stage-anchored Download button + standalone `downloader.html` for original Videos, Photo Carousels, `.m4a` Audio, `.gif`, and Full Post bundles via `curl` + optional `ffmpeg` with TikTok-only cookie isolation. |
| 🔊 **Volume Mixer & Audio (2.2.0)** | `"TikTok-Now"` + exe icon in Windows Volume Mixer, active endpoint keepalive, crash-safe mute flag, and foreground audio readiness. |
| 🖱️ **Clean double-click & cross-OS polish (2.2.0)** | Fixed double-click selection overlay; added WebView2 hide-sleep, Linux WebKitGTK/Wayland tuning, macOS Dock reopen/OAuth fixes, and cross-OS work-area clamping. |
| 🔇 **Pause on minimize & close** | Audio stops the instant the window is hidden; resumes where you left off on restore. Backed by a Rust watchdog + OS-level audio-session mute — silence is guaranteed even if the site misbehaves. |
| 🖱️ **Tray-icon restore** | Clicking the tray icon always restores the app to the front as the active window (and since 2.1.0, without resizing your window). |
| 🪟 **Exact-fit window (2.1.0)** | The default 1326 × 1032 visible frame fits precisely between screen top and taskbar — work-area measured at runtime, clamped across all OSes in 2.2.0. |
| 🌑 **Flash-free (2.1.0)** | Dark canvas painted before first paint + navigation-safe geometry corrections — no white/black flashes on launch or feed jumps. |
| 🔉 **Autoplay with sound** | The first video of a fresh launch plays **unmuted at 50% volume** (startup grace enforcement + persisted Windows session mute cleared automatically). |
| 🖼️ **Photo-post drag** | Swipe through multi-image carousels; single photos are drag-safe (no pause, no selection); `←`/`→` keys flip photo slides too. |
| 💬 **Messages (2.1.0)** | Direct tray entry + a DM-aware engine: no synthetic clicks in chat, no auto-scroll, no shortcut leakage into the composer. |
| ⌨️ **Shortcuts that work** | `M` mute · `P` picture-in-picture · `S` capture frame · `←`/`→` seek ±5 s · `A` auto-scroll · `R` refresh — and since 2.1.0 they never fire while typing or with modifier keys held. |
| 🚀 **Launch on Startup** | The tray toggle really enables/disables OS autostart; autostart opens hidden to the tray; the label stays truthful. |
| 🧩 **Reliable close-to-tray** | Closing always parks the app in the tray (paused) — never quits by accident. |
| 🔐 **Security hardening (2.1.0)** | Scheme-allowlisted external opener, fixed OAuth host matching, release-build silence, strict local CSP, dead plugins/commands removed, and split per-window capabilities in 2.2.0. |
| ⚡ **Leaner binary** | 9 dependencies removed in 1.5.0, 6 more in 2.1.0; `devtools` gated behind an optional Cargo feature in 2.2.0. |
| 📦 **Real publishing** | GitHub Actions builds & publishes Windows, macOS (universal), and Linux assets. |

---

## 📦 Download Matrix

| Platform | Binary | Architecture | Notes |
| :--- | :--- | :--- | :--- |
| 🪟 **Windows** | `TikTok-Now_v2.3.0_windows-x86_64.exe` | x86_64 | Portable Rust + Tauri v2 (~6.24 MB). Built locally. |
| 🍎 **macOS** | `TikTok-Now_v2.3.0_macos-universal` | Universal (Intel + M1/M2/M3/M4) | Rust + Tauri v2. Built via GitHub Actions CI. |
| 🐧 **Linux** | `TikTok-Now_2.3.0_amd64.AppImage` | x86_64 | Electron AppImage + Rust `tiktok-now-backend`. Built locally. |

> 💡 **Upgrading from any older version?** Just replace the executable — your login, cookies, and settings are stored by the OS webview and carry over automatically.

---

## 🔑 Verification & Checksums

Check release integrity using SHA-256 hashes provided in `checksums.txt`:

```powershell
# Windows PowerShell
Get-FileHash TikTok-Now_v2.3.0_windows-x86_64.exe -Algorithm SHA256
```

---

## 📜 History

- **v2.3.0** — Borderless default, Download button capsule clearance, hybrid Win/macOS Tauri v2 + Linux Rust-backed Electron AppImage, Settings menu (`Ctrl/Cmd + ,`), cached SHA-256-verified updater, full audit fixes, and 74 automated tests + Win/Linux E2E.
- **v2.2.0** — Fixed Windows 403 denial (Issue #1), added Media Downloader (`downloader.html`), fixed double-click selection & Windows Volume Mixer branding, and optimized Windows/macOS/Linux runtime behavior.
- **v2.1.0** — The audit release: instant launch, security fixes, Messages experience, honest UX.
- **v2.0.0** — Photo drag perfected; sound on every fresh launch; CI fixed for macOS/Linux.
- **v1.6.0** — Drag to browse photo carousels; arrow keys navigate photo posts.
- **v1.5.0** — Pause on minimize/close, guaranteed silence, tray restore, working autostart & shortcuts.
- **v1.0.0** — Initial public release (see [CHANGELOG.md](CHANGELOG.md) for the full history).

---

*Authored and maintained with ❤️ by **Benedictus Reynaldo Hartanto** ([@benedictusrey](https://github.com/benedictusrey))*
