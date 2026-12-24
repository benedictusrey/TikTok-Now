"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const backend = require("./backend");

test("URL safety and TikTok/OAuth navigation host scoping", () => {
  assert.equal(backend.isSafeHttpUrl("https://www.tiktok.com/@user/video/7400000000000000001"), true);
  assert.equal(backend.isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(backend.isSafeHttpUrl("https://www.tiktok.com/\r\nEvil"), false);
  assert.equal(backend.isAllowedTikTokNavUrl("https://www.tiktok.com/foryou"), true);
  assert.equal(backend.isAllowedTikTokNavUrl("https://accounts.google.com/o/oauth2/auth"), true);
  assert.equal(backend.isAllowedTikTokNavUrl("https://evil.example/"), false);
  assert.equal(backend.isTikTokOrigin("https://www.tiktok.com/foryou"), true);
  assert.equal(backend.isTikTokOrigin("https://accounts.google.com/"), false);
});

test("cookie header sanitization and deduplication", () => {
  const header = backend.cookieHeaderFromPairs([
    ["sessionid", "abc123\r\n"],
    ["ttwid", "xyz"],
    ["sessionid", "dup"],
  ]);
  assert.equal(header, "sessionid=abc123; ttwid=xyz");
});

test("default settings keep borderlessTitlebar true and sanitize invalid types", () => {
  assert.equal(backend.DEFAULT_SETTINGS.borderlessTitlebar, true);
  const clean = backend.sanitizeSettings({
    borderlessTitlebar: "false",
    showDownloadButton: false,
    muteAppAudio: "true",
    appearance: "AMOLED",
    lastUpdateCheckAt: -10,
  });
  assert.equal(clean.borderlessTitlebar, true);
  assert.equal(clean.showDownloadButton, false);
  assert.equal(clean.muteAppAudio, false);
  assert.equal(clean.appearance, "amoled");
  assert.equal(clean.lastUpdateCheckAt, 0);
});

test("autostart desktop entry and Linux startup switches", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ttnow-autostart-"));
  try {
    const env = { XDG_CONFIG_HOME: tmpDir };
    assert.equal(backend.isAutostartEnabled(env), false);
    const exec = backend.buildAutostartExecCommand(true, "/usr/bin/tiktok-now", "/app", {
      APPIMAGE: "/home/user/Applications/TikTok-Now_2.3.0_amd64.AppImage",
    });
    backend.setAutostartEnabled(true, exec, env);
    assert.equal(backend.isAutostartEnabled(env), true);
    assert.ok(fs.readFileSync(backend.getAutostartDesktopPath(env), "utf8").includes("TikTok-Now_2.3.0_amd64.AppImage"));
    backend.setAutostartEnabled(false, exec, env);
    assert.equal(backend.isAutostartEnabled(env), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const wslSwitches = backend.getLinuxStartupSwitches("linux", [], { WSL_DISTRO_NAME: "archlinux" }, "microsoft", "/usr/bin/electron");
  assert.ok(wslSwitches.some(([k]) => k === "disable-gpu-compositing"));
  assert.equal(backend.isWaylandOzoneSession("linux", [], { WAYLAND_DISPLAY: "wayland-0" }, "6.10.0-arch"), true);
});

test("electron-linux wiring enforces __ttnowBridge, cancel_download, and zero-arg download_update", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
  assert.equal(pkg.desktopName, "tiktok-now.desktop");
  assert.equal(pkg.build?.linux?.syncDesktopName, true);

  const mainSrc = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");
  const preloadTt = fs.readFileSync(path.join(__dirname, "preload-tiktok.js"), "utf8");
  const preloadDl = fs.readFileSync(path.join(__dirname, "preload-downloader.js"), "utf8");
  assert.ok(mainSrc.includes("frame: !cachedSettings.borderlessTitlebar"));
  assert.ok((mainSrc.match(/frame: !cachedSettings\.borderlessTitlebar/g) || []).length >= 2, "both main and downloader windows must honor borderlessTitlebar");
  assert.ok(mainSrc.includes('"window_control"'));
  assert.ok(mainSrc.includes('"get_settings"'));
  assert.ok(mainSrc.includes('case "cancel_download":'));
  assert.ok(mainSrc.includes('backend.rpc("download_update", { updatesDir }'));
  assert.ok(mainSrc.includes("ttnow:downloader-progress"));
  assert.ok(mainSrc.includes("startPrefetchInspect"));
  assert.ok(mainSrc.includes("prefetchedPost"));
  assert.ok(preloadTt.includes("__ttnowBridge"));
  assert.ok(preloadTt.includes("__ttnowIsElectron"));
  assert.ok(preloadTt.includes("__TT_SETTINGS__"));
  assert.ok(preloadDl.includes("__ttnowBridge"));
  assert.ok(preloadDl.includes("__ttnowIsElectron"));
  assert.ok(preloadDl.includes('"window_control"'));
  assert.ok(preloadDl.includes('"get_settings"'));
  assert.ok(preloadDl.includes('"cancel_download"'));
  assert.ok(!preloadTt.includes('"cancel_download"'));
});

test("buildAboutJs provides full Obsidian Studio parity with Tauri About dialog", () => {
  const js = backend.buildAboutJs("2.3.1", "", { disableBackdropBlur: true });
  for (const needle of [
    "setAttribute('role','dialog')",
    "setAttribute('aria-modal','true')",
    "z-index:2147483646",
    "Electron + Rust",
    "Copy version",
    "Borderless default window",
    "Smart active audio",
    "Stage Media Downloader",
    "Native zoom & shortcuts",
    "SHA-256 verified updates",
    "Zero telemetry",
    "Check for Updates",
    "__ttnowOpenSettings({checkUpdates:true})",
    "window.__tiktoknow_open",
    "e.key==='Tab'",
    "e.key==='Escape'",
    "prefers-reduced-motion",
  ]) {
    assert.ok(js.includes(needle), `About modal missing expected parity hook: ${needle}`);
  }
});

test("RustBackendClient runs live RPC calls and recovers after unexpected exit", async () => {
  const client = new backend.RustBackendClient();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ttnow-rpc-test-"));
  try {
    const ping = await client.call("ping");
    assert.ok(ping.version);

    const frame = await client.call("compute_frame", {
      workX: 0,
      workY: 24,
      workWidth: 1920,
      workHeight: 1056,
      defaultWidth: 1326,
      defaultHeight: 1032,
      minWidth: 800,
      minHeight: 600,
      scale: 1,
    });
    assert.equal(frame.targetWidth, 1326);
    assert.equal(frame.targetHeight, 1032);

    const zoomed = await client.call("step_zoom", { current: 1.0, action: "in" });
    assert.equal(zoomed, 1.1);

    const settings = await client.call("get_settings", { configDir: tmpDir });
    assert.equal(settings.borderlessTitlebar, true);

    await assert.rejects(
      () => client.call("download_update", { updatesDir: tmpDir }),
      /check/i
    );

    const oldChild = client.child;
    assert.ok(oldChild);
    const exitPromise = new Promise((resolve) => oldChild.once("exit", resolve));
    oldChild.kill("SIGKILL");
    await exitPromise;

    const pingAfter = await client.call("ping");
    assert.equal(pingAfter.version, ping.version);
  } finally {
    client.shutdown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
