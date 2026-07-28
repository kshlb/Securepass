export function bytesToHex(buffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function parseBreachResponse(text, targetSuffix) {
  if (typeof text !== 'string' || !/^[A-F0-9]{35}:\d+(?:\r?\n[A-F0-9]{35}:\d+)*\r?\n?$/iu.test(text.trim())) {
    throw new Error('invalid-response');
  }
  for (const line of text.trim().split(/\r?\n/u)) {
    const [suffix, countText] = line.trim().split(':');
    if (suffix.toUpperCase() === targetSuffix.toUpperCase()) return Number.parseInt(countText, 10);
  }
  return 0;
}

export async function checkBreach(password, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const cryptoImpl = options.cryptoImpl || globalThis.crypto;
  const timeoutMs = options.timeoutMs || 8_000;
  const checkedAt = new Date().toISOString();
  if (!cryptoImpl?.subtle || typeof fetchImpl !== 'function') return { status: 'unavailable', count: 0, checkedAt, reason: 'unsupported' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort('timeout'), timeoutMs);
  const abortFromParent = () => controller.abort('cancelled');
  options.signal?.addEventListener('abort', abortFromParent, { once: true });

  try {
    const digest = await cryptoImpl.subtle.digest('SHA-1', new TextEncoder().encode(String(password)));
    const hex = bytesToHex(digest);
    const prefix = hex.slice(0, 5);
    const suffix = hex.slice(5);
    const response = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' }, signal: controller.signal, cache: 'no-store', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw new Error('service-unavailable');
    const count = parseBreachResponse(await response.text(), suffix);
    return { status: count > 0 ? 'found' : 'not-found', count, checkedAt };
  } catch (error) {
    const reason = controller.signal.aborted ? (controller.signal.reason === 'timeout' ? 'timeout' : 'cancelled') : error.message || 'network';
    return { status: 'unavailable', count: 0, checkedAt, reason };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abortFromParent);
  }
}

export function exposureLabel(count) {
  if (count > 10_000) return 'Critically exposed';
  if (count > 100) return 'Highly exposed';
  if (count > 10) return 'Exposed';
  return count > 0 ? 'Previously exposed' : 'No known exposure';
}
