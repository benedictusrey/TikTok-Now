"use strict";

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  screen,
  session,
  shell,
} = require("electron");
const fs = require("node:fs");
const fsp = fs.promises;
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const backend = require("./backend");
const pkg = require("./package.json");

const APP_VERSION = pkg.version || "2.3.1";
const { frontendDir: FRONTEND_DIR, iconsDir: ICONS_DIR } = backend.resolveAssetDirs(
  __dirname,
  process.resourcesPath
);
const DOWNLOADER_HTML_PATH = path.join(FRONTEND_DIR, "downloader.html");
const DOWNLOADER_FILE_URL = pathToFileURL(DOWNLOADER_HTML_PATH).href;
const PROFILE_PARTITION = "persist:tiktok-personal";

const DEFAULT_WIDTH = 1326;
const DEFAULT_HEIGHT = 1032;
const MIN_WIDTH = 800;
const MIN_HEIGHT = 600;
const DOWNLOADER_WIDTH = 1040;
const DOWNLOADER_HEIGHT = 720;
const DOWNLOADER_MIN_WIDTH = 580;
const DOWNLOADER_MIN_HEIGHT = 600;

const REMOTE_COMMANDS = new Set([
  "open_external_url",
  "open_downloader_window",
  "submit_downloader_probe",
  "adjust_zoom",
  "get_settings",
  "update_settings",
  "window_control",
  "check_for_updates",
  "download_update",
  "restart_app",
  "get_audio_status",
]);

const DOWNLOADER_COMMANDS = new Set([
  "open_downloader_window",
  "take_pending_downloader_context",
  "inspect_tiktok_post",
  "download_post_selection",
  "cancel_download",
  "save_caption_file",
  "open_downloads_folder",
  "open_external_url",
  "adjust_zoom",
  "window_control",
  "get_settings",
]);

const pendingProbes = new Map();
let pendingDownloaderContext = null;
let probeSeq = 1;

let tiktokWin = null;
let downloaderWin = null;
let tray = null;
let isQuitting = false;

let cachedToolsScript = null;
let cachedAboutLogoB64 = null;
let cachedSmallIcon = null;
let cachedLargeIcon = null;
let cachedChromeOverhead = { overheadW: 0, overheadH: 0 };
let cachedSettings = backend.sanitizeSettings(null);
let mainZoomFactor = 1;
let downloaderZoomFactor = 1;

function getToolsScript() {
  if (cachedToolsScript === null) {
    cachedToolsScript = fs.readFileSync(path.join(FRONTEND_DIR, "tiktok-tools.js"), "utf8");
  }
  return cachedToolsScript;
}

function getAboutLogoB64() {
  if (cachedAboutLogoB64 === null) {
    try {
      cachedAboutLogoB64 = fs.readFileSync(path.join(ICONS_DIR, "128x128.png")).toString("base64");
    } catch {
      cachedAboutLogoB64 = "";
    }
  }
  return cachedAboutLogoB64;
}

function loadAppIcon(preferSmall = false) {
  if (preferSmall && cachedSmallIcon) return cachedSmallIcon;
  if (!preferSmall && cachedLargeIcon) return cachedLargeIcon;
  const candidates = preferSmall
    ? ["32x32.png", "128x128.png", "icon.png"]
    : ["128x128.png", "128x128@2x.png", "32x32.png", "icon.png"];
  let resolved = nativeImage.createEmpty();
  for (const name of candidates) {
    const p = path.join(ICONS_DIR, name);
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) {
        resolved = img;
        break;
      }
    }
  }
  if (preferSmall) cachedSmallIcon = resolved;
  else cachedLargeIcon = resolved;
  return resolved;
}

function isDownloaderOrigin(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl);
    const expected = new URL(DOWNLOADER_FILE_URL);
    return parsed.protocol === "file:" && parsed.pathname === expected.pathname;
  } catch {
    return false;
  }
}

function getDownloadsBaseDir() {
  let base = "";
  try {
    base = app.getPath("downloads");
  } catch {
    base = "";
  }
  return backend.resolveDownloadsBaseDir(base, os.homedir());
}

async function prepareDownloadFolder() {
  const dir = getDownloadsBaseDir();
  await fsp.mkdir(dir, { recursive: true });
  return dir;
}

async function openDownloadsFolder() {
  const dir = await prepareDownloadFolder();
  const err = await shell.openPath(dir);
  if (err) throw new Error(err);
}

async function getTikTokCookieHeader() {
  try {
    const ttSession = session.fromPartition(PROFILE_PARTITION);
    const cookies = await ttSession.cookies.get({ url: "https://www.tiktok.com/" });
    return backend.cookieHeaderFromPairs(cookies.map((c) => [c.name, c.value]));
  } catch {
    return null;
  }
}

function evalInMain(code) {
  if (!tiktokWin || tiktokWin.isDestroyed()) return;
  tiktokWin.webContents.executeJavaScript(code, false).catch(() => {});
}

async function computeFrame(workArea, defaultW, defaultH, minW, minH, overheadW = 0, overheadH = 0) {
  return backend.rpc("compute_frame", {
    workX: Number(workArea?.x) || 0,
    workY: Number(workArea?.y) || 0,
    workWidth: Math.max(1, Number(workArea?.width) || defaultW),
    workHeight: Math.max(1, Number(workArea?.height) || defaultH),
    overheadWidth: Math.max(0, Number(overheadW) || 0),
    overheadHeight: Math.max(0, Number(overheadH) || 0),
    scale: 1,
    defaultWidth: defaultW,
    defaultHeight: defaultH,
    minWidth: minW,
    minHeight: minH,
  });
}

function isWaylandSession() {
  return backend.isWaylandOzoneSession(process.platform, process.argv, process.env);
}

function getWorkAreaForDisplay(anchorWin = tiktokWin) {
  if (anchorWin && !anchorWin.isDestroyed()) {
    return screen.getDisplayMatching(anchorWin.getBounds()).workArea;
  }
  return screen.getPrimaryDisplay().workArea;
}

function applyFrameToWindow(win, frame, minW, minH, wayland) {
  if (!win || win.isDestroyed() || !frame) return;
  const w = Math.round(frame.targetWidth || minW);
  const h = Math.round(frame.targetHeight || minH);
  const effMinW = Math.min(minW, w);
  const effMinH = Math.min(minH, h);
  if (effMinW < minW || effMinH < minH) {
    win.setMinimumSize(effMinW, effMinH);
  }
  if (wayland) {
    win.setSize(w, h);
  } else {
    win.setBounds({
      x: Math.round(frame.outerX || 0),
      y: Math.round(frame.outerY || 0),
      width: w,
      height: h,
    });
  }
}

function scheduleChromeFit(win, initFrame, defaultW, defaultH, minW, minH) {
  const wayland = isWaylandSession();
  const applyOnce = () => {
    if (!win || win.isDestroyed() || win.__ttnowChromeFitted) return;
    win.__ttnowChromeFitted = true;
    if (wayland) {
      computeFrame(getWorkAreaForDisplay(win), defaultW, defaultH, minW, minH)
        .then((waFrame) => {
          if (waFrame.targetWidth !== initFrame.targetWidth || waFrame.targetHeight !== initFrame.targetHeight) {
            applyFrameToWindow(win, waFrame, minW, minH, true);
          }
        })
        .catch(() => {});
      return;
    }
    const timer = setTimeout(async () => {
      if (!win || win.isDestroyed() || !win.isVisible()) return;
      const overhead = backend.estimateChromeOverhead(
        win.getBounds(),
        win.getContentBounds(),
        { x: initFrame.outerX, y: initFrame.outerY }
      );
      if (overhead.overheadW > 0 || overhead.overheadH > 0) {
        cachedChromeOverhead = overhead;
      }
      const eff =
        overhead.overheadW > 0 || overhead.overheadH > 0 ? overhead : cachedChromeOverhead;
      try {
        const fitted = await computeFrame(
          getWorkAreaForDisplay(win),
          defaultW,
          defaultH,
          minW,
          minH,
          eff.overheadW,
          eff.overheadH
        );
        if (
          fitted.targetWidth !== initFrame.targetWidth ||
          fitted.targetHeight !== initFrame.targetHeight ||
          fitted.outerX !== initFrame.outerX ||
          fitted.outerY !== initFrame.outerY
        ) {
          applyFrameToWindow(win, fitted, minW, minH, false);
        }
      } catch {}
    }, 150);
    if (typeof timer.unref === "function") timer.unref();
  };
  win.__ttnowApplyInitialFit = applyOnce;
  return applyOnce;
}

async function applyNativeZoom(win, action, persistKey = null, showToast = true) {
  if (!win || win.isDestroyed()) return 1;
  const isMain = persistKey === "main";
  const current = isMain ? mainZoomFactor : downloaderZoomFactor;
  const next = await backend.rpc("step_zoom", { current, action });
  if (isMain) {
    mainZoomFactor = next;
    if (String(action).toLowerCase() !== "get") {
      await backend.rpc("save_zoom", { configDir: app.getPath("userData"), zoom: next }).catch(() => {});
    }
  } else {
    downloaderZoomFactor = next;
  }
  win.webContents.setZoomFactor(next);
  if (showToast && String(action).toLowerCase() !== "get") {
    const pct = Math.round(next * 100);
    win.webContents
      .executeJavaScript(`if (window.showToast) window.showToast('Zoom: ${pct}%');`, false)
      .catch(() => {});
  }
  return next;
}

async function openMainWindow() {
  if (!tiktokWin || tiktokWin.isDestroyed()) {
    await createMainWindow(false);
    return tiktokWin;
  }
  const wasHidden = !tiktokWin.isVisible() || tiktokWin.isMinimized();
  if (tiktokWin.isMinimized()) tiktokWin.restore();
  tiktokWin.show();
  tiktokWin.focus();
  if (wasHidden && tiktokWin.__ttnowApplyInitialFit) {
    tiktokWin.__ttnowApplyInitialFit();
  }
  evalInMain(
    "if (window.__resumeIfNeeded) window.__resumeIfNeeded(); if (window.__tiktoknowEnsureForegroundAudio) window.__tiktoknowEnsureForegroundAudio();"
  );
  return tiktokWin;
}

async function toggleShowHide() {
  if (!tiktokWin || tiktokWin.isDestroyed()) {
    await createMainWindow(false);
    return;
  }
  const wasHidden = !tiktokWin.isVisible() || tiktokWin.isMinimized();
  if (wasHidden || !tiktokWin.isFocused()) {
    await openMainWindow();
  } else {
    evalInMain("if (window.__onWindowHidden) window.__onWindowHidden();");
    tiktokWin.hide();
  }
}

async function navigateTikTok(ttPath) {
  if (await openMainWindow()) {
    const targetUrl = `https://www.tiktok.com${String(ttPath || "/foryou")}`;
    evalInMain(`window.location.href=${JSON.stringify(targetUrl)};`);
  }
}

function buildTrayMenu() {
  const autostartOn = backend.isAutostartEnabled();
  const alwaysOnTop = Boolean(tiktokWin && !tiktokWin.isDestroyed() && tiktokWin.isAlwaysOnTop());
  const template = [
    { label: "Show / Hide TikTok-Now", click: () => { toggleShowHide().catch(() => {}); } },
    { type: "separator" },
    {
      label: "Places",
      submenu: [
        { label: "For You", click: () => { navigateTikTok("/foryou").catch(() => {}); } },
        { label: "Following", click: () => { navigateTikTok("/following").catch(() => {}); } },
        { label: "Explore", click: () => { navigateTikTok("/explore").catch(() => {}); } },
        { label: "LIVE", click: () => { navigateTikTok("/live").catch(() => {}); } },
        { label: "Messages", click: () => { navigateTikTok("/messages").catch(() => {}); } },
        { label: "Upload", click: () => { navigateTikTok("/upload").catch(() => {}); } },
        { type: "separator" },
        {
          label: "Refresh page",
          click: () => {
            openMainWindow().then((w) => { if (w) evalInMain("window.location.reload();"); }).catch(() => {});
          },
        },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Zoom in (+10%)",
          click: () => {
            openMainWindow().then((w) => { if (w) applyNativeZoom(w, "in", "main", true).catch(() => {}); });
          },
        },
        {
          label: "Zoom out (-10%)",
          click: () => {
            openMainWindow().then((w) => { if (w) applyNativeZoom(w, "out", "main", true).catch(() => {}); });
          },
        },
        {
          label: "Reset zoom (100%)",
          click: () => {
            openMainWindow().then((w) => { if (w) applyNativeZoom(w, "reset", "main", true).catch(() => {}); });
          },
        },
        { type: "separator" },
        {
          label: "Always on top",
          type: "checkbox",
          checked: alwaysOnTop,
          click: () => {
            if (tiktokWin && !tiktokWin.isDestroyed()) {
              const nextTop = !tiktokWin.isAlwaysOnTop();
              tiktokWin.setAlwaysOnTop(nextTop);
              evalInMain(`if (window.showToast) window.showToast('Always on top: ${nextTop ? "On" : "Off"}');`);
              refreshTrayMenu();
            }
          },
        },
      ],
    },
    {
      label: "Tools",
      submenu: [
        { label: "TikTok-Now Downloader", click: () => { openDownloaderWindow({}).catch(() => {}); } },
        { label: "Open downloads folder", click: () => { openDownloadsFolder().catch(() => {}); } },
        {
          label: "Copy page URL",
          click: () => {
            evalInMain("if (window.copyCurrentUrl) window.copyCurrentUrl();");
          },
        },
        {
          label: "Open page in browser",
          click: () => {
            if (tiktokWin && !tiktokWin.isDestroyed()) {
              const cur = tiktokWin.webContents.getURL();
              backend.rpc("validate_external_url", { url: cur })
                .then((safe) => shell.openExternal(safe))
                .catch(() => {});
            }
          },
        },
        { type: "separator" },
        {
          label: "Compact memory and cache",
          click: async () => {
            if (tiktokWin && !tiktokWin.isDestroyed()) {
              evalInMain(
                "if (window.__tiktoknowCompactMemory) window.__tiktoknowCompactMemory(); if (window.caches) caches.keys().then(function(keys){keys.forEach(function(k){caches.delete(k);});}); if (window.showToast) window.showToast('Compacted memory and cache');"
              );
              await tiktokWin.webContents.session.clearCache().catch(() => {});
            }
          },
        },
        {
          label: "Developer tools",
          click: () => {
            openMainWindow().then((w) => {
              if (w && !w.isDestroyed()) w.webContents.openDevTools({ mode: "detach" });
            });
          },
        },
        { type: "separator" },
        {
          label: autostartOn ? "Launch on Startup: On" : "Launch on Startup: Off",
          click: () => {
            let nowEnabled = autostartOn;
            try {
              const exec = backend.buildAutostartExecCommand(
                app.isPackaged,
                process.execPath,
                __dirname,
                process.env
              );
              nowEnabled = backend.setAutostartEnabled(!autostartOn, exec);
            } catch {}
            refreshTrayMenu();
            evalInMain(
              `if (window.showToast) window.showToast('Launch on Startup: ${nowEnabled ? "On" : "Off"}');`
            );
          },
        },
      ],
    },
    {
      label: "Shortcuts",
      submenu: [
        { label: "Space: Play / pause", enabled: false },
        { label: "J / K or Up / Down: Next / previous video", enabled: false },
        { label: "Left / Right: Seek 5s or flip photo", enabled: false },
        { label: "A: Toggle Auto-Scroll", enabled: false },
        { label: "D / + / -: Zoom in or out (Ctrl+0 reset)", enabled: false },
        { label: "M: Mute / unmute | P: PiP | S: Frame PNG", enabled: false },
        { label: "Ctrl+,: Open Settings", enabled: false },
      ],
    },
    { type: "separator" },
    {
      label: "Settings...",
      click: () => {
        openMainWindow().then((w) => {
          if (w) evalInMain("if (window.__ttnowOpenSettings) window.__ttnowOpenSettings();");
        });
      },
    },
    {
      label: "Check for Updates...",
      click: () => {
        openMainWindow().then((w) => {
          if (w) evalInMain("if (window.__ttnowOpenSettings) window.__ttnowOpenSettings({ checkUpdates: true });");
        });
      },
    },
    { type: "separator" },
    {
      label: "About TikTok-Now",
      click: () => {
        openMainWindow().then((w) => {
          if (w) {
            evalInMain(
              backend.buildAboutJs(APP_VERSION, getAboutLogoB64(), {
                disableBackdropBlur: backend.shouldDisableGpuCompositing(
                  process.platform,
                  process.argv
                ),
              })
            );
          }
        });
      },
    },
    { type: "separator" },
    {
      label: "Quit TikTok-Now",
      click: () => {
        isQuitting = true;
        backend.shutdown();
        app.exit(0);
      },
    },
  ];
  return Menu.buildFromTemplate(template);
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(buildTrayMenu());
}

function setupTray() {
  tray = new Tray(loadAppIcon(true));
  tray.setToolTip(`TikTok-Now Desktop v${APP_VERSION}`);
  tray.setContextMenu(buildTrayMenu());
  tray.on("click", () => {
    toggleShowHide().catch(() => {});
  });
}

function openOAuthPopup(url) {
  const popup = new BrowserWindow({
    width: 520,
    height: 680,
    parent: tiktokWin || undefined,
    modal: false,
    autoHideMenuBar: true,
    backgroundColor: "#0d0e15",
    webPreferences: {
      partition: PROFILE_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  popup.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
    if (backend.isAllowedTikTokNavUrl(nextUrl)) return { action: "allow" };
    if (backend.isSafeHttpUrl(nextUrl)) shell.openExternal(nextUrl).catch(() => {});
    return { action: "deny" };
  });
  popup.webContents.on("will-navigate", (ev, nextUrl) => {
    if (!backend.isAllowedTikTokNavUrl(nextUrl)) {
      ev.preventDefault();
      if (backend.isSafeHttpUrl(nextUrl)) shell.openExternal(nextUrl).catch(() => {});
    }
  });
  popup.loadURL(url);
}

async function createMainWindow(startMinimized = false) {
  if (tiktokWin && !tiktokWin.isDestroyed()) {
    if (!startMinimized) await openMainWindow();
    return tiktokWin;
  }

  const wayland = isWaylandSession();
  const frame = await computeFrame(
    screen.getPrimaryDisplay().workArea,
    DEFAULT_WIDTH,
    DEFAULT_HEIGHT,
    MIN_WIDTH,
    MIN_HEIGHT,
    wayland ? 0 : cachedChromeOverhead.overheadW,
    wayland ? 0 : cachedChromeOverhead.overheadH
  );

  const initW = Math.round(frame.targetWidth);
  const initH = Math.round(frame.targetHeight);
  const winOptions = {
    title: "TikTok-Now",
    frame: !cachedSettings.borderlessTitlebar,
    width: initW,
    height: initH,
    minWidth: Math.min(MIN_WIDTH, initW),
    minHeight: Math.min(MIN_HEIGHT, initH),
    backgroundColor: "#0d0e15",
    icon: loadAppIcon(false),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload-tiktok.js"),
      partition: PROFILE_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  };
  if (!wayland) {
    winOptions.x = Math.round(frame.outerX);
    winOptions.y = Math.round(frame.outerY);
  }

  tiktokWin = new BrowserWindow(winOptions);
  tiktokWin.setMenuBarVisibility(false);
  tiktokWin.webContents.setAudioMuted(Boolean(cachedSettings.muteAppAudio));

  const applyInitialFit = scheduleChromeFit(
    tiktokWin,
    frame,
    DEFAULT_WIDTH,
    DEFAULT_HEIGHT,
    MIN_WIDTH,
    MIN_HEIGHT
  );

  let revealTimer = null;
  const revealWindow = () => {
    if (revealTimer) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
    if (!tiktokWin || tiktokWin.isDestroyed()) return;
    if (!tiktokWin.isVisible()) {
      tiktokWin.show();
      tiktokWin.focus();
    }
    applyInitialFit();
    evalInMain("if (window.__tiktoknowEnsureForegroundAudio) window.__tiktoknowEnsureForegroundAudio();");
  };

  if (!startMinimized) {
    tiktokWin.once("ready-to-show", revealWindow);
    revealTimer = setTimeout(revealWindow, 4000);
    if (typeof revealTimer.unref === "function") revealTimer.unref();
  }

  tiktokWin.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" && backend.isOAuthHost(parsed.hostname)) {
        openOAuthPopup(url);
        return { action: "deny" };
      }
    } catch {}
    backend.rpc("validate_external_url", { url })
      .then((safe) => shell.openExternal(safe))
      .catch(() => {});
    return { action: "deny" };
  });

  tiktokWin.webContents.on("will-navigate", (event, targetUrl) => {
    if (!backend.isAllowedTikTokNavUrl(targetUrl)) {
      event.preventDefault();
      backend.rpc("validate_external_url", { url: targetUrl })
        .then((safe) => shell.openExternal(safe))
        .catch(() => {});
    }
  });

  tiktokWin.webContents.on("did-finish-load", () => {
    if (!tiktokWin || tiktokWin.isDestroyed()) return;
    if (Math.abs(mainZoomFactor - 1) > 0.001) {
      tiktokWin.webContents.setZoomFactor(mainZoomFactor);
    }
    evalInMain(
      `window.__TT_SETTINGS__=${JSON.stringify(cachedSettings)};if(window.__ttnowApplySettings)window.__ttnowApplySettings(window.__TT_SETTINGS__);`
    );
    if (tiktokWin.isVisible() && !tiktokWin.isMinimized()) {
      evalInMain("if (window.__tiktoknowEnsureForegroundAudio) window.__tiktoknowEnsureForegroundAudio();");
    }
  });

  tiktokWin.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      evalInMain("if (window.__onWindowHidden) window.__onWindowHidden();");
      tiktokWin.hide();
    }
  });
  tiktokWin.on("minimize", () => {
    evalInMain("if (window.__onWindowHidden) window.__onWindowHidden();");
  });
  tiktokWin.on("restore", () => {
    evalInMain(
      "if (window.__resumeIfNeeded) window.__resumeIfNeeded(); if (window.__tiktoknowEnsureForegroundAudio) window.__tiktoknowEnsureForegroundAudio();"
    );
  });
  tiktokWin.on("focus", () => {
    if (tiktokWin && !tiktokWin.isDestroyed() && tiktokWin.isVisible() && !tiktokWin.isMinimized()) {
      evalInMain(
        "if (window.__resumeIfNeeded) window.__resumeIfNeeded(); if (window.__tiktoknowEnsureForegroundAudio) window.__tiktoknowEnsureForegroundAudio();"
      );
    }
  });
  tiktokWin.on("closed", () => {
    if (revealTimer) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
    tiktokWin = null;
  });

  tiktokWin.loadURL("https://www.tiktok.com/");
  return tiktokWin;
}

const PREFETCH_TTL_MS = 45000;
const MAX_PREFETCH_ENTRIES = 12;
const prefetchCache = new Map();

function prefetchCacheKey(url, payloadJson) {
  const cleanUrl = String(url || "").trim();
  const m = cleanUrl.match(/\/(?:video|photo|v)\/(\d{10,22})/i);
  if (m) return `vid:${m[1]}`;
  if (cleanUrl) return `url:${cleanUrl}`;
  if (payloadJson) {
    try {
      const p = JSON.parse(payloadJson);
      const id = String(p?.id || p?.aweme_id || p?.videoId || "");
      if (id) return `vid:${id}`;
    } catch {}
  }
  return null;
}

function prunePrefetchCache() {
  const now = Date.now();
  for (const [k, entry] of prefetchCache.entries()) {
    if (entry.post && now - entry.cachedAt >= PREFETCH_TTL_MS) {
      prefetchCache.delete(k);
    }
  }
  while (prefetchCache.size > MAX_PREFETCH_ENTRIES) {
    const oldestKey = prefetchCache.keys().next().value;
    if (!oldestKey) break;
    prefetchCache.delete(oldestKey);
  }
}

function getReadyPrefetch(key) {
  if (!key) return null;
  prunePrefetchCache();
  const entry = prefetchCache.get(key);
  return entry && entry.post ? entry.post : null;
}

function startPrefetchInspect(url, seedPayloadJson) {
  const key = prefetchCacheKey(url, seedPayloadJson);
  if (!key) return null;
  prunePrefetchCache();
  const existing = prefetchCache.get(key);
  if (existing) {
    return existing.promise || Promise.resolve(existing.post);
  }
  const promise = inspectTikTokPostCmdRaw({ url, seedPayloadJson })
    .then((post) => {
      prefetchCache.set(key, { post, cachedAt: Date.now() });
      prunePrefetchCache();
      return post;
    })
    .catch((err) => {
      prefetchCache.delete(key);
      throw err;
    });
  prefetchCache.set(key, { promise, cachedAt: Date.now() });
  return promise;
}

async function openDownloaderWindow(args = {}) {
  const cleanUrl = typeof args.url === "string" ? args.url.trim() : "";
  const cleanPayload = typeof args.payloadJson === "string" ? args.payloadJson.trim() : "";
  const itemIndex = Number.isInteger(args.itemIndex) ? args.itemIndex : null;
  const cleanItemHint = typeof args.itemHint === "string" ? args.itemHint.trim() : "";

  if (cleanUrl || cleanPayload || itemIndex !== null || cleanItemHint) {
    const readyPost = getReadyPrefetch(prefetchCacheKey(cleanUrl, cleanPayload || null));
    pendingDownloaderContext = {
      url: cleanUrl,
      payloadJson: cleanPayload || null,
      itemIndex,
      itemHint: cleanItemHint || null,
      prefetchedPost: readyPost || null,
    };
    if (!readyPost && (cleanUrl || cleanPayload)) {
      startPrefetchInspect(cleanUrl, cleanPayload || null)?.catch(() => {});
    }
  }

  const wayland = isWaylandSession();
  if (downloaderWin && !downloaderWin.isDestroyed()) {
    if (downloaderWin.isMinimized()) downloaderWin.restore();
    downloaderWin.show();
    downloaderWin.focus();
    downloaderWin.webContents.setZoomFactor(mainZoomFactor);
    downloaderZoomFactor = mainZoomFactor;
    downloaderWin.webContents
      .executeJavaScript(
        "if (window.__tiktoknowLoadDownloaderContext) window.__tiktoknowLoadDownloaderContext();",
        false
      )
      .catch(() => {});
    return;
  }

  const frame = await computeFrame(
    getWorkAreaForDisplay(tiktokWin),
    DOWNLOADER_WIDTH,
    DOWNLOADER_HEIGHT,
    DOWNLOADER_MIN_WIDTH,
    DOWNLOADER_MIN_HEIGHT,
    wayland ? 0 : cachedChromeOverhead.overheadW,
    wayland ? 0 : cachedChromeOverhead.overheadH
  );

  const dlW = Math.round(frame.targetWidth);
  const dlH = Math.round(frame.targetHeight);
  const dlOptions = {
    title: "TikTok-Now Downloader",
    frame: !cachedSettings.borderlessTitlebar,
    width: dlW,
    height: dlH,
    minWidth: Math.min(DOWNLOADER_MIN_WIDTH, dlW),
    minHeight: Math.min(DOWNLOADER_MIN_HEIGHT, dlH),
    backgroundColor: "#0d0e15",
    icon: loadAppIcon(false),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload-downloader.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
  if (!wayland) {
    dlOptions.x = Math.round(frame.outerX);
    dlOptions.y = Math.round(frame.outerY);
  }

  downloaderWin = new BrowserWindow(dlOptions);
  downloaderWin.setMenuBarVisibility(false);

  const applyInitialFit = scheduleChromeFit(
    downloaderWin,
    frame,
    DOWNLOADER_WIDTH,
    DOWNLOADER_HEIGHT,
    DOWNLOADER_MIN_WIDTH,
    DOWNLOADER_MIN_HEIGHT
  );

  let revealTimer = null;
  const revealDownloader = () => {
    if (revealTimer) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
    if (!downloaderWin || downloaderWin.isDestroyed()) return;
    if (!downloaderWin.isVisible()) {
      downloaderWin.show();
      downloaderWin.focus();
    }
    applyInitialFit();
  };
  downloaderWin.once("ready-to-show", revealDownloader);
  revealTimer = setTimeout(revealDownloader, 2500);
  if (typeof revealTimer.unref === "function") revealTimer.unref();

  const syncDlWindowChrome = () => {
    if (!downloaderWin || downloaderWin.isDestroyed()) return;
    const borderless = Boolean(cachedSettings.borderlessTitlebar);
    const max = downloaderWin.isMaximized();
    downloaderWin.webContents
      .executeJavaScript(
        `if (window.__ttnowSetBorderless) window.__ttnowSetBorderless(${borderless}); if (window.__ttnowSetMaximized) window.__ttnowSetMaximized(${max});`,
        false
      )
      .catch(() => {});
  };
  downloaderWin.on("maximize", syncDlWindowChrome);
  downloaderWin.on("unmaximize", syncDlWindowChrome);

  downloaderWin.webContents.on("did-finish-load", () => {
    if (downloaderWin && !downloaderWin.isDestroyed()) {
      downloaderZoomFactor = mainZoomFactor;
      downloaderWin.webContents.setZoomFactor(mainZoomFactor);
      syncDlWindowChrome();
    }
  });
  downloaderWin.webContents.setWindowOpenHandler(({ url }) => {
    backend.rpc("validate_external_url", { url })
      .then((safe) => shell.openExternal(safe))
      .catch(() => {});
    return { action: "deny" };
  });
  downloaderWin.webContents.on("will-navigate", (event, targetUrl) => {
    if (!isDownloaderOrigin(targetUrl)) event.preventDefault();
  });
  downloaderWin.on("closed", () => {
    if (revealTimer) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
    downloaderWin = null;
  });

  downloaderWin.loadFile(DOWNLOADER_HTML_PATH);
}

function probePostViaMainWindow(cleanInput, videoId, hasFfmpeg) {
  return new Promise((resolve) => {
    if (!tiktokWin || tiktokWin.isDestroyed()) {
      resolve(null);
      return;
    }
    if (pendingProbes.size >= 20) {
      const oldestKey = pendingProbes.keys().next().value;
      const oldestResolve = pendingProbes.get(oldestKey);
      pendingProbes.delete(oldestKey);
      if (oldestResolve) oldestResolve("");
    }
    const requestId = `probe-${Date.now()}-${probeSeq++}`;
    const timer = setTimeout(() => {
      pendingProbes.delete(requestId);
      resolve(null);
    }, 12000);

    pendingProbes.set(requestId, async (rawPayload) => {
      clearTimeout(timer);
      if (!rawPayload) {
        resolve(null);
        return;
      }
      try {
        const userMatch = String(cleanInput || "").match(/tiktok\.com\/@([^/?#]+)/i);
        const usernameHint = userMatch ? userMatch[1] : null;
        const fromJson = await backend.rpc("extract_post_from_json", {
          text: rawPayload,
          videoId: videoId || null,
          usernameHint,
          hasFfmpeg,
        });
        if (fromJson) {
          resolve(fromJson);
          return;
        }
        const fromHtml = await backend.rpc("extract_post_from_html", {
          html: rawPayload,
          videoId: videoId || null,
          usernameHint,
          hasFfmpeg,
        });
        resolve(fromHtml || null);
      } catch {
        resolve(null);
      }
    });

    const script = `if (window.__tiktoknowTools && window.__tiktoknowTools.probePostForDownloader) window.__tiktoknowTools.probePostForDownloader(${JSON.stringify(
      requestId
    )}, ${JSON.stringify(cleanInput)});`;
    tiktokWin.webContents.executeJavaScript(script, false).catch(() => {
      clearTimeout(timer);
      pendingProbes.delete(requestId);
      resolve(null);
    });
  });
}

async function inspectTikTokPostCmdRaw({ url, seedPayloadJson }) {
  const cleanInput = String(url || "").trim();
  const cookieHeader = await getTikTokCookieHeader();
  try {
    return await backend.rpc("inspect_post", {
      url: cleanInput,
      seedPayloadJson: seedPayloadJson || null,
      cookieHeader,
    });
  } catch (err) {
    const videoId = await backend.rpc("video_id_from_url", { url: cleanInput }).catch(() => null);
    const hasFfmpeg = Boolean(await backend.rpc("find_ffmpeg").catch(() => null));
    const probed = await probePostViaMainWindow(cleanInput, videoId, hasFfmpeg);
    if (probed) return probed;
    throw err;
  }
}

async function inspectTikTokPostCmd({ url, seedPayloadJson }) {
  const key = prefetchCacheKey(url, seedPayloadJson);
  if (key) {
    const ready = getReadyPrefetch(key);
    if (ready) return ready;
    const inflight = prefetchCache.get(key);
    if (inflight?.promise) return inflight.promise;
    return startPrefetchInspect(url, seedPayloadJson);
  }
  return inspectTikTokPostCmdRaw({ url, seedPayloadJson });
}

async function handleIpcCommand(event, command, args = {}) {
  const frameUrl = event.senderFrame?.url || "";
  const fromMain = tiktokWin && !tiktokWin.isDestroyed() && event.sender === tiktokWin.webContents;
  const fromDl =
    downloaderWin && !downloaderWin.isDestroyed() && event.sender === downloaderWin.webContents;

  const allowed =
    (fromMain && backend.isTikTokOrigin(frameUrl) && REMOTE_COMMANDS.has(command)) ||
    (fromDl && isDownloaderOrigin(frameUrl) && DOWNLOADER_COMMANDS.has(command));
  if (!allowed) {
    throw new Error(`Unauthorized IPC command "${command}" from origin "${frameUrl}".`);
  }

  switch (command) {
    case "open_downloads_folder":
      await openDownloadsFolder();
      return null;
    case "open_external_url": {
      const safe = await backend.rpc("validate_external_url", { url: String(args.url || "") });
      await shell.openExternal(safe);
      return null;
    }
    case "open_downloader_window":
      await openDownloaderWindow(args);
      return null;
    case "take_pending_downloader_context": {
      const ctx = pendingDownloaderContext;
      pendingDownloaderContext = null;
      if (ctx && !ctx.prefetchedPost) {
        const ready = getReadyPrefetch(prefetchCacheKey(ctx.url, ctx.payloadJson));
        if (ready) ctx.prefetchedPost = ready;
      }
      return ctx;
    }
    case "submit_downloader_probe": {
      const resolver = pendingProbes.get(String(args.requestId || ""));
      if (!resolver) return false;
      pendingProbes.delete(String(args.requestId));
      resolver(String(args.payloadJson || ""));
      return true;
    }
    case "inspect_tiktok_post":
      return inspectTikTokPostCmd(args);
    case "save_caption_file": {
      const downloadsDir = await prepareDownloadFolder();
      return backend.rpc("save_caption_file", {
        downloadsDir,
        post: args.post,
        customCaption: args.customCaption ?? null,
        subfolder: args.subfolder ?? null,
        fileStem: args.fileStem ?? null,
      });
    }
    case "download_post_selection": {
      const downloadsDir = await prepareDownloadFolder();
      const cookieHeader = await getTikTokCookieHeader();
      return backend.rpc(
        "download_post_selection",
        {
          downloadsDir,
          post: args.post,
          itemIndex: Number.isInteger(args.itemIndex) ? args.itemIndex : 0,
          formatId: args.formatId ?? null,
          mode: String(args.mode || "single"),
          customCaption: args.customCaption ?? null,
          cookieHeader,
          jobId: args.jobId || "default",
        },
        360000
      );
    }
    case "cancel_download":
      return backend.rpc("cancel_download", { jobId: String(args.jobId || "default") });
    case "adjust_zoom":
      return applyNativeZoom(
        fromMain ? tiktokWin : downloaderWin,
        args.action,
        fromMain ? "main" : "downloader",
        true
      );
    case "get_settings": {
      const value = backend.sanitizeSettings(
        await backend.rpc("get_settings", { configDir: app.getPath("userData") })
      );
      cachedSettings = value;
      return value;
    }
    case "update_settings": {
      const prev = cachedSettings;
      const next = backend.sanitizeSettings(
        await backend.rpc("update_settings", {
          configDir: app.getPath("userData"),
          patch: args.patch || {},
        })
      );
      cachedSettings = next;
      if (prev.muteAppAudio !== next.muteAppAudio && tiktokWin && !tiktokWin.isDestroyed()) {
        tiktokWin.webContents.setAudioMuted(next.muteAppAudio);
      }
      const requiresRestart = prev.borderlessTitlebar !== next.borderlessTitlebar;
      const uiChanged =
        JSON.stringify({ ...prev, lastUpdateCheckAt: 0 }) !==
        JSON.stringify({ ...next, lastUpdateCheckAt: 0 });
      if (uiChanged) {
        evalInMain(
          `window.__TT_SETTINGS__=${JSON.stringify(next)};if(window.__ttnowApplySettings)window.__ttnowApplySettings(window.__TT_SETTINGS__);`
        );
      }
      if (prev.borderlessTitlebar !== next.borderlessTitlebar && downloaderWin && !downloaderWin.isDestroyed()) {
        downloaderWin.webContents
          .executeJavaScript(
            `if (window.__ttnowSetBorderless) window.__ttnowSetBorderless(${Boolean(next.borderlessTitlebar)});`,
            false
          )
          .catch(() => {});
      }
      return { settings: next, requiresRestart };
    }
    case "window_control": {
      const win = fromMain ? tiktokWin : downloaderWin;
      if (!win || win.isDestroyed()) return null;
      const act = String(args.action || "").trim().toLowerCase();
      if (act === "minimize") {
        win.minimize();
      } else if (act === "toggle_maximize" || act === "maximize") {
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
      } else if (act === "close") {
        if (fromMain) {
          evalInMain("if (window.__onWindowHidden) window.__onWindowHidden();");
          win.hide();
        } else {
          win.close();
        }
      }
      return { maximized: win.isMaximized() };
    }
    case "check_for_updates":
      return backend.rpc("check_for_updates", { currentVersion: APP_VERSION }, 30000);
    case "download_update": {
      const updatesDir = path.join(getDownloadsBaseDir(), "Updates");
      await fsp.mkdir(updatesDir, { recursive: true });
      const downloaded = await backend.rpc("download_update", { updatesDir }, 320000);
      if (downloaded?.path) {
        await shell.openPath(downloaded.path).catch(() => {});
      }
      return downloaded;
    }
    case "restart_app":
      isQuitting = true;
      app.relaunch();
      app.exit(0);
      return null;
    case "get_audio_status": {
      const muted = Boolean(
        tiktokWin && !tiktokWin.isDestroyed() && tiktokWin.webContents.isAudioMuted()
      );
      const userMuted = Boolean(cachedSettings?.muteAppAudio);
      return {
        supported: true,
        muted: muted || userMuted,
        userMuted,
        hiddenMuted: false,
        volume: 1,
        peak: 0,
        activeSessions: tiktokWin && !tiktokWin.isDestroyed() ? 1 : 0,
      };
    }
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

function registerIpcHandlers() {
  backend.onEvent((eventName, payload) => {
    if (eventName === "downloader-progress" && downloaderWin && !downloaderWin.isDestroyed()) {
      downloaderWin.webContents.send("ttnow:downloader-progress", payload);
    }
  });

  ipcMain.on("ttnow:get-init-scripts", (event) => {
    const frameUrl = event.senderFrame?.url || "";
    const fromMain = tiktokWin && !tiktokWin.isDestroyed() && event.sender === tiktokWin.webContents;
    if (fromMain && backend.isTikTokOrigin(frameUrl)) {
      event.returnValue = {
        toolsScript: getToolsScript(),
        settings: cachedSettings,
        disableBackdropBlur: backend.shouldDisableGpuCompositing(process.platform, process.argv),
      };
    } else {
      event.returnValue = null;
    }
  });

  ipcMain.handle("ttnow:invoke", async (event, command, args) => {
    try {
      const value = await handleIpcCommand(event, command, args);
      return { ok: true, value };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });
}

for (const [flag, val] of backend.getLinuxStartupSwitches(
  process.platform,
  process.argv,
  process.env,
  null,
  process.execPath
)) {
  if (val !== undefined) app.commandLine.appendSwitch(flag, val);
  else app.commandLine.appendSwitch(flag);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName("TikTok-Now");
  app.on("second-instance", (_event, argv) => {
    if (!argv.includes("--minimized")) openMainWindow().catch(() => {});
  });
  app.on("before-quit", () => {
    isQuitting = true;
    backend.shutdown();
  });
  app.on("window-all-closed", () => {
    if (isQuitting) app.quit();
  });

  app.whenReady().then(async () => {
    const cfgDir = app.getPath("userData");
    cachedSettings = backend.sanitizeSettings(
      await backend.rpc("get_settings", { configDir: cfgDir }).catch(() => null)
    );
    const savedZoom = await backend.rpc("load_zoom", { configDir: cfgDir }).catch(() => 1);
    mainZoomFactor = Number.isFinite(savedZoom) ? savedZoom : 1;
    registerIpcHandlers();
    setupTray();
    const startMin = process.argv.includes("--minimized");
    await createMainWindow(startMin);
  });
}
