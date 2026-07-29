import { describe, expect, it } from 'vitest';
import { analyzePassword } from '../src/modules/passwordAnalyzer.js';
import { assertIdentityExcluded, containsIdentityValue, containsPersonalName, validateIdentityContext } from '../src/modules/identityPolicy.js';
import { POLICY_PRESETS, validatePolicy } from '../src/modules/policyValidator.js';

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

  it('requires the complete ADU character and identity policy', () => {
    const breach = { status: 'not-found', count: 0 };
    const check = (password) => validatePolicy(
      password,
      analyzePassword(password, breach),
      breach,
      'adu',
      undefined,
      identity
    );

    expect(POLICY_PRESETS.adu).toMatchObject({
      minLength: 10,
      requireUppercase: true,
      requireLowercase: true,
      requireSpecial: true,
      blockPersonalNames: true
    });
    expect(check('Qv!7mR#2zP').passed).toBe(true);
    expect(check('qv!7mr#2zp').rules.find((rule) => rule.label.includes('uppercase'))?.passed).toBe(false);
    expect(check('QV!7MR#2ZP').rules.find((rule) => rule.label.includes('lowercase'))?.passed).toBe(false);
    expect(check('QvA7mR22zP').rules.find((rule) => rule.label.includes('special'))?.passed).toBe(false);
    expect(check('Qv!7mR#2z').rules.find((rule) => rule.label.includes('At least 10'))?.passed).toBe(false);
    expect(check('Mohamed!Q7').rules.find((rule) => rule.label.includes('first name'))?.passed).toBe(false);
    expect(check('AlNuaimi!7Q').rules.find((rule) => rule.label.includes('last name'))?.passed).toBe(false);
  });
});
