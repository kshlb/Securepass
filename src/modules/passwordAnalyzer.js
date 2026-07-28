import { COMMON_PASSWORDS } from '../data/commonPasswords.js';
import { calculateEntropy } from './entropyCalculator.js';
import { detectPatterns, normalizedVariants } from './patternDetector.js';

export function isCommonPassword(password) {
  const compact = String(password || '').toLowerCase().replace(/\s+/gu, '');
  return normalizedVariants(compact).some((variant) => COMMON_PASSWORDS.has(variant));
}

function strengthLabel(score) {
  if (score < 20) return 'Very weak';
  if (score < 40) return 'Weak';
  if (score < 60) return 'Medium';
  if (score < 80) return 'Strong';
  return 'Very strong';
}

export function analyzePassword(password, breach = { status: 'unavailable', count: 0 }) {
  const value = String(password || '');
  const patterns = detectPatterns(value);
  const common = isCommonPassword(value);
  const entropy = calculateEntropy(value, patterns, common);
  const checks = {
    length: value.length,
    hasUppercase: /[A-Z]/u.test(value),
    hasLowercase: /[a-z]/u.test(value),
    hasNumbers: /\d/u.test(value),
    hasSpecial: /[^A-Za-z0-9\s]/u.test(value),
    hasSpaces: /\s/u.test(value),
    uniqueCharacters: new Set(value).size
  };

  let score = Math.round(Math.min(100, entropy.entropy * 1.05));
  if (value.length >= 16) score += 8;
  else if (value.length >= 12) score += 4;
  if (value.length < 8) score = Math.min(score, 20);
  if (common) score = Math.min(score, 10);
  if (breach.status === 'found') score = Math.min(score, 20);
  score = Math.max(0, Math.min(100, score));

  const positives = [];
  if (value.length >= 14) positives.push('Long credential length');
  if ([checks.hasUppercase, checks.hasLowercase, checks.hasNumbers, checks.hasSpecial].filter(Boolean).length >= 3) positives.push('Varied character set');
  if (checks.uniqueCharacters >= Math.min(12, value.length)) positives.push('Good character uniqueness');
  if (!patterns.length) positives.push('No obvious patterns detected');

  const reductions = patterns.map((pattern) => pattern.label);
  if (value.length < 12) reductions.push('Short credential length');
  if (common) reductions.push('Found in the local common-password list');
  if (breach.status === 'found') reductions.push('Known breach exposure');

  const recommendations = [];
  if (value.length < 14) recommendations.push('Increase the password to at least 14 characters.');
  if (patterns.some((item) => item.category === 'sequence')) recommendations.push('Replace predictable letter or number sequences.');
  if (patterns.some((item) => item.category === 'keyboard')) recommendations.push('Avoid keyboard patterns such as qwerty or 1q2w3e.');
  if (patterns.some((item) => item.category.startsWith('repeated'))) recommendations.push('Remove repeated characters or repeated blocks.');
  if (common) recommendations.push('Replace this known common password with a randomly generated credential.');
  if (breach.status === 'found') recommendations.push('Replace this password immediately anywhere it is used, and do not reuse it.');
  if (score < 60) recommendations.push('Consider a randomly generated passphrase with four or more unrelated words.');
  recommendations.push('Use a password manager and enable multifactor authentication where available.');

  return {
    mode: value.trim().split(/\s+|[-_.]/u).filter(Boolean).length >= 4 ? 'passphrase' : 'password',
    checks,
    patterns,
    isCommon: common,
    ...entropy,
    score,
    strength: strengthLabel(score),
    positives,
    reductions: [...new Set(reductions)],
    recommendations: [...new Set(recommendations)]
  };
}
