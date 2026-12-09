import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMessageBus } from '@brynn/ext-core/messaging';
import { assertMv3Permissions } from '@brynn/ext-core/permissions';
import { toChromeManifest, toFirefoxManifest } from '@brynn/ext-core/packaging';
import { registerBackground } from '../src/background.js';
import { BILI_CONTENT_MATCHES, BILI_MV3_POLICY, FIREFOX_GECKO_ID } from '../src/policy.js';
import { BILI_PROTOCOL } from '../src/protocol.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const flush = () => new Promise((resolve) => setImmediate(resolve));

function readManifest() {
  return JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
}

test('source manifest keeps storage-only permissions and bilibili host matches', () => {
  const manifest = readManifest();
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal(Object.hasOwn(manifest, 'host_permissions'), false);
  assert.equal(Object.hasOwn(manifest, 'optional_host_permissions'), false);
  assert.deepEqual(manifest.content_scripts[0].matches, [...BILI_CONTENT_MATCHES]);
  assert.equal(manifest.content_scripts[0].js[0], 'content.js');
  assert.equal(manifest.background.service_worker, 'background.js');
  assertMv3Permissions(manifest, BILI_MV3_POLICY);
});

test('chrome and firefox renders of the source manifest stay least privilege', () => {
  const manifest = readManifest();
  const chrome = toChromeManifest(manifest);
  const firefox = toFirefoxManifest(manifest, { geckoId: FIREFOX_GECKO_ID });
  assert.deepEqual(chrome.permissions, firefox.permissions);
  assert.deepEqual(chrome.content_scripts, firefox.content_scripts);
  assert.equal(chrome.host_permissions, undefined);
  assert.equal(firefox.host_permissions, undefined);
  assert.equal(firefox.browser_specific_settings.gecko.id, FIREFOX_GECKO_ID);
  assertMv3Permissions(chrome, BILI_MV3_POLICY);
  assertMv3Permissions(firefox, BILI_MV3_POLICY);
});

test('message bus round-trips enabled state through the background consumer', async () => {
  const data = {};
  const sets = [];
  const installed = [];
  const runtime = {
    onInstalled: { addListener() {} },
    onMessage: { addListener(fn) { installed.push(fn); } },
    sendMessage(message) {
      return new Promise((resolve) => {
        const keepAlive = installed[0](message, {}, (response) => resolve(response));
        if (keepAlive !== true) resolve(undefined);
      });
    },
  };
  const storage = {
    async get(keys) {
      const out = {};
      for (const key of keys) if (key in data) out[key] = data[key];
      return out;
    },
    async set(items) {
      Object.assign(data, items);
      sets.push({ ...items });
    },
  };
  registerBackground({ runtime, storage });
  const client = createMessageBus({ runtime, contract: BILI_PROTOCOL });

  assert.deepEqual(await client.send({ type: 'state-request' }), { enabled: true });
  assert.deepEqual(await client.send({ type: 'save-state', enabled: false }), { ok: true });
  assert.deepEqual(sets, [{ enabled: false }]);
  assert.deepEqual(await client.send({ type: 'state-request' }), { enabled: false });
  await assert.rejects(() => client.send({ type: 'toggle-enabled' }), /enabled must be boolean/);
  const responses = [];
  const ignored = installed[0]({ type: 'unrelated' }, {}, (response) => responses.push(response));
  assert.equal(ignored, undefined);
  await flush();
  assert.deepEqual(responses, []);
});
