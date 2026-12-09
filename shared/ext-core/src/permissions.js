const MATCH_PATTERN = /^(\*|https?|file|ftp|ws|wss):\/\/([^/]+)(\/.*)$/i;

export class ExtensionPermissionError extends Error {
  constructor(violations) {
    super(`MV3 permission guard rejected the manifest:\n- ${violations.join('\n- ')}`);
    this.name = 'ExtensionPermissionError';
    this.violations = violations;
  }
}

export function parseMatchPattern(pattern) {
  if (pattern === '<all_urls>') {
    return { allUrls: true, scheme: '*', host: '*', path: '/*' };
  }
  if (typeof pattern !== 'string') return null;
  const match = MATCH_PATTERN.exec(pattern);
  if (!match) return null;
  return {
    allUrls: false,
    scheme: match[1].toLowerCase(),
    host: match[2],
    path: match[3],
  };
}

// Any-host patterns grant access beyond a single site. An allowlist cannot opt back in.
export function isOverbroadMatchPattern(pattern) {
  const parsed = parseMatchPattern(pattern);
  if (!parsed) return false;
  return parsed.allUrls || parsed.host === '*';
}

function pushPattern(list, kind, pattern) {
  list.push({ kind, pattern });
}

function collectPatterns(manifest) {
  const found = [];
  for (const pattern of manifest.host_permissions || []) pushPattern(found, 'host_permissions', pattern);
  for (const pattern of manifest.optional_host_permissions || []) {
    pushPattern(found, 'optional_host_permissions', pattern);
  }
  for (const script of manifest.content_scripts || []) {
    for (const pattern of script.matches || []) pushPattern(found, 'content_scripts', pattern);
  }
  for (const resource of manifest.web_accessible_resources || []) {
    for (const pattern of resource.matches || []) pushPattern(found, 'web_accessible_resources', pattern);
  }
  const external = manifest.externally_connectable;
  if (external) {
    for (const pattern of external.matches || []) pushPattern(found, 'externally_connectable', pattern);
    for (const id of external.ids || []) {
      if (id === '*') found.push({ kind: 'externally_connectable', pattern: '*', externalId: true });
    }
  }
  return found;
}

function hasPolicy(policy, key) {
  return Object.prototype.hasOwnProperty.call(policy, key);
}

// When a least-privilege list is set, the paired channel defaults to deny-all
// so optional_host_permissions cannot sneak in beside an empty host_permissions list.
function listOrDeny(policy, key, siblingKey) {
  if (!hasPolicy(policy, key) && !hasPolicy(policy, siblingKey)) return undefined;
  const value = hasPolicy(policy, key) ? policy[key] : [];
  if (!Array.isArray(value)) {
    throw new ExtensionPermissionError([`${key} must be an array`]);
  }
  return value;
}

function allowlistViolation(kind, pattern, allowlist) {
  if (!allowlist) return null;
  if (!allowlist.includes(pattern)) return `${kind} entry is not allowlisted: ${pattern}`;
  return null;
}

function patternAllowlist(policy, kind) {
  if (kind === 'host_permissions' || kind === 'optional_host_permissions') {
    const key = kind === 'host_permissions' ? 'allowedHostPermissions' : 'allowedOptionalHostPermissions';
    const sibling = key === 'allowedHostPermissions' ? 'allowedOptionalHostPermissions' : 'allowedHostPermissions';
    return listOrDeny(policy, key, sibling);
  }
  if (kind === 'web_accessible_resources') {
    return listOrDeny(policy, 'allowedWebAccessibleMatches', 'allowedContentMatches');
  }
  if (kind === 'externally_connectable') {
    return listOrDeny(policy, 'allowedExternalMatches', 'allowedContentMatches');
  }
  if (!hasPolicy(policy, 'allowedContentMatches')) return undefined;
  if (!Array.isArray(policy.allowedContentMatches)) {
    throw new ExtensionPermissionError(['allowedContentMatches must be an array']);
  }
  return policy.allowedContentMatches;
}

export function assertMv3Permissions(manifest, policy = {}) {
  const violations = [];
  if (!manifest || typeof manifest !== 'object') {
    throw new ExtensionPermissionError(['manifest must be an object']);
  }
  if (manifest.manifest_version !== 3) violations.push('manifest_version must be 3');
  if (typeof manifest.name !== 'string' || manifest.name.length === 0) violations.push('name is required');
  if (typeof manifest.version !== 'string' || manifest.version.length === 0) violations.push('version is required');

  const declared = [
    ...(manifest.permissions || []).map((permission) => ({ kind: 'permissions', permission })),
    ...(manifest.optional_permissions || []).map((permission) => ({ kind: 'optional_permissions', permission })),
  ];
  for (const { kind, permission } of declared) {
    if (typeof permission !== 'string' || permission.length === 0) {
      violations.push(`${kind} contains an invalid entry`);
      continue;
    }
    if (permission === '<all_urls>' || permission.includes('://') || isOverbroadMatchPattern(permission)) {
      violations.push(`${kind} must not contain host patterns (${permission}); declare site access separately and keep it minimal`);
    }
    const allowed = kind === 'permissions'
      ? listOrDeny(policy, 'allowedPermissions', 'allowedOptionalPermissions')
      : listOrDeny(policy, 'allowedOptionalPermissions', 'allowedPermissions');
    const violation = allowlistViolation(kind, permission, allowed);
    if (violation) violations.push(violation);
  }

  for (const { kind, pattern, externalId } of collectPatterns(manifest)) {
    if (externalId) {
      violations.push('externally_connectable.ids must not be *');
      continue;
    }
    const parsed = parseMatchPattern(pattern);
    if (!parsed) {
      violations.push(`${kind} has an invalid match pattern: ${pattern}`);
      continue;
    }
    if (isOverbroadMatchPattern(pattern)) {
      violations.push(`${kind} match is overbroad: ${pattern}`);
      continue;
    }
    const violation = allowlistViolation(kind, pattern, patternAllowlist(policy, kind));
    if (violation) violations.push(violation);
  }

  if (violations.length > 0) throw new ExtensionPermissionError(violations);
  return manifest;
}
