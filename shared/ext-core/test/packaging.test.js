import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  packageExtension,
  toChromeManifest,
  toFirefoxManifest,
  zipDirectory,
} from '@brynn/ext-core/packaging';

const policy = {
  allowedPermissions: ['storage'],
  allowedHostPermissions: [],
  allowedContentMatches: ['*://*.bilibili.com/*'],
};

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-core-pkg-'));
  const background = path.join(dir, 'background.js');
  const content = path.join(dir, 'content.js');
  const popup = path.join(dir, 'popup.html');
  fs.writeFileSync(background, 'background');
  fs.writeFileSync(content, 'content');
  fs.writeFileSync(popup, '<html></html>');
  const manifest = {
    manifest_version: 3,
    name: 'biliUnlock',
    version: '1.0.0',
    permissions: ['storage'],
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: ['*://*.bilibili.com/*'], js: ['content.js'] }],
    action: { default_popup: 'popup.html' },
  };
  const files = {
    'background.js': background,
    'content.js': content,
    'popup.html': popup,
  };
  return { dir, manifest, files };
}

test('chrome and firefox manifests share permissions and only firefox adds a gecko id', () => {
  const manifest = {
    manifest_version: 3,
    name: 'biliUnlock',
    version: '1.0.0',
    permissions: ['storage'],
    browser_specific_settings: { gecko: { id: 'stale@example.invalid' } },
  };
  const chrome = toChromeManifest(manifest);
  assert.equal(chrome.browser_specific_settings, undefined);
  assert.deepEqual(chrome.permissions, ['storage']);
  const firefox = toFirefoxManifest(manifest, { geckoId: 'biliunlock@browser-extension.invalid' });
  assert.equal(firefox.browser_specific_settings.gecko.id, 'biliunlock@browser-extension.invalid');
  assert.equal(firefox.browser_specific_settings.gecko.strict_min_version, '121.0');
  assert.deepEqual(firefox.permissions, chrome.permissions);
  assert.equal(firefox.host_permissions, undefined);
  assert.throws(() => toFirefoxManifest(manifest, {}), /gecko id/);
});

test('packageExtension writes a guarded chrome package and refuses to widen it', () => {
  const { dir, manifest, files } = fixture();
  const outDir = path.join(dir, 'chrome');
  const packed = packageExtension({
    browser: 'chrome',
    manifest,
    outDir,
    files,
    policy,
  });
  const written = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
  assert.equal(packed.browser, 'chrome');
  assert.deepEqual(written.permissions, ['storage']);
  assert.equal(written.host_permissions, undefined);
  assert.equal(written.browser_specific_settings, undefined);
  assert.equal(fs.readFileSync(path.join(outDir, 'background.js'), 'utf8'), 'background');

  const rejected = path.join(dir, 'rejected');
  assert.throws(() => packageExtension({
    browser: 'chrome',
    manifest: { ...manifest, host_permissions: ['<all_urls>'] },
    outDir: rejected,
    files,
    policy,
  }), /overbroad/);
  assert.equal(fs.existsSync(path.join(rejected, 'manifest.json')), false);
});

test('firefox package keeps the same matches and adds only the gecko block', () => {
  const { dir, manifest, files } = fixture();
  const outDir = path.join(dir, 'firefox');
  const packed = packageExtension({
    browser: 'firefox',
    manifest,
    outDir,
    files,
    policy,
    geckoId: 'biliunlock@browser-extension.invalid',
  });
  assert.equal(packed.manifest.browser_specific_settings.gecko.id, 'biliunlock@browser-extension.invalid');
  assert.deepEqual(packed.manifest.content_scripts[0].matches, manifest.content_scripts[0].matches);
  assert.deepEqual(packed.manifest.permissions, ['storage']);
  assert.equal('host_permissions' in packed.manifest, false);
});

test('packageExtension rejects missing manifest files and unknown browsers before writing', () => {
  const { dir, manifest, files } = fixture();
  assert.throws(() => packageExtension({
    browser: 'safari',
    manifest,
    outDir: path.join(dir, 'safari'),
    files,
    policy,
  }), /unsupported browser target/);
  assert.throws(() => packageExtension({
    browser: 'chrome',
    manifest,
    outDir: path.join(dir, 'missing'),
    files: { 'content.js': files['content.js'] },
    policy,
  }), /missing file for manifest entry: background.js/);
  assert.equal(fs.existsSync(path.join(dir, 'missing')), false);
});

test('zipDirectory archives the packaged extension', () => {
  const { dir, manifest, files } = fixture();
  const outDir = path.join(dir, 'chrome');
  packageExtension({ browser: 'chrome', manifest, outDir, files, policy });
  const zipPath = zipDirectory(outDir, path.join(dir, 'biliunlock-1.0.0-chrome.zip'));
  assert.ok(fs.statSync(zipPath).size > 0);
});
