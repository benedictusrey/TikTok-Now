"use strict";

const { contextBridge, ipcRenderer, webFrame } = require("electron");

const ALLOWED_COMMANDS = new Set([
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

async function invoke(command, args = {}) {
  if (typeof command !== "string" || !ALLOWED_COMMANDS.has(command)) {
    throw new Error(`Command "${String(command)}" is not allowed from remote TikTok origin.`);
  }
  const result = await ipcRenderer.invoke("ttnow:invoke", command, args || {});
  if (!result || !result.ok) {
    throw new Error(result?.error || "TikTok-Now IPC command failed.");
  }
  return result.value;
}

contextBridge.exposeInMainWorld("__ttnowBridge", { invoke });
contextBridge.exposeInMainWorld("__ttnowIsElectron", true);

try {
  const isTop = window.top === window;
  const proto = window.location?.protocol || "";
  const host = (window.location?.hostname || "").toLowerCase();
  const isTikTok = proto === "https:" && (host === "tiktok.com" || host.endsWith(".tiktok.com"));
  if (isTop && isTikTok) {
    const scripts = ipcRenderer.sendSync("ttnow:get-init-scripts");
    const preamble = [];
    if (scripts?.settings) {
      preamble.push(`window.__TT_SETTINGS__=${JSON.stringify(scripts.settings)};`);
    }
    if (scripts?.disableBackdropBlur) {
      preamble.push("window.__ttnowDisableBackdropBlur=true;");
    }
    const payload = preamble.join("\n") + (preamble.length ? "\n" : "") + (scripts?.toolsScript || "");
    if (payload) {
      webFrame.executeJavaScript(payload, true).catch(() => {});
    }
  }
} catch {
  // Ignore non-DOM or restricted frame contexts.
}
