import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEl } from './dom-stub.js';
import { registerPopup } from '../src/popup.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

function loadPopup({ enabled = true, tabsSendMessage } = {}) {
  const toggle = makeEl('input');
  toggle.id = 'enable-toggle';
  toggle.checked = false;
  const refreshBtn = makeEl('button');
  refreshBtn.id = 'refresh-btn';
  const document = {
    getElementById: (id) => (id === 'enable-toggle' ? toggle : id === 'refresh-btn' ? refreshBtn : null),
  };
  const calls = { sendMessage: [], tabsSendMessage: [], reloads: [] };
  const runtime = {
    sendMessage: (msg) => {
      calls.sendMessage.push(msg);
      return Promise.resolve(msg.type === 'state-request' ? { enabled } : { ok: true });
    },
  };
  const tabs = {
    query: async () => [{ id: 7 }],
    sendMessage: async (tabId, msg) => {
      calls.tabsSendMessage.push({ tabId, ...msg });
      if (tabsSendMessage) return tabsSendMessage(tabId, msg);
      return {};
    },
    reload: (id) => calls.reloads.push(id),
  };
  const pending = registerPopup({ document, runtime, tabs });
  return { toggle, refreshBtn, calls, pending };
}

test('popup reflects enabled state from background', async () => {
  const { toggle, pending } = loadPopup({ enabled: true });
  await pending;
  await flush();
  assert.equal(toggle.checked, true);
});

test('popup reflects disabled state from background', async () => {
  const { toggle, pending } = loadPopup({ enabled: false });
  await pending;
  await flush();
  assert.equal(toggle.checked, false);
});

test('toggle change saves state and notifies active tab', async () => {
  const { toggle, calls, pending } = loadPopup({ enabled: true });
  await pending;
  toggle.checked = false;
  await toggle.fire('change');
  assert.ok(calls.sendMessage.some((message) => message.type === 'save-state' && message.enabled === false));
  assert.ok(calls.tabsSendMessage.some((message) => message.type === 'toggle-enabled' && message.enabled === false && message.tabId === 7));
});

test('refresh button reloads the active tab', async () => {
  const { refreshBtn, calls, pending } = loadPopup();
  await pending;
  await refreshBtn.fire('click');
  assert.deepEqual(calls.reloads, [7]);
});

test('a missing content script does not undo the saved enabled state', async () => {
  const { toggle, calls, pending } = loadPopup({
    tabsSendMessage: async () => {
      throw new Error('Receiving end does not exist');
    },
  });
  await pending;
  toggle.checked = false;
  await toggle.fire('change');
  assert.ok(calls.sendMessage.some((message) => message.type === 'save-state' && message.enabled === false));
});
