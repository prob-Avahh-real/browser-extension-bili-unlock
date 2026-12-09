import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { assertMv3Permissions } from './permissions.js';

export const DEFAULT_FIREFOX_MIN_VERSION = '121.0';

export function toChromeManifest(manifest) {
  const copy = structuredClone(manifest);
  delete copy.browser_specific_settings;
  return copy;
}

export function toFirefoxManifest(manifest, {
  geckoId,
  strictMinVersion = DEFAULT_FIREFOX_MIN_VERSION,
} = {}) {
  if (typeof geckoId !== 'string' || geckoId.length === 0) {
    throw new Error('Firefox packaging requires a gecko id');
  }
  if (typeof strictMinVersion !== 'string' || strictMinVersion.length === 0) {
    throw new Error('Firefox packaging requires strictMinVersion');
  }
  const copy = structuredClone(manifest);
  copy.browser_specific_settings = {
    gecko: {
      id: geckoId,
      strict_min_version: strictMinVersion,
    },
  };
  return copy;
}

function requiredPaths(manifest) {
  const paths = [];
  if (manifest.background?.service_worker) paths.push(manifest.background.service_worker);
  for (const script of manifest.content_scripts || []) paths.push(...(script.js || []));
  for (const script of manifest.content_scripts || []) paths.push(...(script.css || []));
  if (manifest.action?.default_popup) paths.push(manifest.action.default_popup);
  return paths;
}

export function packageExtension({
  manifest,
  browser = 'chrome',
  outDir,
  files,
  policy,
  geckoId,
  strictMinVersion,
} = {}) {
  if (browser !== 'chrome' && browser !== 'firefox') {
    throw new Error(`unsupported browser target: ${browser}`);
  }
  if (!manifest || typeof manifest !== 'object') throw new Error('manifest is required');
  if (typeof outDir !== 'string' || outDir.length === 0) throw new Error('outDir is required');
  const resolvedOut = path.resolve(outDir);
  if (resolvedOut === path.parse(resolvedOut).root) {
    throw new Error('refusing to package into the filesystem root');
  }
  if (!files || typeof files !== 'object') throw new Error('files map is required');

  const rendered = browser === 'firefox'
    ? toFirefoxManifest(manifest, { geckoId, strictMinVersion })
    : toChromeManifest(manifest);
  assertMv3Permissions(rendered, policy);

  for (const rel of requiredPaths(rendered)) {
    if (!Object.prototype.hasOwnProperty.call(files, rel)) {
      throw new Error(`package missing file for manifest entry: ${rel}`);
    }
  }
  for (const [rel, source] of Object.entries(files)) {
    if (typeof rel !== 'string' || rel.length === 0 || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) {
      throw new Error(`package file path must be a relative path inside the extension: ${rel}`);
    }
    if (typeof source !== 'string' || !fs.existsSync(source)) {
      throw new Error(`package source missing for ${rel}`);
    }
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(rendered, null, 2)}\n`);
  for (const [rel, source] of Object.entries(files)) {
    const dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest);
  }
  return { browser, outDir, manifest: rendered };
}

export function zipDirectory(directory, zipPath) {
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
    throw new Error(`zip source directory missing: ${directory}`);
  }
  const destination = path.resolve(zipPath);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  if (fs.existsSync(destination)) fs.rmSync(destination);
  const result = spawnSync('zip', ['-r', destination, '.'], {
    cwd: directory,
    encoding: 'utf8',
  });
  if (result.error) {
    throw new Error(`zip failed to start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`zip failed (${result.status}): ${result.stderr || result.stdout}`);
  }
  if (!fs.existsSync(destination)) throw new Error(`zip was not written: ${destination}`);
  return destination;
}
