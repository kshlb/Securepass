import { containsKeyboardPattern, containsSequence } from './patternDetector.js';
import { COMMON_PASSWORD_SOURCE } from '../data/commonPasswords.js';
import { containsIdentityValue, validateIdentityContext } from './identityPolicy.js';

export const POLICY_PRESETS = {
  basic: { name: 'Basic', minLength: 8, requireLetter: true, requireNumbers: true, blockCommon: true, blockBreached: true },
  corporate: { name: 'Strong corporate', minLength: 12, requireUppercase: true, requireLowercase: true, requireNumbers: true, requireSpecial: true, blockSequences: true, blockCommon: true, blockBreached: true },
  administrator: { name: 'Administrator', minLength: 16, requireUppercase: true, requireLowercase: true, requireNumbers: true, requireSpecial: true, minEntropy: 75, blockKeyboard: true, blockCommon: true, blockBreached: true },
  passphrase: { name: 'Passphrase', minLength: 20, minWords: 4, noRepeatedWords: true, blockCommon: true, blockBreached: true },
  adu: {
    name: 'ADU helpdesk', minLength: 10, maxLength: 64, requireUppercase: true,
    requireLowercase: true, requireNumbers: true, requireSpecial: true,
    blockSequences: true, blockKeyboard: true, blockCommon: true,
    blockBreached: true, blockPersonalNames: true
  }
};

export const DEFAULT_CUSTOM_POLICY = {
  name: 'Custom', minLength: 12, maxLength: 64, requireUppercase: false,
  requireLowercase: true, requireNumbers: true, requireSpecial: false,
  spaceRule: 'allow', minEntropy: 50, blockCommon: true, blockSequences: true,
  blockKeyboard: true, blockBreached: true
};

export function validateCustomPolicy(policy) {
  const min = Number(policy.minLength);
  const max = Number(policy.maxLength);
  const entropy = Number(policy.minEntropy);
  const errors = [];
  if (!Number.isInteger(min) || min < 1 || min > 128) errors.push('Minimum length must be an integer from 1 to 128.');
  if (!Number.isInteger(max) || max < 1 || max > 128) errors.push('Maximum length must be an integer from 1 to 128.');
  if (Number.isFinite(min) && Number.isFinite(max) && min > max) errors.push('Minimum length cannot exceed maximum length.');
  if (!Number.isFinite(entropy) || entropy < 0 || entropy > 256) errors.push('Minimum entropy must be from 0 to 256 bits.');
  if (!['allow', 'require', 'disallow'].includes(policy.spaceRule)) errors.push('Choose a valid spaces rule.');
  return { valid: errors.length === 0, errors };
}

function rule(label, passed, unavailable = false) {
  return { label, passed: Boolean(passed), unavailable };
}

export function validatePolicy(password, analysis, breach, policyKey = 'corporate', customPolicy = DEFAULT_CUSTOM_POLICY, identity = {}) {
  const value = String(password || '');
  const policy = policyKey === 'custom' ? { ...DEFAULT_CUSTOM_POLICY, ...customPolicy, name: 'Custom' } : POLICY_PRESETS[policyKey] || POLICY_PRESETS.corporate;
  const customValidation = policyKey === 'custom' ? validateCustomPolicy(policy) : { valid: true, errors: [] };
  if (!customValidation.valid) return { passed: false, rules: [], policyName: policy.name, errors: customValidation.errors, breachUnavailable: breach.status === 'unavailable' };
  const identityValidation = policy.blockPersonalNames ? validateIdentityContext(identity) : { valid: true, errors: [] };
  if (!identityValidation.valid) {
    return { passed: false, rules: [], policyName: policy.name, errors: identityValidation.errors, breachUnavailable: breach.status === 'unavailable' };
  }

  const rules = [];
  if (policy.minLength) rules.push(rule(`At least ${policy.minLength} characters`, value.length >= policy.minLength));
  if (policy.maxLength) rules.push(rule(`No more than ${policy.maxLength} characters`, value.length <= policy.maxLength));
  if (policy.requireLetter) rules.push(rule('Contains at least one letter', /[A-Za-z]/u.test(value)));
  if (policy.requireUppercase) rules.push(rule('Contains an uppercase letter', /[A-Z]/u.test(value)));
  if (policy.requireLowercase) rules.push(rule('Contains a lowercase letter', /[a-z]/u.test(value)));
  if (policy.requireNumbers) rules.push(rule('Contains a number', /\d/u.test(value)));
  if (policy.requireSpecial) rules.push(rule('Contains a special character', /[^A-Za-z0-9\s]/u.test(value)));
  if (policy.spaceRule === 'require') rules.push(rule('Contains a space', /\s/u.test(value)));
  if (policy.spaceRule === 'disallow') rules.push(rule('Contains no spaces', !/\s/u.test(value)));
  if (policy.minEntropy) rules.push(rule(`Estimated entropy is at least ${policy.minEntropy} bits`, analysis.entropy >= policy.minEntropy));
  if (policy.blockCommon) rules.push(rule(`Not in the local ${COMMON_PASSWORD_SOURCE.entries.toLocaleString()}-password common list`, !analysis.isCommon));
  if (policy.blockSequences) rules.push(rule('No obvious sequences', !containsSequence(value)));
  if (policy.blockKeyboard) rules.push(rule('No common keyboard patterns', !containsKeyboardPattern(value)));
  if (policy.blockPersonalNames) {
    rules.push(rule('Does not contain the student’s first name or a recognizable variation', !containsIdentityValue(value, identityValidation.firstName)));
    rules.push(rule('Does not contain the student’s last name or a recognizable variation', !containsIdentityValue(value, identityValidation.lastName)));
  }
  if (policy.minWords) {
    const words = value.trim().split(/[\s._-]+/u).filter(Boolean);
    rules.push(rule(`Contains at least ${policy.minWords} words`, words.length >= policy.minWords));
    if (policy.noRepeatedWords) rules.push(rule('Contains no repeated words', new Set(words.map((word) => word.toLowerCase())).size === words.length));
  }
  if (policy.blockBreached) {
    rules.push(rule('Not found in the breach database', breach.status === 'not-found', breach.status === 'unavailable'));
  }
  return {
    passed: rules.every((item) => item.passed),
    rules,
    policyName: policy.name,
    errors: [],
    breachUnavailable: breach.status === 'unavailable'
  };
}
