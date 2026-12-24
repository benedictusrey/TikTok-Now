# 🎬 Release Notes — TikTok-Now 2.3.1

<p align="center">
  <img src="docs/assets/icon.png" width="96" height="96" alt="TikTok-Now Icon"><br>
  <strong>TikTok-Now v2.3.1</strong><br>
  <em>Studio Deck Downloader (`1040×720`), Instant Parallel Auto-Inspect, 2-Pane Tabbed Settings, and Unified About Dialog.</em>
</p>

<p align="center">
  <img src="docs/assets/TikTok-Now%20Hero.png" width="860" alt="TikTok-Now v2.3.1 Hero Showcase">
</p>

---

🎉 **TikTok-Now 2.3.1** re-architects the **Media Downloader** into a **borderless Studio Deck** (`1040×720` landscape cinema workspace with a `36px` integrated borderless titlebar matching the main window's exact minimize, maximize/restore, and close SVGs + parallel auto-inspect prefetching), redesigns **Settings** into a compact **2-pane tabbed workbench**, and unifies **About** across Tauri and Linux Electron. Verified across pixel-level hypercritic audit rounds (**Studio Deck `9.54/10` (`7/7 >= 9.5`)**, **Settings `9.6/10`**, **About `9.7/10`**), zero `sloplint` or `impeccable detect` issues, **51 Rust + 33 Node tests**, and live Windows + Linux E2E runs.

---

## 🚀 What's New in 2.3.1

### ⬇️ Media Downloader — Borderless Studio Deck Re-Architecture (`1040×720`)
- **Native Borderless Chrome + `36px` Integrated Titlebar**: Honors `borderlessTitlebar` by default across Tauri v2 and Linux Electron with the **exact verbatim `minimize`, `maximize`, pixel-crisp `restore`, and `close` 12×12 SVGs** from the main window (`window_control` + `get_settings` wired in both runtimes, crisp `1px` perimeter frame removed edge-to-edge when maximized).
- **Floating Command Omnibox + Full-Height 60/40 Cinema Workspace**: Replaces the old 4-band stacked form and cramped `780×860` portrait frame with a floating Command Omnibox pill inside the 60% full-bleed Cinema Stage (borderless `Paste`, Cyan `Inspect` / `Cancel`, `14px` URL fade mask), dual static atmospheric blooms and custom 9:16 vector reel art, frame-anchored `MP4`/`JPG`/`GIF` badge, floating bottom Cinema Dock (SVG `−`/`+`, custom dark range slider, `52×52` carousel thumbs), and a full-height 40% editorial Studio Rail with flush edges and live-synced Format Preset pills.
- **Instant Auto-Inspect & Parallel Prefetch**: Clicking the Download button starts inspecting immediately in parallel with spawning/focusing the Downloader window via a bounded 45s-TTL cache (`tokio::sync::watch` in Rust, promise cache in Linux Electron; deduplicates in-flight requests, never caches errors) and renders `prefetchedPost` on frame 1 when resolved (`Ready ... (instant)`).
- **Refined Contrast & Compact `600×640` Pinning**: Ruby-Rose hero `Download` (`#cf1642 → #b8144a`), neutral secondary `Audio Only` / `Save Full Post` with semantic Amber/Emerald icons, neutral muted disabled buttons and chevrons (`#7c88b0`), compact `600×640` single-line titlebar & pinned footer (`footerBottom: 639`, `noX: true`, `152px` loaded preview + `40×40` thumbs), zero dead steppers, and elevated split-keycap `?` shortcuts modal (`9.5/10`).

### ⚙️ Settings — 2-Pane Tabbed Workbench (`Ctrl/Cmd + ,`)
- **Zero-Scroll 5-Tab Layout**: Compact `680×368` workbench (`General`, `Audio`, `Appearance`, `Updates`, `Shortcuts`) collapsing to a horizontal tab bar under `600px`, keeping all 5 toggles mounted across `[hidden]` panels for instant switching.
- **Visual Theme Swatches & Discrete Audio Meter**: 3 distinct preview swatch cards (`Match TikTok`, `Dark Graphite`, `AMOLED Black`) with IPC rollback, plus a 16-segment discrete LED peak meter (`0` lit bars when muted).
- **Focus & Alignment Polish**: Matching `52px` left/right header baseline, `Restart Now` banner, `Check for Updates` deep-link support, and `outline: none !important` on the non-interactive modal wrapper to prevent TikTok coral focus bleed.

### ℹ️ Unified About Dialog (Tauri + Linux Electron)
- **Cross-Platform Parity**: Identical Obsidian Studio layout across Windows/macOS (`Tauri v2` chip) and Linux (`Electron + Rust` chip) with `52×52` icon medallion, clickable version copy pill (`Copied` flash), 6-item hairline capability ledger, `@benedictusrey` link, and `Check for Updates` routing straight to Settings → `Updates`.
- **Quiet Unified Modal Chrome**: Neutral top-right `X` close button and container initial focus across Shortcuts, Settings, and About (keyboard-only cyan `:focus-visible`).

### 🧪 Verification
- **54 Rust unit tests** (52 lib + 2 headless backend), **33 Node tests** (26 frontend + 7 `electron-linux`), zero Clippy warnings (`-D warnings`).
- Hallmark `sloplint`: **`0 FAIL, 0 REFLEX, 0 WARN`**; `impeccable detect`: **`[]`**.
- Live Windows WebView2 and Linux WSLg Electron CDP E2E passed, including toast auto-dismiss (`2.2s`).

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
| 🪟 **Windows** | `TikTok-Now_v2.3.1_windows-x86_64.exe` | x86_64 | Portable Rust + Tauri v2 (~6.26 MB). Built locally. |
| 🍎 **macOS** | `TikTok-Now_v2.3.1_macos-universal` | Universal (Intel + M1/M2/M3/M4) | Rust + Tauri v2. Built via GitHub Actions CI. |
| 🐧 **Linux** | `TikTok-Now_2.3.1_amd64.AppImage` | x86_64 | Electron AppImage + Rust `tiktok-now-backend`. Built locally. |

> 💡 **Upgrading from any older version?** Just replace the executable — your login, cookies, and settings are stored by the OS webview and carry over automatically.

---

## 🔑 Verification & Checksums

Check release integrity using SHA-256 hashes provided in `checksums.txt`:

```powershell
# Windows PowerShell
Get-FileHash TikTok-Now_v2.3.1_windows-x86_64.exe -Algorithm SHA256
```

---

## 📜 History

- **v2.3.1** — Obsidian Studio redesign for Media Downloader (9:16 Media Theatre, drag-and-drop URL, compact `600×640` pinned shell), 2-pane tabbed Settings workbench (visual swatches, 16-LED peak meter), and unified Tauri/Electron About dialog; verified at **9.6 / 9.6 / 9.7 out of 10** across 4 pixel audit rounds.
- **v2.3.0** — Borderless default, Download button capsule clearance, hybrid Win/macOS Tauri v2 + Linux Rust-backed Electron AppImage, Settings menu (`Ctrl/Cmd + ,`), cached SHA-256-verified updater, full audit fixes, and 74 automated tests + Win/Linux E2E.
- **v2.2.0** — Fixed Windows 403 denial (Issue #1), added Media Downloader (`downloader.html`), fixed double-click selection & Windows Volume Mixer branding, and optimized Windows/macOS/Linux runtime behavior.
- **v2.1.0** — The audit release: instant launch, security fixes, Messages experience, honest UX.
- **v2.0.0** — Photo drag perfected; sound on every fresh launch; CI fixed for macOS/Linux.
- **v1.6.0** — Drag to browse photo carousels; arrow keys navigate photo posts.
- **v1.5.0** — Pause on minimize/close, guaranteed silence, tray restore, working autostart & shortcuts.
- **v1.0.0** — Initial public release (see [CHANGELOG.md](CHANGELOG.md) for the full history).

---

*Authored and maintained with ❤️ by **Benedictus Reynaldo Hartanto** ([@benedictusrey](https://github.com/benedictusrey))*
