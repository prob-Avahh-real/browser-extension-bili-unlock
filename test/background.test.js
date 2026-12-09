import test from 'node:test';
import assert from 'node:assert/strict';
import { registerBackground } from '../src/background.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

function memoryStorage(initial = {}) {
  const data = { ...initial };
  const sets = [];
  return {
    data,
    sets,
    async get(keys) {
      const out = {};
      for (const key of keys || []) if (key in data) out[key] = data[key];
      return out;
    },
    async set(items) {
      Object.assign(data, items);
      sets.push({ ...items });
    },
  };
}

function setup({ stored = {} } = {}) {
  const storage = memoryStorage(stored);
  const listeners = {};
  const runtime = {
    onInstalled: { addListener: (fn) => { listeners.installed = fn; } },
    onMessage: { addListener: (fn) => { listeners.message = fn; } },
  };
  const registered = registerBackground({ runtime, storage });
  return { listeners, storage, bus: registered.bus };
}

test('onInstalled defaults enabled to true', async () => {
  const { listeners, storage } = setup();
  listeners.installed();
  await flush();
  assert.deepEqual(storage.sets, [{ enabled: true }]);
  assert.equal(storage.data.enabled, true);
});

test('state-request returns enabled true when unset', async () => {
  const { bus } = setup({ stored: {} });
  const responses = [];
  const keepAlive = bus.listener({ type: 'state-request' }, {}, (response) => responses.push(response));
  assert.equal(keepAlive, true);
  await flush();
  assert.deepEqual(responses, [{ enabled: true }]);
});

test('state-request returns enabled false when stored false', async () => {
  const { bus } = setup({ stored: { enabled: false } });
  const responses = [];
  bus.listener({ type: 'state-request' }, {}, (response) => responses.push(response));
  await flush();
  assert.deepEqual(responses, [{ enabled: false }]);
});

test('save-state persists enabled flag', async () => {
  const { bus, storage } = setup();
  const responses = [];
  const keepAlive = bus.listener({ type: 'save-state', enabled: false }, {}, (response) => responses.push(response));
  assert.equal(keepAlive, true);
  await flush();
  assert.deepEqual(storage.sets, [{ enabled: false }]);
  assert.deepEqual(responses, [{ ok: true }]);
});

test('ignores unrelated messages', () => {
  const { bus } = setup();
  const responses = [];
  const result = bus.listener({ type: 'other' }, {}, (response) => responses.push(response));
  assert.equal(result, undefined);
  assert.deepEqual(responses, []);
});
