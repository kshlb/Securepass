import { describe, expect, it } from 'vitest';
import { containsKeyboardPattern, containsSequence, detectPatterns } from '../src/modules/patternDetector.js';

describe('pattern detection', () => {
  it('detects repeated characters and blocks', () => {
    const categories = detectPatterns('aaaa-xyxyxy').map((item) => item.category);
    expect(categories).toContain('repeated-characters');
    expect(categories).toContain('repeated-blocks');
  });

  it('detects forward and reverse sequences', () => {
    expect(containsSequence('Demo1234!')).toBe(true);
    expect(containsSequence('Demo4321!')).toBe(true);
  });

  it('detects keyboard patterns without returning fragments', () => {
    expect(containsKeyboardPattern('Demo-qwerty-47!')).toBe(true);
    const pattern = detectPatterns('Demo-qwerty-47!').find((item) => item.category === 'keyboard');
    expect(pattern).toEqual({ category: 'keyboard', label: 'Keyboard pattern', severity: 'high' });
  });
});
