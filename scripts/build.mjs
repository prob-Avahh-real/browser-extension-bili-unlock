import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_FIREFOX_MIN_VERSION, packageExtension } from '@brynn/ext-core/packaging';
import { BILI_MV3_POLICY, FIREFOX_GECKO_ID } from '../src/policy.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function buildExtensions({ outRoot = path.join(root, 'dist') } = {}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const bundleDir = path.join(outRoot, '.bundles');
  await esbuild.build({
    absWorkingDir: root,
    entryPoints: {
      background: 'src/background.js',
      content: 'src/content.js',
      popup: 'src/popup.js',
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    conditions: ['browser'],
    target: ['chrome114', 'firefox121'],
    outdir: bundleDir,
    legalComments: 'none',
    logLevel: 'silent',
  });

  const files = {
    'background.js': path.join(bundleDir, 'background.js'),
    'content.js': path.join(bundleDir, 'content.js'),
    'popup.js': path.join(bundleDir, 'popup.js'),
    'popup.html': path.join(root, 'popup.html'),
    'popup.css': path.join(root, 'popup.css'),
  };

  const chrome = packageExtension({
    browser: 'chrome',
    manifest,
    outDir: path.join(outRoot, 'chrome'),
    files,
    policy: BILI_MV3_POLICY,
  });
  const firefox = packageExtension({
    browser: 'firefox',
    manifest,
    outDir: path.join(outRoot, 'firefox'),
    files,
    policy: BILI_MV3_POLICY,
    geckoId: FIREFOX_GECKO_ID,
    strictMinVersion: DEFAULT_FIREFOX_MIN_VERSION,
  });
  return { chrome, firefox, bundleDir };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  buildExtensions()
    .then(({ chrome, firefox }) => {
      console.log(`chrome package: ${chrome.outDir}`);
      console.log(`firefox package: ${firefox.outDir}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
