import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildExtensions } from '../scripts/build.mjs';
import { BILI_CONTENT_MATCHES } from '../src/policy.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function launchOptions(extPath) {
  const args = [
    `--disable-extensions-except=${extPath}`,
    `--load-extension=${extPath}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
  ];
  const options = {
    headless: false,
    args,
    // Playwright's default Chromium flags include --disable-extensions, which
    // blocks --load-extension. Drop that one flag and keep the rest.
    // Use Playwright's Chromium (Chrome for Testing). Branded Google Chrome
    // ignores --load-extension, so BILI_CHROME_CHANNEL=chrome will not load.
    ignoreDefaultArgs: ['--disable-extensions'],
  };
  if (process.env.BILI_CHROME_CHANNEL) options.channel = process.env.BILI_CHROME_CHANNEL;
  return options;
}

async function waitForServiceWorker(context) {
  const existing = context.serviceWorkers();
  if (existing.length > 0) return existing[0];
  return context.waitForEvent('serviceworker', { timeout: 20000 });
}

async function main() {
  const outRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bili-load-'));
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bili-chrome-'));
  const { chrome } = await buildExtensions({ outRoot });
  const extPath = chrome.outDir;
  const context = await chromium.launchPersistentContext(userDataDir, launchOptions(extPath));
  try {
    const worker = await waitForServiceWorker(context);
    const extensionUrl = new URL(worker.url());
    assert.equal(extensionUrl.protocol, 'chrome-extension:');
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionUrl.host}/popup.html`);
    const manifest = await page.evaluate(() => chrome.runtime.getManifest());
    assert.deepEqual(manifest.permissions, ['storage']);
    assert.equal(manifest.host_permissions, undefined);
    assert.deepEqual(manifest.content_scripts[0].matches, [...BILI_CONTENT_MATCHES]);
    assert.equal(await page.locator('h3').textContent(), 'biliUnlock');

    const enabled = await page.evaluate(async () => chrome.runtime.sendMessage({ type: 'state-request' }));
    assert.deepEqual(enabled, { enabled: true });
    const saved = await page.evaluate(async () => {
      const ack = await chrome.runtime.sendMessage({ type: 'save-state', enabled: false });
      const next = await chrome.runtime.sendMessage({ type: 'state-request' });
      return { ack, next };
    });
    assert.deepEqual(saved.ack, { ok: true });
    assert.deepEqual(saved.next, { enabled: false });
    console.log(`load smoke ok: chrome-extension://${extensionUrl.host} permissions=${manifest.permissions.join(',')}`);
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
