import test from 'node:test';
import assert from 'node:assert/strict';
import { assertMv3Permissions, ExtensionPermissionError, isOverbroadMatchPattern } from '@brynn/ext-core/permissions';

const BILI_MATCHES = [
  '*://*.bilibili.com/*',
  '*://bilibili.com/*',
  '*://*.b23.tv/*',
  '*://b23.tv/*',
];

const policy = {
  allowedPermissions: ['storage'],
  allowedHostPermissions: [],
  allowedContentMatches: BILI_MATCHES,
};

function manifest(overrides = {}) {
  return {
    manifest_version: 3,
    name: 'biliUnlock',
    version: '1.0.0',
    permissions: ['storage'],
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: [...BILI_MATCHES], js: ['content.js'], run_at: 'document_idle' }],
    ...overrides,
  };
}

test('scoped bilibili matches are not overbroad', () => {
  for (const pattern of BILI_MATCHES) assert.equal(isOverbroadMatchPattern(pattern), false);
  for (const pattern of ['<all_urls>', '*://*/*', 'https://*/*', 'http://*/*']) {
    assert.equal(isOverbroadMatchPattern(pattern), true, pattern);
  }
});

test('minimum bili manifest passes the guard', () => {
  assert.equal(assertMv3Permissions(manifest(), policy).name, 'biliUnlock');
});

test('guard rejects MV2, missing identity, and overbroad hosts even if allowlisted', () => {
  assert.throws(() => assertMv3Permissions(manifest({ manifest_version: 2 }), policy), ExtensionPermissionError);
  assert.throws(() => assertMv3Permissions(manifest({ name: '' }), policy), /name is required/);
  const allowAll = {
    ...policy,
    allowedHostPermissions: ['<all_urls>'],
    allowedContentMatches: ['*://*/*'],
  };
  assert.throws(() => assertMv3Permissions(manifest({ host_permissions: ['<all_urls>'] }), allowAll), /overbroad/);
  assert.throws(
    () => assertMv3Permissions(manifest({
      content_scripts: [{ matches: ['*://*/*'], js: ['content.js'] }],
    }), allowAll),
    /overbroad/,
  );
});

test('bili policy rejects extra permissions and any host_permissions', () => {
  assert.throws(() => assertMv3Permissions(manifest({ permissions: ['storage', 'tabs'] }), policy), /tabs/);
  assert.throws(() => assertMv3Permissions(manifest({ permissions: ['storage', 'scripting'] }), policy), /scripting/);
  assert.throws(
    () => assertMv3Permissions(manifest({ host_permissions: ['https://example.com/*'] }), policy),
    /host_permissions entry is not allowlisted/,
  );
  assert.throws(
    () => assertMv3Permissions(manifest({ optional_host_permissions: ['https://example.com/*'] }), policy),
    /optional_host_permissions entry is not allowlisted/,
  );
  assert.throws(
    () => assertMv3Permissions(manifest({ optional_permissions: ['tabs'] }), policy),
    /optional_permissions entry is not allowlisted/,
  );
});

test('bili policy rejects content matches outside the bilibili set', () => {
  assert.throws(
    () => assertMv3Permissions(manifest({
      content_scripts: [{ matches: [...BILI_MATCHES, 'https://example.com/*'], js: ['content.js'] }],
    }), policy),
    /content_scripts entry is not allowlisted/,
  );
});

test('web accessible resources and external messaging stay closed under the bili policy', () => {
  assert.throws(
    () => assertMv3Permissions(manifest({
      web_accessible_resources: [{ resources: ['player.js'], matches: ['*://*.bilibili.com/*'] }],
    }), policy),
    /web_accessible_resources entry is not allowlisted/,
  );
  assert.throws(
    () => assertMv3Permissions(manifest({
      externally_connectable: { matches: ['*://*.bilibili.com/*'] },
    }), policy),
    /externally_connectable entry is not allowlisted/,
  );
  assert.throws(
    () => assertMv3Permissions(manifest({ externally_connectable: { ids: ['*'] } }), policy),
    /externally_connectable.ids must not be \*/,
  );
});

test('host patterns are rejected inside permissions', () => {
  assert.throws(
    () => assertMv3Permissions(manifest({ permissions: ['storage', '<all_urls>'] }), policy),
    /must not contain host patterns/,
  );
});

test('without a policy, a single-site host permission is allowed and any-host is not', () => {
  assertMv3Permissions(manifest({ host_permissions: ['https://example.com/*'] }));
  assert.throws(
    () => assertMv3Permissions(manifest({ host_permissions: ['*://*/*'] })),
    /overbroad/,
  );
});
