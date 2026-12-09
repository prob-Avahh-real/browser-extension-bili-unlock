import { callExtensionAsync } from './browser.js';

export function createStorage({ area = 'sync', storage, scope = globalThis } = {}) {
  const bucket = storage?.[area];
  if (typeof bucket?.get !== 'function' || typeof bucket?.set !== 'function') {
    throw new Error(`storage.${area} is not available`);
  }
  return {
    area,
    get(keys) {
      return callExtensionAsync(bucket.get.bind(bucket), [keys], scope);
    },
    set(items) {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return Promise.reject(new Error('storage.set requires an object'));
      }
      return callExtensionAsync(bucket.set.bind(bucket), [items], scope);
    },
  };
}
