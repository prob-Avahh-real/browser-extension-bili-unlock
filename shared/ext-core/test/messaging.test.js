import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessageBus, defineMessageContract } from '@brynn/ext-core/messaging';

const flush = () => new Promise((resolve) => setImmediate(resolve));

const contract = defineMessageContract({
  ping: {},
  save: { fields: { enabled: 'boolean' } },
});

function runtimeWith(listeners) {
  return {
    onMessage: {
      addListener(fn) {
        listeners.push(fn);
      },
      removeListener(fn) {
        const index = listeners.indexOf(fn);
        if (index >= 0) listeners.splice(index, 1);
      },
    },
    sendMessage(message) {
      return Promise.resolve({ echo: message });
    },
  };
}

test('defineMessageContract rejects unknown field kinds', () => {
  assert.throws(() => defineMessageContract({ bad: { fields: { n: 'object' } } }), /unsupported field type/);
});

test('async handler keeps the message channel open and replies', async () => {
  const listeners = [];
  const runtime = runtimeWith(listeners);
  const bus = createMessageBus({ runtime, contract });
  bus.on('ping', async () => ({ pong: true }));
  bus.install();
  const responses = [];
  const keepAlive = listeners[0]({ type: 'ping' }, {}, (response) => responses.push(response));
  assert.equal(keepAlive, true);
  await flush();
  assert.deepEqual(responses, [{ pong: true }]);
});

test('sync handler replies without keeping the channel open', () => {
  const listeners = [];
  const bus = createMessageBus({ runtime: runtimeWith(listeners), contract });
  bus.on('ping', () => ({ pong: 1 }));
  bus.install();
  const responses = [];
  const keepAlive = listeners[0]({ type: 'ping' }, {}, (response) => responses.push(response));
  assert.equal(keepAlive, undefined);
  assert.deepEqual(responses, [{ pong: 1 }]);
});

test('unknown incoming messages are ignored', () => {
  const listeners = [];
  const bus = createMessageBus({ runtime: runtimeWith(listeners), contract });
  bus.on('ping', () => ({ pong: true }));
  bus.install();
  const responses = [];
  const result = listeners[0]({ type: 'other' }, {}, (response) => responses.push(response));
  assert.equal(result, undefined);
  assert.deepEqual(responses, []);
});

test('invalid incoming payload returns an error response', () => {
  const listeners = [];
  const bus = createMessageBus({ runtime: runtimeWith(listeners), contract });
  bus.on('save', () => ({ ok: true }));
  bus.install();
  const responses = [];
  listeners[0]({ type: 'save', enabled: 'no' }, {}, (response) => responses.push(response));
  assert.equal(responses[0].ok, false);
  assert.match(responses[0].error, /enabled must be boolean/);
});

test('send validates the contract and uses runtime.sendMessage', async () => {
  const sent = [];
  const runtime = {
    onMessage: { addListener() {} },
    sendMessage(message) {
      sent.push(message);
      return Promise.resolve({ ok: true });
    },
  };
  const bus = createMessageBus({ runtime, contract });
  const response = await bus.send({ type: 'save', enabled: false });
  assert.deepEqual(response, { ok: true });
  assert.deepEqual(sent, [{ type: 'save', enabled: false }]);
  await assert.rejects(() => bus.send({ type: 'nope' }), /unknown message type/);
  await assert.rejects(() => bus.send({ type: 'save', enabled: 1 }), /must be boolean/);
});

test('send falls back to the callback form', async () => {
  const runtime = {
    onMessage: { addListener() {} },
    sendMessage(_message, callback) {
      callback({ from: 'callback' });
    },
  };
  const bus = createMessageBus({ runtime, contract });
  assert.deepEqual(await bus.send({ type: 'ping' }), { from: 'callback' });
});

test('sendToTab requires an integer tab and the tabs API', async () => {
  const tabs = {
    sendMessage(tabId, message) {
      return Promise.resolve({ tabId, message });
    },
  };
  const bus = createMessageBus({
    runtime: { onMessage: { addListener() {} }, sendMessage() { return Promise.resolve({}); } },
    tabs,
    contract,
  });
  const response = await bus.sendToTab(4, { type: 'ping' });
  assert.equal(response.tabId, 4);
  await assert.rejects(() => bus.sendToTab('4', { type: 'ping' }), /tabId must be an integer/);
  const bare = createMessageBus({ runtime: { sendMessage() { return Promise.resolve({}); } }, contract });
  await assert.rejects(() => bare.sendToTab(1, { type: 'ping' }), /tabs.sendMessage is not available/);
});

test('install is idempotent and can be removed', () => {
  const listeners = [];
  const bus = createMessageBus({ runtime: runtimeWith(listeners), contract });
  const remove = bus.install();
  assert.equal(listeners.length, 1);
  assert.throws(() => bus.install(), /already installed/);
  remove();
  assert.equal(listeners.length, 0);
  bus.install();
  assert.equal(listeners.length, 1);
});

test('handler failures resolve to an error response', async () => {
  const listeners = [];
  const bus = createMessageBus({ runtime: runtimeWith(listeners), contract });
  bus.on('ping', async () => {
    throw new Error('boom');
  });
  bus.install();
  const responses = [];
  listeners[0]({ type: 'ping' }, {}, (response) => responses.push(response));
  await flush();
  assert.deepEqual(responses, [{ ok: false, error: 'boom' }]);
});

test('a bus without a contract still delivers registered types', async () => {
  const listeners = [];
  const bus = createMessageBus({ runtime: runtimeWith(listeners) });
  bus.on('state-request', async () => ({ enabled: true }));
  bus.install();
  const responses = [];
  listeners[0]({ type: 'state-request' }, {}, (response) => responses.push(response));
  await flush();
  assert.deepEqual(responses, [{ enabled: true }]);
  await assert.rejects(
    () => bus.send({ type: '' }),
    /message.type must be a non-empty string/,
  );
});
