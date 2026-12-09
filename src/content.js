import { createMessageBus } from '@brynn/ext-core/messaging';
import { createStorage } from '@brynn/ext-core/storage';
import { startBiliUnlock } from './player.js';
import { BILI_PROTOCOL } from './protocol.js';

export function bootContent(scope = globalThis) {
  const api = scope.chrome?.runtime ? scope.chrome : scope.browser?.runtime ? scope.browser : null;
  if (!api?.runtime || !api.storage || !scope.document || !scope.location) return null;

  const storage = createStorage({ area: 'local', storage: api.storage });
  const bus = createMessageBus({ runtime: api.runtime, contract: BILI_PROTOCOL });
  const player = startBiliUnlock({
    document: scope.document,
    location: scope.location,
    MutationObserver: scope.MutationObserver,
    storage,
    requestEnabled: () => bus.send({ type: 'state-request' }),
    onToggle(handler) {
      bus.on('toggle-enabled', handler);
      bus.install();
    },
  });
  player.ready.catch((err) => {
    console.error('biliUnlock: failed to read enabled state', err);
  });
  return player;
}

bootContent();
