export const BILI_CONTENT_MATCHES = Object.freeze([
  '*://*.bilibili.com/*',
  '*://bilibili.com/*',
  '*://*.b23.tv/*',
  '*://b23.tv/*',
]);

export const BILI_MV3_POLICY = Object.freeze({
  allowedPermissions: Object.freeze(['storage']),
  allowedHostPermissions: Object.freeze([]),
  allowedContentMatches: BILI_CONTENT_MATCHES,
});

export const FIREFOX_GECKO_ID = 'biliunlock@browser-extension.invalid';
