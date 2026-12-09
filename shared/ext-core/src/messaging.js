import { callExtensionAsync } from './browser.js';

const FIELD_KINDS = new Set(['string', 'number', 'boolean']);

export function defineMessageContract(spec) {
  if (!spec || typeof spec !== 'object') {
    throw new Error('message contract must be an object');
  }
  const contract = {};
  for (const [type, rule] of Object.entries(spec)) {
    if (!type) throw new Error('message type must be a non-empty string');
    const fields = {};
    if (rule?.fields) {
      for (const [key, kind] of Object.entries(rule.fields)) {
        if (!FIELD_KINDS.has(kind)) {
          throw new Error(`unsupported field type ${kind} on ${type}.${key}`);
        }
        fields[key] = kind;
      }
    }
    contract[type] = Object.freeze({ fields: Object.freeze(fields) });
  }
  return Object.freeze(contract);
}

function assertMessage(message, contract) {
  if (!message || typeof message !== 'object') {
    throw new Error('message must be an object');
  }
  if (typeof message.type !== 'string' || message.type.length === 0) {
    throw new Error('message.type must be a non-empty string');
  }
  if (contract && !Object.prototype.hasOwnProperty.call(contract, message.type)) {
    throw new Error(`unknown message type: ${message.type}`);
  }
  const fields = contract?.[message.type]?.fields;
  if (!fields) return;
  for (const [key, kind] of Object.entries(fields)) {
    if (typeof message[key] !== kind) {
      throw new Error(`message ${message.type}.${key} must be ${kind}`);
    }
  }
}

export function createMessageBus({ runtime, tabs, contract } = {}) {
  const handlers = new Map();
  let removeInstalled = null;

  function on(type, handler) {
    if (typeof type !== 'string' || type.length === 0) {
      throw new Error('message type must be a non-empty string');
    }
    if (typeof handler !== 'function') {
      throw new Error('message handler must be a function');
    }
    if (contract && !Object.prototype.hasOwnProperty.call(contract, type)) {
      throw new Error(`unknown message type: ${type}`);
    }
    if (handlers.has(type)) {
      throw new Error(`handler already registered for ${type}`);
    }
    handlers.set(type, handler);
    return () => {
      if (handlers.get(type) === handler) handlers.delete(type);
    };
  }

  function listener(message, sender, sendResponse) {
    if (!message || typeof message !== 'object' || typeof message.type !== 'string') return;
    const handler = handlers.get(message.type);
    if (!handler) return;
    try {
      if (contract) assertMessage(message, contract);
      const result = handler(message, sender);
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).then(
          (value) => {
            if (typeof sendResponse === 'function') sendResponse(value);
          },
          (err) => {
            console.error(err);
            if (typeof sendResponse === 'function') {
              sendResponse({ ok: false, error: err?.message || String(err) });
            }
          },
        );
        return true;
      }
      if (result !== undefined && typeof sendResponse === 'function') sendResponse(result);
    } catch (err) {
      console.error(err);
      if (typeof sendResponse === 'function') {
        sendResponse({ ok: false, error: err?.message || String(err) });
      }
    }
  }

  function install() {
    if (removeInstalled) throw new Error('message bus is already installed');
    if (typeof runtime?.onMessage?.addListener !== 'function') {
      throw new Error('runtime.onMessage.addListener is not available');
    }
    runtime.onMessage.addListener(listener);
    removeInstalled = () => {
      if (typeof runtime.onMessage.removeListener === 'function') {
        runtime.onMessage.removeListener(listener);
      }
      removeInstalled = null;
    };
    return removeInstalled;
  }

  function send(message) {
    try {
      assertMessage(message, contract);
    } catch (err) {
      return Promise.reject(err);
    }
    if (typeof runtime?.sendMessage !== 'function') {
      return Promise.reject(new Error('runtime.sendMessage is not available'));
    }
    return callExtensionAsync(runtime.sendMessage.bind(runtime), [message]);
  }

  function sendToTab(tabId, message) {
    try {
      assertMessage(message, contract);
    } catch (err) {
      return Promise.reject(err);
    }
    if (!Number.isInteger(tabId)) {
      return Promise.reject(new Error('tabId must be an integer'));
    }
    if (typeof tabs?.sendMessage !== 'function') {
      return Promise.reject(new Error('tabs.sendMessage is not available'));
    }
    return callExtensionAsync(tabs.sendMessage.bind(tabs), [tabId, message]);
  }

  return { on, install, send, sendToTab, listener };
}
