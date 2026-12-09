import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '@brynn/ext-core';
import * as browser from '@brynn/ext-core/browser';
import * as messaging from '@brynn/ext-core/messaging';
import * as storage from '@brynn/ext-core/storage';
import * as permissions from '@brynn/ext-core/permissions';
import * as packaging from '@brynn/ext-core/packaging';

test('root export exposes the MV3 core surface', () => {
  for (const name of [
    'createMessageBus',
    'defineMessageContract',
    'createStorage',
    'assertMv3Permissions',
    'isOverbroadMatchPattern',
    'packageExtension',
    'toChromeManifest',
    'toFirefoxManifest',
    'zipDirectory',
    'resolveExtensionApi',
  ]) {
    assert.equal(typeof core[name], 'function', name);
  }
});

test('subpath exports stay explicit', () => {
  assert.equal(typeof messaging.createMessageBus, 'function');
  assert.equal(typeof storage.createStorage, 'function');
  assert.equal(typeof permissions.assertMv3Permissions, 'function');
  assert.equal(typeof packaging.packageExtension, 'function');
  assert.equal(typeof browser.resolveExtensionApi, 'function');
  assert.equal(typeof packaging.toChromeManifest, 'function');
  assert.equal(typeof packaging.toFirefoxManifest, 'function');
});
