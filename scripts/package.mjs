import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipDirectory } from '@brynn/ext-core/packaging';
import { buildExtensions } from './build.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chrome, firefox } = await buildExtensions();
const version = chrome.manifest.version;
const chromeZip = zipDirectory(chrome.outDir, path.join(root, 'dist', `biliunlock-${version}-chrome.zip`));
const firefoxZip = zipDirectory(firefox.outDir, path.join(root, 'dist', `biliunlock-${version}-firefox.zip`));
console.log(chromeZip);
console.log(firefoxZip);
