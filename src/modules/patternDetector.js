import { SUBSTITUTION_MAP } from '../data/commonPasswords.js';

const KEYBOARD_PATTERNS = ['qwerty', 'asdf', 'zxcv', '1q2w3e', 'qazwsx', 'zaq12wsx', 'poiuy', 'lkjhg'];
const COMMON_PREFIXES = ['admin', 'password', 'welcome', 'user', 'login'];
const COMMON_SUFFIXES = ['123', '1234', '2024', '2025', '2026', '!'];

export function normalizedVariants(value) {
  const input = value.toLowerCase();
  let variants = [''];
  for (const character of input) {
    const substitutions = SUBSTITUTION_MAP[character] || [];
    const replacements = [...new Set([character, ...substitutions])];
    variants = variants.flatMap((prefix) => replacements.map((replacement) => `${prefix}${replacement}`));
    if (variants.length > 32) variants = variants.slice(0, 32);
  }
  return variants;
}

function hasSequence(value) {
  const text = value.toLowerCase();
  const sources = ['abcdefghijklmnopqrstuvwxyz', '0123456789'];
  return sources.some((source) => {
    const reverse = [...source].reverse().join('');
    for (let size = 4; size <= Math.min(8, text.length); size += 1) {
      for (let index = 0; index <= source.length - size; index += 1) {
        if (text.includes(source.slice(index, index + size)) || text.includes(reverse.slice(index, index + size))) return true;
      }
    }
    return false;
  });
}

export function detectPatterns(password) {
  const value = String(password || '');
  const lower = value.toLowerCase();
  const patterns = [];
  const add = (category, label, severity = 'medium') => patterns.push({ category, label, severity });

  if (/(.)\1{2,}/u.test(value)) add('repeated-characters', 'Repeated characters', 'high');
  if (/(.{2,8})\1+/u.test(value)) add('repeated-blocks', 'Repeated blocks', 'high');
  if (hasSequence(value)) add('sequence', 'Sequential or reverse characters', 'high');
  if (KEYBOARD_PATTERNS.some((pattern) => lower.includes(pattern))) add('keyboard', 'Keyboard pattern', 'high');
  if (/(?:19|20)\d{2}/u.test(value)) add('year', 'Year-like value');
  if (/\b(?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])(?:[./-](?:19|20)?\d{2})?\b/u.test(value)) add('date', 'Date-like value');

  const categories = [/[a-z]/u, /[A-Z]/u, /\d/u, /[^A-Za-z0-9\s]/u, /\s/u].filter((expression) => expression.test(value)).length;
  if (value && categories === 1) add('single-category', 'Only one character category');

  const substitutionCount = [...value].filter((character) => Object.hasOwn(SUBSTITUTION_MAP, character.toLowerCase())).length;
  if (substitutionCount >= 2 && normalizedVariants(value).some((variant) => /password|admin|welcome/u.test(variant))) add('predictable-substitution', 'Predictable character substitutions', 'high');
  if (COMMON_PREFIXES.some((prefix) => normalizedVariants(lower).some((variant) => variant.startsWith(prefix)))) add('common-prefix', 'Common password prefix');
  if (COMMON_SUFFIXES.some((suffix) => lower.endsWith(suffix))) add('common-suffix', 'Common password suffix');

  return patterns.filter((pattern, index, list) => list.findIndex((candidate) => candidate.category === pattern.category) === index);
}

export function containsSequence(password) {
  return hasSequence(String(password || ''));
}

export function containsKeyboardPattern(password) {
  const lower = String(password || '').toLowerCase();
  return KEYBOARD_PATTERNS.some((pattern) => lower.includes(pattern));
}
