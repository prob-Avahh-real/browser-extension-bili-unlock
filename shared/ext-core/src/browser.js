export function readLastError(scope = globalThis) {
  const message = scope.chrome?.runtime?.lastError?.message
    || scope.browser?.runtime?.lastError?.message;
  return message ? new Error(message) : null;
}

export function resolveExtensionApi(scope = globalThis) {
  if (scope.chrome?.runtime) return scope.chrome;
  if (scope.browser?.runtime) return scope.browser;
  throw new Error('No extension runtime found (expected chrome or browser)');
}

// MV3 Chrome and Firefox return promises when called without a callback.
// Callback-only mocks and older surfaces declare the callback in their arity.
export function callExtensionAsync(fn, args, scope = globalThis) {
  if (typeof fn !== 'function') {
    return Promise.reject(new Error('extension API function is required'));
  }
  const expectsCallback = fn.length > args.length;
  if (!expectsCallback) {
    try {
      const result = fn(...args);
      if (result && typeof result.then === 'function') return Promise.resolve(result);
      const error = readLastError(scope);
      if (error) return Promise.reject(error);
      return Promise.resolve(result);
    } catch (err) {
      return Promise.reject(err);
    }
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value);
    };
    try {
      const result = fn(...args, (value) => finish(readLastError(scope), value));
      if (result && typeof result.then === 'function') {
        result.then(
          (value) => finish(null, value),
          (err) => finish(err),
        );
      }
    } catch (err) {
      finish(err);
    }
  });
}
