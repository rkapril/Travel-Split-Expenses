/**
 * fetch() with timeout — AbortSignal.timeout is missing on many mobile browsers.
 * @param {RequestInfo} url
 * @param {RequestInit} [options]
 * @param {number} [ms]
 */
export function fetchWithTimeout(url, options = {}, ms = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort(Object.assign(new DOMException('Timeout', 'TimeoutError'), { name: 'TimeoutError' }));
  }, ms);
  const outer = options.signal;
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  return fetch(url, { ...options, signal: ctrl.signal }).finally(() => clearTimeout(timer));
}