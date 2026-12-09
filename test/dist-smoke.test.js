import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildExtensions } from '../scripts/build.mjs';
import { assertMv3Permissions } from '@brynn/ext-core/permissions';
import { BILI_CONTENT_MATCHES, BILI_MV3_POLICY, FIREFOX_GECKO_ID } from '../src/policy.js';

test('build emits chrome and firefox packages with the same minimum permissions', async () => {
  const outRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bili-build-'));
  const { chrome, firefox } = await buildExtensions({ outRoot });

  assert.deepEqual(chrome.manifest.permissions, ['storage']);
  assert.equal(Object.hasOwn(chrome.manifest, 'host_permissions'), false);
  assert.deepEqual(chrome.manifest.content_scripts[0].matches, [...BILI_CONTENT_MATCHES]);
  assert.deepEqual(firefox.manifest.permissions, chrome.manifest.permissions);
  assert.deepEqual(firefox.manifest.content_scripts, chrome.manifest.content_scripts);
  assert.equal(firefox.manifest.browser_specific_settings.gecko.id, FIREFOX_GECKO_ID);
  assert.equal(Object.hasOwn(firefox.manifest, 'host_permissions'), false);
  assertMv3Permissions(chrome.manifest, BILI_MV3_POLICY);
  assertMv3Permissions(firefox.manifest, BILI_MV3_POLICY);

  for (const target of ['chrome', 'firefox']) {
    const dir = path.join(outRoot, target);
    for (const file of ['manifest.json', 'background.js', 'content.js', 'popup.js', 'popup.html', 'popup.css']) {
      assert.ok(fs.existsSync(path.join(dir, file)), `${target} missing ${file}`);
    }
    const background = fs.readFileSync(path.join(dir, 'background.js'), 'utf8');
    const content = fs.readFileSync(path.join(dir, 'content.js'), 'utf8');
    assert.equal(background.includes('node:fs'), false);
    assert.equal(background.includes('<all_urls>'), false);
    assert.match(background, /state-request/);
    assert.match(background, /save-state/);
    assert.match(content, /toggle-enabled/);
    assert.match(content, /biliUnlock/);
    const html = fs.readFileSync(path.join(dir, 'popup.html'), 'utf8');
    assert.match(html, /popup\.js/);
    assert.match(html, /popup\.css/);
  }
});
