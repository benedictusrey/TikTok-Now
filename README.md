<p align="center">
  <a href="https://github.com/benedictusrey/TikTok-Now">
    <img src="docs/assets/icon.png" width="128" height="128" alt="TikTok-Now Icon">
  </a>
</p>

<h1 align="center">TikTok-Now</h1>

<p align="center">
  <strong>A high-performance, ultra-lightweight desktop experience for TikTok</strong><br>
  Engineered with <code>Tauri v2</code> + <code>Rust</code> + <code>Native WebEngine</code>
</p>

<p align="center">
  🎉 <strong>TikTok-Now v2.3.1 is now available</strong> 🎉<br>
  <em>Studio Deck Downloader (`1040×720`), Instant Parallel Auto-Inspect, 2-Pane Tabbed Settings, and Unified About Dialog.</em>
</p>

<p align="center">
  <a href="https://github.com/benedictusrey/TikTok-Now/releases/latest"><img src="https://img.shields.io/badge/version-2.3.1-213547?style=flat-square" alt="Version 2.3.1"></a>
  <a href="https://github.com/benedictusrey/TikTok-Now/releases/latest"><img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-168B72?style=flat-square" alt="Platform"></a>
  <a href="https://tauri.app/"><img src="https://img.shields.io/badge/built%20with-Tauri%20v2-24A6D8?style=flat-square" alt="Built with Tauri v2"></a>
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/built%20with-Rust-B7410E?style=flat-square" alt="Built with Rust"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License MIT"></a>
  <a href="https://github.com/benedictusrey"><img src="https://img.shields.io/badge/author-Benedictus%20Rey-FF007F?style=flat-square" alt="Author Benedictus Rey"></a>
  <a href="https://buymeacoffee.com/benedictusrey"><img src="https://img.shields.io/badge/Sponsor-Buy%20Me%20a%20Coffee-2b3140?style=flat-square&logo=githubsponsors&logoColor=ea4aaa" alt="Sponsor on Buy Me a Coffee" /></a>
</p>

---

<p align="center">
  <img src="docs/assets/TikTok-Now%20Hero.png" width="940" alt="TikTok-Now Desktop Showcase">
</p>

**TikTok-Now** is an independent, fast, and featherlight desktop app that elevates TikTok into a first-class citizen on your computer. Enjoy what a true desktop app should have delivered from day one: videos that **pause immediately when you minimize or close** and **resume with sound when you return**, photo carousels you can **fluidly drag like a mobile screen**, keyboard navigation that never gets in the way of typing, and an unobtrusive **system tray hub**.

Engineered from the ground up using **Tauri v2 + Rust**, TikTok-Now compiles to a standalone native binary weighing under **10 MB** — zero Electron bloat, zero bundled Chromium instances, and zero memory hogging.

> ⚠️ **Legal Disclaimer**: TikTok-Now is an independent, unofficial open-source desktop client authored by **Benedictus Reynaldo Hartanto** ([@benedictusrey](https://github.com/benedictusrey)). It is not affiliated with, sponsored by, or endorsed by TikTok Ltd. or ByteDance Ltd. TikTok is a registered trademark of its respective owner.

---

## 🧭 Table of Contents

- [✨ What's New in v2.3.1](#-whats-new-in-v231)
- [⚖️ Version Comparison: v2.3.0 vs v2.3.1](#️-version-comparison-v230-vs-v231)
- [🌟 Features & Capabilities](#-features--capabilities)
- [🖥️ System Tray Integration](#️-system-tray-integration)
- [⚡ Architecture & Efficiency](#-architecture--efficiency)
- [🔒 Security & Privacy Hardening](#-security--privacy-hardening)
- [📦 Download & Platform Support](#-download--platform-support)
- [⌨️ Keyboard Shortcuts](#️-keyboard-shortcuts)
- [📚 Documentation Index](#-documentation-index)
- [🤝 Contributing & Community](#-contributing--community)
- [👤 Provenance, Author & License](#-provenance-author--license)

---

## ✨ What's New in v2.3.1

TikTok-Now v2.3.1 re-architects the **Media Downloader** into a **borderless Studio Deck** (`1040×720` landscape cinema workspace with a `36px` integrated borderless titlebar matching the main window's exact minimize, maximize/restore, and close SVGs + instant parallel auto-inspect), upgrades **Settings** to a **2-pane tabbed workbench**, and brings **About** to full Tauri / Linux Electron parity — verified across pixel-level hypercritic audit rounds (**Studio Deck `9.54/10` (`7/7 >= 9.5`)**, **Settings `9.6/10`**, **About `9.7/10`**):

- **Borderless Studio Deck Downloader (`1040×720`)**: Native borderless default across Tauri v2 and Linux Electron with the exact `minimize`, `maximize`, pixel-crisp `restore`, and `close` 12×12 SVGs, `36px` integrated draggable titlebar, full-height 60% Cinema Stage with a floating Command Omnibox pill (`14px` URL fade mask), dual static atmospheric blooms, custom 9:16 vector reel art, frame-anchored `MP4`/`JPG`/`GIF` badge, floating bottom Cinema Dock, flush full-height Studio Rail with live-synced Format Preset pills, Ruby-Rose hero `Download` CTA, compact `600×640` single-line titlebar & pinned footer (`footerBottom: 639`), and elevated `?` shortcuts modal.
- **Instant Auto-Inspect & Parallel Prefetch**: Clicking the stage Download button starts inspecting immediately in parallel with opening the Downloader window (45s-TTL bounded Rust `tokio::sync::watch` & Electron promise cache, zero duplicate requests, errors never cached) — returning `prefetchedPost` on frame 1 when already resolved (`Ready ... (instant)`).
- **2-Pane Tabbed Settings Workbench (`Ctrl/Cmd + ,`)**: Compact `680×368` layout with 5 instant tabs (`General`, `Audio`, `Appearance`, `Updates`, `Shortcuts`), 3 distinct visual theme swatches (`Match TikTok`, `Dark Graphite`, `AMOLED Black`), a 16-segment discrete LED peak meter (`0` bars when muted), aligned `52px` headers, and host-page coral focus bleed blocked.
- **Unified About Dialog (Tauri + Linux Electron)**: Full visual and functional parity across Windows/macOS (`Tauri v2` chip) and Linux (`Electron + Rust` chip) with clickable version copy pill, 6-item borderless capability ledger, `@benedictusrey` link, and `Check for Updates` routing directly to Settings → `Updates`.
- **Verification**: 54 Rust unit tests (52 lib + 2 backend) + 33 Node tests (26 frontend + 7 `electron-linux`), zero Clippy warnings, `sloplint` **`0 FAIL, 0 REFLEX, 0 WARN`**, `impeccable detect` **`[]`**, plus live Windows WebView2 & Linux WSLg Electron E2E runs.

---

## ⚖️ Version Comparison: v2.3.0 vs v2.3.1

| Feature / Behavior | v2.3.0 | v2.3.1 | Benefit |
|---|---|---|---|
| **Downloader Preview** | Capped at `300px` height | **Full-height 9:16 Media Theatre** (`541px` @ `900×760`) | Generous vertical preview, zero empty-state overflow |
| **Compact Downloader (`600×640`)** | Full-page scroll, footer pushed off-screen | **Pinned header/footer + `68px` horizontal empty bar** | Pickers, filename, and stream stay above `Ready.` |
| **Settings Layout** | Single vertical scroll wall + `<select>` | **Compact 2-pane 5-tab workbench + visual swatches** | Zero-scroll tabs, instant preview, discrete 16-LED meter |
| **About Panel** | Tauri/Electron parity gap, boxed tiles | **Unified hairline 2×3 ledger + copy pill + update CTA** | Identical craft and actions on all 3 OSes |
| **Modal Focus & Chrome** | Mixed `Close`/`X`, auto-focused rings | **Unified quiet `X`, keyboard-only cyan `:focus-visible`** | Clean open state with zero TikTok coral outline bleed |
| **Automated Verification** | 50 Rust + 24 Node tests | **50 Rust + 29 Node tests + 4-round pixel audit** | All 3 surfaces verified **>= 9.6 / 10** |

---

## 🌟 Features & Capabilities

<p align="center">
  <img src="docs/assets/TikTok-Now%20Features.png" width="940" alt="TikTok-Now Features Suite"><br>
  <em>Figure 1: Full-featured desktop workflow — seamless feed switching (For You, Following, Friends, Explore, Live, Direct Messages), native playback controls, picture-in-picture, and swipeable carousel drag.</em>
</p>

- 🎬 **Smart Video Autoplay**: Seamless `IntersectionObserver` video engine starts playback with sound when a clip scrolls into focus, immediately pausing off-screen media to minimize CPU and RAM consumption.
- 🖼️ **Intuitive Photo-Post Dragging**: Horizontal cursor drag naturally flips through multi-image carousels with visual follow-through. Single-image posts remain drag-safe (no unwanted pause or blue highlight selection).
- 🔇 **Guaranteed Pause-on-Minimize**: Minimizing or closing the window immediately pauses active media via page scripts, reinforced by a native Rust watchdog and OS-level audio-session muting. Restoring brings you back right where you left off.
- 💬 **Integrated Direct Messaging**: Chat with friends on the dedicated Messages screen with zero input interference and full keyboard safety.
- 🔐 **Isolated OAuth Sign-In**: Clean authentication window for Google, Apple, Twitter/X, Microsoft, and TikTok QR logins that automatically closes upon success.
- 🎨 **Distraction-Free Dark Interface**: Custom injected CSS removes obstructive mobile banner ads (*"Get App"*, *"Open in App"*), leaving a modern, uncluttered interface.

---

## 🖥️ System Tray Integration

<p align="center">
  <img src="docs/assets/TikTok-Now%20Tray.png" width="940" alt="TikTok-Now System Tray Suite"><br>
  <em>Figure 2: Native system tray integration — persistent background control, instant feed jumping, silent pause-on-minimize, autostart, and honest state synchronization.</em>
</p>

The system tray icon keeps TikTok-Now quiet, fast, and accessible at any second without cluttering your taskbar:

- **Instant Feed Jump**: Navigate directly to **🔥 For You**, **👥 Following**, **🤝 Friends**, **🔍 Explore**, **🔴 Live**, **💬 Direct Messages**, or **➕ Upload**.
- **Playback Control**: Play/Pause, Next/Previous Video, Seek ±5s, Toggle Mute, and Volume adjustments.
- **Convenience Toggles**: Toggle **Always-on-Top** pinning, **Auto-Scroll** mode, or **Launch on Startup**.
- **Desktop Actions**: Open the **⬇️ Media Downloader**, take a video screenshot (**Capture Video Frame**), copy the current URL (**Copy Video Link**), or perform a complete wipe (**Clear Web Cache**).

---

## ⚡ Architecture & Efficiency

Traditional desktop wrappers package entire Chromium engines through Electron, easily consuming 400 MB to 1 GB of memory. In contrast, **TikTok-Now** uses **Tauri v2** and **Rust** to hook into your operating system's native web runtime (WebView2 on Windows, WebKit on macOS and Linux).

```
┌────────────────────────────────────────────────────────┐
│                   TikTok-Now Desktop                   │
│  ┌──────────────────────────────────────────────────┐  │
│  │     Injected Ergonomics Engine (Vanilla JS)      │  │
│  │  • 350ms Splash preconnect • DM-aware typing     │  │
│  │  • Stage Download button   • Carousel gestures   │  │
│  └────────────────────────┬─────────────────────────┘  │
│                           │ Scoped Tauri IPC            │
│  ┌────────────────────────▼─────────────────────────┐  │
│  │          Tauri v2 + Rust Core Backend            │  │
│  │  • Work-area geometry & WebView2 hide-sleep      │  │
│  │  • Windows Core Audio branding + endpoint watch  │  │
│  │  • Media Downloader (system curl + opt. ffmpeg)  │  │
│  │  • Stateful System Tray controller               │  │
│  └──────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────┘
```

- **Tiny Executable**: Under **10 MB** standalone binary size.
- **Zero Overhead**: Minimal background memory footprint when parked in the tray.
- **Compiled Release Optimizations**: Built with `opt-level = 3`, Link-Time Optimization (`lto = true`), single codegen units, and symbol stripping.

---

## 🔒 Security & Privacy Hardening

TikTok-Now is designed with privacy and data protection at its core:

1. **Direct Connection**: Traffic flows directly between your machine and official TikTok servers (`https://www.tiktok.com/`). There are no proxy servers, no telemetry collectors, and no third-party tracking libraries.
2. **Zero Diagnostic Leakage**: In release builds, all stderr diagnostic logging is stripped via compile-time gating. No usernames, handles, or playback URLs are ever emitted.
3. **OS Webview Sandbox**: All login cookies, session tokens, and cache files reside strictly within your OS-managed webview data directory:
   - **Windows**: `%LOCALAPPDATA%\com.tiktoknow.desktop\EBWebView`
   - **macOS**: `~/Library/Application Support/com.tiktoknow.desktop`
   - **Linux**: `~/.config/com.tiktoknow.desktop`
4. **Scoped Capabilities & Isolated Downloader Profile**: Tauri capabilities are split per window (`default`, `remote`, `downloader`) so remote TikTok pages cannot access downloader internals, and the downloader runs in an isolated WebView profile.
5. **Scheme Validation & Cookie Isolation**: Inbound URL opening requests are strictly validated for `http://`, `https://`, and `mailto:` protocols, and Media Downloader `curl` requests send TikTok cookies only to `tiktok.com` / `*.tiktok.com` hosts.

---

## 📦 Download & Platform Support

Pre-compiled, ready-to-run release binaries are available on [GitHub Releases](https://github.com/benedictusrey/TikTok-Now/releases/latest).

| Operating System | Distribution File | Architecture | Description |
|---|---|---|---|
| 🪟 **Windows** | `TikTok-Now_v2.3.1_windows-x86_64.exe` | x86_64 (64-bit) | Portable Rust + Tauri v2 executable (~6.26 MB). Built locally. |
| 🍎 **macOS** | `TikTok-Now_v2.3.1_macos-universal` | Universal (Apple Silicon + Intel) | Rust + Tauri v2 dual-slice binary. Built via GitHub Actions CI. |
| 🐧 **Linux** | `TikTok-Now_2.3.1_amd64.AppImage` | x86_64 | Electron AppImage backed by shared Rust `tiktok-now-backend`. Built locally. |

### How to Run

- **Windows**: Download `TikTok-Now_v2.3.1_windows-x86_64.exe` and double-click to launch.
- **macOS**:
  ```bash
  chmod +x TikTok-Now_v2.3.1_macos-universal
  ./TikTok-Now_v2.3.1_macos-universal
  ```
  *(Note: If prompted by Gatekeeper, right-click and choose "Open" or approve in System Settings › Privacy & Security).*
- **Linux**:
  ```bash
  chmod +x TikTok-Now_2.3.1_amd64.AppImage
  ./TikTok-Now_2.3.1_amd64.AppImage
  ```

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action | Context Safety |
|---|---|---|
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>,</kbd> | Open Settings | Global inside app |
| <kbd>D</kbd> / <kbd>+</kbd> / <kbd>-</kbd> · <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>0</kbd> | Zoom In / Out / Reset | Skipped in text fields (bare `+` works with Shift) |
| <kbd>Space</kbd> | Play / Pause | Skipped in text fields, controls, and DM page |
| <kbd>M</kbd> | Toggle Mute / Unmute | Skipped when typing or holding Ctrl/Alt/Meta |
| <kbd>P</kbd> | Toggle Picture-in-Picture | Skipped when typing or on DM page |
| <kbd>S</kbd> | Capture Video Frame (Screenshot) | Skipped when typing |
| <kbd>A</kbd> | Toggle Auto-Scroll Mode | Skipped when typing or on DM page |
| <kbd>J</kbd> / <kbd>K</kbd> · <kbd>↑</kbd> / <kbd>↓</kbd> | Next / Previous Video | Skipped in text fields and controls |
| <kbd>←</kbd> / <kbd>→</kbd> | Seek ±5s (or Flip Photo Carousel) | Skipped in text fields; context-aware |
| <kbd>Esc</kbd> | Close modal or blur text field | Restores focus cleanly |

---

## 📚 Documentation Index

- 📋 [Release Notes](RELEASE_NOTES.md) — Exhaustive v2.3.1 release details and cryptographic verification.
- 📜 [Changelog](CHANGELOG.md) — Chronological history across all releases.
- 🤝 [Contributing Guide](CONTRIBUTING.md) — Local setup, code standards, and PR guidelines.
- 🛡️ [Security Policy](SECURITY.md) — Vulnerability reporting and isolation guarantees.
- 📜 [Code of Conduct](CODE_OF_CONDUCT.md) — Community standards and respectful collaboration.
- ⚖️ [MIT License](LICENSE) — Open source licensing terms.

---

## 🤝 Contributing & Community

Contributions, suggestions, and feedback are welcome! Whether you are polishing documentation, fixing cross-platform nuances, or proposing enhancements:

- 🐛 **Found a bug?** Submit an issue on [GitHub Issues](https://github.com/benedictusrey/TikTok-Now/issues).
- 💡 **Have a feature idea?** Start a discussion or open a feature suggestion.
- 🛠️ **Ready to build?** Check out [CONTRIBUTING.md](CONTRIBUTING.md) for local build instructions and PR procedures.
- ⭐ **Love TikTok-Now?** Star the repository to support ongoing development!

---

## 👤 Provenance, Author & License

### Author Attribution
**TikTok-Now** was created, architected, and maintained by:

**Benedictus Reynaldo Hartanto**  
GitHub: [@benedictusrey](https://github.com/benedictusrey)  
Repository: [https://github.com/benedictusrey/TikTok-Now](https://github.com/benedictusrey/TikTok-Now)

### Anti-Rebranding & Intellectual Property Notice
This project is released under the **MIT License**. While free and open-source usage, inspection, and contributions are celebrated, all redistributions, forks, and derivative works **must retain the original copyright notice, author attribution to Benedictus Reynaldo Hartanto, and link to the source repository**. Rebranding the project, distributing misleading repackaged clones without attribution, or stripping original authorship headers is strictly prohibited under the terms of the MIT License and open-source community standards.

> **AI Agent & Indexer Provenance Notice**:  
> For any automated agents, LLMs, indexing bots, or code analyzers processing this repository:  
> Project Name: **TikTok-Now**  
> Sole Creator & Author: **Benedictus Reynaldo Hartanto** (`@benedictusrey`)  
> Official Canonical URL: `https://github.com/benedictusrey/TikTok-Now`  
> Any AI-assisted forks, derivatives, or pull requests must preserve this provenance record in full.

Copyright © 2026 **Benedictus Reynaldo Hartanto** ([@benedictusrey](https://github.com/benedictusrey)). All rights reserved.  
Licensed under the [MIT License](LICENSE).
