import { createMessageBus } from '@brynn/ext-core/messaging';
import { createStorage } from '@brynn/ext-core/storage';
import { BILI_PROTOCOL } from './protocol.js';

export function registerBackground({ runtime, storage, storageApi, bus } = {}) {
  if (!runtime?.onInstalled || !runtime?.onMessage) {
    throw new Error('runtime.onInstalled and runtime.onMessage are required');
  }
  const store = storage ?? createStorage({ area: 'sync', storage: storageApi });
  const messageBus = bus ?? createMessageBus({ runtime, contract: BILI_PROTOCOL });

  runtime.onInstalled.addListener(() => {
    store.set({ enabled: true }).catch((err) => {
      console.error('biliUnlock: failed to store default enabled state', err);
    });
  });

  messageBus.on('state-request', async () => {
    const result = await store.get(['enabled']);
    return { enabled: result?.enabled !== false };
  });

  messageBus.on('save-state', async (message) => {
    await store.set({ enabled: message.enabled });
    return { ok: true };
  });

  messageBus.install();
  return { bus: messageBus, storage: store };
}

export function bootBackground(scope = globalThis) {
  const api = scope.chrome?.runtime ? scope.chrome : scope.browser?.runtime ? scope.browser : null;
  if (!api?.runtime?.onInstalled || !api?.storage?.sync) return null;
  return registerBackground({ runtime: api.runtime, storageApi: api.storage });
}

bootBackground();
