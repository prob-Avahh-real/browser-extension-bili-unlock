import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEl } from './dom-stub.js';
import { bootContent } from '../src/content.js';
import { startBiliUnlock } from '../src/player.js';

function makeVideo(overrides = {}) {
  return {
    readyState: 4,
    playbackRate: 1,
    defaultPlaybackRate: 1,
    currentTime: 100,
    duration: 200,
    isConnected: true,
    ...overrides,
  };
}

function memoryStorage(initial = {}) {
  const data = { ...initial };
  const sets = [];
  return {
    sets,
    async get() {
      return { ...data };
    },
    async set(obj) {
      Object.assign(data, obj);
      sets.push({ ...obj });
    },
  };
}

async function loadContent({
  hostname = 'www.bilibili.com',
  videos = [makeVideo()],
  storage = {},
  enabledResponse = { enabled: true },
} = {}) {
  const head = makeEl('head');
  const body = makeEl('body');
  const documentElement = makeEl('html');
  const store = memoryStorage(storage);
  const document = {
    readyState: 'complete',
    documentElement,
    head,
    body,
    getElementById: () => null,
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => (sel === 'video' ? videos[0] ?? null : null),
    querySelectorAll: (sel) => (sel === 'video' ? videos : []),
    addEventListener: () => {},
  };

  const player = startBiliUnlock({
    document,
    location: { hostname },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    storage: store,
    requestEnabled: () => enabledResponse,
  });
  await player.ready;

  const panel = () => body.children.find((child) => child.id === 'video-unlock-panel' && child.isConnected) || null;

  function clickButton(attrs) {
    const panelEl = panel();
    assert.ok(panelEl, 'panel should exist');
    const button = { isConnected: true, getAttribute: (name) => attrs[name] ?? null };
    panelEl.fire('click', { target: { closest: (sel) => (sel === 'button' ? button : null) } });
    return button;
  }

  return { body, head, videos, storeSet: store.sets, panel, clickButton, setEnabled: player.setEnabled };
}

test('injects panel and styles on bilibili when a video is present', async () => {
  const { panel, head } = await loadContent();
  assert.ok(panel(), 'panel appended to body');
  assert.ok(head.children.some((child) => child.id === 'video-unlock-style'), 'style injected');
});

test('injects the panel on b23.tv', async () => {
  const { panel } = await loadContent({ hostname: 'b23.tv' });
  assert.ok(panel());
});

test('does not inject panel on non-bilibili hosts', async () => {
  const { panel } = await loadContent({ hostname: 'example.com' });
  assert.equal(panel(), null);
});

test('does not inject panel on lookalike bilibili hosts', async () => {
  for (const hostname of ['evilbilibili.com', 'bilibili.evil.com', 'b23.tv.evil.com']) {
    const { panel } = await loadContent({ hostname });
    assert.equal(panel(), null, hostname);
  }
});

test('toggle-enabled message removes and restores the panel', async () => {
  const { panel, setEnabled } = await loadContent();
  assert.ok(panel(), 'panel initially present');
  setEnabled(false);
  assert.equal(panel(), null, 'panel removed when disabled');
  setEnabled(true);
  assert.ok(panel(), 'panel restored when re-enabled');
});

test('does not inject panel when extension is disabled', async () => {
  const { panel } = await loadContent({ enabledResponse: { enabled: false } });
  assert.equal(panel(), null);
});

test('speed button sets playbackRate and persists state', async () => {
  const video = makeVideo();
  const { clickButton, storeSet } = await loadContent({ videos: [video] });
  clickButton({ 'data-speed': '2' });
  assert.equal(video.playbackRate, 2);
  assert.equal(video.defaultPlaybackRate, 2);
  assert.deepEqual(storeSet.at(-1), { videoUnlockSpeed: 2, videoUnlockQuality: 'auto' });
});

test('rewind/forward buttons seek by 30s and clamp to bounds', async () => {
  const video = makeVideo({ currentTime: 100, duration: 200 });
  const { clickButton } = await loadContent({ videos: [video] });
  clickButton({ 'data-action': 'rewind' });
  assert.equal(video.currentTime, 70);
  clickButton({ 'data-action': 'forward' });
  assert.equal(video.currentTime, 100);
});

test('seek clamps at zero and duration', async () => {
  const video = makeVideo({ currentTime: 10, duration: 40 });
  const { clickButton } = await loadContent({ videos: [video] });
  clickButton({ 'data-action': 'rewind' });
  assert.equal(video.currentTime, 0);
  video.currentTime = 35;
  clickButton({ 'data-action': 'forward' });
  assert.equal(video.currentTime, 40);
});

test('seek ignores a non-finite duration and clamps at zero', async () => {
  const video = makeVideo({ currentTime: 5, duration: Number.NaN });
  const { clickButton } = await loadContent({ videos: [video] });
  clickButton({ 'data-action': 'rewind' });
  assert.equal(video.currentTime, 0);
});

test('restores persisted speed on init', async () => {
  const video = makeVideo();
  await loadContent({ videos: [video], storage: { videoUnlockSpeed: 1.5 } });
  assert.equal(video.playbackRate, 1.5);
  assert.equal(video.defaultPlaybackRate, 1.5);
});

test('bootContent delivers toggle-enabled through the message bus', async () => {
  const head = makeEl('head');
  const body = makeEl('body');
  const listeners = [];
  const document = {
    readyState: 'complete',
    documentElement: makeEl('html'),
    head,
    body,
    getElementById: () => null,
    createElement: (tag) => makeEl(tag),
    querySelector: () => ({ readyState: 4, playbackRate: 1, defaultPlaybackRate: 1 }),
    querySelectorAll: (sel) => (sel === 'video' ? [{ readyState: 4 }] : []),
    addEventListener: () => {},
  };
  const player = bootContent({
    document,
    location: { hostname: 'www.bilibili.com' },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    chrome: {
      storage: {
        local: {
          get(_keys, callback) { callback({}); },
          set(_items, callback) { callback(); },
        },
      },
      runtime: {
        onMessage: { addListener: (fn) => listeners.push(fn) },
        sendMessage: () => Promise.resolve({ enabled: true }),
      },
    },
  });
  await player.ready;
  assert.ok(player.panel(), 'panel injected through the content entry');
  listeners[0]({ type: 'toggle-enabled', enabled: false }, {}, () => {});
  assert.equal(player.panel(), null);
});
