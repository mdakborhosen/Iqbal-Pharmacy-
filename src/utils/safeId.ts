/**
 * Collision-resistant ID generator using crypto.randomUUID() with deterministic fallback.
 */
export function generateSafeId(prefix = 'id'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    const shortUuid = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    return `${cleanPrefix}_${shortUuid}`;
  }
  const timePart = Date.now().toString(36);
  const perfPart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? Math.floor(performance.now() * 1000).toString(36)
      : '0';
  return `${cleanPrefix}_${timePart}_${perfPart}`;
}

export function generateSafeInvoiceSuffix(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint16Array(1);
    globalThis.crypto.getRandomValues(arr);
    return String(100 + (arr[0] % 900));
  }
  return String(100 + (Date.now() % 900));
}
