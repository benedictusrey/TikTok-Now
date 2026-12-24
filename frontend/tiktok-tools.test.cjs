'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, 'tiktok-tools.js'), 'utf8');

function createClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach(n => set.add(n)),
    remove: (...names) => names.forEach(n => set.delete(n)),
    toggle: (n, force) => {
      const next = force === undefined ? !set.has(n) : Boolean(force);
      if (next) set.add(n);
      else set.delete(n);
      return next;
    },
    contains: n => set.has(n),
    _set: set
  };
}

function makeNode(tag, doc) {
  const listeners = new Map();
  const attrs = new Map();
  const node = {
    nodeType: 1,
    tagName: String(tag || 'DIV').toUpperCase(),
    id: '',
    value: '',
    type: '',
    checked: false,
    disabled: false,
    hidden: false,
    muted: false,
    paused: true,
    volume: 0.5,
    currentTime: 0,
    duration: 10,
    currentSrc: '',
    src: '',
    textContent: '',
    innerHTML: '',
    title: '',
    dataset: {},
    style: {
      _props: new Map(),
      setProperty(k, v) { this._props.set(k, String(v)); },
      getPropertyValue(k) { return this._props.get(k) || ''; }
    },
    children: [],
    parentElement: null,
    offsetParent: {},
    isConnected: true,
    isContentEditable: false,
    classList: createClassList(),
    get className() { return Array.from(node.classList._set).join(' '); },
    set className(v) {
      node.classList._set.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach(c => node.classList.add(c));
    },
    get _rect() { return node.__rect || { left: 0, top: 0, right: 400, bottom: 700, width: 400, height: 700 }; },
    getBoundingClientRect() { return node._rect; },
    setAttribute(k, v) {
      attrs.set(k, String(v));
      if (k === 'id') node.id = String(v);
      if (k === 'role') node.role = String(v);
    },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) {
      if (child.parentElement) child.remove();
      child.parentElement = node;
      node.children.push(child);
      if (child.id) doc._byId.set(child.id, child);
      return child;
    },
    remove() {
      if (node.parentElement) {
        const idx = node.parentElement.children.indexOf(node);
        if (idx >= 0) node.parentElement.children.splice(idx, 1);
        node.parentElement = null;
      }
      node.isConnected = false;
      if (node.id && doc._byId.get(node.id) === node) doc._byId.delete(node.id);
    },
    replaceChildren(...nodes) {
      node.children.slice().forEach(c => c.remove());
      nodes.forEach(n => node.appendChild(n));
    },
    querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const parts = sel.split(',').map(s => s.trim());
      const visit = el => {
        if (!el || !el.children) return;
        for (const ch of el.children) {
          if (ch.nodeType === 1 && parts.some(p => matchesSimple(ch, p))) out.push(ch);
          visit(ch);
        }
      };
      visit(node);
      return out;
    },
    matches(sel) {
      return sel.split(',').map(s => s.trim()).some(p => matchesSimple(node, p));
    },
    closest(sel) {
      let cur = node;
      while (cur) {
        if (cur.matches && cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === node) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    focus() { doc.activeElement = node; },
    blur() { if (doc.activeElement === node) doc.activeElement = doc.body; },
    play() { node.paused = false; return Promise.resolve(); },
    pause() { node.paused = true; },
    addEventListener(type, fn, opts) {
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push({ fn, capture });
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      listeners.set(type, list.filter(x => x.fn !== fn));
    },
    dispatchEvent(ev) {
      const event = Object.assign({
        target: node,
        bubbles: true,
        cancelable: true,
        preventDefault() { event.defaultPrevented = true; },
        stopPropagation() { event.propagationStopped = true; },
        stopImmediatePropagation() { event.immediateStopped = true; }
      }, ev);
      for (const l of (listeners.get(event.type) || []).slice()) {
        if (event.immediateStopped) break;
        l.fn(event);
      }
      return event;
    }
  };
  return node;
}

function matchesSimple(el, sel) {
  if (!el || !sel) return false;
  if (sel.indexOf(' ') !== -1) {
    const parts = sel.trim().split(/\s+/);
    const tail = parts.pop();
    if (!matchesSimple(el, tail)) return false;
    let cur = el.parentElement;
    for (let i = parts.length - 1; i >= 0; i--) {
      while (cur && !matchesSimple(cur, parts[i])) cur = cur.parentElement;
      if (!cur) return false;
      cur = cur.parentElement;
    }
    return true;
  }
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel.startsWith('.')) return el.classList && el.classList.contains(sel.slice(1));
  const classSub = sel.match(/^\[class\*="([^"]+)"\]$/);
  if (classSub) return String(el.className || '').includes(classSub[1]);
  const attrRole = sel.match(/^\[role="([^"]+)"\]$/);
  if (attrRole) return el.getAttribute('role') === attrRole[1];
  const tagAttr = sel.match(/^([a-z]+)\[([^\]]+)\]$/i);
  if (tagAttr) {
    if (el.tagName !== tagAttr[1].toUpperCase()) return false;
    if (tagAttr[2] === 'href') return Boolean(el.getAttribute('href'));
    return true;
  }
  return el.tagName === sel.toUpperCase();
}

function createHarness({ readyState = 'complete', settings = {}, pathname = '/foryou', bodyBg = 'rgb(13, 14, 21)', invokeImpl } = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  const intervals = new Map();
  let nextIntervalId = 1;
  const calls = [];

  const doc = {
    readyState,
    hidden: false,
    title: 'TikTok',
    activeElement: null,
    _byId: new Map(),
    documentElement: null,
    head: null,
    body: null,
    hasFocus: () => true,
    createElement: tag => makeNode(tag, doc),
    createTextNode: text => ({ nodeType: 3, textContent: String(text), parentElement: null, remove() {} }),
    getElementById(id) {
      if (doc._byId.has(id)) return doc._byId.get(id);
      const all = [];
      if (doc.head) all.push(...doc.head.querySelectorAll('#' + id));
      if (doc.body) all.push(...doc.body.querySelectorAll('#' + id));
      return all[0] || null;
    },
    querySelector(sel) {
      return (doc.body && doc.body.querySelector(sel)) || (doc.documentElement && doc.documentElement.querySelector(sel)) || null;
    },
    querySelectorAll(sel) {
      return doc.body ? doc.body.querySelectorAll(sel) : [];
    },
    addEventListener(type, fn, opts) {
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push({ fn, capture });
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (!list) return;
      docListeners.set(type, list.filter(x => x.fn !== fn));
    },
    dispatchEvent(ev) {
      const event = Object.assign({
        target: doc,
        preventDefault() { event.defaultPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() { event.immediateStopped = true; }
      }, ev);
      for (const l of (docListeners.get(event.type) || []).slice()) {
        if (event.immediateStopped) break;
        l.fn(event);
      }
      return event;
    }
  };

  doc.documentElement = makeNode('html', doc);
  doc.head = makeNode('head', doc);
  doc.documentElement.appendChild(doc.head);
  if (readyState !== 'loading') {
    doc.body = makeNode('body', doc);
    doc.documentElement.appendChild(doc.body);
  }
  doc.activeElement = doc.body || doc.documentElement;

  const win = {
    location: { hostname: 'www.tiktok.com', pathname, href: `https://www.tiktok.com${pathname}` },
    innerWidth: 1280,
    innerHeight: 800,
    __TT_SETTINGS__: Object.assign({
      borderlessTitlebar: true,
      showDownloadButton: true,
      muteVideosByDefault: false,
      muteAppAudio: false,
      appearance: 'match',
      autoCheckUpdates: false,
      lastUpdateCheckAt: Math.floor(Date.now() / 1000)
    }, settings),
    __TAURI_INTERNALS__: {
      invoke(cmd, args) {
        calls.push({ cmd, args });
        if (invokeImpl) return invokeImpl(cmd, args);
        if (cmd === 'window_control') return Promise.resolve({ maximized: false });
        if (cmd === 'get_audio_status') return Promise.resolve({ supported: true, muted: false, hiddenMuted: false, userMuted: false, peak: 0.25 });
        if (cmd === 'adjust_zoom') return Promise.resolve(1);
        if (cmd === 'update_settings') return Promise.resolve({ settings: Object.assign({}, win.__TT_SETTINGS__, args && args.patch), requiresRestart: false });
        return Promise.resolve(null);
      }
    },
    matchMedia: () => ({ matches: false }),
    addEventListener(type, fn, opts) {
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push({ fn, capture });
    },
    dispatchEvent(ev) {
      const event = Object.assign({
        target: win,
        preventDefault() { event.defaultPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() { event.immediateStopped = true; }
      }, ev);
      for (const l of (winListeners.get(event.type) || []).slice()) {
        if (event.immediateStopped) break;
        l.fn(event);
      }
      return event;
    },
    scrollBy() {}
  };

  class HTMLVideoElementStub {}
  class HTMLImageElementStub {}
  class ElementStub {}
  let moCallback = null;
  class MutationObserverStub {
    constructor(cb) { moCallback = cb; }
    observe() {}
    disconnect() {}
  }
  class IntersectionObserverStub { observe() {} disconnect() {} }

  const makeVideo = (opts = {}) => {
    const v = makeNode('video', doc);
    Object.setPrototypeOf(v, HTMLVideoElementStub.prototype);
    v.readyState = 4;
    v.paused = Boolean(opts.paused);
    v.muted = Boolean(opts.muted);
    v.volume = opts.volume !== undefined ? opts.volume : 0.5;
    v.currentSrc = opts.src || 'https://v16.tiktokcdn.com/clip.mp4';
    v.__rect = opts.rect || { left: 100, top: 80, right: 500, bottom: 720, width: 400, height: 640 };
    if (opts.muted !== undefined) {
      let _m = Boolean(opts.muted);
      Object.defineProperty(v, 'muted', {
        get: () => _m,
        set: val => {
          _m = Boolean(val);
          if (opts.asyncVolumeChange) {
            setImmediate(() => v.dispatchEvent({ type: 'volumechange' }));
          }
        }
      });
    }
    return v;
  };

  const timeouts = new Map();
  let nextTimeoutId = 1;
  const context = {
    window: win,
    document: doc,
    location: win.location,
    navigator: { platform: 'Win32', userAgent: 'Mozilla/5.0 Chrome/131.0' },
    HTMLVideoElement: HTMLVideoElementStub,
    HTMLImageElement: HTMLImageElementStub,
    Element: ElementStub,
    MutationObserver: MutationObserverStub,
    IntersectionObserver: IntersectionObserverStub,
    URL,
    getComputedStyle: el => ({
      backgroundColor: el === doc.body ? bodyBg : el === doc.documentElement ? 'rgb(255, 255, 255)' : 'rgba(0, 0, 0, 0)',
      display: 'block',
      visibility: 'visible',
      opacity: '1',
      position: 'static',
      overflowY: 'visible'
    }),
    requestAnimationFrame: cb => { cb(); return 1; },
    setTimeout: (fn, ms) => {
      const id = nextTimeoutId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout: id => timeouts.delete(id),
    setInterval: (fn, ms) => {
      const id = nextIntervalId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval: id => intervals.delete(id),
    Date, Math, RegExp, Object, Array, Set, Map, WeakMap, Number, String, Boolean, Error, Promise, JSON, parseFloat, isFinite, encodeURIComponent, console
  };

  vm.createContext(context);
  vm.runInContext(SOURCE, context, { filename: 'tiktok-tools.js' });
  return {
    win,
    doc,
    calls,
    intervals,
    makeVideo,
    runTimeouts: (maxMs = 500) => {
      for (const [id, t] of Array.from(timeouts.entries())) {
        if ((t.ms || 0) <= maxMs) {
          timeouts.delete(id);
          t.fn();
        }
      }
    },
    emitAdded: node => moCallback && moCallback([{ addedNodes: [node] }])
  };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('no __tiktoknow_typing freeze after focused input detaches; Shift+R and bare r are ignored', () => {
  const { win, doc } = createHarness();
  assert.equal(win.__tiktoknow_typing, undefined);

  const input = doc.createElement('input');
  input.type = 'text';
  doc.body.appendChild(input);
  input.focus();
  input.remove();
  doc.activeElement = doc.body;

  // Bare A still toggles auto-scroll immediately after input detaches.
  assert.equal(win.autoScrollEnabled, false);
  win.dispatchEvent({ type: 'keydown', key: 'a', code: 'KeyA' });
  assert.equal(win.autoScrollEnabled, true);

  // Bare r and Shift+R must not reload or throw.
  const rEv = win.dispatchEvent({ type: 'keydown', key: 'r', code: 'KeyR' });
  const srEv = win.dispatchEvent({ type: 'keydown', key: 'R', code: 'KeyR', shiftKey: true });
  assert.equal(rEv.defaultPrevented, undefined);
  assert.equal(srEv.defaultPrevented, undefined);
});

test('Space skips interactive links/buttons and Ctrl/Cmd+, opens Settings', () => {
  const { win, doc, makeVideo } = createHarness();
  const vid = makeVideo({ paused: true });
  doc.body.appendChild(vid);

  const link = doc.createElement('a');
  link.setAttribute('href', '/@creator');
  doc.body.appendChild(link);
  link.focus();

  const evLink = win.dispatchEvent({ type: 'keydown', key: ' ', code: 'Space' });
  assert.equal(evLink.defaultPrevented, undefined);

  const roleBtn = doc.createElement('div');
  roleBtn.setAttribute('role', 'button');
  doc.body.appendChild(roleBtn);
  roleBtn.focus();
  const evRole = win.dispatchEvent({ type: 'keydown', key: ' ', code: 'Space' });
  assert.equal(evRole.defaultPrevented, undefined);

  win.dispatchEvent({ type: 'keydown', key: ',', code: 'Comma', ctrlKey: true });
  assert.ok(doc.querySelector('.ttnow-settings-modal'), 'Ctrl+, should open Settings modal');
});

test('bare A preserves Auto-Scroll while D, Shift++, -, and Ctrl/Cmd+=/-/0 invoke adjust_zoom', () => {
  const { win, calls } = createHarness();
  win.dispatchEvent({ type: 'keydown', key: 'a', code: 'KeyA' });
  assert.equal(win.autoScrollEnabled, true);

  win.dispatchEvent({ type: 'keydown', key: 'd', code: 'KeyD' });
  win.dispatchEvent({ type: 'keydown', key: '+', code: 'Equal', shiftKey: true });
  win.dispatchEvent({ type: 'keydown', key: '-', code: 'Minus' });
  win.dispatchEvent({ type: 'keydown', key: '=', code: 'Equal', ctrlKey: true });
  win.dispatchEvent({ type: 'keydown', key: '-', code: 'Minus', metaKey: true });
  win.dispatchEvent({ type: 'keydown', key: '0', code: 'Digit0', ctrlKey: true });

  const zoomActions = calls.filter(c => c.cmd === 'adjust_zoom').map(c => c.args.action);
  assert.deepEqual(zoomActions, ['in', 'in', 'out', 'in', 'out', 'reset']);
});

test('async volumechange after setVideoMutedSynced does not poison user preference, and offscreen video is rejected', async () => {
  const { win, doc, makeVideo, emitAdded } = createHarness();
  const offscreen = makeVideo({
    paused: false,
    muted: false,
    rect: { left: 0, top: 2000, right: 400, bottom: 2600, width: 400, height: 600 }
  });
  doc.body.appendChild(offscreen);
  assert.equal(win.__tiktoknowActiveVideo(), null);

  const onscreen = makeVideo({ paused: false, muted: false, asyncVolumeChange: true });
  doc.body.appendChild(onscreen);
  emitAdded(onscreen);
  onscreen.dispatchEvent({ type: 'play' });
  assert.equal(win.__tiktoknowActiveVideo(), onscreen);

  win.__onWindowHidden();
  await flush();
  assert.equal(onscreen.muted, true);
  // Restore must clear hide-mute cleanly rather than treating async volumechange as user mute.
  win.__resumeIfNeeded();
  assert.equal(onscreen.muted, false);
});

test('showDownloadButton false adds html.ttnow-hide-dl and hides/removes stage buttons', () => {
  const { doc, win } = createHarness({ settings: { showDownloadButton: false } });
  const btn = doc.createElement('button');
  btn.className = 'ttnow-download-btn';
  doc.body.appendChild(btn);
  assert.equal(doc.documentElement.classList.contains('ttnow-hide-dl'), true);

  win.__ttnowApplySettings({ showDownloadButton: false });
  assert.equal(doc.querySelector('.ttnow-download-btn'), null);
});

test('#ttnow-titlebar-overlay mounts after DOMContentLoaded when document.body starts null and detects light theme across transparent body', () => {
  const { doc } = createHarness({
    readyState: 'loading',
    settings: { borderlessTitlebar: true },
    bodyBg: 'rgba(0, 0, 0, 0)'
  });
  assert.equal(doc.getElementById('ttnow-titlebar-overlay'), null);

  doc.body = makeNode('body', doc);
  doc.documentElement.appendChild(doc.body);
  doc.readyState = 'interactive';
  doc.dispatchEvent({ type: 'DOMContentLoaded' });

  const overlay = doc.getElementById('ttnow-titlebar-overlay');
  assert.ok(overlay, 'titlebar overlay should mount on DOMContentLoaded');
  assert.equal(overlay.getAttribute('data-theme'), 'light');
});

test('Settings modal rolls back toggle on update_settings rejection and stops audio polling on close', async () => {
  let rejectSave = true;
  const { win, doc, intervals } = createHarness({
    invokeImpl(cmd, args) {
      if (cmd === 'window_control') return Promise.resolve({ maximized: false });
      if (cmd === 'update_settings' && rejectSave) return Promise.reject(new Error('disk full'));
      if (cmd === 'get_audio_status') return Promise.resolve({ supported: true, muted: false, peak: 0.1 });
      if (cmd === 'adjust_zoom') return Promise.resolve(1);
      return Promise.resolve({ settings: Object.assign({}, win.__TT_SETTINGS__, args && args.patch) });
    }
  });

  win.__ttnowOpenSettings();
  assert.equal(intervals.size, 1, 'audio meter polling should start while Settings is open');

  const toggles = doc.querySelectorAll('input');
  const dlToggle = toggles[1]; // "Show download button on posts"
  assert.equal(dlToggle.checked, true);
  dlToggle.checked = false;
  dlToggle.dispatchEvent({ type: 'change' });
  await flush();

  assert.equal(dlToggle.checked, true, 'checkbox should revert on rejection');
  assert.equal(doc.documentElement.classList.contains('ttnow-hide-dl'), false, 'class should roll back on rejection');

  const closeBtn = doc.querySelector('.ttnow-settings-close');
  closeBtn.dispatchEvent({ type: 'click' });
  assert.equal(intervals.size, 0, 'audio meter polling must stop on close');
  assert.equal(doc.querySelector('.ttnow-settings-modal'), null);
});

test('borderlessTitlebar defaults true, Download button clears capsule when overlapping and resets to 12px when clear', () => {
  const { doc, win, makeVideo, runTimeouts } = createHarness({ settings: { borderlessTitlebar: undefined } });
  const overlay = doc.getElementById('ttnow-titlebar-overlay');
  assert.ok(overlay, 'borderless titlebar should mount by default');
  assert.equal(doc.documentElement.classList.contains('ttnow-borderless'), true);

  // Give controls capsule a realistic top-right rect at 1148..1280, 0..32
  const controls = overlay.children.find(c => c.classList.contains('ttnow-titlebar-controls'));
  controls.__rect = { left: 1148, top: 0, right: 1280, bottom: 32, width: 132, height: 32 };

  const stage = doc.createElement('div');
  stage.className = 'DivVideoPlayerContainer';
  stage.__rect = { left: 260, top: 0, right: 1280, bottom: 780, width: 1020, height: 780 };
  const vid = makeVideo({ rect: { left: 480, top: 0, right: 880, bottom: 780, width: 400, height: 780 } });
  stage.appendChild(vid);
  doc.body.appendChild(stage);

  win.__ttnowApplySettings({ showDownloadButton: true, borderlessTitlebar: true });
  runTimeouts(100);
  const btn = stage.querySelector('.ttnow-download-btn');
  assert.ok(btn, 'stage download button should mount');
  assert.equal(btn.style.getPropertyValue('--ttnow-dl-top'), '44px');

  // When Comments open and shift the stage left of the capsule, reset top to 12px.
  stage.__rect = { left: 240, top: 0, right: 860, bottom: 780, width: 620, height: 780 };
  win.__ttnowApplySettings({ showDownloadButton: true, borderlessTitlebar: true });
  runTimeouts(500);
  assert.equal(btn.style.getPropertyValue('--ttnow-dl-top'), '12px');
});

test('elementsFromPoint hit-test blocks titlebar overlay and Settings modal clicks from firing Downloader', () => {
  const { win, doc, calls } = createHarness();
  const overlay = doc.getElementById('ttnow-titlebar-overlay');
  const closeCtrl = overlay.children[1].children[2];
  const dlBtn = doc.createElement('button');
  dlBtn.className = 'ttnow-download-btn';
  doc.body.appendChild(dlBtn);

  doc.elementsFromPoint = () => [closeCtrl, overlay, dlBtn, doc.body];
  win.dispatchEvent({ type: 'click', target: closeCtrl, clientX: 1260, clientY: 16 });
  assert.equal(calls.filter(c => c.cmd === 'open_downloader_window').length, 0);

  win.__ttnowOpenSettings();
  const modal = doc.querySelector('.ttnow-settings-modal');
  doc.elementsFromPoint = () => [modal, dlBtn, doc.body];
  win.dispatchEvent({ type: 'click', target: modal, clientX: 1260, clientY: 60 });
  assert.equal(calls.filter(c => c.cmd === 'open_downloader_window').length, 0);
});

test('download_update invokes zero arguments and probePostForDownloader blocks non-TikTok URLs', async () => {
  const fetched = [];
  const { win, doc, calls } = createHarness({
    invokeImpl(cmd) {
      if (cmd === 'check_for_updates') {
        return Promise.resolve({
          hasUpdate: true,
          currentVersion: '2.3.0',
          latestVersion: '2.4.0',
          assetUrl: 'https://github.com/benedictusrey/TikTok-Now/releases/download/v2.4.0/app.exe',
          assetName: 'app.exe',
          notesSummary: 'Update notes'
        });
      }
      if (cmd === 'download_update') return Promise.resolve('C:\\ok.exe');
      if (cmd === 'get_audio_status') return Promise.resolve({ supported: true, muted: false, peak: 0 });
      if (cmd === 'adjust_zoom') return Promise.resolve(1);
      return Promise.resolve(null);
    }
  });
  win.fetch = url => { fetched.push(url); return Promise.resolve({ ok: true, text: async () => '' }); };

  await win.__tiktoknowTools.probePostForDownloader('req-1', 'https://evil.example/steal');
  assert.deepEqual(fetched, [], 'probe must never fetch non-TikTok URLs');

  win.__ttnowOpenSettings({ checkUpdates: true });
  await flush();
  await flush();
  const dlBtn = doc.querySelector('.ttnow-settings-update-actions').children[0];
  assert.ok(dlBtn, 'update download button should render');
  dlBtn.dispatchEvent({ type: 'click' });
  await flush();
  const updCall = calls.find(c => c.cmd === 'download_update');
  assert.ok(updCall, 'download_update should be called');
  assert.equal(updCall.args, undefined, 'download_update must pass no URL/hash args');
});

test('carousel drag respects d.bailed and __resumeIfNeeded clears _mutedByHide and honors settingsModal', async () => {
  const { win, doc, makeVideo } = createHarness();
  const wrap = doc.createElement('div');
  const next = doc.createElement('button');
  next.setAttribute('data-e2e', 'arrow-next');
  const prev = doc.createElement('button');
  prev.setAttribute('data-e2e', 'arrow-prev');
  let nextClicks = 0;
  next.click = () => { nextClicks += 1; };
  prev.click = () => {};
  const track = doc.createElement('div');
  track.style.transform = 'translateX(0%)';
  const img1 = doc.createElement('img'); img1.naturalWidth = 400;
  const img2 = doc.createElement('img'); img2.naturalWidth = 400;
  track.appendChild(img1);
  track.appendChild(img2);
  wrap.appendChild(track);
  wrap.appendChild(prev);
  wrap.appendChild(next);
  doc.body.appendChild(wrap);

  // Start drag, bail vertically, then sweep far horizontally — must stay bailed.
  doc.dispatchEvent({ type: 'pointerdown', target: img1, pointerType: 'mouse', button: 0, pointerId: 1, clientX: 200, clientY: 200 });
  doc.dispatchEvent({ type: 'pointermove', target: img1, pointerId: 1, clientX: 200, clientY: 240 });
  doc.dispatchEvent({ type: 'pointermove', target: img1, pointerId: 1, clientX: 20, clientY: 240 });
  doc.dispatchEvent({ type: 'pointerup', target: img1, pointerId: 1, clientX: 20, clientY: 240 });
  assert.equal(nextClicks, 0, 'bailed vertical scroll must not flip carousel horizontally');

  // __resumeIfNeeded clears _mutedByHide even when Settings modal is open.
  const v = makeVideo({ paused: false, muted: false });
  doc.body.appendChild(v);
  v.dispatchEvent({ type: 'play' });
  win.__onWindowHidden();
  win.__ttnowOpenSettings();
  win.__resumeIfNeeded();
  assert.equal(v.paused, true, 'must not resume video while Settings modal is open');
});

test('Settings 2-pane workbench renders 5 tabs, keeps toggles mounted, and appearance swatches save and roll back', async () => {
  let rejectPatch = false;
  const patches = [];
  const { win, doc, intervals } = createHarness({
    invokeImpl(cmd, args) {
      if (cmd === 'window_control') return Promise.resolve({ maximized: false });
      if (cmd === 'get_audio_status') return Promise.resolve({ supported: true, muted: false, peak: 0.42 });
      if (cmd === 'adjust_zoom') return Promise.resolve(1);
      if (cmd === 'update_settings') {
        patches.push(args && args.patch);
        if (rejectPatch) return Promise.reject(new Error('save failed'));
        return Promise.resolve({ settings: Object.assign({ borderlessTitlebar: true, showDownloadButton: true, appearance: 'match' }, args && args.patch), requiresRestart: false });
      }
      return Promise.resolve(null);
    }
  });

  win.__ttnowOpenSettings();
  const tabs = doc.querySelectorAll('.ttnow-settings-tab');
  assert.equal(tabs.length, 5, 'should render 5 Settings rail tabs');
  assert.equal(doc.querySelectorAll('.ttnow-settings-toggle').length, 5, 'all 5 toggles stay mounted across tabs');

  // Switch to Appearance tab and pick AMOLED swatch.
  tabs[2].dispatchEvent({ type: 'click' });
  assert.equal(tabs[2].getAttribute('aria-selected'), 'true');
  const swatches = doc.querySelectorAll('.ttnow-swatch-card');
  assert.equal(swatches.length, 3, 'should render 3 visual surface swatches');
  swatches[2].dispatchEvent({ type: 'click' });
  await flush();
  assert.equal(swatches[2].getAttribute('aria-checked'), 'true');
  assert.equal(patches[0].appearance, 'amoled');

  // Failed swatch switch rolls back cleanly.
  rejectPatch = true;
  swatches[1].dispatchEvent({ type: 'click' });
  await flush();
  assert.equal(swatches[2].getAttribute('aria-checked'), 'true', 'active swatch must roll back on failure');
  assert.equal(swatches[1].getAttribute('aria-checked'), 'false');

  // Rapid close + reopen keeps audio polling sane and stops cleanly on close.
  const closeBtn = doc.querySelector('.ttnow-settings-close');
  closeBtn.dispatchEvent({ type: 'click' });
  assert.equal(intervals.size, 0, 'audio polling stops immediately on close');
  win.__ttnowOpenSettings();
  assert.equal(intervals.size, 1, 'reopening cleanly restarts single poll timer');
  doc.querySelector('.ttnow-settings-close').dispatchEvent({ type: 'click' });
  assert.equal(intervals.size, 0);
});
