// Copyright (c) 2026 Benedictus Reynaldo Hartanto (@benedictusrey). All rights reserved.
// TikTok-Now — Desktop Engine, Settings, Smart Audio & Downloader Integration (v2.3.1)
// Licensed under the MIT License.

(function () {
  'use strict';

  var isTikTokPage = location.hostname === 'tiktok.com' || location.hostname.endsWith('.tiktok.com');
  var _ttnowPageLoaded = document.readyState === 'complete';
  var _ttnowSyncTitlebarRef = null;

  // ── 0. Temporary Anti-Flash Dark Canvas (yields to TikTok Light Mode) ──
  if (isTikTokPage) {
    var forceDarkCSS = document.createElement('style');
    forceDarkCSS.id = 'tiktok-now-dark-canvas';
    forceDarkCSS.textContent = 'html, body { background-color: #0d0e15; color: #f4f5f8; }';
    var appendDarkCanvas = function () {
      var root = document.head || document.documentElement;
      if (root && !document.getElementById('tiktok-now-dark-canvas')) {
        root.appendChild(forceDarkCSS);
      }
    };
    if (document.documentElement || document.head) {
      appendDarkCanvas();
    } else {
      var darkCanvasObserver = new MutationObserver(function () {
        if (document.documentElement || document.head) {
          darkCanvasObserver.disconnect();
          appendDarkCanvas();
        }
      });
      darkCanvasObserver.observe(document, { childList: true, subtree: true });
    }
    window.addEventListener('load', function () {
      _ttnowPageLoaded = true;
      setTimeout(function () {
        try {
          var el = document.getElementById('tiktok-now-dark-canvas');
          var appMode = (document.documentElement && document.documentElement.getAttribute('data-ttnow-appearance'))
            || (window.__TT_SETTINGS__ && window.__TT_SETTINGS__.appearance) || 'match';
          if (el && appMode === 'match') {
            el.remove();
            if (_ttnowSyncTitlebarRef) _ttnowSyncTitlebarRef();
          }
        } catch (_) {}
      }, 250);
    }, { once: true });
  }

  // ── Network Cache Hook (Early, catches TikTok feed/detail JSON) ──────────
  var _ttnowItemCache = new Map();
  var _TTNOW_CACHE_TTL_MS = 10 * 60 * 1000;
  function cacheTikTokItem(item) {
    if (!item || typeof item !== 'object') return;
    var id = String(item.id || item.aweme_id || (item.itemInfo && item.itemInfo.itemStruct && item.itemInfo.itemStruct.id) || '');
    if (!/^\d{15,22}$/.test(id)) return;
    var payload = '';
    try {
      payload = JSON.stringify(item);
    } catch (_) {
      return;
    }
    if (!payload) return;
    if (_ttnowItemCache.has(id)) _ttnowItemCache.delete(id);
    _ttnowItemCache.set(id, { payload: payload, ts: Date.now() });
    if (_ttnowItemCache.size > 120) {
      var oldest = _ttnowItemCache.keys().next().value;
      if (oldest !== undefined) _ttnowItemCache.delete(oldest);
    }
  }

  function getCachedTikTokItem(id) {
    if (!id) return '';
    var entry = _ttnowItemCache.get(id);
    if (!entry) return '';
    if (Date.now() - entry.ts > _TTNOW_CACHE_TTL_MS) {
      _ttnowItemCache.delete(id);
      return '';
    }
    return entry.payload || '';
  }

  function ingestTikTokJsonText(text) {
    if (!text || text.length < 40 || text.charAt(0) !== '{') return;
    try {
      var data = JSON.parse(text);
      if (!data || typeof data !== 'object') return;
      if (data.itemInfo && data.itemInfo.itemStruct) {
        cacheTikTokItem(data.itemInfo.itemStruct);
      }
      if (Array.isArray(data.itemList)) {
        for (var i = 0; i < data.itemList.length; i++) cacheTikTokItem(data.itemList[i]);
      }
      if (Array.isArray(data.aweme_list)) {
        for (var j = 0; j < data.aweme_list.length; j++) cacheTikTokItem(data.aweme_list[j]);
      }
      if (data.aweme_detail) {
        cacheTikTokItem(data.aweme_detail);
      }
      if (Array.isArray(data.data)) {
        for (var k = 0; k < data.data.length; k++) {
          if (data.data[k] && data.data[k].item) cacheTikTokItem(data.data[k].item);
        }
      }
    } catch (_) {}
  }

  if (isTikTokPage && typeof window.fetch === 'function' && !window.__ttnowFetchHooked) {
    window.__ttnowFetchHooked = true;
    var origFetch = window.fetch;
    window.fetch = function () {
      return origFetch.apply(this, arguments).then(function (res) {
        try {
          var url = (res && res.url) || '';
          var ct = (res && res.headers && typeof res.headers.get === 'function')
            ? String(res.headers.get('content-type') || '').toLowerCase()
            : '';
          if (res && res.ok && /\/api\/(?:post|item|recommend|user|search|related|aweme)/i.test(url)
              && (!ct || ct.indexOf('json') !== -1)) {
            var clone = res.clone();
            clone.text().then(ingestTikTokJsonText).catch(function () {});
          }
        } catch (_) {}
        return res;
      });
    };
  }

  if (isTikTokPage && typeof window.XMLHttpRequest === 'function' && !window.__ttnowXhrHooked) {
    window.__ttnowXhrHooked = true;
    var origXhrOpen = XMLHttpRequest.prototype.open;
    var origXhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this._ttnowUrl = url;
      return origXhrOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      try {
        if (!this._ttnowLoadBound) {
          this._ttnowLoadBound = true;
          this.addEventListener('load', function () {
            try {
              var reqUrl = String(this._ttnowUrl || this.responseURL || '');
              if (this.status >= 200 && this.status < 300 &&
                  /\/api\/(?:post|item|recommend|user|search|related|aweme)/i.test(reqUrl) &&
                  (!this.responseType || this.responseType === 'text')) {
                ingestTikTokJsonText(this.responseText);
              }
            } catch (_) {}
          });
        }
      } catch (_) {}
      return origXhrSend.apply(this, arguments);
    };
  }

  function start() {
    if (window.__ttnowStarted) return;
    window.__ttnowStarted = true;
    try {
      window.__tiktoknow_is_dm = function () {
        return location.pathname === '/messages' || location.pathname.indexOf('/messages/') === 0;
      };

      function getInvoke() {
        if (window.__ttnowBridge && typeof window.__ttnowBridge.invoke === 'function') {
          return function (cmd, args) { return window.__ttnowBridge.invoke(cmd, args); };
        }
        if (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function') {
          return function (cmd, args) { return window.__TAURI_INTERNALS__.invoke(cmd, args); };
        }
        if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
          return function (cmd, args) { return window.__TAURI__.core.invoke(cmd, args); };
        }
        return null;
      }

      function nativeInvoke(cmd, args) {
        var fn = getInvoke();
        if (!fn) return Promise.reject(new Error('TikTok-Now native bridge unavailable'));
        return fn(cmd, args);
      }

      // ── Platform Helper ──────────────────────────────────────────────────
      function isLinuxWebKitRuntime() {
        return /Linux/i.test(String((navigator && navigator.platform) || ''))
          && !/(?:Chrome|Chromium|Edg)\//i.test(String((navigator && navigator.userAgent) || ''));
      }
      if (typeof window.__ttnowDisableBackdropBlur !== 'boolean') {
        window.__ttnowDisableBackdropBlur = isLinuxWebKitRuntime();
      }

      function normalizeSettings(raw) {
        var src = (raw && typeof raw === 'object') ? raw : {};
        var app = String(src.appearance || 'match').toLowerCase();
        if (app !== 'graphite' && app !== 'amoled') app = 'match';
        return {
          borderlessTitlebar: src.borderlessTitlebar !== false,
          showDownloadButton: src.showDownloadButton !== false,
          muteVideosByDefault: Boolean(src.muteVideosByDefault),
          muteAppAudio: Boolean(src.muteAppAudio),
          appearance: app,
          autoCheckUpdates: src.autoCheckUpdates !== false,
          lastUpdateCheckAt: Number(src.lastUpdateCheckAt) || 0
        };
      }

      var state = {
        settings: normalizeSettings(window.__TT_SETTINGS__),
        userAudioPreference: (window.__TT_SETTINGS__ && window.__TT_SETTINGS__.muteVideosByDefault) ? 'muted' : 'auto',
        volumeGuardSuppressed: false,
        ignoreVolumeChangeUntil: 0,
        settingsModal: null,
        audioPollTimer: null,
        titlebarResizeBound: false,
        titlebarResizeTimer: null,
        settingsDomHooked: false
      };

      function isMacPlatform() {
        return /mac/i.test(String((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || ''));
      }

      function isWindowForeground() {
        return !document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus());
      }

      // ── Handle Extraction ────────────────────────────────────────────────
      function getTikTokUserHandle() {
        try {
          try {
            var uData = window.__UNIVERSAL_DATA_FOR_REHYDRATION__;
            if (uData && uData.__DEFAULT_SCOPE__) {
              var s = uData.__DEFAULT_SCOPE__;
              if (s['webapp.app-context'] && s['webapp.app-context'].user && s['webapp.app-context'].user.uniqueId) {
                var u1 = s['webapp.app-context'].user.uniqueId;
                if (u1 && !/^\d+$/.test(u1)) return u1;
              }
              if (s['webapp.user-detail'] && s['webapp.user-detail'].userInfo && s['webapp.user-detail'].userInfo.user && s['webapp.user-detail'].userInfo.user.uniqueId) {
                var u2 = s['webapp.user-detail'].userInfo.user.uniqueId;
                if (u2 && !/^\d+$/.test(u2)) return u2;
              }
            }
          } catch (_) {}

          try {
            if (window.SIGI_STATE && window.SIGI_STATE.AppContext && window.SIGI_STATE.AppContext.user && window.SIGI_STATE.AppContext.user.uniqueId) {
              var u3 = window.SIGI_STATE.AppContext.user.uniqueId;
              if (u3 && !/^\d+$/.test(u3)) return u3;
            }
          } catch (_) {}

          try {
            if (window.__INITIAL_STATE__ && window.__INITIAL_STATE__.appContext && window.__INITIAL_STATE__.appContext.user && window.__INITIAL_STATE__.appContext.user.uniqueId) {
              var u4 = window.__INITIAL_STATE__.appContext.user.uniqueId;
              if (u4 && !/^\d+$/.test(u4)) return u4;
            }
          } catch (_) {}

          var navProfile = document.querySelector('a[data-e2e="nav-profile"]')
            || document.querySelector('a[data-e2e="profile-icon"]')
            || document.querySelector('a[data-e2e="user-profile"]')
            || document.querySelector('a[href^="/@"][class*="SideNav"]')
            || document.querySelector('[class*="HeaderRight"] a[href*="/@"]')
            || document.querySelector('[class*="DivHeaderRight"] a[href*="/@"]');
          if (navProfile) {
            var href = navProfile.getAttribute('href') || '';
            var m = href.match(/\/@([a-zA-Z0-9_.]+)/);
            if (m && m[1]) {
              var handle = m[1].replace(/\/$/, '');
              if (!/^\d+$/.test(handle)) return handle;
            }
          }

          if (location.pathname.indexOf('/@') === 0) {
            var isMyProfile = document.querySelector('[data-e2e="edit-profile-entrance"]')
              || Array.from(document.querySelectorAll('button')).some(function (b) {
                return b.textContent && b.textContent.indexOf('Edit profile') !== -1;
              });
            if (isMyProfile) {
              var pathHandle = location.pathname.split('/@')[1].split('/')[0];
              if (pathHandle && !/^\d+$/.test(pathHandle)) return pathHandle;
            }
          }
        } catch (_) {}
        return null;
      }

      // ── 0b. Targeted Auth Toast Detection (strictly toast/alert nodes) ───
      function checkAuthToastNodes(root) {
        if (!root) return false;
        var toastSel = '[role="alert"], [role="status"], [class*="Toast"], [class*="toast"]';
        var candidates = [];
        if (root.matches && root.matches(toastSel)) candidates.push(root);
        if (root.querySelectorAll) {
          var inner = root.querySelectorAll(toastSel);
          for (var k = 0; k < inner.length; k++) candidates.push(inner[k]);
        }
        for (var i = 0; i < candidates.length; i++) {
          var txt = candidates[i].textContent || '';
          if (txt.length < 120 && (txt.indexOf('Logged in') !== -1 || txt.indexOf('Login success') !== -1)) {
            return true;
          }
        }
        return false;
      }

      // ── 0c. Captcha & Slider Dragging Fix (scoped to captcha containers) ─
      document.addEventListener('dragstart', function (e) {
        if (_carouselDrag) { e.preventDefault(); return; }
        if (!e.target || !e.target.closest) return;
        if (e.target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
        var tag = e.target.tagName ? e.target.tagName.toUpperCase() : '';
        if (tag === 'IMG' || tag === 'SVG'
          || e.target.closest('[class*="captcha"], [id*="captcha"], [class*="sec-captcha"], [class*="secsdk-captcha"]')) {
          e.preventDefault();
        }
      }, true);

      var styleParent = document.head || document.documentElement;
      if (styleParent && !document.getElementById('tiktok-now-captcha-fix')) {
        var captchaCSS = document.createElement('style');
        captchaCSS.id = 'tiktok-now-captcha-fix';
        captchaCSS.textContent =
          'input, textarea, select, [contenteditable=""], [contenteditable="true"] {\n' +
          '  -webkit-user-select: text !important;\n' +
          '  user-select: text !important;\n' +
          '  touch-action: auto !important;\n' +
          '  -webkit-user-drag: auto !important;\n' +
          '}\n' +
          '[class*="captcha"] [class*="slider"]:not(input):not(textarea):not(select),\n' +
          '[id*="captcha"] [class*="slider"]:not(input):not(textarea):not(select),\n' +
          '[class*="sec-captcha"]:not(input):not(textarea):not(select),\n' +
          '[class*="secsdk-captcha"]:not(input):not(textarea):not(select),\n' +
          '[class*="captcha"] [class*="puzzle"]:not(input):not(textarea):not(select) {\n' +
          '  -webkit-user-drag: none !important;\n' +
          '  user-select: none !important;\n' +
          '  -webkit-user-select: none !important;\n' +
          '  touch-action: none !important;\n' +
          '}\n' +
          '[class*="captcha"] img, [class*="sec-captcha"] img, [class*="captcha"] svg, [class*="sec-captcha"] svg {\n' +
          '  -webkit-user-drag: none !important;\n' +
          '  pointer-events: none !important;\n' +
          '}\n';
        styleParent.appendChild(captchaCSS);
      }

      window.autoScrollEnabled = false;
      var toastTimeout = null;

      // ── 1. Bottom-Center Floating Toast Notification ─────────────────────
      function showToast(msg) {
        var root = document.body || document.documentElement;
        if (!root) return;
        var t = document.getElementById('tiktok-now-toast');
        if (!t) {
          t = document.createElement('div');
          t.id = 'tiktok-now-toast';
          t.setAttribute('role', 'status');
          t.setAttribute('aria-live', 'polite');
          root.appendChild(t);
        }
        t.textContent = String(msg || '');
        t.classList.add('is-visible');
        if (toastTimeout) clearTimeout(toastTimeout);
        toastTimeout = setTimeout(function () {
          toastTimeout = null;
          t.classList.remove('is-visible');
        }, 2200);
      }
      window.showToast = showToast;

      window.toggleAutoScroll = function () {
        if (window.__tiktoknow_is_dm()) {
          showToast('Auto-Scroll is not available in Messages');
          return;
        }
        window.autoScrollEnabled = !window.autoScrollEnabled;
        showToast(window.autoScrollEnabled ? 'Auto-Scroll: ENABLED' : 'Auto-Scroll: DISABLED');
      };

      // ── 2. Desktop Styles, Double-Click Selection Fix & Stage Button CSS ──
      if (styleParent && !document.getElementById('tiktok-now-desktop-styles')) {
        var style = document.createElement('style');
        style.id = 'tiktok-now-desktop-styles';
        style.textContent =
          '[class*="DivBannerContainer"],\n' +
          '[class*="DivAppDownload"],\n' +
          '[class*="ButtonGetApp"],\n' +
          '[data-e2e="open-app-btn"],\n' +
          '.tiktok-banner-container,\n' +
          'div[class*="tiktok-download"] {\n' +
          '  display: none !important;\n' +
          '}\n' +
          '/* Prevent double-click-to-like blue selection highlight on video/player surfaces */\n' +
          'video,\n' +
          '[class*="DivPlayerContainer"],\n' +
          '[class*="DivVideoWrapper"],\n' +
          '[class*="DivBasicPlayerWrapper"],\n' +
          '[data-e2e="feed-video"] {\n' +
          '  -webkit-user-select: none !important;\n' +
          '  user-select: none !important;\n' +
          '}\n' +
          '/* Keep comments, captions, descriptions, and DMs selectable */\n' +
          '[data-e2e*="comment"], [data-e2e*="desc"],\n' +
          '[class*="DivCommentContentWrapper"], [class*="DivMessage"],\n' +
          '[class*="CommentItem"], [class*="VideoDesc"] {\n' +
          '  -webkit-user-select: text !important;\n' +
          '  user-select: text !important;\n' +
          '}\n' +
          '/* Video mount guard: avoid black flash frame while <video> decodes first frame */\n' +
          '[data-ttnow-mount-wait="1"] {\n' +
          '  visibility: hidden !important;\n' +
          '}\n' +
          '/* Stage-anchored Download button (stays inside video/photo stage left of Comments) */\n' +
          'html.ttnow-hide-dl .ttnow-download-btn { display: none !important; }\n' +
          'html[data-ttnow-appearance="graphite"] body, html[data-ttnow-appearance="graphite"] main, html[data-ttnow-appearance="graphite"] [class*="DivSideNavContainer"], html[data-ttnow-appearance="graphite"] nav { background-color: #16171a !important; }\n' +
          'html[data-ttnow-appearance="graphite"] .ttnow-settings-panel { background: #1b1d22; border-color: #3a3f4d; }\n' +
          'html[data-ttnow-appearance="amoled"] body, html[data-ttnow-appearance="amoled"] main, html[data-ttnow-appearance="amoled"] [class*="DivSideNavContainer"], html[data-ttnow-appearance="amoled"] nav { background-color: #000000 !important; }\n' +
          'html[data-ttnow-appearance="amoled"] .ttnow-settings-panel { background: #050506; border-color: #2f333e; }\n' +
          'html.ttnow-borderless .ttnow-settings-modal, html.ttnow-borderless #__tiktoknow_about { padding-top: 48px !important; }\n' +
          '.ttnow-media-host { position: relative !important; }\n' +
          '.ttnow-download-btn {\n' +
          '  position: absolute !important;\n' +
          '  top: var(--ttnow-dl-top, 12px) !important;\n' +
          '  right: var(--ttnow-dl-right, 12px) !important;\n' +
          '  z-index: 99990 !important;\n' +
          '  width: 36px !important; height: 36px !important;\n' +
          '  min-width: 36px !important; min-height: 36px !important;\n' +
          '  padding: 0 !important; margin: 0 !important;\n' +
          '  border-radius: 9999px !important;\n' +
          '  border: 1px solid rgba(255, 255, 255, 0.14) !important;\n' +
          '  background: rgba(15, 17, 25, 0.86) !important;\n' +
          '  color: #f4f5f8 !important;\n' +
          '  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.36) !important;\n' +
          '  display: inline-flex !important; align-items: center !important; justify-content: center !important;\n' +
          '  cursor: pointer !important; opacity: 0.94 !important;\n' +
          '  transition: background-color 140ms cubic-bezier(0.23, 1, 0.32, 1), border-color 140ms cubic-bezier(0.23, 1, 0.32, 1), color 140ms cubic-bezier(0.23, 1, 0.32, 1), opacity 140ms cubic-bezier(0.23, 1, 0.32, 1), transform 110ms cubic-bezier(0.23, 1, 0.32, 1) !important;\n' +
          '  pointer-events: auto !important;\n' +
          '}\n' +
          '@media (hover: hover) and (pointer: fine) {\n' +
          '  .ttnow-download-btn:hover { background: #1d2130 !important; border-color: #00d4e0 !important; color: #00f2fe !important; opacity: 1 !important; }\n' +
          '}\n' +
          '.ttnow-download-btn:active { transform: scale(0.95) !important; }\n' +
          '.ttnow-download-btn:focus-visible { outline: 2px solid #00f2fe !important; outline-offset: 2px !important; }\n' +
          '/* Unified Toast Notification */\n' +
          '#tiktok-now-toast {\n' +
          '  position: fixed; bottom: 28px; left: 50%;\n' +
          '  transform: translateX(-50%) translateY(100%);\n' +
          '  opacity: 0; pointer-events: none;\n' +
          '  background: rgba(18, 20, 30, 0.96); color: #f4f5f8;\n' +
          '  border: 1px solid #3d445e; border-radius: 10px;\n' +
          '  padding: 9px 16px;\n' +
          '  font: 600 13px/1.35 "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;\n' +
          '  z-index: 2147483647;\n' +
          '  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.55);\n' +
          '  transition: opacity 160ms cubic-bezier(0.23, 1, 0.32, 1), transform 160ms cubic-bezier(0.23, 1, 0.32, 1);\n' +
          '  max-width: min(86%, 560px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;\n' +
          '}\n' +
          '#tiktok-now-toast.is-visible {\n' +
          '  opacity: 1; transform: translateX(-50%) translateY(0);\n' +
          '  transition: opacity 220ms cubic-bezier(0.23, 1, 0.32, 1), transform 220ms cubic-bezier(0.23, 1, 0.32, 1);\n' +
          '}\n' +
          '@starting-style { #tiktok-now-toast.is-visible { opacity: 0; transform: translateX(-50%) translateY(100%); } }\n' +
          '/* Borderless Titlebar Overlay */\n' +
          '#ttnow-titlebar-overlay {\n' +
          '  position: fixed; inset: 0 0 auto 0; height: 32px; z-index: 2147483647;\n' +
          '  display: flex; align-items: stretch; justify-content: flex-end; pointer-events: none;\n' +
          '}\n' +
          '.ttnow-titlebar-drag { flex: 1 1 auto; height: 24px; pointer-events: auto; }\n' +
          '.ttnow-titlebar-drag[data-electron-drag="1"] { -webkit-app-region: drag; }\n' +
          '.ttnow-titlebar-controls {\n' +
          '  display: inline-flex; height: 32px; pointer-events: auto; -webkit-app-region: no-drag;\n' +
          '  background: rgba(18, 20, 30, 0.90); border-left: 1px solid rgba(255, 255, 255, 0.14);\n' +
          '  border-bottom: 1px solid rgba(255, 255, 255, 0.14); border-bottom-left-radius: 10px;\n' +
          '  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3); overflow: hidden;\n' +
          '}\n' +
          '#ttnow-titlebar-overlay[data-theme="light"] .ttnow-titlebar-controls {\n' +
          '  background: rgba(248, 249, 251, 0.94); border-color: rgba(0, 0, 0, 0.14);\n' +
          '}\n' +
          '.ttnow-titlebar-btn {\n' +
          '  width: 44px; height: 32px; padding: 0; margin: 0; border: 0; background: transparent;\n' +
          '  color: #f4f5f8; display: inline-flex; align-items: center; justify-content: center;\n' +
          '  cursor: pointer; transition: background-color 120ms cubic-bezier(0.23, 1, 0.32, 1);\n' +
          '}\n' +
          '#ttnow-titlebar-overlay[data-theme="light"] .ttnow-titlebar-btn { color: #141417; }\n' +
          '@media (hover: hover) and (pointer: fine) {\n' +
          '  .ttnow-titlebar-btn:hover { background: rgba(255, 255, 255, 0.14); }\n' +
          '  #ttnow-titlebar-overlay[data-theme="light"] .ttnow-titlebar-btn:hover { background: rgba(0, 0, 0, 0.08); }\n' +
          '  .ttnow-titlebar-btn--close:hover { background: #e11d48 !important; color: #fff !important; }\n' +
          '}\n' +
          '.ttnow-titlebar-btn:active { background: rgba(255, 255, 255, 0.22); }\n' +
          '#ttnow-titlebar-overlay[data-theme="light"] .ttnow-titlebar-btn:active { background: rgba(0, 0, 0, 0.14); }\n' +
          '.ttnow-titlebar-btn--close:active { background: #be123c !important; color: #fff !important; }\n' +
          '.ttnow-titlebar-btn:focus-visible { outline: 2px solid #00f2fe; outline-offset: -2px; }\n' +
          '/* Settings 2-Pane Workbench (sits below #ttnow-titlebar-overlay) */\n' +
          '.ttnow-settings-modal {\n' +
          '  --ttnow-canvas: #08090e;\n' +
          '  --ttnow-surface: #0f1119;\n' +
          '  --ttnow-surface-2: #151824;\n' +
          '  --ttnow-surface-3: #1c2030;\n' +
          '  --ttnow-hover: #24293d;\n' +
          '  --ttnow-line: rgba(245, 247, 251, 0.08);\n' +
          '  --ttnow-line-strong: rgba(245, 247, 251, 0.16);\n' +
          '  --ttnow-ink: #f5f7fb;\n' +
          '  --ttnow-muted: #a6afc7;\n' +
          '  --ttnow-dim: #8d96b2;\n' +
          '  --ttnow-accent: #00d4e0;\n' +
          '  --ttnow-accent-ink: #061114;\n' +
          '  --ttnow-accent-soft: rgba(0, 212, 224, 0.12);\n' +
          '  --ttnow-focus: #00f2fe;\n' +
          '  --ttnow-ok: #34d399;\n' +
          '  --ttnow-warn: #fbbf24;\n' +
          '  --ttnow-err: #fb7185;\n' +
          '  --ttnow-ease: cubic-bezier(0.23, 1, 0.32, 1);\n' +
          '  position: fixed; inset: 0; z-index: 2147483646; padding: 20px;\n' +
          '  display: flex; align-items: center; justify-content: center;\n' +
          '  background: rgba(6, 7, 12, 0.84);\n' +
          '  font-family: "Segoe UI Variable Text", "Segoe UI", "SF Pro Text", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;\n' +
          '  opacity: 0; transition: opacity 160ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-settings-modal[data-open="1"] { opacity: 1; }\n' +
          '.ttnow-settings-modal * { box-sizing: border-box; }\n' +
          '.ttnow-settings-panel {\n' +
          '  width: min(680px, 100%); height: min(368px, 84dvh);\n' +
          '  display: grid; grid-template-columns: 168px minmax(0, 1fr);\n' +
          '  border-radius: 14px; border: 1px solid var(--ttnow-line-strong);\n' +
          '  background: var(--ttnow-surface); color: var(--ttnow-ink);\n' +
          '  overflow: hidden; outline: none;\n' +
          '  transform: scale(0.96) translateY(6px); transition: transform 200ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-settings-modal[data-open="1"] .ttnow-settings-panel { transform: scale(1) translateY(0); }\n' +
          '.ttnow-settings-panel:focus, .ttnow-settings-panel:focus-visible { outline: none !important; box-shadow: none !important; }\n' +
          'html[data-ttnow-appearance="graphite"] .ttnow-settings-panel { --ttnow-canvas: #111216; --ttnow-surface: #181a20; --ttnow-surface-2: #20232b; }\n' +
          'html[data-ttnow-appearance="amoled"] .ttnow-settings-panel { --ttnow-canvas: #000000; --ttnow-surface: #070709; --ttnow-surface-2: #101116; }\n' +
          '.ttnow-settings-rail {\n' +
          '  background: var(--ttnow-canvas); border-right: 1px solid var(--ttnow-line);\n' +
          '  padding: 0 12px 16px; display: flex; flex-direction: column; gap: 8px; min-height: 0;\n' +
          '}\n' +
          '.ttnow-settings-title { margin: 0; height: 52px; padding: 0 8px; display: flex; align-items: center; font-size: 16px; font-weight: 700; color: var(--ttnow-ink); letter-spacing: -0.02em; flex-shrink: 0; }\n' +
          '.ttnow-settings-nav { display: flex; flex-direction: column; gap: 4px; flex: 1 1 auto; }\n' +
          '.ttnow-settings-tab {\n' +
          '  height: 36px; width: 100%; padding: 0 12px; border: 0; border-radius: 8px;\n' +
          '  background: transparent; color: var(--ttnow-muted);\n' +
          '  font: 500 13px/1 inherit; cursor: pointer;\n' +
          '  display: flex; align-items: center; gap: 8px; text-align: left;\n' +
          '  transition: background-color 120ms var(--ttnow-ease), color 120ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-settings-tab svg { width: 15px; height: 15px; flex-shrink: 0; }\n' +
          '.ttnow-settings-tab[aria-selected="true"] { background: var(--ttnow-accent-soft); color: var(--ttnow-accent); font-weight: 600; }\n' +
          '.ttnow-settings-rail-foot { padding: 8px 8px 0; border-top: 1px solid var(--ttnow-line); font-size: 12px; color: var(--ttnow-muted); }\n' +
          '.ttnow-settings-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--ttnow-surface); }\n' +
          '.ttnow-settings-head {\n' +
          '  display: flex; align-items: center; justify-content: space-between; gap: 12px;\n' +
          '  height: 52px; padding: 0 20px; border-bottom: 1px solid var(--ttnow-line); flex-shrink: 0;\n' +
          '}\n' +
          '.ttnow-settings-pane-title { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: -0.015em; color: var(--ttnow-ink); }\n' +
          '.ttnow-settings-close {\n' +
          '  width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--ttnow-line) !important;\n' +
          '  background: transparent; color: var(--ttnow-muted); cursor: pointer; display: inline-flex;\n' +
          '  align-items: center; justify-content: center; padding: 0; outline: none;\n' +
          '  transition: background-color 120ms var(--ttnow-ease), color 120ms var(--ttnow-ease), transform 100ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-settings-close:active, .ttnow-settings-btn:active, .ttnow-swatch-card:active { transform: scale(0.97); }\n' +
          '.ttnow-settings-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 16px 20px 20px; }\n' +
          '.ttnow-settings-section { display: flex; flex-direction: column; gap: 16px; }\n' +
          '.ttnow-settings-section[hidden] { display: none; }\n' +
          '.ttnow-settings-row {\n' +
          '  display: flex; align-items: center; justify-content: space-between; gap: 16px;\n' +
          '  padding-bottom: 16px; border-bottom: 1px solid var(--ttnow-line);\n' +
          '}\n' +
          '.ttnow-settings-row:last-child { padding-bottom: 0; border-bottom: 0; }\n' +
          '.ttnow-settings-row[hidden] { display: none; }\n' +
          '.ttnow-settings-row--banner {\n' +
          '  padding: 12px; border-radius: 8px; border: 1px solid var(--ttnow-accent); background: var(--ttnow-accent-soft);\n' +
          '}\n' +
          '.ttnow-settings-row-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }\n' +
          '.ttnow-settings-label { font-size: 13px; font-weight: 600; color: var(--ttnow-ink); }\n' +
          '.ttnow-settings-desc { font-size: 12px; color: var(--ttnow-dim); line-height: 1.4; }\n' +
          '.ttnow-settings-toggle {\n' +
          '  position: relative; flex: 0 0 40px; width: 40px; height: 22px; appearance: none;\n' +
          '  border-radius: 9999px; border: 1px solid var(--ttnow-line-strong); background: var(--ttnow-surface-3); cursor: pointer;\n' +
          '  transition: background-color 160ms var(--ttnow-ease), border-color 160ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-settings-toggle::after {\n' +
          '  content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;\n' +
          '  border-radius: 9999px; background: var(--ttnow-ink);\n' +
          '  transition: transform 160ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-settings-toggle:checked { background: var(--ttnow-accent); border-color: var(--ttnow-accent); }\n' +
          '.ttnow-settings-toggle:checked::after { background: var(--ttnow-accent-ink); transform: translateX(18px); }\n' +
          '.ttnow-swatch-group { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }\n' +
          '.ttnow-swatch-card {\n' +
          '  padding: 8px; border-radius: 10px; border: 1px solid var(--ttnow-line);\n' +
          '  background: var(--ttnow-surface-2); color: var(--ttnow-ink); cursor: pointer;\n' +
          '  display: flex; flex-direction: column; gap: 8px; text-align: left;\n' +
          '  font: 500 12px/1.2 inherit;\n' +
          '  transition: border-color 140ms var(--ttnow-ease), background-color 140ms var(--ttnow-ease), transform 100ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-swatch-card[aria-checked="true"] { border-color: var(--ttnow-accent); background: var(--ttnow-accent-soft); }\n' +
          '.ttnow-swatch-preview { width: 100%; height: 40px; border-radius: 6px; border: 1px solid var(--ttnow-line-strong); position: relative; overflow: hidden; }\n' +
          '.ttnow-swatch-preview[data-mode="match"] { background: #121212; }\n' +
          '.ttnow-swatch-preview[data-mode="graphite"] { background: #232732; }\n' +
          '.ttnow-swatch-preview[data-mode="amoled"] { background: #000000; }\n' +
          '.ttnow-swatch-preview::before { content: ""; position: absolute; left: 8px; top: 8px; width: 28%; height: 24px; border-radius: 4px; background: rgba(245, 247, 251, 0.14); }\n' +
          '.ttnow-swatch-preview[data-mode="match"]::before { background: #242424; }\n' +
          '.ttnow-swatch-preview[data-mode="graphite"]::before { background: #313746; }\n' +
          '.ttnow-swatch-preview[data-mode="amoled"]::before { background: #14161a; }\n' +
          '.ttnow-swatch-preview::after { content: ""; position: absolute; left: 42%; right: 8px; top: 8px; height: 24px; border-radius: 4px; background: rgba(0, 212, 224, 0.24); }\n' +
          '.ttnow-swatch-preview[data-mode="match"]::after { background: linear-gradient(135deg, rgba(254, 44, 85, 0.38), rgba(37, 244, 238, 0.24)); }\n' +
          '.ttnow-swatch-preview[data-mode="graphite"]::after { background: rgba(148, 163, 184, 0.28); }\n' +
          '.ttnow-swatch-preview[data-mode="amoled"]::after { background: rgba(0, 212, 224, 0.24); }\n' +
          '.ttnow-settings-btn {\n' +
          '  height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--ttnow-line-strong);\n' +
          '  background: var(--ttnow-surface-3); color: var(--ttnow-ink); font: 600 12px/1 inherit; cursor: pointer;\n' +
          '  white-space: nowrap; transition: background-color 120ms var(--ttnow-ease), border-color 120ms var(--ttnow-ease), transform 100ms var(--ttnow-ease);\n' +
          '}\n' +
          '.ttnow-settings-btn--primary { background: var(--ttnow-accent); border-color: var(--ttnow-accent); color: var(--ttnow-accent-ink); }\n' +
          '.ttnow-settings-btn:disabled { opacity: 0.44; cursor: not-allowed; }\n' +
          '@media (hover: hover) and (pointer: fine) {\n' +
          '  .ttnow-settings-tab:hover:not([aria-selected="true"]) { background: var(--ttnow-surface-2); color: var(--ttnow-ink); }\n' +
          '  .ttnow-settings-close:hover, .ttnow-settings-btn:hover:not(:disabled) { background: var(--ttnow-hover); color: var(--ttnow-ink); }\n' +
          '  .ttnow-settings-btn--primary:hover:not(:disabled) { background: #00e2ee; }\n' +
          '  .ttnow-swatch-card:hover:not([aria-checked="true"]) { border-color: var(--ttnow-line-strong); }\n' +
          '}\n' +
          '.ttnow-settings-tab:focus-visible, .ttnow-settings-close:focus-visible, .ttnow-settings-toggle:focus-visible, .ttnow-swatch-card:focus-visible, .ttnow-settings-btn:focus-visible {\n' +
          '  outline: 2px solid var(--ttnow-focus) !important; outline-offset: 2px !important;\n' +
          '}\n' +
          '.ttnow-audio-status { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; background: var(--ttnow-canvas); border: 1px solid var(--ttnow-line); }\n' +
          '.ttnow-audio-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }\n' +
          '.ttnow-audio-title { font-size: 12px; font-weight: 600; color: var(--ttnow-muted); }\n' +
          '.ttnow-audio-label { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--ttnow-ink); }\n' +
          '.ttnow-audio-meter {\n' +
          '  display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 3px; width: 100%; height: 12px;\n' +
          '}\n' +
          '.ttnow-audio-seg { border-radius: 2px; background: var(--ttnow-surface-3); transition: background-color 100ms linear; }\n' +
          '.ttnow-audio-seg[data-on="ok"] { background: var(--ttnow-ok); }\n' +
          '.ttnow-audio-seg[data-on="warn"] { background: var(--ttnow-warn); }\n' +
          '.ttnow-audio-seg[data-on="err"] { background: var(--ttnow-err); }\n' +
          '.ttnow-zoom-controls { display: inline-flex; align-items: center; gap: 8px; }\n' +
          '.ttnow-zoom-val { min-width: 44px; text-align: center; font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--ttnow-ink); }\n' +
          '.ttnow-settings-update-box { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; border: 1px solid var(--ttnow-line); background: var(--ttnow-canvas); font-size: 12px; color: var(--ttnow-muted); }\n' +
          '.ttnow-settings-update-box[hidden] { display: none; }\n' +
          '.ttnow-settings-update-notes { margin: 0; white-space: pre-wrap; color: var(--ttnow-ink); line-height: 1.45; }\n' +
          '.ttnow-settings-update-actions { display: flex; flex-wrap: wrap; gap: 8px; }\n' +
          '.ttnow-shortcuts-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; font-size: 12px; color: var(--ttnow-muted); }\n' +
          '.ttnow-shortcuts-grid > div { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px solid var(--ttnow-line); }\n' +
          '.ttnow-shortcuts-grid code { color: var(--ttnow-ink); background: var(--ttnow-surface-3); border: 1px solid var(--ttnow-line-strong); border-radius: 6px; padding: 4px 8px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; white-space: nowrap; }\n' +
          '@media (max-width: 600px) {\n' +
          '  .ttnow-settings-panel { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: min(560px, 88dvh); }\n' +
          '  .ttnow-settings-rail { border-right: 0; border-bottom: 1px solid var(--ttnow-line); padding: 12px; gap: 8px; }\n' +
          '  .ttnow-settings-nav { flex-direction: row; overflow-x: auto; gap: 4px; }\n' +
          '  .ttnow-settings-tab { width: auto; flex-shrink: 0; padding: 0 12px; }\n' +
          '  .ttnow-settings-rail-foot { display: none; }\n' +
          '  .ttnow-swatch-group { grid-template-columns: minmax(0, 1fr); }\n' +
          '  .ttnow-shortcuts-grid { grid-template-columns: minmax(0, 1fr); }\n' +
          '}\n' +
          '@media (prefers-reduced-motion: reduce) {\n' +
          '  .ttnow-download-btn, #tiktok-now-toast, .ttnow-titlebar-btn, .ttnow-settings-modal, .ttnow-settings-panel, .ttnow-settings-tab, .ttnow-settings-close, .ttnow-settings-toggle, .ttnow-settings-toggle::after, .ttnow-settings-btn, .ttnow-swatch-card, .ttnow-audio-seg { transition: none !important; }\n' +
          '  .ttnow-download-btn:active, .ttnow-settings-close:active, .ttnow-settings-btn:active, .ttnow-swatch-card:active { transform: none !important; }\n' +
          '}\n' +
          '::-webkit-scrollbar { width: 8px; height: 8px; }\n' +
          '::-webkit-scrollbar-track { background: #0d0e15; }\n' +
          '::-webkit-scrollbar-thumb { background: #3d445e; border-radius: 4px; }\n';
        styleParent.appendChild(style);
      }

      // Linux WebKitGTK CPU SkBlurEngine mitigation
      if (isLinuxWebKitRuntime() && styleParent && !document.getElementById('ttnow-linux-perf')) {
        var linuxPerfStyle = document.createElement('style');
        linuxPerfStyle.id = 'ttnow-linux-perf';
        linuxPerfStyle.textContent =
          '[class*="Blur"], [class*="Backdrop"], [class*="DivBlur"], [class*="Modal"] {\n' +
          '  backdrop-filter: none !important;\n' +
          '  -webkit-backdrop-filter: none !important;\n' +
          '}\n' +
          'video ~ img, [class*="DivPlayerContainer"] img[class*="Blur"] {\n' +
          '  filter: none !important;\n' +
          '  -webkit-filter: none !important;\n' +
          '}\n';
        styleParent.appendChild(linuxPerfStyle);
      }

      // Capture selectstart + dblclick selection cleanup for clean double-click-to-like
      var PLAYER_SEL = 'video, [class*="DivPlayerContainer"], [class*="DivVideoWrapper"], [class*="DivBasicPlayerWrapper"], [data-e2e="feed-video"]';
      var TEXT_EXEMPT_SEL = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-e2e*="comment"], [data-e2e*="desc"], [class*="Comment"], [class*="Caption"], [class*="Description"], [class*="Message"], [class*="VideoDesc"]';

      document.addEventListener('selectstart', function (e) {
        if (window.__tiktoknow_is_dm()) return;
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest(TEXT_EXEMPT_SEL)) return;
        if (t.tagName === 'VIDEO' || t.closest(PLAYER_SEL)) {
          e.preventDefault();
        }
      }, true);

      document.addEventListener('dblclick', function (e) {
        if (window.__tiktoknow_is_dm()) return;
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest(TEXT_EXEMPT_SEL) || t.closest('.ttnow-download-btn')) return;
        if (t.tagName === 'VIDEO' || t.closest(PLAYER_SEL)) {
          try {
            var sel = window.getSelection();
            if (sel) sel.removeAllRanges();
          } catch (_) {}
        }
      }, true);

      // ── 3. Smart Scroll Targeting ────────────────────────────────────────
      function findScrollContainer() {
        var candidates = document.querySelectorAll('main, [id*="main-content"], [class*="DivFeed"], [class*="DivList"], [class*="ColumnList"], [data-e2e="recommend-list-item-container"]');
        var best = null;
        var bestHeight = 0;
        for (var i = 0; i < candidates.length; i++) {
          var el = candidates[i];
          var cur = el;
          for (var hop = 0; cur && cur !== document.body && cur !== document.documentElement && hop < 5; hop++, cur = cur.parentElement) {
            try {
              var cs = getComputedStyle(cur);
              if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 40) {
                if (cur.clientHeight > bestHeight) {
                  bestHeight = cur.clientHeight;
                  best = cur;
                }
              }
            } catch (_) {}
          }
        }
        return best;
      }

      window.scrollFeedBy = function (deltaY, behaviorOverride) {
        var behavior = behaviorOverride || 'auto';
        var container = findScrollContainer();
        if (container && typeof container.scrollBy === 'function') {
          var before = container.scrollTop;
          container.scrollBy({ top: deltaY, behavior: behavior });
          if (container.scrollTop !== before || behavior === 'smooth') return;
        }
        window.scrollBy({ top: deltaY, behavior: behavior });
      };

      // ── 4. Video Mount Guard + Observer + Non-Fighting Audio Defaults ────
      var MOUNT_GUARD_ATTR = 'data-ttnow-mount-wait';
      var MOUNT_GUARD_TIMEOUT_MS = 1500;
      var activeVideo = null;
      var _intendedPlaying = false;
      var _resumeOnVisible = false;
      var _wasMutedBeforeHide = false;
      var _mutedByHide = false;
      var _playingAudios = [];
      var _startupGraceUntil = Date.now() + 60000;

      function isDarkSurface(color) {
        var m = color && color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
        if (!m) return false;
        return (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) <= 40;
      }

      function mountGuardRelease(el) {
        if (el && el.getAttribute && el.getAttribute(MOUNT_GUARD_ATTR) !== null) {
          el.removeAttribute(MOUNT_GUARD_ATTR);
        }
      }

      function mountGuardCleanup(video) {
        if (!video) return;
        if (video.__ttnowGuardTimer) {
          clearTimeout(video.__ttnowGuardTimer);
          video.__ttnowGuardTimer = 0;
        }
        if (video.__ttnowGuardAbort) {
          video.__ttnowGuardAbort.abort();
          video.__ttnowGuardAbort = null;
        }
      }

      function mountGuardReleaseTree(video) {
        mountGuardCleanup(video);
        mountGuardRelease(video);
        if (video && video.__ttnowGuardHost) {
          mountGuardRelease(video.__ttnowGuardHost);
          video.__ttnowGuardHost = null;
        }
      }

      function mountGuardMark(video, force) {
        if (!(video instanceof HTMLVideoElement)) return;
        if (video.readyState >= 2) {
          video.__ttnowGuardTimedOut = false;
          mountGuardReleaseTree(video);
          return;
        }
        var curSrc = video.currentSrc || video.src || '';
        if (video.__ttnowGuardTimedOut && curSrc && curSrc === video.__ttnowGuardSrc) return;
        if (video.getAttribute(MOUNT_GUARD_ATTR) !== null) {
          if (!force || (curSrc && curSrc === video.__ttnowGuardSrc)) return;
        }
        mountGuardCleanup(video);
        var gen = (video.__ttnowGuardGen || 0) + 1;
        video.__ttnowGuardGen = gen;
        video.__ttnowGuardSrc = curSrc;
        video.__ttnowGuardTimedOut = false;
        video.setAttribute(MOUNT_GUARD_ATTR, '1');
        // Never hide DivContainer (holds TikTok's poster <img>); only hide an immediate
        // dark xgplayer wrapper if it has no poster <img> inside it.
        if (!video.__ttnowGuardHost) {
          try {
            var p = video.parentElement;
            if (p && !p.querySelector('img') &&
                (p.tagName === 'XG-VIDEO-CONTAINER' || (typeof p.className === 'string' && p.className.indexOf('xgplayer') !== -1)) &&
                isDarkSurface(getComputedStyle(p).backgroundColor)) {
              p.setAttribute(MOUNT_GUARD_ATTR, '1');
              video.__ttnowGuardHost = p;
            }
          } catch (_) {}
        }
        var release = function () {
          if (video.__ttnowGuardGen !== gen) return;
          video.__ttnowGuardTimedOut = false;
          mountGuardReleaseTree(video);
        };
        var ac = typeof AbortController === 'function' ? new AbortController() : null;
        video.__ttnowGuardAbort = ac;
        var opts = ac ? { once: true, signal: ac.signal } : { once: true };
        video.addEventListener('loadeddata', release, opts);
        video.addEventListener('canplay', release, opts);
        video.addEventListener('playing', release, opts);
        video.__ttnowGuardTimer = setTimeout(function () {
          if (video.__ttnowGuardGen !== gen) return;
          video.__ttnowGuardTimedOut = true;
          mountGuardReleaseTree(video);
        }, MOUNT_GUARD_TIMEOUT_MS);
      }

      ['loadstart', 'emptied'].forEach(function (type) {
        document.addEventListener(type, function (ev) {
          if (!(ev.target instanceof HTMLVideoElement)) return;
          if (type === 'emptied') {
            ev.target.__ttnowGuardTimedOut = false;
            ev.target.__ttnowGuardSrc = '';
          }
          mountGuardMark(ev.target, true);
        }, true);
      });

      function setVideoMutedSynced(v, muted) {
        if (!v) return;
        state.volumeGuardSuppressed = true;
        state.ignoreVolumeChangeUntil = Date.now() + 250;
        try {
          if (v.muted !== muted) v.muted = muted;
        } finally {
          state.volumeGuardSuppressed = false;
        }
      }

      function setVideoVolumeSynced(v, vol) {
        if (!v) return;
        state.volumeGuardSuppressed = true;
        state.ignoreVolumeChangeUntil = Date.now() + 250;
        try {
          v.volume = vol;
        } finally {
          state.volumeGuardSuppressed = false;
        }
      }

      function isVideoActivelyOnScreen(video) {
        if (!video || !video.isConnected) return false;
        try {
          var cs = getComputedStyle(video);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') === 0) return false;
        } catch (_) {}
        var r = video.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var vw = window.innerWidth || 1280;
        var vh = window.innerHeight || 720;
        var visW = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
        var visH = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        var visArea = visW * visH;
        var totalArea = r.width * r.height;
        return visH >= 180 || (totalArea > 0 && visArea / totalArea >= 0.35);
      }

      function findActiveOnScreenVideo() {
        var vids = document.querySelectorAll('video');
        var best = null;
        var bestArea = 0;
        for (var i = 0; i < vids.length; i++) {
          var v = vids[i];
          if (v.paused || !isVideoActivelyOnScreen(v)) continue;
          var r = v.getBoundingClientRect();
          var area = r.width * r.height;
          if (area > bestArea) {
            bestArea = area;
            best = v;
          }
        }
        return best;
      }

      function shouldKeepVideoMuted(v) {
        if (state.settings.muteAppAudio) return true;
        if (state.userAudioPreference === 'muted') return true;
        if (state.settings.muteVideosByDefault && state.userAudioPreference !== 'unmuted') return true;
        if (v && v.dataset && v.dataset.ttnowUserMuted === '1') return true;
        return false;
      }

      function resetVideoAudioOnSourceChange(v) {
        if (!v || !v.dataset) return;
        var curSrc = v.currentSrc || v.src || '';
        if (curSrc && v.dataset.ttnowAudioSrc !== curSrc) {
          v.dataset.ttnowAudioSrc = curSrc;
          delete v.dataset.ttnowAudioInitialized;
          delete v.dataset.ttnowUserMuted;
          delete v.dataset.ttnowUserPaused;
        }
      }

      function maybeStartupUnmute(v) {
        if (!v || _mutedByHide || document.hidden || window.__tiktoknow_is_dm()) return;
        resetVideoAudioOnSourceChange(v);
        if (!isVideoActivelyOnScreen(v)) return;
        if (v.dataset && v.dataset.ttnowUserAudio === '1') return;
        if (shouldKeepVideoMuted(v)) {
          setVideoMutedSynced(v, true);
          return;
        }
        if (Date.now() > _startupGraceUntil && v.dataset.ttnowAudioInitialized === '1') return;
        v.dataset.ttnowAudioInitialized = '1';
        if (v.muted) setVideoMutedSynced(v, false);
        if ((v.volume || 0) <= 0.005) setVideoVolumeSynced(v, 0.5);
      }

      window.__tiktoknowActiveVideo = function () {
        if (activeVideo && activeVideo.isConnected && !activeVideo.paused && isVideoActivelyOnScreen(activeVideo)) {
          return activeVideo;
        }
        return findActiveOnScreenVideo();
      };

      window.__tiktoknowCompactMemory = function () {
        try {
          _ttnowItemCache.clear();
        } catch (_) {}
      };

      window.__tiktoknowEnsureForegroundAudio = function () {
        try {
          if (!isWindowForeground() || window.__tiktoknow_is_dm()) return 'hidden';
          var v = window.__tiktoknowActiveVideo();
          if (!v) return 'no-video';
          if (_mutedByHide) {
            setVideoMutedSynced(v, shouldKeepVideoMuted(v) ? true : _wasMutedBeforeHide);
            _mutedByHide = false;
          }
          if (shouldKeepVideoMuted(v)) {
            if (!v.muted) setVideoMutedSynced(v, true);
            return 'muted';
          }
          if (v.dataset.ttnowUserAudio === '1' && (v.volume || 0) <= 0.005) return 'zero-volume';
          if (!v.paused && v.muted) {
            setVideoMutedSynced(v, false);
            if ((v.volume || 0) <= 0.005) setVideoVolumeSynced(v, 0.5);
            return 'unmuted';
          }
          return 'ok';
        } catch (_) {
          return 'error';
        }
      };

      function isMultiColumnGridRoute() {
        var p = location.pathname || '/';
        if (/\/(?:video|photo)\/\d+/.test(p)) return false;
        return p.indexOf('/search') === 0 || p.indexOf('/explore') === 0 || /^\/@[^/]+\/?$/.test(p);
      }

      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var vid = entry.target;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            if (window.__tiktoknow_is_dm() || document.hidden || state.settingsModal || isMultiColumnGridRoute()) return;
            if (vid.dataset && vid.dataset.ttnowUserPaused === '1') return;
            if (activeVideo && activeVideo !== vid) {
              activeVideo.pause();
            }
            vid.play().catch(function () {});
            activeVideo = vid;
            _intendedPlaying = true;
            maybeStartupUnmute(vid);
          } else if (activeVideo === vid) {
            vid.pause();
            activeVideo = null;
            _intendedPlaying = false;
          }
        });
      }, { threshold: [0.5] });

      function setupVideoListeners(v) {
        if (!(v instanceof HTMLVideoElement)) return;
        mountGuardMark(v, false);
        if (!v.dataset.ttnowObserved) {
          v.dataset.ttnowObserved = '1';
          observer.observe(v);
        }
        if (!v.dataset.hasEndedListener) {
          v.dataset.hasEndedListener = 'true';
          v.addEventListener('ended', function () {
            if (window.autoScrollEnabled && !window.__tiktoknow_is_dm() && !state.settingsModal) {
              window.scrollFeedBy(window.innerHeight * 0.85, 'auto');
            }
          });
          v.addEventListener('play', function () {
            if (isVideoActivelyOnScreen(v)) {
              activeVideo = v;
              delete v.dataset.ttnowUserPaused;
              maybeStartupUnmute(v);
            }
          });
          v.addEventListener('volumechange', function () {
            if (state.volumeGuardSuppressed || Date.now() < state.ignoreVolumeChangeUntil) return;
            if (_mutedByHide || document.hidden) return;
            var autoTs = Number(v.dataset.ttnowAutoNativeSyncAt || 0);
            if (autoTs && Date.now() - autoTs < 500) return;
            var nativeTs = Number(v.dataset.ttnowNativeToggleAt || 0);
            if (nativeTs && Date.now() - nativeTs < 500) {
              v.dataset.ttnowUserAudio = '1';
              if (v.muted || (v.volume || 0) <= 0.005) {
                v.dataset.ttnowUserMuted = '1';
                state.userAudioPreference = 'muted';
              } else {
                delete v.dataset.ttnowUserMuted;
                state.userAudioPreference = 'unmuted';
              }
            } else if ((v.volume || 0) > 0.005 && !v.muted && !state.settings.muteAppAudio) {
              delete v.dataset.ttnowUserMuted;
            }
          });
        }
      }

      function stampNativeAudioInteraction(target) {
        try {
          var ctrl = target && target.closest ? target.closest('button, [role="button"], input[type="range"], [role="slider"]') : null;
          if (!ctrl || ctrl.closest('.ttnow-settings-modal, .ttnow-download-btn')) return;
          var label = String(ctrl.getAttribute('aria-label') || ctrl.getAttribute('title') || '').toLowerCase();
          var isSlider = ctrl.tagName === 'INPUT' || ctrl.getAttribute('role') === 'slider';
          if (isSlider || /(?:mute|unmute|volume|audio|sound)/i.test(label)) {
            state.ignoreVolumeChangeUntil = 0;
            var now = String(Date.now());
            document.querySelectorAll('video').forEach(function (v) {
              if (isVideoActivelyOnScreen(v)) v.dataset.ttnowNativeToggleAt = now;
            });
          }
        } catch (_) {}
      }

      document.addEventListener('pointerdown', function (e) {
        stampNativeAudioInteraction(e.target);
      }, true);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') stampNativeAudioInteraction(e.target);
      }, true);

      // ── 5. Stage-Anchored Top-Right Download Button ──────────────────────
      function removeAllStageButtons() {
        var btns = document.querySelectorAll('.ttnow-download-btn');
        for (var i = 0; i < btns.length; i++) {
          var st = btns[i].parentElement;
          btns[i].remove();
          if (st) {
            st.removeAttribute('data-ttnow-stage-host');
            st.classList.remove('ttnow-media-host');
          }
        }
      }

      function pickVisibleImageInStage(stage) {
        if (!stage) return null;
        var imgs = stage.querySelectorAll('img');
        var sr = stage.getBoundingClientRect();
        var scx = sr.left + sr.width / 2;
        var best = null;
        var bestDist = Infinity;
        for (var i = 0; i < imgs.length; i++) {
          if (!isPostImage(imgs[i])) continue;
          var r = imgs[i].getBoundingClientRect();
          var dist = Math.abs((r.left + r.width / 2) - scx);
          if (dist < bestDist) {
            bestDist = dist;
            best = imgs[i];
          }
        }
        return best;
      }
      function isPostVideo(video) {
        if (!(video instanceof HTMLVideoElement) || !video.isConnected) return false;
        if (video.closest('.ttnow-download-btn, #tiktok-now-toast, #__tiktoknow_about')) return false;
        var cs = getComputedStyle(video);
        if (cs.display === 'none') return false;
        var r = video.getBoundingClientRect();
        return r.width >= 180 && r.height >= 150;
      }

      function isPostImage(img) {
        if (!(img instanceof HTMLImageElement) || !img.isConnected) return false;
        if (img.getAttribute('aria-hidden') === 'true' || (img.src && img.src.indexOf('data:') === 0)) return false;
        if (img.closest('header, nav, [class*="Comment"], [class*="SideNav"], [class*="Avatar"], [data-e2e*="avatar"], .ttnow-download-btn, #__tiktoknow_about')) return false;
        if (!img.closest('main, [role="dialog"], [class*="DivBrowserModeContainer"]')) return false;
        var nw = img.naturalWidth || 0;
        var nh = img.naturalHeight || 0;
        if (nw > 0 && (nw < 160 || nh < 160)) return false;
        var cs = getComputedStyle(img);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        var r = img.getBoundingClientRect();
        return r.width >= 180 && r.height >= 150;
      }

      var OUTER_VIDEO_STAGE_SEL = '[class*="BasePlayerContainer"], [class*="DivVideoPlayerContainer"], section[data-e2e="feed-video"], [data-e2e="feed-video"], [class*="DivPlayerContainer"], [class*="DivHeroCover"]';

      function findVideoStageHost(video) {
        if (!isPostVideo(video)) return null;
        var vr = video.getBoundingClientRect();
        var stage = video.parentElement;
        var fallback = null;
        for (var hop = 0; stage && hop < 8; hop++, stage = stage.parentElement) {
          if (stage.matches('body, html, main, article')) break;
          if (stage.matches('[class*="DivComment"], [class*="CommentList"], [class*="DivBrowserModeContainer"]')) break;
          if (stage.matches('section') && !stage.matches('[data-e2e="feed-video"]')) break;
          var sr = stage.getBoundingClientRect();
          var visOk = sr.width >= 180 && sr.height >= 150 && getComputedStyle(stage).visibility !== 'hidden';
          if (visOk && stage.matches(OUTER_VIDEO_STAGE_SEL)) {
            // If DivMediaCardOverlay is a sibling inside an outer [data-e2e="feed-video"] section,
            // climb one step higher so the button sits above DivMediaCardOverlay.
            var parentFeed = stage.parentElement && stage.parentElement.matches('[data-e2e="feed-video"]');
            if (parentFeed && !stage.querySelector('[class*="DivMediaCardOverlay"]') &&
                stage.parentElement.querySelector('[class*="DivMediaCardOverlay"]')) {
              fallback = stage;
              continue;
            }
            return stage;
          }
          if (visOk) {
            fallback = stage;
          }
          var parent = stage.parentElement;
          if (!parent || parent.matches('body, html, main, article')) break;
          if (parent.matches('section') && !parent.matches('[data-e2e="feed-video"]')) break;
          var pr = parent.getBoundingClientRect();
          // Allow wide letterboxed stages (e.g. xgplayer-container / DivBasicPlayerWrapper) when height aligns with video
          var heightAligned = pr.height > 0 &&
            (Math.abs(pr.height - vr.height) <= 120 ||
             (pr.height >= vr.height * 0.9 && pr.height <= vr.height * 1.5 + 120));
          if (pr.height > 0 && pr.width > vr.width * 1.25 + 64 && !heightAligned) break;
        }
        return fallback;
      }

      function hasVideoInImageAncestry(img, ir) {
        var videoCard = img.closest('[class*="DivVideoPlayerContainer"], [class*="BasePlayerContainer"], [class*="DivBasicPlayerWrapper"], [data-e2e="feed-video"]');
        if (videoCard) {
          var cardVideos = videoCard.querySelectorAll('video');
          for (var i = 0; i < cardVideos.length; i++) {
            if (isPostVideo(cardVideos[i])) return true;
          }
        }
        var sec = img.closest('section, article');
        if (sec) {
          var secVideos = sec.querySelectorAll('video');
          for (var j = 0; j < secVideos.length; j++) {
            if (!isPostVideo(secVideos[j])) continue;
            var vr = secVideos[j].getBoundingClientRect();
            if (vr.right > ir.left + 20 && vr.left < ir.right - 20 &&
                vr.bottom > ir.top + 20 && vr.top < ir.bottom - 20) {
              return true;
            }
          }
        }
        return false;
      }

      function findImageStageHost(image) {
        if (!isPostImage(image)) return null;
        if (image.closest('.swiper-slide-duplicate')) return null;
        var ir = image.getBoundingClientRect();
        if (hasVideoInImageAncestry(image, ir)) return null;
        var stage = image.closest('ul') ? image.closest('ul').parentElement : image.parentElement;
        while (stage && stage.matches('picture, a, li, ul, span')) {
          var p = stage.parentElement;
          if (!p || p.matches('body, html, main, section, article')) break;
          stage = p;
        }
        var fallback = null;
        for (var hop = 0; stage && hop < 8; hop++, stage = stage.parentElement) {
          if (stage.matches('body, html, main, article, [class*="DivComment"], [class*="DivBrowserModeContainer"]')) break;
          if (stage.matches('section') && !stage.matches('[data-e2e="feed-video"], [class*="SectionMediaCardContainer"]')) break;
          if (stage.matches('picture, span')) continue;
          var sr = stage.getBoundingClientRect();
          var visOk = sr.width >= 180 && sr.height >= 150 && getComputedStyle(stage).visibility !== 'hidden';
          if (visOk && stage.matches(OUTER_VIDEO_STAGE_SEL + ', [class*="SectionMediaCardContainer"]')) {
            var parentStage = stage.parentElement && stage.parentElement.matches('[data-e2e="feed-video"], [class*="SectionMediaCardContainer"]');
            if (parentStage && !stage.querySelector('[class*="DivMediaCardOverlay"]') &&
                stage.parentElement.querySelector('[class*="DivMediaCardOverlay"]')) {
              fallback = stage;
              continue;
            }
            return stage;
          }
          var inSwiper = stage.matches('.swiper-slide, .swiper-wrapper, .swiper, [class*="DivSwiperContainer"], [class*="DivPhotoVideoContainer"]');
          if (!inSwiper && (stage.scrollWidth > stage.clientWidth + 8 || sr.width > ir.width * 1.25)) {
            if (!stage.parentElement || stage.parentElement.matches('body, html, main, section, article')) break;
            continue;
          }
          var vids = stage.querySelectorAll('video');
          for (var v = 0; v < vids.length; v++) {
            if (isPostVideo(vids[v])) return null;
          }
          if (getComputedStyle(stage).visibility === 'hidden') continue;
          if (!inSwiper && visOk && !fallback) fallback = stage;
        }
        return fallback;
      }

      function positionStageDownloadButton(stage, btn, stageRect) {
        var sr = stageRect || stage.getBoundingClientRect();
        if (sr.width <= 0 || sr.height <= 0) return;
        var topPx = 12;
        if (document.documentElement && document.documentElement.classList.contains('ttnow-borderless')) {
          var controls = document.querySelector('#ttnow-titlebar-overlay .ttnow-titlebar-controls');
          if (controls && typeof controls.getBoundingClientRect === 'function') {
            var cr = controls.getBoundingClientRect();
            if (cr.width > 0 && cr.height > 0 && sr.right > cr.left - 12 && sr.top < cr.bottom + 12) {
              topPx = Math.max(12, Math.round(cr.bottom - sr.top + 12));
            }
          }
        }
        var rightPx = 12;
        var minLeft = Infinity;
        var btns = stage.querySelectorAll('button, [role="button"], [class*="DivMediaCardOverlayTopActions"] > *');
        for (var i = 0; i < btns.length; i++) {
          var el = btns[i];
          if (el === btn || (el.closest && el.closest('.ttnow-download-btn'))) continue;
          if (el.matches && el.matches('[data-e2e="arrow-next"], [data-e2e="arrow-prev"]')) continue;
          try { if (getComputedStyle(el).visibility === 'hidden') continue; } catch (_) {}
          var r = el.getBoundingClientRect();
          if (r.width > 0 && r.width <= 120 && r.height > 0 && r.height <= 80 &&
              r.right >= sr.right - 96 && r.top <= sr.top + topPx + 48 && r.bottom >= sr.top + topPx - 8) {
            if (r.left < minLeft) minLeft = r.left;
          }
        }
        if (minLeft < Infinity) {
          rightPx = Math.max(12, Math.round(sr.right - minLeft + 8));
        }
        if (btn.style && typeof btn.style.setProperty === 'function') {
          btn.style.setProperty('--ttnow-dl-top', topPx + 'px');
          btn.style.setProperty('--ttnow-dl-right', rightPx + 'px');
        }
      }

      var _stageTargetMedia = new WeakMap();
      function mountStageDownloadButton(stage, targetMedia) {
        if (!stage || !stage.isConnected) return;
        if (window.__tiktoknow_is_dm()) return;
        var sr = stage.getBoundingClientRect();
        if (sr.width < 180 || sr.height < 150 || getComputedStyle(stage).visibility === 'hidden') return;
        // Only apply position: relative when computed position is static; never override
        // positioned containers (e.g. absolute/relative DivBasicPlayerWrapper or stage wrappers).
        if (!stage.classList.contains('ttnow-media-host') && getComputedStyle(stage).position === 'static') {
          stage.classList.add('ttnow-media-host');
        }
        stage.setAttribute('data-ttnow-stage-host', '1');
        var btn = null;
        for (var i = 0; i < stage.children.length; i++) {
          if (stage.children[i].classList && stage.children[i].classList.contains('ttnow-download-btn')) {
            btn = stage.children[i];
            break;
          }
        }
        // Remove any nested stage buttons inside this outer stage so buttons never double-stack.
        var nestedBtns = stage.querySelectorAll('.ttnow-download-btn');
        for (var n = 0; n < nestedBtns.length; n++) {
          if (nestedBtns[n] !== btn && nestedBtns[n].parentElement !== stage) {
            var nestedHost = nestedBtns[n].parentElement;
            nestedBtns[n].remove();
            if (nestedHost) {
              nestedHost.removeAttribute('data-ttnow-stage-host');
              nestedHost.classList.remove('ttnow-media-host');
            }
          }
        }
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ttnow-download-btn';
          btn.setAttribute('aria-label', 'Open TikTok-Now Downloader');
          btn.title = 'Open TikTok-Now Downloader';
          btn.innerHTML =
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M12 3v12 m-5-5 5 5 5-5 M5 20h14"/></svg>';
          btn.addEventListener('contextmenu', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
          });
          stage.appendChild(btn);
        }
        positionStageDownloadButton(stage, btn, sr);
        _stageTargetMedia.set(btn, { stage: stage, media: targetMedia });
      }

      function scanStageButtons() {
        if (!isTikTokPage) return;
        if (state.settings.borderlessTitlebar && document.body && !document.getElementById('ttnow-titlebar-overlay')) {
          syncTitlebarOverlay();
        }
        if (window.__tiktoknow_is_dm() || !state.settings.showDownloadButton) {
          removeAllStageButtons();
          return;
        }
        var videos = document.querySelectorAll('video');
        for (var i = 0; i < videos.length; i++) {
          setupVideoListeners(videos[i]);
          var vStage = findVideoStageHost(videos[i]);
          if (vStage) mountStageDownloadButton(vStage, videos[i]);
        }
        var imgs = document.querySelectorAll('img');
        for (var j = 0; j < imgs.length; j++) {
          var im = imgs[j];
          if (im.closest('header, nav, [class*="Comment"], [class*="SideNav"], [class*="Avatar"], [data-e2e*="avatar"], .ttnow-media-host, [data-ttnow-stage-host="1"]')) continue;
          if (!im.closest('main, [role="dialog"], [class*="DivBrowserModeContainer"]')) continue;
          var iStage = findImageStageHost(im);
          if (iStage) mountStageDownloadButton(iStage, pickVisibleImageInStage(iStage) || im);
        }
        var existingBtns = document.querySelectorAll('.ttnow-download-btn');
        for (var k = 0; k < existingBtns.length; k++) {
          var btn = existingBtns[k];
          var st = btn.parentElement;
          var sr = st && st.isConnected ? st.getBoundingClientRect() : null;
          if (!st || !st.isConnected || !st.querySelector('video, img') || !sr || sr.width < 180 || sr.height < 150) {
            btn.remove();
            if (st) {
              st.removeAttribute('data-ttnow-stage-host');
              st.classList.remove('ttnow-media-host');
            }
          } else {
            positionStageDownloadButton(st, btn, sr);
            var meta = _stageTargetMedia.get(btn);
            if (meta && meta.media instanceof HTMLImageElement) {
              var activeImg = pickVisibleImageInStage(st);
              if (activeImg) _stageTargetMedia.set(btn, { stage: st, media: activeImg });
            }
          }
        }
      }

      // ── Downloader Extraction & Bridge ───────────────────────────────────
      function videoIdFromUrl(url) {
        var m = String(url || '').match(/\/(?:video|photo)\/(\d{15,22})/i);
        return m ? m[1] : '';
      }

      function normalizeTikTokPostUrl(url) {
        var raw = String(url || '').trim();
        if (!raw) return '';
        try {
          var u = new URL(raw, window.location.href);
          if (u.hostname === 'tiktok.com' || u.hostname.endsWith('.tiktok.com')) {
            return u.origin + u.pathname;
          }
        } catch (_) {}
        return '';
      }

      function findPostContainerForMedia(mediaEl) {
        if (!mediaEl || !mediaEl.closest) return null;
        return mediaEl.closest('[data-e2e="recommend-list-item-container"], [data-e2e="browse-video"], [data-e2e="user-post-item"], [class*="DivItemContainer"], [class*="DivBrowserModeContainer"], article') || mediaEl.parentElement;
      }

      function postUrlForMedia(mediaEl) {
        var container = findPostContainerForMedia(mediaEl);
        if (container) {
          var link = container.querySelector('a[href*="/video/"], a[href*="/photo/"]');
          if (link && link.href) {
            var u = normalizeTikTokPostUrl(link.href);
            if (videoIdFromUrl(u)) return u;
          }
        }
        var cur = normalizeTikTokPostUrl(window.location.href);
        return videoIdFromUrl(cur) ? cur : '';
      }

      function idFromXgAttribute(val) {
        var s = String(val || '').trim();
        if (!s) return '';
        var m = s.match(/(?:^|-)(\d{15,22})$/);
        return m ? m[1] : '';
      }

      function extractVideoIdFromStageDom(stage, mediaEl, container) {
        var scopes = [stage, mediaEl && mediaEl.parentElement, container];
        for (var s = 0; s < scopes.length; s++) {
          var sc = scopes[s];
          if (!(sc instanceof Element)) continue;
          var link = sc.querySelector('a[href*="/video/"], a[href*="/photo/"]');
          if (link && link.href) {
            var lid = videoIdFromUrl(link.href);
            if (lid) return lid;
          }
          var ownId = idFromXgAttribute(sc.id) || idFromXgAttribute(sc.getAttribute('data-xgplayerid'));
          if (ownId) return ownId;
          var xg = sc.querySelector('[id^="xgwrapper-"], [data-xgplayerid]');
          if (xg) {
            var xid = idFromXgAttribute(xg.id) || idFromXgAttribute(xg.getAttribute('data-xgplayerid'));
            if (xid) return xid;
          }
        }
        for (var el = mediaEl || stage; el instanceof Element; el = el.parentElement) {
          var aid = idFromXgAttribute(el.id) || idFromXgAttribute(el.getAttribute('data-xgplayerid'));
          if (aid) return aid;
          if (el === container) break;
        }
        return '';
      }

      function extractFromRehydration(targetId) {
        try {
          var u = window.__UNIVERSAL_DATA_FOR_REHYDRATION__;
          var scope = u && u.__DEFAULT_SCOPE__;
          if (scope) {
            var detailNode = scope['webapp.video-detail'] || scope['webapp.photo-detail'];
            var detail = detailNode && detailNode.itemInfo && detailNode.itemInfo.itemStruct;
            if (detail && (!targetId || String(detail.id) === targetId)) {
              return JSON.stringify(detail);
            }
            var scopeKeys = Object.keys(scope);
            for (var i = 0; i < scopeKeys.length; i++) {
              var sec = scope[scopeKeys[i]];
              if (sec && Array.isArray(sec.itemList)) {
                for (var j = 0; j < sec.itemList.length; j++) {
                  var item = sec.itemList[j];
                  if (item && (!targetId || String(item.id || item.aweme_id || '') === targetId)) {
                    return JSON.stringify(item);
                  }
                }
              }
            }
          }
          if (window.SIGI_STATE && window.SIGI_STATE.ItemModule) {
            if (targetId && window.SIGI_STATE.ItemModule[targetId]) {
              return JSON.stringify(window.SIGI_STATE.ItemModule[targetId]);
            }
          }
        } catch (_) {}
        return '';
      }

      function findReactKeyOnElement(el) {
        var keys;
        try { keys = Object.keys(el); } catch (_) { return ''; }
        var propsKey = '';
        for (var i = 0; i < keys.length; i++) {
          if (keys[i].indexOf('__reactFiber$') === 0) return keys[i];
          if (!propsKey && keys[i].indexOf('__reactProps$') === 0) propsKey = keys[i];
        }
        return propsKey;
      }

      function extractVideoIdFromReactFiber(anchorEl) {
        if (!(anchorEl instanceof Element)) return '';
        try {
          var pickId = function (obj) {
            if (!obj || typeof obj !== 'object') return '';
            var candidates = [
              obj.id, obj.itemId, obj.awemeId, obj.aweme_id, obj.videoId,
              obj.videoSource && obj.videoSource.id,
              obj.itemInfo && obj.itemInfo.itemStruct && (obj.itemInfo.itemStruct.id || obj.itemInfo.itemStruct.aweme_id),
              obj.itemStruct && (obj.itemStruct.id || obj.itemStruct.aweme_id),
              obj.item && (obj.item.id || obj.item.aweme_id),
              obj.data && (obj.data.id || obj.data.aweme_id)
            ];
            for (var c = 0; c < candidates.length; c++) {
              var v = String(candidates[c] || '');
              if (/^\d{15,22}$/.test(v)) return v;
            }
            return '';
          };
          for (var el = anchorEl, hop = 0; el && hop < 12; el = el.parentElement, hop++) {
            var fKey = findReactKeyOnElement(el);
            if (!fKey) continue;
            var fib = el[fKey];
            if (fKey.indexOf('__reactProps$') === 0) {
              var direct = pickId(fib);
              if (direct) return direct;
              continue;
            }
            for (var depth = 0; fib && depth < 35; depth++, fib = fib.return) {
              var hit = pickId(fib.memoizedProps) || pickId(fib.pendingProps);
              if (hit) return hit;
            }
          }
        } catch (_) {}
        return '';
      }

      function extractFromReactFiber(anchorEl, targetId) {
        if (!(anchorEl instanceof Element)) return '';
        try {
          var seen = new Set();
          var looksLikeAweme = function (obj) {
            if (!obj || typeof obj !== 'object') return false;
            var id = String(obj.id || obj.aweme_id || '');
            if (!/^\d{15,22}$/.test(id)) return false;
            if (targetId && id !== targetId) return false;
            return Boolean(obj.video || obj.imagePost || obj.image_post_info || obj.desc || obj.author);
          };
          var bfs = function (root) {
            var q = [{ v: root, d: 0 }];
            var count = 0;
            while (q.length && count < 100) {
              var cur = q.shift();
              var v = cur.v;
              if (!v || typeof v !== 'object' || v === window || seen.has(v) || cur.d > 6) continue;
              seen.add(v);
              count++;
              if (looksLikeAweme(v)) return v;
              var keys;
              try { keys = Object.keys(v); } catch (_) { continue; }
              for (var i = 0; i < Math.min(keys.length, 32); i++) {
                var k = keys[i];
                if (k === 'return' || k === 'child' || k === 'sibling' || k === '_owner' || k === 'stateNode') continue;
                try { q.push({ v: v[k], d: cur.d + 1 }); } catch (_) {}
              }
            }
            return null;
          };
          for (var el = anchorEl, hop = 0; el && hop < 12; el = el.parentElement, hop++) {
            var fKey = findReactKeyOnElement(el);
            if (!fKey) continue;
            var fib = el[fKey];
            if (fKey.indexOf('__reactProps$') === 0) {
              var pHit = bfs(fib);
              if (pHit) return JSON.stringify(pHit);
              continue;
            }
            for (var depth = 0; fib && depth < 35; depth++, fib = fib.return) {
              var hit = bfs(fib.memoizedProps || fib.pendingProps || fib);
              if (hit) return JSON.stringify(hit);
            }
          }
        } catch (_) {}
        return '';
      }

      function extractAuthorUsernameFromContainer(container) {
        if (!(container instanceof Element)) return '';
        var authorEl = container.querySelector('[data-e2e="video-author-uniqueid"], [data-e2e="browse-username"], a[href^="/@"]');
        if (!authorEl) return '';
        var href = authorEl.getAttribute && authorEl.getAttribute('href');
        if (href) {
          var hm = String(href).match(/^\/@([^/?#]+)/);
          if (hm && hm[1] && hm[1] !== 'i') return hm[1].trim();
        }
        var raw = String(authorEl.textContent || '').replace(/^@/, '').trim();
        return raw && raw !== 'i' ? raw : '';
      }

      function isPlaceholderMediaUrl(url) {
        return /tiktok_web_login_static|\/webapp-desktop\/playback\d*\.mp4/i.test(String(url || ''));
      }

      function extractSeedFromDom(container, mediaEl, postUrl, videoIdOverride) {
        var scope = container || (mediaEl && mediaEl.parentElement) || null;
        if (!scope) return '';
        var isPhotoUrl = /\/photo\//i.test(String(postUrl || ''));
        var items = [];
        var seen = new Set();
        if (!isPhotoUrl) {
          var vids = scope.querySelectorAll('video');
          for (var i = 0; i < vids.length; i++) {
            var v = vids[i];
            var src = v.currentSrc || v.src || (v.querySelector('source') && v.querySelector('source').src) || '';
            if (src && /^https?:\/\//i.test(src) && !isPlaceholderMediaUrl(src) && !seen.has(src)) {
              seen.add(src);
              items.push({ kind: 'video', thumbnailUrl: v.poster || '', urls: [src] });
            }
          }
        }
        if (!items.length) {
          var imgs = scope.querySelectorAll('img');
          for (var j = 0; j < imgs.length; j++) {
            var im = imgs[j];
            if (!isPostImage(im)) continue;
            var isrc = im.currentSrc || im.src || '';
            if (isrc && /^https?:\/\//i.test(isrc) && !seen.has(isrc)) {
              seen.add(isrc);
              items.push({ kind: 'image', thumbnailUrl: isrc, urls: [isrc] });
            }
          }
        }
        var captionEl = scope.querySelector('[data-e2e="video-desc"], [data-e2e="browse-video-desc"]');
        var username = extractAuthorUsernameFromContainer(scope);
        var id = videoIdOverride || videoIdFromUrl(postUrl);
        if (!items.length && !id) return '';
        try {
          return JSON.stringify({
            ttnowSeed: true,
            videoId: id,
            username: username,
            postUrl: postUrl || '',
            caption: captionEl ? (captionEl.textContent || '').trim() : '',
            items: items
          });
        } catch (_) {
          return '';
        }
      }

      async function openNativeDownloader(initialUrl, targetMedia, stage) {
        var container = findPostContainerForMedia(targetMedia || stage);
        var initNorm = normalizeTikTokPostUrl(initialUrl);
        var detectedUrl = (videoIdFromUrl(initNorm) ? initNorm : '')
          || (targetMedia ? postUrlForMedia(targetMedia) : '')
          || (stage ? postUrlForMedia(stage) : '')
          || '';
        var id = videoIdFromUrl(detectedUrl)
          || extractVideoIdFromStageDom(stage, targetMedia, container)
          || extractVideoIdFromReactFiber(targetMedia || stage || container)
          || videoIdFromUrl(window.location.href)
          || '';

        var payloadJson = getCachedTikTokItem(id)
          || extractFromRehydration(id)
          || extractFromReactFiber(targetMedia || stage || container, id)
          || '';

        var parsedUser = '';
        var parsedIsPhoto = false;
        if (payloadJson) {
          try {
            var parsed = JSON.parse(payloadJson);
            if (parsed && typeof parsed === 'object') {
              if (!id) {
                var pid = String(parsed.id || parsed.aweme_id || parsed.videoId || '');
                if (/^\d{15,22}$/.test(pid)) id = pid;
              }
              parsedUser = String(
                (parsed.author && parsed.author.uniqueId) ||
                parsed.authorUniqueId ||
                parsed.username ||
                ''
              ).replace(/^@/, '').trim();
              parsedIsPhoto = Boolean(parsed.imagePost || parsed.image_post_info);
            }
          } catch (_) {}
        }

        if (!parsedUser) {
          parsedUser = extractAuthorUsernameFromContainer(container);
        }
        if (id && !videoIdFromUrl(detectedUrl)) {
          detectedUrl = 'https://www.tiktok.com/@' + (parsedUser || 'i') + '/' + (parsedIsPhoto ? 'photo' : 'video') + '/' + id;
        }
        if (!payloadJson) {
          payloadJson = extractSeedFromDom(container, targetMedia, detectedUrl, id) || '';
        }

        var itemHint = '';
        if (targetMedia instanceof HTMLImageElement) {
          itemHint = targetMedia.currentSrc || targetMedia.src || '';
        } else if (targetMedia instanceof HTMLVideoElement) {
          itemHint = targetMedia.poster || '';
        }

        if (!getInvoke()) {
          showToast('TikTok-Now Downloader bridge unavailable');
          return false;
        }
        try {
          await nativeInvoke('open_downloader_window', {
            url: detectedUrl || null,
            payloadJson: payloadJson || null,
            itemIndex: null,
            itemHint: itemHint || null
          });
          return true;
        } catch (err) {
          var reason = (err && (err.message || (typeof err === 'string' ? err : String(err)))) || '';
          try { console.error('[TikTok-Now] open_downloader_window failed:', err); } catch (_) {}
          showToast(reason
            ? ('Could not open TikTok-Now Downloader: ' + reason)
            : 'Could not open TikTok-Now Downloader');
          return false;
        }
      }

      async function probePostForDownloader(requestId, targetUrl) {
        if (!requestId || !getInvoke()) return false;
        var safeUrl = '';
        if (targetUrl) {
          try {
            var parsedTarget = new URL(String(targetUrl));
            var host = parsedTarget.hostname.toLowerCase();
            if (parsedTarget.protocol === 'https:' && (host === 'tiktok.com' || host.endsWith('.tiktok.com'))) {
              safeUrl = parsedTarget.href;
            }
          } catch (_) {}
        }
        var id = videoIdFromUrl(safeUrl);
        var payloadJson = getCachedTikTokItem(id) || extractFromRehydration(id) || '';
        if (!payloadJson && id && typeof window.fetch === 'function') {
          try {
            var apiRes = await window.fetch('https://www.tiktok.com/api/item/detail/?itemId=' + encodeURIComponent(id), {
              credentials: 'include'
            });
            if (apiRes.ok) {
              var txt = (await apiRes.text()).trim();
              if (txt.charAt(0) === '{' || txt.charAt(0) === '[') {
                ingestTikTokJsonText(txt);
                payloadJson = getCachedTikTokItem(id) || txt;
              }
            }
          } catch (_) {}
        }
        if (!payloadJson && safeUrl && typeof window.fetch === 'function') {
          try {
            var pageRes = await window.fetch(safeUrl, { credentials: 'include' });
            if (pageRes.ok) payloadJson = await pageRes.text();
          } catch (_) {}
        }
        try {
          await nativeInvoke('submit_downloader_probe', {
            requestId: requestId,
            payloadJson: payloadJson || ''
          });
          return true;
        } catch (_) {
          return false;
        }
      }

      window.__tiktoknowTools = {
        openDownloader: openNativeDownloader,
        probePostForDownloader: probePostForDownloader
      };

      // ── Download Button Pointer Isolation (Triggers on click only!) ──────
      function downloadButtonFromEvent(target, x, y) {
        if (target && target.closest) {
          var direct = target.closest('.ttnow-download-btn');
          if (direct) return direct;
        }
        if (typeof document.elementsFromPoint === 'function' && Number.isFinite(x) && Number.isFinite(y)) {
          var els = document.elementsFromPoint(x, y);
          for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el) continue;
            var b = el.closest && el.closest('.ttnow-download-btn');
            if (b) return b;
            if ((el.closest && el.closest('#ttnow-titlebar-overlay, .ttnow-settings-modal, #__tiktoknow_about'))
              || (el.matches && el.matches('[role="dialog"]'))) {
              return null;
            }
          }
        }
        return null;
      }

      var _activeDownloadPressId = null;
      var _activeDownloadMouse = false;

      window.addEventListener('pointerdown', function (e) {
        var btn = downloadButtonFromEvent(e.target, e.clientX, e.clientY);
        if (!btn) return;
        markUserActive();
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        e.stopImmediatePropagation();
        _activeDownloadPressId = e.pointerId;
      }, true);

      window.addEventListener('pointerup', function (e) {
        var wasPress = _activeDownloadPressId !== null && e.pointerId === _activeDownloadPressId;
        if (wasPress) _activeDownloadPressId = null;
        if (!wasPress && !downloadButtonFromEvent(e.target, e.clientX, e.clientY)) return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        e.stopImmediatePropagation();
      }, true);

      window.addEventListener('mousedown', function (e) {
        var btn = downloadButtonFromEvent(e.target, e.clientX, e.clientY);
        if (!btn) return;
        _activeDownloadMouse = true;
        e.stopPropagation();
        e.stopImmediatePropagation();
      }, true);

      window.addEventListener('mouseup', function (e) {
        var wasMouse = _activeDownloadMouse;
        _activeDownloadMouse = false;
        if (!wasMouse && !downloadButtonFromEvent(e.target, e.clientX, e.clientY)) return;
        e.stopPropagation();
        e.stopImmediatePropagation();
      }, true);

      window.addEventListener('pointercancel', function (e) {
        if (_activeDownloadPressId !== null && e.pointerId === _activeDownloadPressId) {
          _activeDownloadPressId = null;
        }
        _activeDownloadMouse = false;
      }, true);

      window.addEventListener('blur', function () {
        _activeDownloadPressId = null;
        _activeDownloadMouse = false;
      });

      window.addEventListener('dblclick', function (e) {
        if (downloadButtonFromEvent(e.target, e.clientX, e.clientY)) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      }, true);

      window.addEventListener('click', function (e) {
        var btn = downloadButtonFromEvent(e.target, e.clientX, e.clientY);
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        var meta = _stageTargetMedia.get(btn);
        var liveStage = (meta && meta.stage && meta.stage.isConnected) ? meta.stage : btn.parentElement;
        var liveMedia = (liveStage && meta && meta.media instanceof HTMLImageElement)
          ? (pickVisibleImageInStage(liveStage) || meta.media)
          : ((meta && meta.media && meta.media.isConnected && liveStage && liveStage.contains(meta.media))
            ? meta.media
            : (liveStage ? liveStage.querySelector('video, img') : null));
        openNativeDownloader('', liveMedia, liveStage);
      }, true);

      // ── 5c. Photo-post Drag Navigation (Exempts .ttnow-download-btn!) ─────
      var CAROUSEL_DRAG_THRESHOLD = 60;
      var CAROUSEL_CLAIM_PX = 6;
      var _carouselDrag = null;
      var _suppressClickUntil = 0;
      var _suppressClickWrap = null;

      function findEdgeButtons(wrap, r) {
        var buttons = wrap.querySelectorAll('button');
        var leftBtn = null, rightBtn = null;
        for (var j = 0; j < buttons.length; j++) {
          if (buttons[j].closest('.ttnow-download-btn')) continue;
          var br = buttons[j].getBoundingClientRect();
          if (br.width === 0 || br.height === 0) continue;
          var insideX = br.left >= r.left - 10 && br.right <= r.right + 10;
          var vCentered = Math.abs((br.top + br.height / 2) - (r.top + r.height / 2)) <= r.height / 2;
          if (!insideX || !vCentered) continue;
          if (br.right < r.left + r.width / 2 && br.left < r.left + r.width * 0.35) leftBtn = buttons[j];
          if (br.left > r.left + r.width / 2 && br.right > r.right - r.width * 0.35) rightBtn = buttons[j];
        }
        return (leftBtn && rightBtn) ? { next: rightBtn, prev: leftBtn } : null;
      }

      function findCarouselTrack(wrap) {
        var t = wrap.querySelector('[style*="transform"]');
        if (t && t.querySelectorAll('img').length >= 2) return t;
        var cands = wrap.querySelectorAll('div');
        for (var i = 0; i < cands.length; i++) {
          var c = cands[i];
          if (c.querySelectorAll('img').length >= 2 && (c.style.transform || c.style.transition)) return c;
        }
        return null;
      }

      function findPhotoContext(target) {
        var el = target;
        for (var depth = 0; el && depth < 8; depth++, el = el.parentElement) {
          if (!el.querySelectorAll || el === document.body || el === document.documentElement) continue;
          var next = el.querySelector('[data-e2e="arrow-next"]');
          var prev = el.querySelector('[data-e2e="arrow-prev"]');
          if (next && prev) {
            return { wrap: el, next: next, prev: prev, track: findCarouselTrack(el), single: false };
          }
          if (el.querySelector('video')) return null;
          var imgs = el.querySelectorAll('img');
          var big = 0;
          for (var i = 0; i < imgs.length; i++) {
            if ((imgs[i].naturalWidth || imgs[i].width || 0) >= 200) big++;
          }
          var r = el.getBoundingClientRect();
          if (r.width > 0 && (r.width < 200 || r.height < 150)) continue;
          if (imgs.length >= 2) {
            if (r.width > 0 && big < 2) continue;
            var fb = findEdgeButtons(el, r);
            if (fb) return { wrap: el, next: fb.next, prev: fb.prev, track: findCarouselTrack(el), single: false };
            continue;
          }
          if (r.width > 0 && big < 1) continue;
          if (imgs.length < 1) continue;
          return { wrap: el, next: null, prev: null, track: null, single: true };
        }
        return null;
      }

      document.addEventListener('pointerdown', function (e) {
        if (window.__tiktoknow_is_dm() || state.settingsModal || _carouselDrag) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target && e.target.closest &&
          e.target.closest('.ttnow-download-btn, #ttnow-titlebar-overlay, .ttnow-settings-modal, a, button, [role="button"], input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
        var ctx = findPhotoContext(e.target);
        if (!ctx || ctx.single) return;
        _carouselDrag = {
          ctx: ctx,
          pointerId: e.pointerId,
          startX: e.clientX, startY: e.clientY,
          dx: 0, dy: 0, active: false, bailed: false, moved: false,
          savedTranslate: ctx.track ? ctx.track.style.translate : '',
          savedTransition: ctx.track ? ctx.track.style.transition : ''
        };
      }, true);

      document.addEventListener('pointermove', function (e) {
        if (!_carouselDrag || (e.pointerId !== undefined && e.pointerId !== _carouselDrag.pointerId)) return;
        var d = _carouselDrag;
        if (d.bailed) return;
        d.dx = e.clientX - d.startX;
        d.dy = e.clientY - d.startY;
        if (Math.abs(d.dx) + Math.abs(d.dy) > 6) d.moved = true;
        if (!d.active) {
          if (Math.abs(d.dy) > 14 && Math.abs(d.dy) > Math.abs(d.dx)) {
            d.bailed = true;
            return;
          }
          if (Math.abs(d.dx) <= CAROUSEL_CLAIM_PX || Math.abs(d.dx) <= Math.abs(d.dy)) return;
          d.active = true;
        }
        e.preventDefault();
        if (d.ctx.track) {
          d.ctx.track.style.transition = 'none';
          // Use standalone CSS `translate` so TikTok's `transform: translateX(-N00%)` slide offset is preserved.
          d.ctx.track.style.translate = d.dx + 'px 0';
        }
      }, true);

      function resetCarouselDrag() {
        if (!_carouselDrag) return null;
        var d = _carouselDrag;
        _carouselDrag = null;
        if (d.ctx.track) {
          d.ctx.track.style.translate = d.savedTranslate;
          d.ctx.track.style.transition = d.savedTransition;
        }
        return d;
      }

      document.addEventListener('pointerup', function (e) {
        if (!_carouselDrag || (e.pointerId !== undefined && e.pointerId !== _carouselDrag.pointerId)) return;
        var d = resetCarouselDrag();
        if (!d) return;
        if (d.bailed || !d.active || Math.abs(d.dx) < CAROUSEL_DRAG_THRESHOLD) {
          if (d.moved) { _suppressClickUntil = Date.now() + 400; _suppressClickWrap = d.ctx.wrap; }
          return;
        }
        if (d.dx < 0 && d.ctx.next) d.ctx.next.click();
        else if (d.dx > 0 && d.ctx.prev) d.ctx.prev.click();
        if (d.moved) { _suppressClickUntil = Date.now() + 400; _suppressClickWrap = d.ctx.wrap; }
      }, true);

      document.addEventListener('pointercancel', function (e) {
        if (_carouselDrag && (e.pointerId === undefined || e.pointerId === _carouselDrag.pointerId)) {
          resetCarouselDrag();
        }
      }, true);
      window.addEventListener('blur', resetCarouselDrag);

      document.addEventListener('click', function (e) {
        if (e.target && e.target.closest &&
          e.target.closest('.ttnow-download-btn, [data-e2e="arrow-prev"], [data-e2e="arrow-next"]')) return;
        if (Date.now() < _suppressClickUntil && _suppressClickWrap &&
          e.target && _suppressClickWrap.contains(e.target)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);

      // ── Unified Debounced MutationObserver (Zero full-page innerText) ────
      var _scanTimer = null;
      var _lastScrollScanAt = 0;
      function scheduleStageScan(delayMs) {
        if (_scanTimer !== null) return;
        var base = isLinuxWebKitRuntime() ? 450 : 140;
        var wait = typeof delayMs === 'number' ? delayMs : base;
        if (Date.now() - _lastScrollScanAt < 300) {
          wait = Math.max(wait, isLinuxWebKitRuntime() ? 500 : 250);
        }
        _scanTimer = setTimeout(function () {
          _scanTimer = null;
          _lastScrollScanAt = Date.now();
          scanStageButtons();
        }, wait);
      }

      new MutationObserver(function (mutations) {
        var needsScan = false;
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (node.nodeType !== 1) continue;
            if (node.id === 'tiktok-now-toast' || (node.classList && node.classList.contains('ttnow-download-btn'))) continue;
            if (node.tagName === 'VIDEO') {
              setupVideoListeners(node);
              needsScan = true;
            } else if (node.tagName === 'IMG') {
              if (!node.closest || !node.closest('header, nav, [class*="Comment"], [class*="SideNav"], [class*="Avatar"], [data-e2e*="avatar"]')) {
                needsScan = true;
              }
            } else if (node.querySelector) {
              if (node.querySelector('video, img')) needsScan = true;
              if (!_lastReportedHandle && checkAuthToastNodes(node)) {
                var handle = getTikTokUserHandle();
                var nextTitle = handle ? ('TIKTOKNOW:' + handle) : 'TIKTOKNOW_LOGGED_IN';
                if (document.title !== nextTitle) document.title = nextTitle;
              }
            }
          }
        }
        if (needsScan) scheduleStageScan();
      }).observe(document.documentElement, { childList: true, subtree: true });

      window.addEventListener('scroll', function (e) {
        if (e.target && e.target.closest && e.target.closest('[class*="Comment"], [class*="Message"]')) return;
        scheduleStageScan();
      }, { capture: true, passive: true });
      window.addEventListener('resize', function () {
        scheduleStageScan();
      }, { passive: true });

      if (document.readyState === 'complete') {
        scanStageButtons();
      } else {
        window.addEventListener('load', scanStageButtons, { once: true });
      }

      // ── 5b. Pause-on-Minimize & Resume-on-Restore ────────────────────────
      window.__onWindowHidden = function () {
        var v = window.__tiktoknowActiveVideo();
        var wasPlaying = !!(v && !v.paused);
        var activeAudios = Array.from(document.querySelectorAll('audio')).filter(function (a) { return !a.paused; });
        if (activeAudios.length > 0) _playingAudios = activeAudios;
        // OR-preserve so repeated hide calls cannot clobber resume state.
        _resumeOnVisible = _resumeOnVisible || _intendedPlaying || wasPlaying || activeAudios.length > 0;
        window.pauseAllVideos();
        if (wasPlaying && v && !window.__tiktoknow_is_dm()) {
          _wasMutedBeforeHide = v.muted;
          _mutedByHide = !v.muted;
          if (!v.muted) setVideoMutedSynced(v, true);
        }
      };

      window.__resumeIfNeeded = function () {
        if (!_resumeOnVisible) return;
        _resumeOnVisible = false;
        var audios = _playingAudios;
        _playingAudios = [];
        if (window.__tiktoknow_is_dm() || state.settingsModal) {
          _mutedByHide = false;
          return;
        }
        var v = activeVideo && activeVideo.isConnected ? activeVideo : findActiveOnScreenVideo();
        if (_mutedByHide) {
          if (v) setVideoMutedSynced(v, shouldKeepVideoMuted(v) ? true : _wasMutedBeforeHide);
          _mutedByHide = false;
        }
        audios.forEach(function (a) {
          if (a.isConnected && a.paused) {
            var p = a.play();
            if (p && p.catch) p.catch(function () {});
          }
        });
        if (v && v.paused && !(v.dataset && v.dataset.ttnowUserPaused === '1')) {
          var p2 = v.play();
          if (p2 && p2.catch) p2.catch(function () {});
        }
      };

      window.__tiktoknowPauseReport = function () {
        var v = activeVideo || document.querySelector('video');
        var media = document.querySelectorAll('video, audio').length;
        return JSON.stringify({
          media: media,
          active: v ? {
            paused: v.paused,
            muted: v.muted,
            time: Math.round((v.currentTime || 0) * 10) / 10
          } : null,
          intended: _intendedPlaying,
          resumeFlag: _resumeOnVisible,
          isDM: window.__tiktoknow_is_dm()
        });
      };

      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          window.__onWindowHidden();
        } else {
          window.__resumeIfNeeded();
          reportThemeBackground(false);
          window.__tiktoknowEnsureForegroundAudio();
        }
        syncPollTick();
      });

      // ── Theme Background Sync (TTNOWBG:r,g,b) ────────────────────────────
      var _lastThemeBgKey = null;
      function reportThemeBackground(force) {
        try {
          if (!isTikTokPage) return;
          if (!force && document.hidden) return;
          var body = document.body;
          if (!body) return;
          var bg = getComputedStyle(body).backgroundColor;
          if (!bg) return;
          var alpha = bg.match(/^rgba\([^)]*,\s*([\d.]+)\)$/);
          if (alpha && parseFloat(alpha[1]) < 1) return;
          var m = bg.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
          if (!m) return;
          var key = m[1] + ',' + m[2] + ',' + m[3];
          if (key === _lastThemeBgKey) return;
          _lastThemeBgKey = key;
          document.title = 'TTNOWBG:' + key;
        } catch (_) {}
      }
      [400, 1500, 4000].forEach(function (ms) {
        setTimeout(function () { reportThemeBackground(false); }, ms);
      });

      // ── Playback Helpers ─────────────────────────────────────────────────
      window.pauseAllVideos = function () {
        document.querySelectorAll('video, audio').forEach(function (m) {
          if (!m.paused) m.pause();
        });
      };

      window.togglePlayPause = function () {
        if (window.__tiktoknow_is_dm()) return;
        var v = window.__tiktoknowActiveVideo() || activeVideo || document.querySelector('video');
        if (!v) return;
        if (v.paused) {
          delete v.dataset.ttnowUserPaused;
          var p = v.play();
          if (p && p.catch) p.catch(function () {});
          _intendedPlaying = true;
        } else {
          v.dataset.ttnowUserPaused = '1';
          v.pause();
          _intendedPlaying = false;
        }
      };

      window.toggleMute = function () {
        var v = window.__tiktoknowActiveVideo() || activeVideo || document.querySelector('video');
        if (v) {
          var nextMuted = !v.muted;
          state.userAudioPreference = nextMuted ? 'muted' : 'unmuted';
          v.dataset.ttnowUserAudio = '1';
          if (nextMuted) v.dataset.ttnowUserMuted = '1';
          else delete v.dataset.ttnowUserMuted;
          setVideoMutedSynced(v, nextMuted);
          if (!nextMuted && (v.volume || 0) <= 0.005) setVideoVolumeSynced(v, 0.5);
          showToast(nextMuted ? 'Muted' : 'Unmuted');
        }
      };

      window.seekBy = function (delta) {
        if (window.__tiktoknow_is_dm()) return;
        var v = window.__tiktoknowActiveVideo() || activeVideo || document.querySelector('video');
        if (!v) {
          var nextBtn = document.querySelector('[data-e2e="arrow-next"]');
          var prevBtn = document.querySelector('[data-e2e="arrow-prev"]');
          if (delta > 0 && nextBtn) nextBtn.click();
          else if (delta < 0 && prevBtn) prevBtn.click();
          return;
        }
        if (isFinite(v.duration)) {
          v.currentTime = Math.min(Math.max(0, v.currentTime + delta), v.duration);
        }
      };

      window.togglePip = function () {
        var v = window.__tiktoknowActiveVideo() || activeVideo || document.querySelector('video');
        if (!v) return;
        if (document.pictureInPictureElement) {
          document.exitPictureInPicture().catch(function () {});
        } else if (v.requestPictureInPicture) {
          v.requestPictureInPicture().catch(function () {});
        }
      };

      function triggerPngDownload(dataUrl) {
        var a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'tiktok-now-frame-' + Date.now() + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast('Frame captured');
      }

      window.captureFrame = function () {
        var v = window.__tiktoknowActiveVideo() || activeVideo || document.querySelector('video');
        if (!v || !v.videoWidth || !v.videoHeight) {
          showToast('No video frame available');
          return;
        }
        try {
          var c = document.createElement('canvas');
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          var ctx = c.getContext('2d');
          if (!ctx) { showToast('Canvas unavailable for frame capture'); return; }
          ctx.drawImage(v, 0, 0);
          triggerPngDownload(c.toDataURL('image/png'));
        } catch (_) {
          // CORS-tainted video element fallback: retry via temporary CORS-enabled clone at currentTime
          var src = v.currentSrc || v.src;
          if (!src || src.indexOf('blob:') === 0) {
            showToast('Frame capture blocked by TikTok CORS');
            return;
          }
          try {
            var tmp = document.createElement('video');
            tmp.crossOrigin = 'anonymous';
            tmp.muted = true;
            tmp.preload = 'auto';
            var done = false;
            var cleanup = function () {
              tmp.removeAttribute('src');
              tmp.load();
            };
            var drawTmp = function () {
              if (done) return;
              done = true;
              clearTimeout(timer);
              try {
                var c2 = document.createElement('canvas');
                c2.width = tmp.videoWidth || v.videoWidth;
                c2.height = tmp.videoHeight || v.videoHeight;
                var ctx2 = c2.getContext('2d');
                if (!ctx2) { showToast('Canvas unavailable for frame capture'); return; }
                ctx2.drawImage(tmp, 0, 0);
                triggerPngDownload(c2.toDataURL('image/png'));
              } catch (_) {
                showToast('Frame capture blocked by TikTok CORS');
              } finally {
                cleanup();
              }
            };
            var timer = setTimeout(function () {
              if (!done) {
                done = true;
                cleanup();
                showToast('Frame capture blocked by TikTok CORS');
              }
            }, 3500);
            tmp.addEventListener('seeked', drawTmp, { once: true });
            tmp.addEventListener('loadeddata', function () {
              var at = v.currentTime || 0;
              if (at <= 0.001) {
                drawTmp();
                return;
              }
              try { tmp.currentTime = at; } catch (_) { drawTmp(); }
            }, { once: true });
            tmp.addEventListener('error', function () {
              if (!done) {
                done = true;
                clearTimeout(timer);
                cleanup();
                showToast('Frame capture blocked by TikTok CORS');
              }
            }, { once: true });
            tmp.src = src;
          } catch (_) {
            showToast('Frame capture blocked by TikTok CORS');
          }
        }
      };

      window.copyCurrentUrl = function () {
        var url = window.location.href;
        function fallbackCopy(onDone) {
          var ta = document.createElement('textarea');
          ta.value = url;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          var ok = false;
          try { ok = document.execCommand('copy'); } catch (_) {}
          ta.remove();
          if (onDone) onDone(ok);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () {
            showToast('URL copied');
          }, function () {
            fallbackCopy(function (ok) {
              showToast(ok ? 'URL copied' : 'Copy blocked — select the address bar instead');
            });
          });
        } else {
          fallbackCopy(function (ok) {
            showToast(ok ? 'URL copied' : 'Copy blocked — select the address bar instead');
          });
        }
      };

      // ── 6. Native Desktop Navigation, Zoom & Settings Shortcuts ──────────
      function isTextField(el) {
        if (!el) return false;
        var tag = el.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (tag === 'INPUT') {
          var t = String(el.type || 'text').toLowerCase();
          return !/^(range|checkbox|radio|button|submit|reset)$/.test(t);
        }
        if (el.isContentEditable) return true;
        if (el.getAttribute) {
          var role = String(el.getAttribute('role') || '').toLowerCase();
          if (role === 'textbox' || role === 'searchbox' || role === 'combobox' || role === 'spinbutton' || role === 'slider') return true;
          if (el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '') return true;
        }
        return false;
      }

      function isInteractiveControl(el) {
        if (!el || !el.closest) return false;
        return Boolean(el.closest('button, a[href], [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="slider"]'));
      }

      function triggerZoom(action) {
        nativeInvoke('adjust_zoom', { action: action }).catch(function () {});
      }

      window.addEventListener('keydown', function (e) {
        if (e.isComposing) return;
        // Settings shortcut: Ctrl/Cmd + ,
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === ',') {
          e.preventDefault();
          openSettingsModal();
          return;
        }
        // Native Zoom shortcuts: Ctrl/Cmd + =/+/-/0
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          if (e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd') {
            e.preventDefault();
            triggerZoom('in');
            return;
          }
          if (e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract') {
            e.preventDefault();
            triggerZoom('out');
            return;
          }
          if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') {
            e.preventDefault();
            triggerZoom('reset');
            return;
          }
        }
        if (state.settingsModal) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.shiftKey && e.key !== '+') return;

        var ae = document.activeElement;
        if (isTextField(ae)) {
          if (e.key === 'Escape') { try { ae.blur(); } catch (_) {} }
          return;
        }

        var key = e.key.toLowerCase();
        var onControl = isInteractiveControl(ae);
        if (e.code === 'Space') {
          if (onControl || window.__tiktoknow_is_dm()) return;
          e.preventDefault();
          window.togglePlayPause();
          return;
        }
        if (key === 'd' || e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
          triggerZoom('in');
          return;
        }
        if (e.key === '-' || e.code === 'NumpadSubtract') {
          triggerZoom('out');
          return;
        }
        if (window.__tiktoknow_is_dm()) return;
        if (e.key === 'ArrowDown' || key === 'j') {
          if (onControl) return;
          e.preventDefault();
          window.scrollFeedBy(window.innerHeight * 0.85, 'auto');
        } else if (e.key === 'ArrowUp' || key === 'k') {
          if (onControl) return;
          e.preventDefault();
          window.scrollFeedBy(-window.innerHeight * 0.85, 'auto');
        } else if (e.key === 'ArrowLeft') {
          if (ae && ((ae.tagName === 'INPUT' && String(ae.type || '').toLowerCase() === 'range') || (ae.getAttribute && ae.getAttribute('role') === 'slider'))) return;
          window.seekBy(-5);
        } else if (e.key === 'ArrowRight') {
          if (ae && ((ae.tagName === 'INPUT' && String(ae.type || '').toLowerCase() === 'range') || (ae.getAttribute && ae.getAttribute('role') === 'slider'))) return;
          window.seekBy(5);
        } else if (key === 'm') {
          window.toggleMute();
        } else if (key === 'p') {
          window.togglePip();
        } else if (key === 's') {
          window.captureFrame();
        } else if (key === 'a') {
          // Preserve bare `A` for Auto-Scroll in TikTok-Now.
          window.toggleAutoScroll();
        }
      });

      // ── 6b. Settings, Appearance, Borderless Titlebar & Updater UI ───────
      function titlebarSvg(kind) {
        if (kind === 'minimize') {
          return '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true" style="pointer-events:none"><line x1="2" y1="6.5" x2="10" y2="6.5"/></svg>';
        }
        if (kind === 'restore') {
          return '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true" style="pointer-events:none"><rect x="1.5" y="4.5" width="6" height="6"/><path d="M4 4.5V1.5h6.5v6.5H7.5"/></svg>';
        }
        if (kind === 'maximize') {
          return '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true" style="pointer-events:none"><rect x="2" y="2" width="8" height="8" rx="0.6"/></svg>';
        }
        return '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true" style="pointer-events:none"><line x1="2.2" y1="2.2" x2="9.8" y2="9.8"/><line x1="9.8" y1="2.2" x2="2.2" y2="9.8"/></svg>';
      }

      function detectOverlayTheme() {
        try {
          var targets = [document.body, document.documentElement];
          for (var i = 0; i < targets.length; i++) {
            if (!targets[i]) continue;
            var bg = getComputedStyle(targets[i]).backgroundColor;
            var m = bg && bg.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\)/);
            if (!m) continue;
            if (m[4] !== undefined && parseFloat(m[4]) < 0.1) continue;
            var lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
            return lum > 160 ? 'light' : 'dark';
          }
        } catch (_) {}
        return 'dark';
      }

      function updateTitlebarMaxIcon(btn, maximized) {
        if (!btn) return;
        btn.dataset.maximized = maximized ? '1' : '0';
        var label = maximized ? 'Restore window' : 'Maximize window';
        btn.setAttribute('aria-label', label);
        btn.title = label;
        btn.innerHTML = titlebarSvg(maximized ? 'restore' : 'maximize');
      }

      function syncTitlebarMaxState() {
        var btn = document.getElementById('ttnow-titlebar-max');
        if (!btn || !getInvoke()) return;
        nativeInvoke('window_control', { action: 'is_maximized' }).then(function (res) {
          if (res && typeof res.maximized === 'boolean') updateTitlebarMaxIcon(btn, res.maximized);
        }).catch(function () {});
      }

      function syncTitlebarOverlay() {
        var existing = document.getElementById('ttnow-titlebar-overlay');
        if (!state.settings.borderlessTitlebar) {
          if (existing) {
            existing.remove();
            scheduleStageScan(30);
          }
          return;
        }
        if (!document.body) return;
        if (existing) {
          existing.setAttribute('data-theme', detectOverlayTheme());
          syncTitlebarMaxState();
          return;
        }
        var bar = document.createElement('div');
        bar.id = 'ttnow-titlebar-overlay';
        bar.setAttribute('data-theme', detectOverlayTheme());

        var drag = document.createElement('div');
        drag.className = 'ttnow-titlebar-drag';
        if (window.__ttnowIsElectron) {
          drag.setAttribute('data-electron-drag', '1');
        } else {
          drag.setAttribute('data-tauri-drag-region', '');
          drag.addEventListener('mousedown', function (ev) {
            if (ev.button === 0 && ev.detail === 1) {
              nativeInvoke('window_control', { action: 'drag' }).catch(function () {});
            }
          });
        }
        drag.addEventListener('dblclick', function () {
          nativeInvoke('window_control', { action: 'toggle_maximize' }).then(function (res) {
            if (res && typeof res.maximized === 'boolean') updateTitlebarMaxIcon(document.getElementById('ttnow-titlebar-max'), res.maximized);
          }).catch(function () {});
        });

        var controls = document.createElement('div');
        controls.className = 'ttnow-titlebar-controls';

        var minBtn = document.createElement('button');
        minBtn.type = 'button';
        minBtn.className = 'ttnow-titlebar-btn';
        minBtn.setAttribute('aria-label', 'Minimize window');
        minBtn.title = 'Minimize';
        minBtn.innerHTML = titlebarSvg('minimize');
        minBtn.addEventListener('click', function () {
          nativeInvoke('window_control', { action: 'minimize' }).catch(function () {});
        });

        var maxBtn = document.createElement('button');
        maxBtn.type = 'button';
        maxBtn.id = 'ttnow-titlebar-max';
        maxBtn.className = 'ttnow-titlebar-btn';
        updateTitlebarMaxIcon(maxBtn, false);
        maxBtn.addEventListener('click', function () {
          nativeInvoke('window_control', { action: 'toggle_maximize' }).then(function (res) {
            if (res && typeof res.maximized === 'boolean') updateTitlebarMaxIcon(maxBtn, res.maximized);
          }).catch(function () {});
        });

        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'ttnow-titlebar-btn ttnow-titlebar-btn--close';
        closeBtn.setAttribute('aria-label', 'Hide to tray');
        closeBtn.title = 'Hide to tray';
        closeBtn.innerHTML = titlebarSvg('close');
        closeBtn.addEventListener('click', function () {
          nativeInvoke('window_control', { action: 'close' }).catch(function () {});
        });

        controls.appendChild(minBtn);
        controls.appendChild(maxBtn);
        controls.appendChild(closeBtn);
        bar.appendChild(drag);
        bar.appendChild(controls);
        document.body.appendChild(bar);
        syncTitlebarMaxState();
        scheduleStageScan(30);

        if (!state.titlebarResizeBound) {
          state.titlebarResizeBound = true;
          window.addEventListener('resize', function () {
            if (!state.settings.borderlessTitlebar) return;
            if (state.titlebarResizeTimer) clearTimeout(state.titlebarResizeTimer);
            state.titlebarResizeTimer = setTimeout(function () {
              state.titlebarResizeTimer = null;
              syncTitlebarMaxState();
            }, 120);
          }, { passive: true });
        }
      }
      _ttnowSyncTitlebarRef = syncTitlebarOverlay;

      function applySettingsClasses() {
        var html = document.documentElement;
        var mode = state.settings.appearance || 'match';
        if (html) {
          html.classList.toggle('ttnow-hide-dl', !state.settings.showDownloadButton);
          html.classList.toggle('ttnow-borderless', Boolean(state.settings.borderlessTitlebar));
          html.setAttribute('data-ttnow-appearance', mode);
        }
        if (_ttnowPageLoaded && mode === 'match') {
          var darkCanvas = document.getElementById('tiktok-now-dark-canvas');
          if (darkCanvas) darkCanvas.remove();
        }
        if (!state.settings.showDownloadButton) removeAllStageButtons();
        else if (document.body) scheduleStageScan(60);
        if (!document.body && !state.settingsDomHooked) {
          state.settingsDomHooked = true;
          document.addEventListener('DOMContentLoaded', function () {
            syncTitlebarOverlay();
          }, { once: true });
        } else {
          syncTitlebarOverlay();
        }
      }

      function saveSettingsPatch(patch) {
        var prevSettings = Object.assign({}, state.settings);
        var prevAudioPref = state.userAudioPreference;
        var mutedByThis = [];
        var unmutedByThis = [];
        var keys = Object.keys(patch || {});
        var onlyTimestamp = keys.length === 1 && keys[0] === 'lastUpdateCheckAt';
        state.settings = normalizeSettings(Object.assign({}, state.settings, patch));
        if (Object.prototype.hasOwnProperty.call(patch, 'muteVideosByDefault')) {
          if (patch.muteVideosByDefault) {
            state.userAudioPreference = 'muted';
            document.querySelectorAll('video').forEach(function (v) {
              if (!v.muted) { mutedByThis.push(v); setVideoMutedSynced(v, true); }
            });
          } else if (state.userAudioPreference === 'muted') {
            state.userAudioPreference = 'auto';
          }
        }
        if (Object.prototype.hasOwnProperty.call(patch, 'muteAppAudio')) {
          if (patch.muteAppAudio) {
            document.querySelectorAll('video').forEach(function (v) {
              if (!v.muted) { mutedByThis.push(v); setVideoMutedSynced(v, true); }
            });
          } else {
            var active = window.__tiktoknowActiveVideo();
            if (active && active.muted && !shouldKeepVideoMuted(active)) {
              unmutedByThis.push(active);
              setVideoMutedSynced(active, false);
            }
          }
        }
        if (!onlyTimestamp) {
          applySettingsClasses();
          if (Object.prototype.hasOwnProperty.call(patch, 'appearance')) {
            reportThemeBackground(true);
          }
        }
        return nativeInvoke('update_settings', { patch: patch }).then(function (res) {
          if (res && res.settings) {
            state.settings = normalizeSettings(res.settings);
            if (!onlyTimestamp) applySettingsClasses();
          }
          return res;
        }).catch(function (err) {
          state.settings = prevSettings;
          state.userAudioPreference = prevAudioPref;
          mutedByThis.forEach(function (v) { setVideoMutedSynced(v, false); });
          unmutedByThis.forEach(function (v) { setVideoMutedSynced(v, true); });
          if (!onlyTimestamp) {
            applySettingsClasses();
            if (Object.prototype.hasOwnProperty.call(patch, 'appearance')) {
              reportThemeBackground(true);
            }
          }
          throw err;
        });
      }

      function stopAudioPolling() {
        if (state.audioPollTimer) {
          clearInterval(state.audioPollTimer);
          state.audioPollTimer = null;
        }
      }

      function closeSettingsModal() {
        stopAudioPolling();
        if (!state.settingsModal) return;
        var m = state.settingsModal;
        state.settingsModal = null;
        document.removeEventListener('keydown', m.onKey, true);
        m.overlay.remove();
        if (m.prevFocus && typeof m.prevFocus.focus === 'function') {
          try { m.prevFocus.focus({ preventScroll: true }); } catch (_) {}
        }
      }

      function openSettingsModal(opts) {
        if (state.settingsModal) {
          if (opts && opts.checkUpdates) {
            if (typeof state.settingsModal.selectTab === 'function') state.settingsModal.selectTab('updates');
            if (typeof state.settingsModal.runUpdateCheck === 'function') state.settingsModal.runUpdateCheck();
          }
          return;
        }
        if (!document.body) return;
        var prevFocus = document.activeElement;
        var overlay = document.createElement('div');
        overlay.className = 'ttnow-settings-modal';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'TikTok-Now Settings');
        overlay.setAttribute('data-open', '0');

        ['pointerdown', 'mousedown', 'mouseup', 'pointerup', 'dblclick'].forEach(function (evt) {
          overlay.addEventListener(evt, function (ev) { ev.stopPropagation(); });
        });
        overlay.addEventListener('contextmenu', function (ev) { ev.preventDefault(); ev.stopPropagation(); });
        overlay.addEventListener('wheel', function (ev) {
          if (ev.target === overlay) ev.preventDefault();
          ev.stopPropagation();
        }, { passive: false });
        overlay.addEventListener('click', function (ev) {
          ev.stopPropagation();
          if (ev.target === overlay) closeSettingsModal();
        });

        var panel = document.createElement('div');
        panel.className = 'ttnow-settings-panel';
        panel.setAttribute('tabindex', '-1');

        var rail = document.createElement('div');
        rail.className = 'ttnow-settings-rail';
        var title = document.createElement('h2');
        title.className = 'ttnow-settings-title';
        title.textContent = 'Settings';
        rail.appendChild(title);

        var nav = document.createElement('div');
        nav.className = 'ttnow-settings-nav';
        nav.setAttribute('role', 'tablist');
        nav.setAttribute('aria-label', 'Settings sections');
        rail.appendChild(nav);

        var mod = isMacPlatform() ? 'Cmd' : 'Ctrl';
        var railFoot = document.createElement('div');
        railFoot.className = 'ttnow-settings-rail-foot';
        railFoot.textContent = mod + '+, to open';
        rail.appendChild(railFoot);

        var main = document.createElement('div');
        main.className = 'ttnow-settings-main';
        var head = document.createElement('div');
        head.className = 'ttnow-settings-head';
        var paneTitle = document.createElement('h3');
        paneTitle.className = 'ttnow-settings-pane-title';
        paneTitle.textContent = 'General';
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'ttnow-settings-close';
        closeBtn.setAttribute('aria-label', 'Close Settings');
        closeBtn.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
        closeBtn.addEventListener('click', closeSettingsModal);
        head.appendChild(paneTitle);
        head.appendChild(closeBtn);
        main.appendChild(head);

        var body = document.createElement('div');
        body.className = 'ttnow-settings-body';
        main.appendChild(body);
        panel.appendChild(rail);
        panel.appendChild(main);

        var tabDefs = [
          { id: 'general', label: 'General', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>' },
          { id: 'audio', label: 'Audio', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>' },
          { id: 'appearance', label: 'Appearance', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' },
          { id: 'updates', label: 'Updates', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>' },
          { id: 'shortcuts', label: 'Shortcuts', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 10h2M11 10h2M16 10h2M7 14h10"/></svg>' }
        ];
        var panes = {};
        var tabBtns = {};

        function selectTab(id) {
          tabDefs.forEach(function (def) {
            var active = def.id === id;
            if (tabBtns[def.id]) tabBtns[def.id].setAttribute('aria-selected', active ? 'true' : 'false');
            if (panes[def.id]) panes[def.id].hidden = !active;
            if (active) paneTitle.textContent = def.label;
          });
        }

        tabDefs.forEach(function (def) {
          var tb = document.createElement('button');
          tb.type = 'button';
          tb.className = 'ttnow-settings-tab';
          tb.setAttribute('role', 'tab');
          tb.setAttribute('aria-selected', def.id === 'general' ? 'true' : 'false');
          tb.innerHTML = def.icon;
          var lbl = document.createElement('span');
          lbl.textContent = def.label;
          tb.appendChild(lbl);
          tb.addEventListener('click', function () { selectTab(def.id); });
          nav.appendChild(tb);
          tabBtns[def.id] = tb;

          var pane = document.createElement('div');
          pane.className = 'ttnow-settings-section';
          pane.setAttribute('role', 'tabpanel');
          pane.setAttribute('aria-label', def.label);
          pane.hidden = def.id !== 'general';
          body.appendChild(pane);
          panes[def.id] = pane;
        });

        function makeToggleRow(parent, label, desc, checked, onChange) {
          var row = document.createElement('label');
          row.className = 'ttnow-settings-row';
          var text = document.createElement('span');
          text.className = 'ttnow-settings-row-text';
          var l = document.createElement('span');
          l.className = 'ttnow-settings-label';
          l.textContent = label;
          var d = document.createElement('span');
          d.className = 'ttnow-settings-desc';
          d.textContent = desc;
          text.appendChild(l);
          text.appendChild(d);
          var input = document.createElement('input');
          input.type = 'checkbox';
          input.className = 'ttnow-settings-toggle';
          input.checked = Boolean(checked);
          input.addEventListener('change', function () {
            onChange(input.checked, input);
          });
          row.appendChild(text);
          row.appendChild(input);
          parent.appendChild(row);
          return input;
        }

        // General pane
        var winSec = panes.general;
        var restartRow = document.createElement('div');
        restartRow.className = 'ttnow-settings-row ttnow-settings-row--banner';
        restartRow.hidden = true;
        var restartText = document.createElement('span');
        restartText.className = 'ttnow-settings-desc';
        restartText.textContent = 'Restart TikTok-Now to finish applying the title bar change.';
        var restartBtn = document.createElement('button');
        restartBtn.type = 'button';
        restartBtn.className = 'ttnow-settings-btn ttnow-settings-btn--primary';
        restartBtn.textContent = 'Restart Now';
        restartBtn.addEventListener('click', function () {
          nativeInvoke('restart_app').catch(function () {});
        });
        restartRow.appendChild(restartText);
        restartRow.appendChild(restartBtn);

        makeToggleRow(
          winSec,
          'Borderless title bar',
          'Hide the OS title bar and use compact top-right window controls.',
          state.settings.borderlessTitlebar,
          function (val, input) {
            saveSettingsPatch({ borderlessTitlebar: val }).then(function (res) {
              if (res && res.requiresRestart) restartRow.hidden = false;
            }).catch(function (err) {
              input.checked = !val;
              showToast('Could not save setting: ' + (err.message || err));
            });
          }
        );
        makeToggleRow(
          winSec,
          'Show download button on posts',
          'Display the stage-anchored button on videos and photo carousels.',
          state.settings.showDownloadButton,
          function (val, input) {
            saveSettingsPatch({ showDownloadButton: val }).catch(function (err) {
              input.checked = !val;
              showToast('Could not save setting: ' + (err.message || err));
            });
          }
        );
        winSec.appendChild(restartRow);

        // Audio pane
        var audioSec = panes.audio;
        makeToggleRow(
          audioSec,
          'Start videos muted',
          'Keep autoplay videos muted until you unmute them.',
          state.settings.muteVideosByDefault,
          function (val, input) {
            saveSettingsPatch({ muteVideosByDefault: val }).catch(function (err) {
              input.checked = !val;
              showToast('Could not save setting: ' + (err.message || err));
            });
          }
        );
        makeToggleRow(
          audioSec,
          'Mute TikTok-Now audio',
          'Silence all audio from this app (OS session + player).',
          state.settings.muteAppAudio,
          function (val, input) {
            saveSettingsPatch({ muteAppAudio: val }).catch(function (err) {
              input.checked = !val;
              showToast('Could not save setting: ' + (err.message || err));
            });
          }
        );
        var meterCard = document.createElement('div');
        meterCard.className = 'ttnow-audio-status';
        var meterHead = document.createElement('div');
        meterHead.className = 'ttnow-audio-head';
        var meterTitle = document.createElement('span');
        meterTitle.className = 'ttnow-audio-title';
        meterTitle.textContent = 'Output peak meter';
        var meterLabel = document.createElement('span');
        meterLabel.className = 'ttnow-audio-label';
        meterLabel.textContent = 'Checking audio...';
        meterHead.appendChild(meterTitle);
        meterHead.appendChild(meterLabel);
        var meterTrack = document.createElement('div');
        meterTrack.className = 'ttnow-audio-meter';
        var meterSegs = [];
        for (var segIdx = 0; segIdx < 16; segIdx++) {
          var seg = document.createElement('span');
          seg.className = 'ttnow-audio-seg';
          meterTrack.appendChild(seg);
          meterSegs.push(seg);
        }
        meterCard.appendChild(meterHead);
        meterCard.appendChild(meterTrack);
        audioSec.appendChild(meterCard);

        function paintMeter(level) {
          var lit = Math.max(0, Math.min(16, Math.round((level || 0) * 16)));
          for (var i = 0; i < meterSegs.length; i++) {
            if (i < lit) {
              meterSegs[i].setAttribute('data-on', i >= 13 ? 'err' : (i >= 10 ? 'warn' : 'ok'));
            } else {
              meterSegs[i].removeAttribute('data-on');
            }
          }
        }

        function pollAudioStatus() {
          if (!state.settingsModal || state.settingsModal.overlay !== overlay) return;
          nativeInvoke('get_audio_status').then(function (s) {
            if (!state.settingsModal || state.settingsModal.overlay !== overlay) return;
            var activeVid = window.__tiktoknowActiveVideo();
            var pct = Math.round(((s && s.peak) || 0) * 100);
            if (s && s.muted) {
              meterLabel.textContent = s.userMuted ? 'Muted (app)' : (s.hiddenMuted ? 'Muted (hidden)' : 'Muted (OS mixer)');
              paintMeter(0);
            } else if (!activeVid && pct === 0) {
              meterLabel.textContent = 'Idle (no video)';
              paintMeter(0);
            } else if (activeVid && activeVid.muted) {
              meterLabel.textContent = 'Video muted';
              paintMeter(0);
            } else {
              meterLabel.textContent = (s && s.supported) ? ('Active ' + pct + '%') : 'Active';
              paintMeter(Math.max(0, Math.min(1, (s && s.peak) || 0)));
            }
          }).catch(function () {
            meterLabel.textContent = 'Audio status unavailable';
            paintMeter(0);
          });
        }
        pollAudioStatus();
        state.audioPollTimer = setInterval(pollAudioStatus, 600);

        // Appearance pane (visual swatches + zoom stepper)
        var lookSec = panes.appearance;
        var swatchBlock = document.createElement('div');
        swatchBlock.className = 'ttnow-settings-row-text';
        var swatchLbl = document.createElement('span');
        swatchLbl.className = 'ttnow-settings-label';
        swatchLbl.textContent = 'Theme surface';
        var swatchDesc = document.createElement('span');
        swatchDesc.className = 'ttnow-settings-desc';
        swatchDesc.textContent = 'Choose Match TikTok, soft graphite, or pure AMOLED black.';
        swatchBlock.appendChild(swatchLbl);
        swatchBlock.appendChild(swatchDesc);
        lookSec.appendChild(swatchBlock);

        var swatchGroup = document.createElement('div');
        swatchGroup.className = 'ttnow-swatch-group';
        swatchGroup.setAttribute('role', 'radiogroup');
        swatchGroup.setAttribute('aria-label', 'Theme surface');
        var swatchButtons = [];
        function syncSwatches(activeMode) {
          swatchButtons.forEach(function (pair) {
            pair.btn.setAttribute('aria-checked', pair.mode === activeMode ? 'true' : 'false');
          });
        }
        [['match', 'Match TikTok'], ['graphite', 'Dark Graphite'], ['amoled', 'AMOLED Black']].forEach(function (pair) {
          var mode = pair[0];
          var sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'ttnow-swatch-card';
          sb.setAttribute('role', 'radio');
          sb.setAttribute('aria-checked', (state.settings.appearance || 'match') === mode ? 'true' : 'false');
          var prevEl = document.createElement('span');
          prevEl.className = 'ttnow-swatch-preview';
          prevEl.setAttribute('data-mode', mode);
          prevEl.setAttribute('aria-hidden', 'true');
          var textEl = document.createElement('span');
          textEl.textContent = pair[1];
          sb.appendChild(prevEl);
          sb.appendChild(textEl);
          sb.addEventListener('click', function () {
            var prev = state.settings.appearance || 'match';
            syncSwatches(mode);
            saveSettingsPatch({ appearance: mode }).then(function () {
              syncSwatches(state.settings.appearance || 'match');
            }).catch(function () {
              syncSwatches(prev);
            });
          });
          swatchButtons.push({ mode: mode, btn: sb });
          swatchGroup.appendChild(sb);
        });
        lookSec.appendChild(swatchGroup);

        var zoomRow = document.createElement('div');
        zoomRow.className = 'ttnow-settings-row';
        var zoomText = document.createElement('span');
        zoomText.className = 'ttnow-settings-row-text';
        var zoomLbl = document.createElement('span');
        zoomLbl.className = 'ttnow-settings-label';
        zoomLbl.textContent = 'Page zoom';
        var zoomDesc = document.createElement('span');
        zoomDesc.className = 'ttnow-settings-desc';
        zoomDesc.textContent = 'Saved automatically across restarts.';
        zoomText.appendChild(zoomLbl);
        zoomText.appendChild(zoomDesc);
        var zoomControls = document.createElement('div');
        zoomControls.className = 'ttnow-zoom-controls';
        var zOut = document.createElement('button');
        zOut.type = 'button'; zOut.className = 'ttnow-settings-btn'; zOut.textContent = '-'; zOut.setAttribute('aria-label', 'Zoom out');
        var zVal = document.createElement('span');
        zVal.className = 'ttnow-zoom-val'; zVal.textContent = '100%';
        var zIn = document.createElement('button');
        zIn.type = 'button'; zIn.className = 'ttnow-settings-btn'; zIn.textContent = '+'; zIn.setAttribute('aria-label', 'Zoom in');
        var zReset = document.createElement('button');
        zReset.type = 'button'; zReset.className = 'ttnow-settings-btn'; zReset.textContent = 'Reset';
        function syncZoom(action) {
          nativeInvoke('adjust_zoom', { action: action }).then(function (f) {
            if (Number.isFinite(f)) zVal.textContent = Math.round(f * 100) + '%';
          }).catch(function () {});
        }
        zOut.addEventListener('click', function () { syncZoom('out'); });
        zIn.addEventListener('click', function () { syncZoom('in'); });
        zReset.addEventListener('click', function () { syncZoom('reset'); });
        syncZoom('get');
        zoomControls.appendChild(zOut);
        zoomControls.appendChild(zVal);
        zoomControls.appendChild(zIn);
        zoomControls.appendChild(zReset);
        zoomRow.appendChild(zoomText);
        zoomRow.appendChild(zoomControls);
        lookSec.appendChild(zoomRow);

        // Updates pane
        var updSec = panes.updates;
        makeToggleRow(
          updSec,
          'Check for updates automatically',
          'Checks GitHub Releases once every 24 hours on launch.',
          state.settings.autoCheckUpdates,
          function (val, input) {
            saveSettingsPatch({ autoCheckUpdates: val }).catch(function (err) {
              input.checked = !val;
              showToast('Could not save setting: ' + (err.message || err));
            });
          }
        );
        var checkRow = document.createElement('div');
        checkRow.className = 'ttnow-settings-row';
        var checkDesc = document.createElement('span');
        checkDesc.className = 'ttnow-settings-desc';
        checkDesc.textContent = 'Updates are verified against SHA-256 checksums before opening the folder.';
        var checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'ttnow-settings-btn ttnow-settings-btn--primary';
        checkBtn.textContent = 'Check for Updates';
        checkRow.appendChild(checkDesc);
        checkRow.appendChild(checkBtn);
        updSec.appendChild(checkRow);

        var updBox = document.createElement('div');
        updBox.className = 'ttnow-settings-update-box';
        updBox.hidden = true;
        var updStatus = document.createElement('div');
        var updNotes = document.createElement('p');
        updNotes.className = 'ttnow-settings-update-notes';
        var updActions = document.createElement('div');
        updActions.className = 'ttnow-settings-update-actions';
        updBox.appendChild(updStatus);
        updBox.appendChild(updNotes);
        updBox.appendChild(updActions);
        updSec.appendChild(updBox);

        function runUpdateCheck() {
          checkBtn.disabled = true;
          checkBtn.textContent = 'Checking...';
          updBox.hidden = false;
          updStatus.textContent = 'Checking GitHub Releases...';
          updNotes.textContent = '';
          updActions.replaceChildren();
          nativeInvoke('check_for_updates').then(function (res) {
            saveSettingsPatch({ lastUpdateCheckAt: Math.floor(Date.now() / 1000) }).catch(function () {});
            if (!res || !res.hasUpdate) {
              var curVer = (res && res.currentVersion) ? (' (v' + res.currentVersion + ')') : '';
              updStatus.textContent = 'You are up to date' + curVer + '.';
              return;
            }
            updStatus.textContent = 'TikTok-Now v' + res.latestVersion + ' is available (current: v' + res.currentVersion + ').';
            updNotes.textContent = res.notesSummary || '';
            if (res.assetUrl && res.assetName) {
              var dlBtn = document.createElement('button');
              dlBtn.type = 'button';
              dlBtn.className = 'ttnow-settings-btn ttnow-settings-btn--primary';
              dlBtn.textContent = 'Download ' + res.assetName;
              dlBtn.addEventListener('click', function () {
                dlBtn.disabled = true;
                dlBtn.textContent = 'Verifying...';
                nativeInvoke('download_update').then(function () {
                  dlBtn.textContent = 'Verified & Saved';
                  showToast('Update verified and saved to Downloads/TikTok-Now/Updates');
                }).catch(function (err) {
                  dlBtn.disabled = false;
                  dlBtn.textContent = 'Retry ' + res.assetName;
                  updStatus.textContent = 'Download failed: ' + (err.message || err);
                });
              });
              updActions.appendChild(dlBtn);
            }
            if (res.releaseUrl) {
              var relBtn = document.createElement('button');
              relBtn.type = 'button';
              relBtn.className = 'ttnow-settings-btn';
              relBtn.textContent = 'Open Release Page';
              relBtn.addEventListener('click', function () {
                window.__tiktoknow_open(res.releaseUrl);
              });
              updActions.appendChild(relBtn);
            }
          }).catch(function (err) {
            updStatus.textContent = 'Update check failed: ' + (err.message || err);
          }).finally(function () {
            checkBtn.disabled = false;
            checkBtn.textContent = 'Check for Updates';
          });
        }
        checkBtn.addEventListener('click', runUpdateCheck);

        // Shortcuts pane
        var keySec = panes.shortcuts;
        var grid = document.createElement('div');
        grid.className = 'ttnow-shortcuts-grid';
        [
          ['Space', 'Play or pause'],
          ['J / K or Arrows', 'Next or previous video'],
          ['Left / Right', 'Seek 5s or flip photo'],
          ['M', 'Mute or unmute'],
          ['P', 'Picture-in-Picture'],
          ['S', 'Capture video frame'],
          ['A', 'Toggle Auto-Scroll'],
          ['D / + / -', 'Zoom in or out'],
          [mod + '+0', 'Reset zoom'],
          [mod + '+,', 'Open Settings']
        ].forEach(function (pair) {
          var row = document.createElement('div');
          var k = document.createElement('code');
          k.textContent = pair[0];
          var lbl = document.createElement('span');
          lbl.textContent = pair[1];
          row.appendChild(k);
          row.appendChild(lbl);
          grid.appendChild(row);
        });
        keySec.appendChild(grid);

        overlay.appendChild(panel);
        function onKey(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            closeSettingsModal();
            return;
          }
          if (ev.key === 'Tab') {
            var focusables = Array.from(panel.querySelectorAll('button, input, select, [tabindex]:not([tabindex="-1"])'))
              .filter(function (el) { return !el.disabled && el.offsetParent !== null; });
            if (!focusables.length) return;
            var first = focusables[0];
            var last = focusables[focusables.length - 1];
            if (ev.shiftKey && document.activeElement === first) {
              ev.preventDefault();
              last.focus();
            } else if (!ev.shiftKey && document.activeElement === last) {
              ev.preventDefault();
              first.focus();
            }
          }
        }
        document.addEventListener('keydown', onKey, true);
        state.settingsModal = { overlay: overlay, prevFocus: prevFocus, onKey: onKey, selectTab: selectTab, runUpdateCheck: runUpdateCheck };
        document.body.appendChild(overlay);
        requestAnimationFrame(function () {
          if (state.settingsModal && state.settingsModal.overlay === overlay) {
            overlay.setAttribute('data-open', '1');
          }
        });
        if (opts && opts.checkUpdates) {
          selectTab('updates');
          runUpdateCheck();
        }
        panel.focus({ preventScroll: true });
      }

      window.__ttnowOpenSettings = openSettingsModal;
      window.__ttnowSyncTitlebar = syncTitlebarOverlay;
      window.__ttnowApplySettings = function (next) {
        var prevMuteDefault = state.settings.muteVideosByDefault;
        state.settings = normalizeSettings(next);
        try {
          window.__TT_SETTINGS__ = Object.assign({}, state.settings);
        } catch (_) {}
        if (state.settings.muteVideosByDefault && state.userAudioPreference === 'auto') {
          state.userAudioPreference = 'muted';
        } else if (!state.settings.muteVideosByDefault && prevMuteDefault && state.userAudioPreference === 'muted') {
          state.userAudioPreference = 'auto';
        }
        applySettingsClasses();
      };

      applySettingsClasses();

      // Throttled 24h auto-update check (stamps timestamp only on success)
      if (state.settings.autoCheckUpdates && getInvoke()) {
        var nowSec = Math.floor(Date.now() / 1000);
        if (nowSec - (state.settings.lastUpdateCheckAt || 0) >= 86400) {
          setTimeout(function () {
            nativeInvoke('check_for_updates').then(function (res) {
              saveSettingsPatch({ lastUpdateCheckAt: Math.floor(Date.now() / 1000) }).catch(function () {});
              if (res && res.hasUpdate) {
                showToast('TikTok-Now v' + res.latestVersion + ' available. Open Settings to update.');
              }
            }).catch(function () {});
          }, 6000);
        }
      }

      // ── 7. Adaptive Idle-Aware Polling (Handle + Stage + BG Sync) ────────
      var POLL_ACTIVE_MS = 1000;
      var POLL_IDLE_MS = 5000;
      var POLL_DEEP_IDLE_MS = 15000;
      var POLL_HIDDEN_MS = 30000;
      var USER_IDLE_AFTER_MS = 15000;
      var USER_DEEP_IDLE_AFTER_MS = 60000;
      var _lastActivity = Date.now();
      var _pollTimer = null;
      var _pollRunning = false;
      var _lastRoute = window.location.href;
      var _lastReportedHandle = '';

      function pollIntervalMs() {
        if (document.hidden) return POLL_HIDDEN_MS;
        var idleFor = Date.now() - _lastActivity;
        if (idleFor >= USER_DEEP_IDLE_AFTER_MS) return POLL_DEEP_IDLE_MS;
        if (idleFor >= USER_IDLE_AFTER_MS) return POLL_IDLE_MS;
        return POLL_ACTIVE_MS;
      }

      function pollTick() {
        _pollTimer = null;
        if (_pollRunning) return;
        _pollRunning = true;
        try {
          var handle = getTikTokUserHandle();
          if (handle && handle !== _lastReportedHandle) {
            _lastReportedHandle = handle;
            document.title = 'TIKTOKNOW:' + handle;
          }
          var curRoute = window.location.href;
          if (curRoute !== _lastRoute) {
            _lastRoute = curRoute;
            scheduleStageScan(100);
          } else if (!document.hidden) {
            scanStageButtons();
          }
          if (!document.hidden && activeVideo && activeVideo.isConnected) {
            maybeStartupUnmute(activeVideo);
          }
        } catch (_) {
        } finally {
          _pollRunning = false;
        }
        armPollTick();
      }

      function armPollTick() {
        if (_pollTimer !== null) return;
        _pollTimer = setTimeout(pollTick, pollIntervalMs());
      }

      function syncPollTick() {
        if (_pollTimer !== null) {
          clearTimeout(_pollTimer);
          _pollTimer = null;
        }
        armPollTick();
      }

      function markUserActive() {
        var wasIdle = Date.now() - _lastActivity >= USER_IDLE_AFTER_MS;
        _lastActivity = Date.now();
        if (wasIdle) syncPollTick();
      }

      window.addEventListener('pointerdown', markUserActive, { capture: true, passive: true });
      window.addEventListener('keydown', markUserActive, { capture: true, passive: true });
      window.addEventListener('wheel', markUserActive, { capture: true, passive: true });
      armPollTick();

      // ── 8. Global External Link Opener ───────────────────────────────────
      window.__tiktoknow_open = function (url) {
        var fn = getInvoke();
        if (fn) {
          fn('open_external_url', { url: url }).catch(function () {
            showToast('Blocked unsupported external link');
          });
        } else {
          showToast('External link blocked: native bridge unavailable');
        }
      };

      // ── 9. Link-Aware External Handler ───────────────────────────────────
      document.addEventListener('click', function (e) {
        var a = e.target && e.target.closest ? e.target.closest('a') : null;
        if (!a) return;
        var href = a.getAttribute('href') || a.href || '';
        if (!href || href.indexOf('#') === 0 || href.indexOf('javascript:') === 0) return;

        var isExternal = false;
        try {
          var u = new URL(href, window.location.href);
          var host = u.hostname.toLowerCase();
          var isTikTok = host === 'tiktok.com' || host.endsWith('.tiktok.com');
          var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
            || host === 'tauri.localhost' || host === 'ipc.localhost' || host.endsWith('.localhost')
            || u.protocol === 'file:' || u.protocol === 'tauri:';
          if (!isTikTok && !isLocal && (u.protocol === 'http:' || u.protocol === 'https:')) {
            isExternal = true;
          }
        } catch (_) {}

        if (isExternal) {
          e.preventDefault();
          e.stopImmediatePropagation();
          window.__tiktoknow_open(a.href || href);
        }
      }, true);

    } catch (e) {
      try { console.error('[TikTok-Now] init failed:', e); } catch (_) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
