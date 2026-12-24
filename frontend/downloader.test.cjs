'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, 'downloader.js'), 'utf8');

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

function createElement(tag, id = '') {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: String(tag || 'DIV').toUpperCase(),
    id,
    value: '',
    textContent: '',
    title: '',
    src: '',
    alt: '',
    loading: '',
    type: '',
    disabled: false,
    hidden: false,
    clientWidth: 320,
    clientHeight: 260,
    children: [],
    parentElement: null,
    style: { transform: '' },
    classList: createClassList(),
    set className(v) {
      el.classList._set.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach(c => el.classList.add(c));
    },
    get className() {
      return Array.from(el.classList._set).join(' ');
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) { child.parentElement = el; el.children.push(child); return child; },
    prepend(child) { child.parentElement = el; el.children.unshift(child); return child; },
    remove() {
      if (el.parentElement) {
        const idx = el.parentElement.children.indexOf(el);
        if (idx >= 0) el.parentElement.children.splice(idx, 1);
        el.parentElement = null;
      }
    },
    replaceChildren(...nodes) {
      el.children.forEach(c => { c.parentElement = null; });
      el.children = [];
      nodes.forEach(n => el.appendChild(n));
    },
    querySelectorAll(sel) {
      const m = sel.match(/^button\[([a-z-]+)\]$/);
      if (m) {
        return el.children.filter(c => c.tagName === 'BUTTON' && c.getAttribute(m[1]) !== null);
      }
      return [];
    },
    closest() { return null; },
    focus() { el._doc.activeElement = el; },
    select() {},
    setPointerCapture() {},
    releasePointerCapture() {},
    scrollIntoView() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      const event = Object.assign({
        target: el,
        preventDefault() { event.defaultPrevented = true; },
        stopPropagation() {}
      }, ev);
      for (const fn of listeners.get(event.type) || []) fn(event);
      return !event.defaultPrevented;
    }
  };
  return el;
}

function createHarness(invokeImpl) {
  const byId = new Map();
  const ids = [
    'studio-shell', 'window-drag-region', 'win-min-btn', 'win-max-btn', 'win-close-btn',
    'url-input', 'clear-url-btn', 'url-hint', 'paste-btn', 'inspect-btn', 'cancel-btn',
    'shortcuts-btn', 'shortcuts-modal', 'shortcuts-close-btn', 'ffmpeg-hint', 'open-folder-btn',
    'slide-strip', 'slide-select', 'prev-slide-btn', 'next-slide-btn', 'format-select', 'format-presets',
    'caption-input', 'caption-count', 'copy-caption-btn', 'save-caption-btn',
    'download-selected-btn', 'download-selected-label', 'download-audio-btn',
    'download-bundle-btn', 'download-bundle-label', 'actions-note', 'post-summary',
    'engine-badge', 'post-section', 'status-footer', 'status-box', 'status-open-btn',
    'progress-track', 'progress-fill', 'preview-box', 'preview-empty', 'preview-empty-text',
    'preview-tag', 'preview-zoom-bar', 'preview-zoom-slider', 'preview-zoom-label',
    'preview-zoom-out-btn', 'preview-zoom-in-btn', 'preview-zoom-reset-btn',
    'output-name-preview', 'copy-stem-btn', 'audio-spec-preview'
  ];
  const actionsGrid = createElement('div');
  const winListeners = new Map();
  const doc = {
    activeElement: null,
    getElementById(id) { return byId.get(id) || null; },
    querySelector(sel) { return sel === '.actions-grid' ? actionsGrid : null; },
    createElement(tag) {
      const el = createElement(tag);
      el._doc = doc;
      return el;
    },
    createElementNS(_ns, tag) {
      const el = createElement(tag);
      el._doc = doc;
      return el;
    }
  };
  for (const id of ids) {
    const el = createElement(id === 'url-input' || id === 'preview-zoom-slider' ? 'input' : id.endsWith('-btn') ? 'button' : 'div', id);
    el._doc = doc;
    byId.set(id, el);
  }
  byId.get('shortcuts-modal').hidden = true;
  byId.get('cancel-btn').hidden = true;
  byId.get('ffmpeg-hint').hidden = true;
  byId.get('preview-zoom-bar').hidden = true;
  byId.get('slide-strip').hidden = true;
  byId.get('progress-track').hidden = true;

  const calls = [];
  const win = {
    __TAURI__: {
      core: {
        invoke(cmd, args) {
          calls.push({ cmd, args });
          return invokeImpl ? invokeImpl(cmd, args) : Promise.reject(new Error('no pending context'));
        }
      },
      event: {
        listen() { return Promise.resolve(() => {}); }
      }
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      const event = Object.assign({
        preventDefault() { event.defaultPrevented = true; },
        stopPropagation() {}
      }, ev);
      for (const fn of winListeners.get(event.type) || []) fn(event);
      return !event.defaultPrevented;
    },
    setTimeout,
    clearTimeout
  };

  const context = {
    window: win,
    document: doc,
    navigator: { platform: 'Win32', userAgent: 'Mozilla/5.0', clipboard: { readText: async () => '', writeText: async () => {} } },
    setTimeout,
    clearTimeout,
    URL,
    Event: function Event(type, opts) { this.type = type; Object.assign(this, opts); },
    Number, String, Boolean, Array, Set, Date, Math, RegExp, Object, Error, Promise
  };
    const listeners = [];
    win.__TAURI__.event.listen = (_name, cb) => {
      listeners.push(cb);
      return Promise.resolve(() => {});
    };
    vm.createContext(context);
  vm.runInContext(SOURCE, context, { filename: 'downloader.js' });
  return { byId, win, doc, calls, emitEvent: payload => listeners.forEach(cb => cb({ payload })) };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('isTikTokPostLink detects valid post URLs, shortlinks, numeric IDs, and rejects non-TikTok URLs', async () => {
  const { byId } = createHarness();
  await flush();
  const input = byId.get('url-input');
  const hint = byId.get('url-hint');

  for (const ok of [
    'https://www.tiktok.com/@creator/video/7400000000000000001',
    'https://m.tiktok.com/@creator/photo/7400000000000000002',
    'https://www.tiktok.com/t/ZP8abcdef/',
    'https://vm.tiktok.com/ZM1234567/',
    '7400000000000000003'
  ]) {
    input.value = ok;
    input.dispatchEvent({ type: 'input' });
    assert.equal(hint.textContent, 'TikTok post link detected', `expected valid link for ${ok}`);
  }

  for (const bad of [
    'https://example.com/not-tiktok',
    'https://www.tiktok.com/messages',
    'https://www.tiktok.com/explore',
    'https://evil.com/?r=https://www.tiktok.com/@a/video/7400000000000000001'
  ]) {
    input.value = bad;
    input.dispatchEvent({ type: 'input' });
    assert.match(hint.textContent, /Enter a tiktok\.com/, `expected rejection for ${bad}`);
  }
});

test('saveCaptionBtn + Cancel ignores stale response and keeps Copy enabled while busy', async () => {
  let resolveSave;
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'save_caption_file') return new Promise(resolve => { resolveSave = resolve; });
    return Promise.resolve(null);
  });
  await flush();

  byId.get('caption-input').value = 'My caption';
  byId.get('caption-input').dispatchEvent({ type: 'input' });
  byId.get('save-caption-btn').dispatchEvent({ type: 'click' });

  assert.equal(byId.get('caption-input').disabled, true);
  assert.equal(byId.get('copy-caption-btn').disabled, false, 'Copy stays enabled while busy');

  byId.get('cancel-btn').dispatchEvent({ type: 'click' });
  resolveSave('C:\\Downloads\\stale.txt');
  await flush();
  assert.doesNotMatch(byId.get('status-box').textContent, /stale\.txt/);
  assert.match(byId.get('status-box').textContent, /Cancelled/);
});

test('downloader-progress ignores stale jobId and cancel sends cancel_download with active jobId', async () => {
  let resolveDownload;
  const post = {
    username: 'alice',
    videoId: '7400000000000000099',
    createdAt: '2026-12-24T00:00:00Z',
    postUrl: 'https://www.tiktok.com/@alice/photo/7400000000000000099',
    caption: 'Carousel',
    ffmpegAvailable: true,
    items: [
      { kind: 'image', thumbnailUrl: '', formats: [{ id: 'i0', ext: 'jpg', videoUrl: 'https://p16.tiktokcdn.com/1.jpg' }] },
      { kind: 'image', thumbnailUrl: '', formats: [{ id: 'i1', ext: 'jpg', videoUrl: 'https://p16.tiktokcdn.com/2.jpg' }] }
    ]
  };
  const { byId, calls, emitEvent } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'inspect_tiktok_post') return Promise.resolve(post);
    if (cmd === 'download_post_selection') return new Promise(resolve => { resolveDownload = resolve; });
    return Promise.resolve(null);
  });
  await flush();

  byId.get('url-input').value = post.postUrl;
  byId.get('inspect-btn').dispatchEvent({ type: 'click' });
  await flush();
  assert.equal(byId.get('engine-badge').textContent, 'FFmpeg Ready');

  byId.get('download-bundle-btn').dispatchEvent({ type: 'click' });
  const dlCall = calls.find(c => c.cmd === 'download_post_selection');
  assert.ok(dlCall && dlCall.args.jobId, 'download_post_selection must pass jobId');

  // Stale job progress must be ignored.
  emitEvent({ jobId: 'dl-stale-0', completed: 2, total: 2 });
  assert.equal(byId.get('status-box').textContent, 'Saving full post (0/2 items)...');

  emitEvent({ jobId: dlCall.args.jobId, completed: 1, total: 2 });
  assert.equal(byId.get('status-box').textContent, 'Saving full post (1/2 items)...');

  byId.get('cancel-btn').dispatchEvent({ type: 'click' });
  const cancelCall = calls.find(c => c.cmd === 'cancel_download');
  assert.equal(cancelCall?.args?.jobId, dlCall.args.jobId);

  resolveDownload({ savedPaths: ['should-be-ignored.jpg'] });
  await flush();
  assert.match(byId.get('status-box').textContent, /Cancelling download/);

  byId.get('clear-url-btn').dispatchEvent({ type: 'click' });
  assert.equal(byId.get('engine-badge').textContent, 'MP4 Direct');
  assert.equal(byId.get('engine-badge').getAttribute('data-ready'), 'idle');
});

test('copyCaptionBtn shows inline Copied confirmation and restores label', async () => {
  const { byId } = createHarness();
  await flush();
  byId.get('caption-input').value = 'Hello TikTok';
  byId.get('caption-input').dispatchEvent({ type: 'input' });
  byId.get('copy-caption-btn').dispatchEvent({ type: 'click' });
  await flush();
  assert.equal(byId.get('copy-caption-btn').textContent, 'Copied');
});

test('drag-and-drop accepts valid TikTok URL on preview box and ignores non-TikTok drops', async () => {
  const inspected = [];
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'inspect_tiktok_post') {
      inspected.push(true);
      return Promise.resolve({
        username: 'dropped',
        videoId: '7400000000000000123',
        createdAt: '2026-12-24T00:00:00Z',
        postUrl: 'https://www.tiktok.com/@dropped/video/7400000000000000123',
        caption: '',
        ffmpegAvailable: false,
        items: [{ kind: 'video', thumbnailUrl: '', formats: [{ id: 'v0', ext: 'mp4', videoUrl: 'https://v.tiktokcdn.com/d.mp4' }] }]
      });
    }
    return Promise.resolve(null);
  });
  await flush();

  const box = byId.get('preview-box');
  box.dispatchEvent({ type: 'dragover', dataTransfer: { types: ['text/plain'] } });
  assert.equal(box.getAttribute('data-drag-over'), '1');

  box.dispatchEvent({ type: 'drop', dataTransfer: { getData: () => 'https://evil.example/nope' } });
  await flush();
  assert.equal(box.getAttribute('data-drag-over'), null);
  assert.equal(inspected.length, 0);

  box.dispatchEvent({ type: 'drop', dataTransfer: { getData: t => t === 'text/uri-list' ? 'https://www.tiktok.com/@dropped/video/7400000000000000123' : '' } });
  await flush();
  assert.equal(inspected.length, 1);
  assert.equal(byId.get('url-input').value, 'https://www.tiktok.com/@dropped/video/7400000000000000123');
});

test('shortcuts modal sets data-open="1" and restores focus on Escape', async () => {
  const { byId, win, doc } = createHarness();
  await flush();
  const sBtn = byId.get('shortcuts-btn');
  sBtn.focus();
  sBtn.dispatchEvent({ type: 'click' });
  assert.equal(byId.get('shortcuts-modal').hidden, false);
  assert.equal(byId.get('shortcuts-modal').getAttribute('data-open'), '1');

  win.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(byId.get('shortcuts-modal').getAttribute('data-open'), '0');
  await new Promise(r => setTimeout(r, 180));
  assert.equal(byId.get('shortcuts-modal').hidden, true);
  assert.equal(doc.activeElement, sBtn);
});

test('loadPendingContext renders prefetchedPost synchronously without calling inspect_tiktok_post', async () => {
  const calls = [];
  const prefetched = {
    username: 'instant',
    videoId: '7400000000000000999',
    createdAt: '2026-12-24T00:00:00Z',
    postUrl: 'https://www.tiktok.com/@instant/video/7400000000000000999',
    caption: 'Fast caption',
    ffmpegAvailable: true,
    items: [{
      kind: 'video',
      thumbnailUrl: '',
      formats: [{ id: 'best', label: '1080p MP4', ext: 'mp4', width: 1080, height: 1920, videoUrl: 'https://v.tiktokcdn.com/i.mp4' }]
    }]
  };
  const { byId } = createHarness(cmd => {
    calls.push(cmd);
    if (cmd === 'take_pending_downloader_context') {
      return Promise.resolve({
        url: 'https://www.tiktok.com/@i/video/7400000000000000999',
        payloadJson: null,
        prefetchedPost: prefetched
      });
    }
    if (cmd === 'inspect_tiktok_post') throw new Error('Should not re-inspect when prefetchedPost exists');
    return Promise.resolve(null);
  });
  await flush();
  assert.equal(calls.includes('inspect_tiktok_post'), false);
  assert.equal(byId.get('url-input').value, prefetched.postUrl);
  assert.equal(byId.get('download-selected-btn').disabled, false);
  assert.match(byId.get('status-box').textContent, /Ready/i);
});

test('format-presets chips mirror format-select and switch active format on click', async () => {
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') {
      return Promise.resolve({
        url: 'https://www.tiktok.com/@creator/video/7400000000000000888',
        prefetchedPost: {
          username: 'creator',
          videoId: '7400000000000000888',
          createdAt: '2026-12-24T00:00:00Z',
          postUrl: 'https://www.tiktok.com/@creator/video/7400000000000000888',
          caption: 'Multi-quality',
          ffmpegAvailable: true,
          items: [{
            kind: 'video',
            thumbnailUrl: '',
            formats: [
              { id: 'f1080', label: '1080p MP4', ext: 'mp4', width: 1080, height: 1920, videoUrl: 'https://v.tiktokcdn.com/1080.mp4' },
              { id: 'f720', label: '720p MP4', ext: 'mp4', width: 720, height: 1280, videoUrl: 'https://v.tiktokcdn.com/720.mp4' },
              { id: 'fgif', label: 'Animated GIF', ext: 'gif', width: 480, height: 854, videoUrl: 'https://v.tiktokcdn.com/1080.mp4' }
            ]
          }]
        }
      });
    }
    return Promise.resolve(null);
  });
  await flush();
  const presets = byId.get('format-presets');
  assert.equal(presets.hidden, false);
  assert.equal(presets.children.length, 3);
  assert.equal(presets.children[0].getAttribute('aria-pressed'), 'true');
  presets.children[1].dispatchEvent({ type: 'click' });
  assert.equal(byId.get('format-select').value, 'f720');
  assert.equal(presets.children[0].getAttribute('aria-pressed'), 'false');
  assert.equal(presets.children[1].getAttribute('aria-pressed'), 'true');
});

test('formatOutputPattern escapes reserved Windows stems, caps videoId to 24 chars, and forces .mp4 for video', async () => {
  const post = {
    username: 'CON',
    videoId: '123456789012345678901234567890',
    createdAt: '2026-12-24T10:00:00Z',
    postUrl: 'https://www.tiktok.com/@CON/video/123456789012345678901234567890',
    caption: 'Test caption',
    ffmpegAvailable: true,
    items: [{
      kind: 'video',
      thumbnailUrl: '',
      formats: [{ id: 'v0', ext: 'mov', label: 'Video 1080p', videoUrl: 'https://v.tiktokcdn.com/a.mp4' }]
    }]
  };
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'inspect_tiktok_post') return Promise.resolve(post);
    return Promise.resolve(null);
  });
  await flush();

  byId.get('url-input').value = post.postUrl;
  byId.get('inspect-btn').dispatchEvent({ type: 'click' });
  await flush();

  assert.equal(byId.get('output-name-preview').textContent, '_CON-20261224-123456789012345678901234.mp4');
});

test('resetPostView clears caption, preview, slide strip, and summary on Clear and failed inspect', async () => {
  let failInspect = false;
  const post = {
    username: 'alice',
    videoId: '7400000000000000009',
    createdAt: '2026-12-20T00:00:00Z',
    postUrl: 'https://www.tiktok.com/@alice/photo/7400000000000000009',
    caption: 'Loaded caption',
    ffmpegAvailable: false,
    items: [
      { kind: 'image', thumbnailUrl: 'https://p16.tiktokcdn.com/1.jpg', formats: [{ id: 'i0', ext: 'jpg', videoUrl: 'https://p16.tiktokcdn.com/1.jpg' }] },
      { kind: 'image', thumbnailUrl: 'https://p16.tiktokcdn.com/2.jpg', formats: [{ id: 'i1', ext: 'jpg', videoUrl: 'https://p16.tiktokcdn.com/2.jpg' }] }
    ]
  };
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'inspect_tiktok_post') {
      return failInspect ? Promise.reject(new Error('network boom')) : Promise.resolve(post);
    }
    return Promise.resolve(null);
  });
  await flush();

  byId.get('url-input').value = post.postUrl;
  byId.get('inspect-btn').dispatchEvent({ type: 'click' });
  await flush();
  assert.equal(byId.get('caption-input').value, 'Loaded caption');
  assert.equal(byId.get('slide-strip').hidden, false);

  byId.get('clear-url-btn').dispatchEvent({ type: 'click' });
  assert.equal(byId.get('caption-input').value, '');
  assert.equal(byId.get('slide-strip').hidden, true);
  assert.equal(byId.get('preview-tag').hidden, true);
  assert.match(byId.get('post-summary').textContent, /Waiting for a link/);
  assert.equal(byId.get('output-name-preview').textContent, 'username-YYYYMMDD-videoId.mp4');

  failInspect = true;
  byId.get('url-input').value = post.postUrl;
  byId.get('inspect-btn').dispatchEvent({ type: 'click' });
  await flush();
  assert.equal(byId.get('caption-input').value, '');
  assert.equal(byId.get('status-box').getAttribute('data-tone'), 'err');
  assert.match(byId.get('status-box').textContent, /network boom/);
});

test('setBusy locks inputs during inspect and Cancel aborts stale response', async () => {
  let resolveInspect;
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'inspect_tiktok_post') {
      return new Promise(resolve => { resolveInspect = resolve; });
    }
    return Promise.resolve(null);
  });
  await flush();

  const url = 'https://www.tiktok.com/@bob/video/7400000000000000010';
  byId.get('url-input').value = url;
  byId.get('inspect-btn').dispatchEvent({ type: 'click' });

  assert.equal(byId.get('url-input').disabled, true);
  assert.equal(byId.get('paste-btn').disabled, true);
  assert.equal(byId.get('clear-url-btn').disabled, true);
  assert.equal(byId.get('inspect-btn').disabled, true);
  assert.equal(byId.get('cancel-btn').hidden, false);

  byId.get('cancel-btn').dispatchEvent({ type: 'click' });
  assert.equal(byId.get('url-input').disabled, false);
  assert.equal(byId.get('paste-btn').disabled, false);
  assert.equal(byId.get('clear-url-btn').disabled, false);
  assert.equal(byId.get('cancel-btn').hidden, true);
  assert.match(byId.get('status-box').textContent, /Cancelled/);

  // Late response from the cancelled op must be ignored.
  resolveInspect({
    username: 'stale',
    videoId: '7400000000000000010',
    createdAt: '2026-12-24T00:00:00Z',
    postUrl: url,
    caption: 'Should be ignored',
    ffmpegAvailable: false,
    items: [{ kind: 'video', thumbnailUrl: '', formats: [{ id: 'v0', ext: 'mp4', videoUrl: 'https://v.tiktokcdn.com/s.mp4' }] }]
  });
  await flush();
  assert.equal(byId.get('caption-input').value, '');
});

test('preview pan clamps translate offsets to box bounds at current zoom', async () => {
  const post = {
    username: 'photouser',
    videoId: '7400000000000000011',
    createdAt: '2026-12-24T00:00:00Z',
    postUrl: 'https://www.tiktok.com/@photouser/photo/7400000000000000011',
    caption: '',
    ffmpegAvailable: false,
    items: [{ kind: 'image', thumbnailUrl: 'https://p16.tiktokcdn.com/p.jpg', formats: [{ id: 'i0', ext: 'jpg', videoUrl: 'https://p16.tiktokcdn.com/p.jpg' }] }]
  };
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'inspect_tiktok_post') return Promise.resolve(post);
    return Promise.resolve(null);
  });
  await flush();

  byId.get('url-input').value = post.postUrl;
  byId.get('inspect-btn').dispatchEvent({ type: 'click' });
  await flush();

  const previewBox = byId.get('preview-box');
  const thumb = previewBox.children.find(c => c.id === 'preview-thumb');
  assert.ok(thumb, 'preview thumb should be mounted');
  thumb.onload();

  const slider = byId.get('preview-zoom-slider');
  slider.value = '200';
  slider.dispatchEvent({ type: 'input' });
  // At 2x zoom on 320x260 box: maxX = 160, maxY = 130
  previewBox.dispatchEvent({ type: 'pointerdown', button: 0, pointerId: 1, clientX: 100, clientY: 100 });
  previewBox.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 900, clientY: -900 });
  previewBox.dispatchEvent({ type: 'pointerup', pointerId: 1 });
  assert.equal(thumb.style.transform, 'translate(160px, -130px) scale(2)');
});

test('borderless window controls invoke window_control, swap maximize/restore SVG, and honor __ttnowSetBorderless', async () => {
  let maxState = false;
  const winCalls = [];
  const { byId, win } = createHarness((cmd, args) => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve(null);
    if (cmd === 'get_settings') return Promise.resolve({ borderlessTitlebar: true });
    if (cmd === 'window_control') {
      winCalls.push(args?.action);
      if (args?.action === 'toggle_maximize') maxState = !maxState;
      return Promise.resolve({ maximized: maxState });
    }
    return Promise.resolve(null);
  });
  await flush();

  const shell = byId.get('studio-shell');
  const drag = byId.get('window-drag-region');
  const maxBtn = byId.get('win-max-btn');
  assert.equal(shell.getAttribute('data-borderless'), '1');
  assert.equal(drag.getAttribute('data-tauri-drag-region'), '');

  byId.get('win-min-btn').dispatchEvent({ type: 'click' });
  maxBtn.dispatchEvent({ type: 'click' });
  await flush();
  assert.equal(shell.getAttribute('data-maximized'), '1');
  assert.equal(maxBtn.getAttribute('data-maximized'), '1');
  assert.equal(maxBtn.getAttribute('aria-label'), 'Restore window');
  assert.match(maxBtn.innerHTML, /M4 4\.5V1\.5h6\.5v6\.5H7\.5/, 'restore SVG path must match main window verbatim');

  drag.dispatchEvent({ type: 'dblclick', target: drag });
  await flush();
  assert.equal(shell.getAttribute('data-maximized'), '0');
  assert.match(maxBtn.innerHTML, /rect x="2" y="2" width="8" height="8"/, 'maximize SVG path must match main window verbatim');

  byId.get('win-close-btn').dispatchEvent({ type: 'click' });
  assert.ok(winCalls.includes('minimize'));
  assert.ok(winCalls.includes('toggle_maximize'));
  assert.ok(winCalls.includes('close'));

  // Clicking a nested button must not trigger drag.
  const nestedBtn = { closest: sel => (sel.includes('button') ? {} : null) };
  const callsBeforeDrag = winCalls.length;
  drag.dispatchEvent({ type: 'mousedown', button: 0, detail: 1, target: nestedBtn });
  assert.equal(winCalls.length, callsBeforeDrag);

  drag.dispatchEvent({ type: 'mousedown', button: 0, detail: 1, target: drag });
  assert.equal(winCalls[winCalls.length - 1], 'drag');

  win.__ttnowSetBorderless(false);
  assert.equal(shell.getAttribute('data-borderless'), '0');
  assert.equal(drag.getAttribute('data-tauri-drag-region'), null);
});

test('carousel slide switch prevents stale onload, keeps prior image dimmed, syncs zoom bar before load, and hides tag on error', async () => {
  const post = {
    username: 'hudson',
    videoId: '7677334667078503700',
    createdAt: '2026-12-24T00:00:00Z',
    postUrl: 'https://www.tiktok.com/@hudson/photo/7677334667078503700',
    caption: 'Slides',
    ffmpegAvailable: true,
    items: [
      { kind: 'image', thumbnailUrl: 'https://p16.tiktokcdn.com/t1.jpg', formats: [{ id: 'i0', ext: 'jpg', videoUrl: 'https://p16.tiktokcdn.com/f1.jpg' }] },
      { kind: 'image', thumbnailUrl: 'https://p16.tiktokcdn.com/t2.jpg', formats: [{ id: 'i1', ext: 'jpg', videoUrl: 'https://p16.tiktokcdn.com/f2.jpg' }] }
    ]
  };
  const { byId } = createHarness(cmd => {
    if (cmd === 'take_pending_downloader_context') return Promise.resolve({ url: post.postUrl, prefetchedPost: post });
    return Promise.resolve(null);
  });
  await flush();

  const pbox = byId.get('preview-box');
  const thumb = pbox.children.find(c => c.id === 'preview-thumb');
  assert.ok(thumb);
  assert.equal(thumb.src, 'https://p16.tiktokcdn.com/f1.jpg', 'main preview must prefer full-res image URL');
  assert.equal(thumb.decoding, 'async');
  assert.equal(byId.get('preview-zoom-bar').hidden, false, 'zoom bar must sync synchronously before image onload');
  thumb.naturalWidth = 1080;
  thumb.naturalHeight = 1440;
  thumb.onload();
  assert.equal(thumb.hidden, false);
  assert.equal(byId.get('preview-empty').hidden, true);
  assert.equal(byId.get('preview-tag').hidden, false);

  // Switch to slide 2: keep old image softly dimmed (no SVG flash!) and capture stale handler.
  const staleOnload = thumb.onload;
  byId.get('slide-strip').children[1].dispatchEvent({ type: 'click' });
  assert.equal(thumb.hidden, false, 'previous slide must stay visible while next decodes');
  assert.equal(thumb.classList.contains('is-loading'), true);
  assert.equal(byId.get('preview-empty').hidden, true);
  assert.equal(thumb.src, 'https://p16.tiktokcdn.com/f2.jpg');

  // Calling stale slide 1 onload must be ignored (no flicker back to slide 1 state).
  staleOnload();
  assert.equal(thumb.classList.contains('is-loading'), true, 'stale onload must not clear loading state');

  // Slide 2 error falls back to thumbnail URL, then hides preview-tag on final failure.
  thumb.onerror();
  assert.equal(thumb.src, 'https://p16.tiktokcdn.com/t2.jpg');
  thumb.onerror();
  assert.equal(byId.get('preview-tag').hidden, true, 'orphan badge must hide when preview is unavailable');
  assert.equal(byId.get('preview-empty').hidden, false);
});
