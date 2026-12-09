import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const proj = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const need = [
  'AGENTS.md',
  'manifest.json',
  'src/background.js',
  'src/content.js',
  'src/popup.js',
  'src/player.js',
  'shared/ext-core/src/index.js',
  'shared/ext-core/package.json',
];

test('project smoke: critical files exist', () => {
  for (const rel of need) {
    assert.ok(fs.existsSync(path.join(proj, rel)), `missing ${rel}`);
  }
});

test('project has identity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(proj, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'biliunlock');
  const core = JSON.parse(fs.readFileSync(path.join(proj, 'shared/ext-core/package.json'), 'utf8'));
  assert.equal(core.name, '@brynn/ext-core');
});
