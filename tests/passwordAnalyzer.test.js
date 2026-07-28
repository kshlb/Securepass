import { describe, expect, it } from 'vitest';
import { analyzePassword, isCommonPassword } from '../src/modules/passwordAnalyzer.js';
import { calculateEntropy, estimateCharacterPool } from '../src/modules/entropyCalculator.js';
import { COMMON_PASSWORD_SOURCE } from '../src/data/commonPasswords.js';

describe('password analysis', () => {
  it('reports length and character categories', () => {
    const result = analyzePassword('Demo-Violet-47!', { status: 'not-found', count: 0 });
    expect(result.checks).toMatchObject({
      length: 15, hasUppercase: true, hasLowercase: true, hasNumbers: true,
      hasSpecial: true, hasSpaces: false
    });
    expect(result.checks.uniqueCharacters).toBeGreaterThan(10);
  });

  it('normalizes common predictable substitutions', () => {
    expect(isCommonPassword('123456789')).toBe(true);
    expect(isCommonPassword('p@ssw0rd')).toBe(true);
    expect(isCommonPassword('superman')).toBe(true);
    expect(isCommonPassword('trouble3')).toBe(true);
    expect(COMMON_PASSWORD_SOURCE.entries).toBe(100_000);
    expect(analyzePassword('p@ssw0rd', { status: 'not-found' }).score).toBeLessThanOrEqual(10);
  });

  it('gives length a major entropy benefit', () => {
    const short = calculateEntropy('Ab3!', [], false);
    const long = calculateEntropy('Ab3!Violet-River-Atlas', [], false);
    expect(long.entropy).toBeGreaterThan(short.entropy + 70);
    expect(estimateCharacterPool('Aa1! ')).toBe(96);
  });

  it('caps a breached password regardless of complexity', () => {
    const result = analyzePassword('Demo-Violet-47!River-Atlas', { status: 'found', count: 23 });
    expect(result.score).toBeLessThanOrEqual(20);
    expect(result.recommendations.join(' ')).toMatch(/replace.*immediately/i);
  });
});
