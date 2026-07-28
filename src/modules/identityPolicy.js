const LEET_CLASSES = Object.freeze({
  a: '[a4@]',
  b: '[b8]',
  e: '[e3]',
  g: '[g69]',
  i: '[i1!|]',
  l: '[l1!|]',
  o: '[o0]',
  s: '[s5$]',
  t: '[t7]',
  z: '[z2]'
});

function removeMarks(value) {
  return String(value || '').normalize('NFKD').replace(/\p{M}/gu, '');
}

function compact(value) {
  return removeMarks(value).toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]/gu, '');
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function identityParts(value) {
  const parts = removeMarks(value)
    .toLocaleLowerCase('en')
    .split(/[^\p{L}\p{N}]+/u)
    .map((part) => part.trim())
    .filter(Boolean);
  const wholeName = parts.join('');
  return [...new Set([wholeName, ...parts.filter((part) => part.length >= 3)])]
    .filter((part) => part.length >= 2);
}

function leetPattern(part) {
  if (!/^[a-z]+$/u.test(part)) return null;
  const flexibleSeparator = '[^\\p{L}\\p{N}]*';
  return [...part].map((character) => LEET_CLASSES[character] || escapeRegex(character)).join(flexibleSeparator);
}

export function validateIdentityContext(identity = {}) {
  const errors = [];
  const namePattern = /^[\p{L}\p{M}][\p{L}\p{M}' -]{0,58}[\p{L}\p{M}]$/u;
  const firstName = removeMarks(identity.firstName).trim();
  const lastName = removeMarks(identity.lastName).trim();
  if (!namePattern.test(firstName)) errors.push('Enter the student’s first name using 2 to 60 letters.');
  if (!namePattern.test(lastName)) errors.push('Enter the student’s last name using 2 to 60 letters.');
  return Object.freeze({ valid: errors.length === 0, errors, firstName, lastName });
}

export function containsIdentityValue(secret, name) {
  const value = String(secret || '');
  const compactSecret = compact(value);
  return identityParts(name).some((part) => {
    if (compactSecret.includes(compact(part))) return true;
    const pattern = leetPattern(part);
    return pattern ? new RegExp(pattern, 'iu').test(value) : false;
  });
}

export function containsPersonalName(secret, identity = {}) {
  return containsIdentityValue(secret, identity.firstName) || containsIdentityValue(secret, identity.lastName);
}

export function assertIdentityExcluded(secret, identity = {}) {
  const validation = validateIdentityContext(identity);
  if (!validation.valid) throw new Error(validation.errors[0]);
  if (containsIdentityValue(secret, validation.firstName)) {
    throw new Error('The password cannot contain the student’s first name or a recognizable variation.');
  }
  if (containsIdentityValue(secret, validation.lastName)) {
    throw new Error('The password cannot contain the student’s last name or a recognizable variation.');
  }
}
