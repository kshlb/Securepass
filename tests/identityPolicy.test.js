import { describe, expect, it } from 'vitest';
import { analyzePassword } from '../src/modules/passwordAnalyzer.js';
import { assertIdentityExcluded, containsIdentityValue, containsPersonalName, validateIdentityContext } from '../src/modules/identityPolicy.js';
import { validatePolicy } from '../src/modules/policyValidator.js';

describe('ADU identity exclusions', () => {
  const identity = { firstName: 'Mohamed', lastName: 'Al Nuaimi' };

  it('detects direct, separated, case-changed, and leet-style names', () => {
    expect(containsIdentityValue('WelcomeMohamed!44', identity.firstName)).toBe(true);
    expect(containsIdentityValue('M0h4m3d!2026', identity.firstName)).toBe(true);
    expect(containsIdentityValue('Secure-a.l--nuaimi-77', identity.lastName)).toBe(true);
    expect(containsPersonalName('Unrelated!Password77', identity)).toBe(false);
  });

  it('requires valid first and last names and rejects included names', () => {
    expect(validateIdentityContext(identity).valid).toBe(true);
    expect(validateIdentityContext({ firstName: 'M', lastName: '' }).valid).toBe(false);
    expect(() => assertIdentityExcluded('M0h4m3d!2026', identity)).toThrow('first name');
    expect(() => assertIdentityExcluded('Unrelated!Password77', identity)).not.toThrow();
  });

  it('adds first-name and last-name rules to the ADU helpdesk policy', () => {
    const password = 'M0h4m3d!Secure77';
    const breach = { status: 'not-found', count: 0 };
    const analysis = analyzePassword(password, breach);
    const policy = validatePolicy(password, analysis, breach, 'adu', undefined, identity);
    expect(policy.policyName).toBe('ADU helpdesk');
    expect(policy.passed).toBe(false);
    expect(policy.rules.find((rule) => rule.label.includes('first name'))?.passed).toBe(false);
    expect(policy.rules.find((rule) => rule.label.includes('last name'))?.passed).toBe(true);
  });
});
