import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorage } from '@brynn/ext-core/storage';
import { resolveExtensionApi } from '@brynn/ext-core/browser';

test('promise storage get and set round-trip the requested area', async () => {
  const data = { enabled: true };
  const storage = {
    sync: {
      get(keys) {
        const out = {};
        for (const key of keys) if (key in data) out[key] = data[key];
        return Promise.resolve(out);
      },
      set(items) {
        Object.assign(data, items);
        return Promise.resolve();
      },
    },
  };
  const store = createStorage({ area: 'sync', storage });
  assert.deepEqual(await store.get(['enabled']), { enabled: true });
  await store.set({ enabled: false, theme: 'dark' });
  assert.equal(data.enabled, false);
  assert.equal(data.theme, 'dark');
});

test('callback storage invokes the callback once', async () => {
  const calls = [];
  const storage = {
    local: {
      get(keys, callback) {
        calls.push(['get', keys]);
        callback({ videoUnlockSpeed: 1.5 });
      },
      set(items, callback) {
        calls.push(['set', items]);
        callback();
      },
    },
  };
  const store = createStorage({ area: 'local', storage });
  assert.deepEqual(await store.get(['videoUnlockSpeed']), { videoUnlockSpeed: 1.5 });
  await store.set({ videoUnlockSpeed: 2 });
  assert.deepEqual(calls, [
    ['get', ['videoUnlockSpeed']],
    ['set', { videoUnlockSpeed: 2 }],
  ]);
});

test('callback lastError rejects the promise', async () => {
  const scope = { chrome: { runtime: {} } };
  const storage = {
    sync: {
      get(_keys, callback) {
        scope.chrome.runtime.lastError = { message: 'storage failed' };
        callback(undefined);
      },
      set() {},
    },
  };
  const store = createStorage({ area: 'sync', storage, scope });
  await assert.rejects(store.get(['enabled']), /storage failed/);
});

test('missing area and invalid set payload fail loudly', async () => {
  assert.throws(
    () => createStorage({ area: 'sync', storage: {} }),
    /storage\.sync is not available/,
  );
  const store = createStorage({
    area: 'local',
    storage: { local: { get() { return Promise.resolve({}); }, set() { return Promise.resolve(); } } },
  });
  await assert.rejects(store.set(['nope']), /storage.set requires an object/);
});

test('resolveExtensionApi prefers chrome and falls back to browser', () => {
  const chrome = { runtime: { id: 'chrome' } };
  const firefox = { runtime: { id: 'firefox' } };
  assert.equal(resolveExtensionApi({ chrome, browser: firefox }), chrome);
  assert.equal(resolveExtensionApi({ browser: firefox }), firefox);
  assert.throws(() => resolveExtensionApi({}), /No extension runtime found/);
});
