import { describe, expect, it } from 'vitest';
import { analyzePassword } from '../src/modules/passwordAnalyzer.js';
import { DEFAULT_CUSTOM_POLICY, validateCustomPolicy, validatePolicy } from '../src/modules/policyValidator.js';

describe('policy validation', () => {
  const safeBreach = { status: 'not-found', count: 0 };

  it('passes and fails preset policies rule by rule', () => {
    const strong = 'Demo-Violet-47!River';
    const strongAnalysis = analyzePassword(strong, safeBreach);
    expect(validatePolicy(strong, strongAnalysis, safeBreach, 'corporate').passed).toBe(true);
    const weak = 'demo1234';
    expect(validatePolicy(weak, analyzePassword(weak, safeBreach), safeBreach, 'corporate').passed).toBe(false);
  });

  it('fails breached-password rules', () => {
    const secret = 'Demo-Violet-47!River';
    const breach = { status: 'found', count: 1 };
    const result = validatePolicy(secret, analyzePassword(secret, breach), breach, 'basic');
    expect(result.passed).toBe(false);
    expect(result.rules.find((item) => item.label.includes('breach')).passed).toBe(false);
  });

  it('fails a locally listed common password', () => {
    const secret = '123456789';
    const result = validatePolicy(secret, analyzePassword(secret, safeBreach), safeBreach, 'basic');
    expect(result.passed).toBe(false);
    expect(result.rules.find((item) => item.label.includes('100,000-password')).passed).toBe(false);
  });

  it('marks unavailable breach checks as unavailable, not safe', () => {
    const secret = 'Demo-Violet-47!River';
    const breach = { status: 'unavailable', count: 0 };
    const result = validatePolicy(secret, analyzePassword(secret, breach), breach, 'basic');
    expect(result.breachUnavailable).toBe(true);
    expect(result.passed).toBe(false);
  });

  it('rejects impossible custom policies', () => {
    const invalid = { ...DEFAULT_CUSTOM_POLICY, minLength: 80, maxLength: 20, minEntropy: 999 };
    expect(validateCustomPolicy(invalid).valid).toBe(false);
    expect(validateCustomPolicy(invalid).errors.length).toBeGreaterThanOrEqual(2);
  });
});
