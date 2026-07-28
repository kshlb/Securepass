import { describe, expect, it } from 'vitest';
import { generatePassword, transformIncludedWord } from '../src/modules/passwordGenerator.js';
import { generatePassphrase } from '../src/modules/passphraseGenerator.js';

function deterministicCrypto() {
  let seed = 1;
  return {
    getRandomValues(array) {
      for (let index = 0; index < array.length; index += 1) {
        seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
        array[index] = seed;
      }
      return array;
    }
  };
}

describe('secure generators', () => {
  it('creates a password with every selected category', () => {
    const value = generatePassword({ length: 24, uppercase: true, lowercase: true, numbers: true, special: true, excludeAmbiguous: false }, deterministicCrypto());
    expect(value).toHaveLength(24);
    expect(value).toMatch(/[A-Z]/u);
    expect(value).toMatch(/[a-z]/u);
    expect(value).toMatch(/\d/u);
    expect(value).toMatch(/[^A-Za-z0-9]/u);
  });

  it('rejects invalid generator configurations', () => {
    expect(() => generatePassword({ length: 11 }, deterministicCrypto())).toThrow(/12 to 64/u);
    expect(() => generatePassword({ length: 20, uppercase: false, lowercase: false, numbers: false, special: false }, deterministicCrypto())).toThrow(/character group/u);
  });

  it('transforms a memorable word into leetspeak', () => {
    expect(transformIncludedWord('magic')).toBe('M4g!c');
    expect(transformIncludedWord('magic', { special: false })).toBe('M4g1c');
  });

  it('keeps the transformed word intact inside random padding', () => {
    const value = generatePassword({ length: 24, includeWord: 'magic' }, deterministicCrypto());
    expect(value).toHaveLength(24);
    expect(value).toContain('M4g!c');
    expect(value).toMatch(/[A-Z]/u);
    expect(value).toMatch(/[a-z]/u);
    expect(value).toMatch(/\d/u);
    expect(value).toMatch(/[^A-Za-z0-9]/u);
  });

  it('reserves enough length for random padding', () => {
    expect(() => generatePassword({ length: 12, includeWord: 'magic' }, deterministicCrypto())).toThrow(/at least 13/u);
    expect(() => transformIncludedWord('magic 123')).toThrow(/letters only/u);
  });

  it('creates a passphrase satisfying word and length requirements', () => {
    const result = generatePassphrase({ words: 5, separator: 'hyphen', capitalization: 'capitalize', minLength: 24, addNumber: true }, deterministicCrypto());
    expect(result.wordCount).toBe(5);
    expect(result.characterCount).toBeGreaterThanOrEqual(24);
    expect(result.value.split('-')).toHaveLength(5);
    expect(result.entropy).toBeGreaterThan(35);
  });
});
