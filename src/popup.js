import { createMessageBus } from '@brynn/ext-core/messaging';
import { BILI_PROTOCOL } from './protocol.js';

export function registerPopup({ document, runtime, tabs, bus } = {}) {
  if (!document?.getElementById) throw new Error('document.getElementById is required');
  const messageBus = bus ?? createMessageBus({ runtime, tabs, contract: BILI_PROTOCOL });
  const toggle = document.getElementById('enable-toggle');
  const refreshBtn = document.getElementById('refresh-btn');

  async function loadState() {
    try {
      const response = await messageBus.send({ type: 'state-request' });
      if (toggle) toggle.checked = !!(response && response.enabled !== false);
    } catch (err) {
      console.error('biliUnlock: failed to load enabled state', err);
    }
  }

  if (toggle) {
    toggle.addEventListener('change', async () => {
      const enabled = toggle.checked;
      try {
        await messageBus.send({ type: 'save-state', enabled });
        if (typeof tabs?.query !== 'function') return;
        const [tab] = await tabs.query({ active: true, currentWindow: true });
        if (tab?.id != null) {
          await messageBus.sendToTab(tab.id, { type: 'toggle-enabled', enabled });
        }
      } catch (err) {
        console.error('biliUnlock: failed to apply enabled state', err);
      }
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      try {
        if (typeof tabs?.query !== 'function' || typeof tabs?.reload !== 'function') return;
        const [tab] = await tabs.query({ active: true, currentWindow: true });
        if (tab?.id != null) tabs.reload(tab.id);
      } catch (err) {
        console.error('biliUnlock: failed to refresh the active tab', err);
      }
    });
  }

  return loadState();
}

export function bootPopup(scope = globalThis) {
  const api = scope.chrome?.runtime ? scope.chrome : scope.browser?.runtime ? scope.browser : null;
  if (!api?.runtime || !scope.document?.getElementById) return null;
  return registerPopup({ document: scope.document, runtime: api.runtime, tabs: api.tabs });
}

bootPopup();
