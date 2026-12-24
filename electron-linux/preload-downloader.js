"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const ALLOWED_COMMANDS = new Set([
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

async function invoke(command, args = {}) {
  if (typeof command !== "string" || !ALLOWED_COMMANDS.has(command)) {
    throw new Error(`Command "${String(command)}" is not allowed from Downloader origin.`);
  }
  const result = await ipcRenderer.invoke("ttnow:invoke", command, args || {});
  if (!result || !result.ok) {
    throw new Error(result?.error || "TikTok-Now Downloader IPC command failed.");
  }
  return result.value;
}

async function listen(eventName, callback) {
  if (eventName !== "downloader-progress" || typeof callback !== "function") {
    throw new Error(`Unsupported event "${String(eventName)}".`);
  }
  const handler = (_event, payload) => {
    callback({ event: eventName, payload });
  };
  ipcRenderer.on("ttnow:downloader-progress", handler);
  return () => {
    ipcRenderer.removeListener("ttnow:downloader-progress", handler);
  };
}

contextBridge.exposeInMainWorld("__ttnowIsElectron", true);
contextBridge.exposeInMainWorld("__ttnowBridge", { invoke, listen });
