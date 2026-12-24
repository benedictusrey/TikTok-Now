"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");

const DEFAULT_SETTINGS = {
  borderlessTitlebar: true,
  showDownloadButton: true,
  muteVideosByDefault: false,
  muteAppAudio: false,
  appearance: "match",
  autoCheckUpdates: true,
  lastUpdateCheckAt: 0,
};

function sanitizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const appRaw = typeof src.appearance === "string" ? src.appearance.trim().toLowerCase() : "";
  const appearance = appRaw === "graphite" || appRaw === "amoled" ? appRaw : "match";
  const ts = Number(src.lastUpdateCheckAt);
  return {
    borderlessTitlebar:
      typeof src.borderlessTitlebar === "boolean"
        ? src.borderlessTitlebar
        : DEFAULT_SETTINGS.borderlessTitlebar,
    showDownloadButton:
      typeof src.showDownloadButton === "boolean"
        ? src.showDownloadButton
        : DEFAULT_SETTINGS.showDownloadButton,
    muteVideosByDefault:
      typeof src.muteVideosByDefault === "boolean"
        ? src.muteVideosByDefault
        : DEFAULT_SETTINGS.muteVideosByDefault,
    muteAppAudio:
      typeof src.muteAppAudio === "boolean" ? src.muteAppAudio : DEFAULT_SETTINGS.muteAppAudio,
    appearance,
    autoCheckUpdates:
      typeof src.autoCheckUpdates === "boolean"
        ? src.autoCheckUpdates
        : DEFAULT_SETTINGS.autoCheckUpdates,
    lastUpdateCheckAt: Number.isFinite(ts) && ts >= 0 ? Math.floor(ts) : 0,
  };
}

function isSafeHttpUrl(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) return false;
  if (/[\r\n\0]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isTikTokHost(host) {
  const h = String(host || "").toLowerCase();
  return h === "tiktok.com" || h.endsWith(".tiktok.com");
}

function isOAuthHost(host) {
  const h = String(host || "").toLowerCase();
  return (
    isTikTokHost(h) ||
    h === "accounts.google.com" ||
    h === "appleid.apple.com" ||
    h === "facebook.com" ||
    h.endsWith(".facebook.com") ||
    h === "access.line.me" ||
    h === "kauth.kakao.com" ||
    h === "api.twitter.com" ||
    h === "twitter.com" ||
    h === "x.com"
  );
}

function isAllowedTikTokNavUrl(raw) {
  if (!isSafeHttpUrl(raw)) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" && isOAuthHost(parsed.hostname);
  } catch {
    return false;
  }
}

function isTikTokOrigin(raw) {
  if (typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && isTikTokHost(parsed.hostname);
  } catch {
    return false;
  }
}

function sanitizeHeaderValue(raw) {
  return String(raw ?? "").replace(/[\r\n\0]/g, "");
}

function cookieHeaderFromPairs(pairs) {
  const seen = new Set();
  const cookies = [];
  for (const [rawKey, rawVal] of pairs || []) {
    const key = sanitizeHeaderValue(rawKey).trim();
    const val = sanitizeHeaderValue(rawVal).trim();
    if (!key || !val || seen.has(key.toLowerCase())) continue;
    seen.add(key.toLowerCase());
    cookies.push(`${key}=${val}`);
  }
  return cookies.length ? cookies.join("; ") : null;
}

function resolveAssetDirs(baseDir = __dirname, resourcesPath = process.resourcesPath) {
  const hasPackagedDir = (subdir) =>
    typeof resourcesPath === "string" &&
    resourcesPath.length > 0 &&
    fs.existsSync(path.join(resourcesPath, subdir));
  return {
    frontendDir: hasPackagedDir("frontend")
      ? path.join(resourcesPath, "frontend")
      : path.resolve(baseDir, "..", "frontend"),
    iconsDir: hasPackagedDir("icons")
      ? path.join(resourcesPath, "icons")
      : path.resolve(baseDir, "..", "src-tauri", "icons"),
  };
}

function resolveBackendBinaryPath(baseDir = __dirname, resourcesPath = process.resourcesPath) {
  const binName = process.platform === "win32" ? "tiktok-now-backend.exe" : "tiktok-now-backend";
  const candidates = [];
  if (process.env.TTNOW_BACKEND_BIN) candidates.push(process.env.TTNOW_BACKEND_BIN);
  if (typeof resourcesPath === "string" && resourcesPath.length > 0) {
    candidates.push(path.join(resourcesPath, "bin", binName));
  }
  candidates.push(path.join(baseDir, "bin", binName));
  if (process.env.CARGO_TARGET_DIR) {
    candidates.push(path.join(process.env.CARGO_TARGET_DIR, "release", "examples", binName));
    candidates.push(path.join(process.env.CARGO_TARGET_DIR, "debug", "examples", binName));
  }
  candidates.push(
    path.resolve(baseDir, "..", "src-tauri", "target", "release", "examples", binName)
  );
  candidates.push(
    path.resolve(baseDir, "..", "src-tauri", "target", "debug", "examples", binName)
  );
  return candidates.find((p) => p && fs.existsSync(p)) || candidates[0];
}

class RustBackendClient {
  constructor(binaryPath = null, options = {}) {
    this.binaryPath = binaryPath;
    this.timeoutMs = options.timeoutMs || 60000;
    this.onEvent = typeof options.onEvent === "function" ? options.onEvent : null;
    this.child = null;
    this.rl = null;
    this.seq = 1;
    this.pending = new Map();
    this.shuttingDown = false;
  }

  _ensureProcess() {
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return this.child;
    }
    const bin = this.binaryPath || resolveBackendBinaryPath();
    if (!bin || !fs.existsSync(bin)) {
      throw new Error(
        `Rust backend binary not found at "${bin}". Run "npm run build:backend".`
      );
    }
    this.shuttingDown = false;
    const child = spawn(bin, [], { stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    this.rl = readline.createInterface({ input: child.stdout });
    this.rl.on("line", (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (msg && typeof msg.event === "string" && msg.id === undefined) {
        if (this.onEvent) this.onEvent(msg.event, msg.payload);
        return;
      }
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      this.pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg.value);
      else entry.reject(new Error(msg.error || "Rust backend RPC error."));
    });
    const failAll = (err) => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(err);
      }
      this.pending.clear();
      if (this.rl) {
        try {
          this.rl.close();
        } catch {}
        this.rl = null;
      }
      if (this.child === child) this.child = null;
    };
    child.on("error", failAll);
    child.on("exit", (code, signal) => {
      failAll(new Error(`Rust backend exited unexpectedly (code=${code}, signal=${signal}).`));
    });
    child.stdin.on("error", () => {});
    return child;
  }

  call(op, params = {}, timeoutMs = this.timeoutMs) {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = this._ensureProcess();
      } catch (err) {
        reject(err);
        return;
      }
      const id = this.seq++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Rust backend RPC timeout for "${op}" after ${timeoutMs}ms.`));
      }, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
      this.pending.set(id, { resolve, reject, timer });
      try {
        child.stdin.write(`${JSON.stringify({ id, op, params })}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  shutdown() {
    this.shuttingDown = true;
    const child = this.child;
    this.child = null;
    if (this.rl) {
      try {
        this.rl.close();
      } catch {}
      this.rl = null;
    }
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error("Rust backend shutting down."));
    }
    this.pending.clear();
    if (child && !child.killed) {
      try {
        child.stdin.end();
      } catch {}
      try {
        child.kill();
      } catch {}
    }
  }
}

const eventListeners = new Set();
const defaultClient = new RustBackendClient(null, {
  onEvent(eventName, payload) {
    for (const fn of eventListeners) {
      try {
        fn(eventName, payload);
      } catch {}
    }
  },
});

function rpc(op, params = {}, timeoutMs) {
  return defaultClient.call(op, params, timeoutMs);
}

function onEvent(fn) {
  eventListeners.add(fn);
  return () => eventListeners.delete(fn);
}

function shutdown() {
  defaultClient.shutdown();
}

function getAutostartDesktopPath(env = process.env) {
  const configHome = env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(configHome, "autostart", "TikTok-Now.desktop");
}

function isAutostartEnabled(env = process.env) {
  return fs.existsSync(getAutostartDesktopPath(env));
}

function buildAutostartExecCommand(
  isPackaged = false,
  execPath = process.execPath,
  appDir = __dirname,
  env = process.env
) {
  if (isPackaged) {
    const appImagePath = typeof env?.APPIMAGE === "string" ? env.APPIMAGE.trim() : "";
    return `"${appImagePath || execPath}" --minimized`;
  }
  return `"${execPath}" "${appDir}" --minimized`;
}

function setAutostartEnabled(enabled, execCommand, env = process.env) {
  const desktopPath = getAutostartDesktopPath(env);
  if (enabled) {
    fs.mkdirSync(path.dirname(desktopPath), { recursive: true });
    const entry = [
      "[Desktop Entry]",
      "Type=Application",
      "Version=1.0",
      "Name=TikTok-Now",
      "Comment=TikTok-Now Desktop Client",
      `Exec=${execCommand}`,
      "Terminal=false",
      "X-GNOME-Autostart-enabled=true",
      "",
    ].join("\n");
    fs.writeFileSync(desktopPath, entry, "utf8");
    return true;
  }
  if (fs.existsSync(desktopPath)) fs.unlinkSync(desktopPath);
  return false;
}

function resolveDownloadsBaseDir(electronDownloadsPath, homeDir = os.homedir()) {
  const home = path.resolve(homeDir || os.homedir());
  const raw = typeof electronDownloadsPath === "string" ? electronDownloadsPath.trim() : "";
  const base = !raw || path.resolve(raw) === home ? path.join(home, "Downloads") : raw;
  return path.join(base, "TikTok-Now");
}

function isWslEnvironment(env = process.env, osRelease = null) {
  if (env && (env.WSL_DISTRO_NAME || env.WSL_INTEROP || env.WSL2_GUI_APPS_ENABLED)) return true;
  if (typeof osRelease === "string") return /microsoft|wsl/i.test(osRelease);
  try {
    return /microsoft|wsl/i.test(fs.readFileSync("/proc/sys/kernel/osrelease", "utf8"));
  } catch {
    return false;
  }
}

function hasCliSwitch(argv, name) {
  if (!Array.isArray(argv)) return false;
  const prefix = `--${name}=`;
  return argv.some((a) => a === `--${name}` || (typeof a === "string" && a.startsWith(prefix)));
}

function getCliSwitchValue(argv, name) {
  if (!Array.isArray(argv)) return null;
  const prefix = `--${name}=`;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (typeof arg !== "string") continue;
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
    if (arg === `--${name}` && typeof argv[i + 1] === "string") return argv[i + 1];
  }
  return null;
}

function hasSuidChromeSandbox(execPath) {
  if (!execPath || typeof execPath !== "string") return false;
  try {
    const st = fs.statSync(path.join(path.dirname(execPath), "chrome-sandbox"));
    return st.uid === 0 && (st.mode & 0o4000) !== 0;
  } catch {
    return false;
  }
}

function shouldDisableGpuCompositing(
  platform = process.platform,
  argv = process.argv,
  env = process.env,
  osRelease = null
) {
  if (platform !== "linux" || !isWslEnvironment(env, osRelease)) return false;
  return !(Array.isArray(argv) && argv.includes("--disable-gpu-compositing"));
}

function shouldDisableChromiumSandbox(
  platform = process.platform,
  argv = process.argv,
  env = process.env,
  osRelease = null,
  execPath = process.execPath
) {
  if (platform !== "linux" || hasCliSwitch(argv, "no-sandbox")) return false;
  if (isWslEnvironment(env, osRelease) || Boolean(env?.APPIMAGE)) return true;
  return !hasSuidChromeSandbox(execPath);
}

function isWaylandOzoneSession(
  platform = process.platform,
  argv = process.argv,
  env = process.env,
  osRelease = null
) {
  if (platform !== "linux") return false;
  const explicit = getCliSwitchValue(argv, "ozone-platform");
  if (explicit) return explicit.toLowerCase() === "wayland";
  if (isWslEnvironment(env, osRelease)) return false;
  return (
    Boolean(env?.WAYLAND_DISPLAY) || String(env?.XDG_SESSION_TYPE || "").toLowerCase() === "wayland"
  );
}

function getLinuxStartupSwitches(
  platform = process.platform,
  argv = process.argv,
  env = process.env,
  osRelease = null,
  execPath = process.execPath
) {
  if (platform !== "linux") return [];
  const switches = [];
  if (shouldDisableChromiumSandbox(platform, argv, env, osRelease, execPath)) {
    switches.push(["no-sandbox"]);
  }
  if (isWslEnvironment(env, osRelease)) {
    if (shouldDisableGpuCompositing(platform, argv, env, osRelease)) {
      switches.push(["disable-gpu-compositing"]);
    }
    return switches;
  }
  if (!hasCliSwitch(argv, "ozone-platform") && !hasCliSwitch(argv, "ozone-platform-hint")) {
    switches.push(["ozone-platform-hint", "auto"]);
  }
  if (
    !hasCliSwitch(argv, "disable-gpu") &&
    !hasCliSwitch(argv, "disable-gpu-compositing") &&
    !hasCliSwitch(argv, "enable-features")
  ) {
    switches.push(["enable-features", "VaapiVideoDecodeLinuxGL,VaapiVideoDecoder"]);
  }
  return switches;
}

function estimateChromeOverhead(outerBounds, contentBounds, requestedPos) {
  let overheadW = Math.max(0, (outerBounds?.width || 0) - (contentBounds?.width || 0));
  let overheadH = Math.max(0, (outerBounds?.height || 0) - (contentBounds?.height || 0));
  if (overheadW === 0 && overheadH === 0 && requestedPos && contentBounds) {
    const dx = (contentBounds.x ?? 0) - (requestedPos.x ?? 0);
    const dy = (contentBounds.y ?? 0) - (requestedPos.y ?? 0);
    if (dx >= 0 && dx <= 40 && dy >= 0 && dy <= 80 && (dx > 0 || dy > 0)) {
      overheadW = dx * 2;
      overheadH = dy + dx;
    }
  }
  return { overheadW, overheadH };
}

function buildAboutJs(version, logoB64) {
  const safeVer = String(version || "2.3.1").replace(/[^\w.-]/g, "");
  const safeB64 = String(logoB64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  const iconHtml = safeB64
    ? `<img width="36" height="36" style="border-radius:8px;display:block" src="data:image/png;base64,${safeB64}" alt="TikTok-Now">`
    : `<svg width="36" height="36" viewBox="0 0 512 512" aria-hidden="true"><rect x="25" y="25" width="462" height="462" rx="88" fill="#0f1119" stroke="#00d4e0" stroke-width="22"/><path d="M270 115 h50 v230 h-50 z M320 105 h85 v90 h-85 z M145 270 a65 65 0 1 0 130 0 a65 65 0 1 0 -130 0 Z M105 245 h18 v100 h-18 z M137 185 h18 v160 h-18 z M355 225 h18 v120 h-18 z M387 275 h18 v70 h-18 z" fill="#f5f7fb"/></svg>`;
  return `(function(){
  var ID='__tiktoknow_about',STYLE_ID='__tiktoknow_about_style';
  var old=document.getElementById(ID);
  if(old){if(typeof old.__ttnowClose==='function')old.__ttnowClose();else old.remove();return;}
  var prevFocus=document.activeElement;
  var reduceMotion=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var prevStyle=document.getElementById(STYLE_ID);if(prevStyle)prevStyle.remove();
  var st=document.createElement('style');st.id=STYLE_ID;
  st.textContent=
    '#__tiktoknow_about{--ab-canvas:#08090e;--ab-surface:#0f1119;--ab-well:#151824;--ab-line:rgba(245,247,251,0.08);--ab-line-strong:rgba(245,247,251,0.16);--ab-ink:#f5f7fb;--ab-muted:#a6afc7;--ab-dim:#8d96b2;--ab-accent:#00d4e0;--ab-accent-soft:rgba(0,212,224,0.12);--ab-accent-ink:#061114;--ab-ok:#34d399;--ab-ease:cubic-bezier(0.23,1,0.32,1);position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;z-index:2147483646;background:rgba(6,7,12,0.86);font-family:"Segoe UI Variable Text","Segoe UI","SF Pro Text",-apple-system,BlinkMacSystemFont,Roboto,sans-serif;opacity:1;transition:opacity 160ms var(--ab-ease);}'+
    '#__tiktoknow_about *{box-sizing:border-box;}'+
    '#__tiktoknow_about .tt-about-card{width:min(480px,100%);max-height:90dvh;overflow-y:auto;background:var(--ab-surface);color:var(--ab-ink);border:1px solid var(--ab-line-strong);border-radius:14px;padding:24px;position:relative;outline:none;transform:scale(1) translateY(0);transition:transform 200ms var(--ab-ease);}'+
    '#__tiktoknow_about .tt-about-close{position:absolute;top:16px;right:16px;width:32px;height:32px;border-radius:8px;border:1px solid var(--ab-line) !important;background:transparent;color:var(--ab-muted);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0;outline:none;transition:background-color 120ms var(--ab-ease),color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}'+
    '#__tiktoknow_about .tt-about-head{display:flex;align-items:center;gap:16px;margin-bottom:16px;padding-right:36px;}'+
    '#__tiktoknow_about .tt-about-mark{width:52px;height:52px;border-radius:12px;border:1px solid var(--ab-line-strong);background:var(--ab-canvas);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;}'+
    '#__tiktoknow_about .tt-about-title{margin:0;font-size:20px;font-weight:700;line-height:1.2;letter-spacing:-0.02em;color:var(--ab-ink);}'+
    '#__tiktoknow_about .tt-about-chips{margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;}'+
    '#__tiktoknow_about .tt-about-runtime{display:inline-flex;align-items:center;padding:4px 8px;border-radius:6px;background:var(--ab-accent-soft);color:var(--ab-accent);font-size:12px;font-weight:600;line-height:1;}'+
    '#__tiktoknow_about .tt-about-ver{display:inline-flex;align-items:center;padding:4px 8px;border-radius:6px;border:1px solid var(--ab-line-strong);background:var(--ab-well);color:var(--ab-ink);font-size:12px;font-weight:500;line-height:1;font-variant-numeric:tabular-nums;cursor:pointer;transition:border-color 120ms var(--ab-ease),color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}'+
    '#__tiktoknow_about .tt-about-ver.is-copied{border-color:var(--ab-ok);color:var(--ab-ok);}'+
    '#__tiktoknow_about .tt-about-desc{margin:0 0 16px;font-size:13px;line-height:1.5;color:var(--ab-muted);}'+
    '#__tiktoknow_about .tt-about-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px;border-top:1px solid var(--ab-line);margin-bottom:20px;}'+
    '#__tiktoknow_about .tt-about-feat{display:flex;align-items:center;gap:8px;padding:12px 0;border-bottom:1px solid var(--ab-line);font-size:12.5px;line-height:1.3;color:var(--ab-ink);}'+
    '#__tiktoknow_about .tt-about-feat svg{width:14px;height:14px;color:var(--ab-accent);flex-shrink:0;}'+
    '#__tiktoknow_about .tt-about-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--ab-dim);}'+
    '#__tiktoknow_about .tt-about-actions{display:flex;align-items:center;gap:8px;}'+
    '#__tiktoknow_about .tt-about-link{color:var(--ab-accent);text-decoration:none;font-weight:600;}'+
    '#__tiktoknow_about .tt-about-ghost{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--ab-line-strong);background:transparent;color:var(--ab-muted);font-size:12px;font-weight:600;cursor:pointer;transition:background-color 120ms var(--ab-ease),color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}'+
    '#__tiktoknow_about .tt-about-btn{height:32px;padding:0 16px;border-radius:8px;border:1px solid var(--ab-accent);background:var(--ab-accent);color:var(--ab-accent-ink);font-size:12px;font-weight:600;cursor:pointer;transition:background-color 120ms var(--ab-ease),transform 100ms var(--ab-ease);}'+
    '#__tiktoknow_about .tt-about-close:active,#__tiktoknow_about .tt-about-ver:active,#__tiktoknow_about .tt-about-ghost:active,#__tiktoknow_about .tt-about-btn:active{transform:scale(0.97);}'+
    '#__tiktoknow_about .tt-about-close:focus-visible,#__tiktoknow_about .tt-about-ver:focus-visible,#__tiktoknow_about .tt-about-ghost:focus-visible,#__tiktoknow_about .tt-about-btn:focus-visible,#__tiktoknow_about .tt-about-link:focus-visible{outline:2px solid #00f2fe !important;outline-offset:2px !important;}'+
    '@media (hover:hover) and (pointer:fine){#__tiktoknow_about .tt-about-close:hover,#__tiktoknow_about .tt-about-ghost:hover{background:var(--ab-well);color:var(--ab-ink);}#__tiktoknow_about .tt-about-btn:hover{background:#00e2ee;}#__tiktoknow_about .tt-about-ver:hover:not(.is-copied){border-color:rgba(245,247,251,0.3);}}'+
    '@media (max-width:480px){#__tiktoknow_about .tt-about-grid{grid-template-columns:minmax(0,1fr);}}'+
    '@media (prefers-reduced-motion:reduce){#__tiktoknow_about,#__tiktoknow_about .tt-about-card,#__tiktoknow_about .tt-about-close,#__tiktoknow_about .tt-about-ver,#__tiktoknow_about .tt-about-ghost,#__tiktoknow_about .tt-about-btn{transition:none !important;}}';
  (document.head||document.documentElement).appendChild(st);
  var overlay=document.createElement('div');overlay.id=ID;overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','About TikTok-Now');
  var card=document.createElement('div');card.className='tt-about-card';card.setAttribute('tabindex','-1');
  function close(){document.removeEventListener('keydown',onKey,true);overlay.remove();var s=document.getElementById(STYLE_ID);if(s)s.remove();if(prevFocus&&typeof prevFocus.focus==='function'){try{prevFocus.focus({preventScroll:true});}catch(e){}}}
  overlay.__ttnowClose=close;
  function onKey(e){
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(e.key==='Tab'){
      var list=Array.from(card.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')).filter(function(el){return !el.disabled;});
      if(!list.length)return;
      var first=list[0],last=list[list.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
  }
  overlay.addEventListener('click',function(e){if(e.target===overlay)close();});
  document.addEventListener('keydown',onKey,true);
  var closeX=document.createElement('button');closeX.type='button';closeX.className='tt-about-close';closeX.setAttribute('aria-label','Close About dialog');
  closeX.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  closeX.addEventListener('click',close);card.appendChild(closeX);
  var head=document.createElement('div');head.className='tt-about-head';
  var mark=document.createElement('span');mark.className='tt-about-mark';mark.innerHTML='${iconHtml}';head.appendChild(mark);
  var meta=document.createElement('div');
  var h2=document.createElement('h2');h2.className='tt-about-title';h2.textContent='TikTok-Now';
  var chips=document.createElement('div');chips.className='tt-about-chips';
  var rt=document.createElement('span');rt.className='tt-about-runtime';rt.textContent='Electron + Rust';
  var ver=document.createElement('button');ver.type='button';ver.className='tt-about-ver';ver.textContent='v${safeVer}';ver.title='Copy version';
  var copyTimer=null;
  ver.addEventListener('click',function(){
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText('TikTok-Now v${safeVer}').catch(function(){});
    ver.textContent='Copied';ver.classList.add('is-copied');
    if(window.showToast)window.showToast('Copied version v${safeVer}');
    if(copyTimer)clearTimeout(copyTimer);
    copyTimer=setTimeout(function(){copyTimer=null;ver.textContent='v${safeVer}';ver.classList.remove('is-copied');},1200);
  });
  chips.appendChild(rt);chips.appendChild(ver);meta.appendChild(h2);meta.appendChild(chips);head.appendChild(meta);card.appendChild(head);
  var desc=document.createElement('p');desc.className='tt-about-desc';desc.textContent='Fast desktop client for TikTok built on a shared Rust engine.';card.appendChild(desc);
  var grid=document.createElement('div');grid.className='tt-about-grid';
  [
    ['Borderless default window','<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>'],
    ['Smart active audio','<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>'],
    ['Stage Media Downloader','<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>'],
    ['Native zoom & shortcuts','<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>'],
    ['SHA-256 verified updates','<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>'],
    ['Zero telemetry','<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><path d="m2 2 20 20"/>']
  ].forEach(function(pair){
    var cell=document.createElement('div');cell.className='tt-about-feat';
    cell.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+pair[1]+'</svg>';
    var lbl=document.createElement('span');lbl.textContent=pair[0];cell.appendChild(lbl);grid.appendChild(cell);
  });
  card.appendChild(grid);
  var foot=document.createElement('div');foot.className='tt-about-foot';
  var credit=document.createElement('span');
  var link=document.createElement('a');link.className='tt-about-link';link.href='https://github.com/benedictusrey/TikTok-Now';link.textContent='@benedictusrey';
  link.addEventListener('click',function(e){e.preventDefault();e.stopImmediatePropagation();if(typeof window.__tiktoknow_open==='function')window.__tiktoknow_open(link.href);});
  credit.appendChild(document.createTextNode('Created by '));credit.appendChild(link);
  var actions=document.createElement('div');actions.className='tt-about-actions';
  var upd=document.createElement('button');upd.type='button';upd.className='tt-about-ghost';upd.textContent='Check for Updates';
  upd.addEventListener('click',function(){close();if(typeof window.__ttnowOpenSettings==='function')window.__ttnowOpenSettings({checkUpdates:true});});
  var done=document.createElement('button');done.type='button';done.className='tt-about-btn';done.textContent='Close';done.addEventListener('click',close);
  actions.appendChild(upd);actions.appendChild(done);foot.appendChild(credit);foot.appendChild(actions);card.appendChild(foot);
  overlay.appendChild(card);
  if(!reduceMotion){overlay.style.opacity='0';card.style.transform='scale(0.96) translateY(6px)';document.body.appendChild(overlay);requestAnimationFrame(function(){overlay.style.opacity='1';card.style.transform='scale(1) translateY(0)';});}
  else{document.body.appendChild(overlay);}
  card.focus({preventScroll:true});
})();`;
}

module.exports = {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  isSafeHttpUrl,
  isTikTokHost,
  isOAuthHost,
  isAllowedTikTokNavUrl,
  isTikTokOrigin,
  sanitizeHeaderValue,
  cookieHeaderFromPairs,
  resolveAssetDirs,
  resolveBackendBinaryPath,
  RustBackendClient,
  rpc,
  onEvent,
  shutdown,
  getAutostartDesktopPath,
  isAutostartEnabled,
  buildAutostartExecCommand,
  setAutostartEnabled,
  resolveDownloadsBaseDir,
  isWslEnvironment,
  shouldDisableGpuCompositing,
  shouldDisableChromiumSandbox,
  isWaylandOzoneSession,
  getLinuxStartupSwitches,
  estimateChromeOverhead,
  buildAboutJs,
};
