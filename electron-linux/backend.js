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

function buildAboutJs(version, logoB64, options = {}) {
  const safeVer = String(version || "2.3.0").replace(/[^\w.-]/g, "");
  const safeB64 = String(logoB64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  const disableBackdropBlur =
    typeof options.disableBackdropBlur === "boolean"
      ? options.disableBackdropBlur
      : isWslEnvironment();
  const overlayBgCss = disableBackdropBlur
    ? "background:rgba(8,9,15,0.92);"
    : "background:rgba(8,9,15,0.80);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);";
  return `(function(){
  var ID='__tiktoknow_about',STYLE_ID='__tiktoknow_about_style';
  var old=document.getElementById(ID);
  if(old){if(typeof old.__ttnowClose==='function')old.__ttnowClose();else old.remove();return;}
  var prevFocus=document.activeElement;
  var prevStyle=document.getElementById(STYLE_ID);if(prevStyle)prevStyle.remove();
  var styleEl=document.createElement('style');styleEl.id=STYLE_ID;
  styleEl.textContent='#'+ID+'{position:fixed;inset:0;${overlayBgCss}display:flex;align-items:center;justify-content:center;padding:20px;z-index:2147483646;font-family:"Segoe UI Variable Text","Segoe UI",-apple-system,BlinkMacSystemFont,Roboto,sans-serif;}#'+ID+' *{box-sizing:border-box;}#'+ID+'_card{width:460px;max-width:100%;background:#12141e;border:1px solid #2a2f42;border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,0.68);color:#f4f5f8;padding:20px;display:flex;flex-direction:column;gap:14px;}#'+ID+' .ttnow-ab-btn{height:32px;padding:0 14px;background:#00d4e0;color:#071014;font:600 12.5px/1 inherit;border:1px solid #00d4e0;border-radius:8px;cursor:pointer;}#'+ID+' .ttnow-ab-btn:focus-visible{outline:2px solid #00f2fe;outline-offset:2px;}';
  (document.head||document.documentElement).appendChild(styleEl);
  function close(){document.removeEventListener('keydown',esc,true);var o=document.getElementById(ID);if(o)o.remove();var s=document.getElementById(STYLE_ID);if(s)s.remove();if(prevFocus&&prevFocus.focus){try{prevFocus.focus({preventScroll:true});}catch(_){}}}
  function esc(e){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}}
  document.addEventListener('keydown',esc,true);
  var o=document.createElement('div');o.id=ID;o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');o.__ttnowClose=close;o.onclick=function(e){if(e.target===o)close();};
  var c=document.createElement('div');c.id=ID+'_card';
  var h=document.createElement('div');h.style.cssText='display:flex;align-items:center;gap:12px;';
  var img=document.createElement('img');img.style.cssText='width:42px;height:42px;border-radius:10px;';if('${safeB64}')img.src='data:image/png;base64,${safeB64}';img.alt='TikTok-Now';
  var t=document.createElement('div');t.innerHTML='<strong style="font-size:17px">TikTok-Now v${safeVer}</strong><div style="font-size:12px;color:#9ea6bd">Rust Backend + Electron (Linux)</div>';
  h.appendChild(img);h.appendChild(t);c.appendChild(h);
  var p=document.createElement('p');p.style.cssText='margin:0;font-size:12.5px;color:#c9cfde;line-height:1.5;';p.textContent='Powered by the shared TikTok-Now Rust engine for media inspection, downloads, settings, zoom, and verified updates.';c.appendChild(p);
  var f=document.createElement('div');f.style.cssText='display:flex;justify-content:flex-end;gap:8px;';
  var b=document.createElement('button');b.type='button';b.className='ttnow-ab-btn';b.textContent='Close';b.onclick=close;f.appendChild(b);c.appendChild(f);
  o.appendChild(c);document.body.appendChild(o);b.focus({preventScroll:true});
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
