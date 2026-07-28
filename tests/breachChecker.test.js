import { describe, expect, it, vi } from 'vitest';
import { checkBreach, parseBreachResponse } from '../src/modules/breachChecker.js';

const zeroHashCrypto = {
  subtle: { digest: vi.fn(async () => new Uint8Array(20).buffer) }
};
const suffix = '0'.repeat(35);

describe('breach checker', () => {
  it('parses found and not-found response suffixes', () => {
    expect(parseBreachResponse(`${suffix}:42\n${'A'.repeat(35)}:0`, suffix)).toBe(42);
    expect(parseBreachResponse(`${'A'.repeat(35)}:0`, suffix)).toBe(0);
    expect(() => parseBreachResponse('not a range response', suffix)).toThrow('invalid-response');
  });

  it('sends only the five-character prefix and padding header', async () => {
    const fetchImpl = vi.fn(async (url, options) => {
      expect(url).toBe('https://api.pwnedpasswords.com/range/00000');
      expect(url).not.toContain(suffix);
      expect(options.headers['Add-Padding']).toBe('true');
      return { ok: true, text: async () => `${suffix}:12` };
    });
    const result = await checkBreach('Demo-only-credential', { cryptoImpl: zeroHashCrypto, fetchImpl });
    expect(result).toMatchObject({ status: 'found', count: 12 });
  });

  it('returns unavailable for service and crypto failures', async () => {
    const service = await checkBreach('Demo-only-credential', { cryptoImpl: zeroHashCrypto, fetchImpl: async () => ({ ok: false }) });
    const unsupported = await checkBreach('Demo-only-credential', { cryptoImpl: {}, fetchImpl: vi.fn() });
    expect(service.status).toBe('unavailable');
    expect(unsupported).toMatchObject({ status: 'unavailable', reason: 'unsupported' });
  });
});
