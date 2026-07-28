export const LOCAL_USERS_KEY = 'securepass-local-users-v1';
export const LOCAL_SESSION_KEY = 'securepass-local-session-v1';
export const authConfiguration = Object.freeze({ configured: true, mode: 'local' });

const PBKDF2_ITERATIONS = 250_000;
const listeners = new Set();

function requireStorage(storage, name) {
  if (!storage) throw new Error(`${name}-unavailable`);
  return storage;
}

function localStore() {
  return requireStorage(globalThis.localStorage, 'local-storage');
}

function sessionStore() {
  return requireStorage(globalThis.sessionStorage, 'session-storage');
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function readUsers(storage = localStore()) {
  try {
    const users = JSON.parse(storage.getItem(LOCAL_USERS_KEY) || '[]');
    return Array.isArray(users) ? users : [];
  } catch {
    return [];
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return globalThis.btoa(binary);
}

function base64ToBytes(value) {
  return Uint8Array.from(globalThis.atob(value), (character) => character.charCodeAt(0));
}

async function deriveVerifier(password, salt) {
  if (!globalThis.crypto?.subtle) throw new Error('web-crypto-unavailable');
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await globalThis.crypto.subtle.deriveBits({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt,
    iterations: PBKDF2_ITERATIONS
  }, key, 256);
  return new Uint8Array(bits);
}

function equalBytes(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

function publicUser(user) {
  return Object.freeze({
    id: user.id,
    email: user.email,
    user_metadata: Object.freeze({ display_name: user.name })
  });
}

function sessionFor(user) {
  return Object.freeze({ user: publicUser(user), local: true });
}

function emit(event, session) {
  listeners.forEach((listener) => listener(event, session));
}

function writeSession(user, storage = sessionStore()) {
  storage.setItem(LOCAL_SESSION_KEY, user.id);
  return sessionFor(user);
}

export async function signUp({ name, email, password }, options = {}) {
  const storage = options.storage || localStore();
  const sessionStorage = options.sessionStorage || sessionStore();
  const normalizedEmail = normalizeEmail(email);
  const users = readUsers(storage);
  if (users.some((user) => user.email === normalizedEmail)) throw new Error('user-already-registered');
  if (users.length >= 25) throw new Error('local-profile-limit');
  if (String(name || '').trim().length < 2) throw new Error('display-name-too-short');
  if (String(password || '').length < 12) throw new Error('password-too-short');

  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const verifier = await deriveVerifier(password, salt);
  const user = {
    id: globalThis.crypto.randomUUID(),
    email: normalizedEmail,
    name: String(name).trim(),
    salt: bytesToBase64(salt),
    verifier: bytesToBase64(verifier),
    createdAt: new Date().toISOString()
  };
  storage.setItem(LOCAL_USERS_KEY, JSON.stringify([...users, user]));
  const session = writeSession(user, sessionStorage);
  emit('SIGNED_IN', session);
  return { user: session.user, session };
}

export async function signIn({ email, password }, options = {}) {
  const storage = options.storage || localStore();
  const sessionStorage = options.sessionStorage || sessionStore();
  const user = readUsers(storage).find((candidate) => candidate.email === normalizeEmail(email));
  if (!user) throw new Error('invalid-login-credentials');
  const candidate = await deriveVerifier(password, base64ToBytes(user.salt));
  if (!equalBytes(candidate, base64ToBytes(user.verifier))) throw new Error('invalid-login-credentials');
  const session = writeSession(user, sessionStorage);
  emit('SIGNED_IN', session);
  return { user: session.user, session };
}

export async function signOut(options = {}) {
  const storage = options.sessionStorage || sessionStore();
  storage.removeItem(LOCAL_SESSION_KEY);
  emit('SIGNED_OUT', null);
}

export async function getSession(options = {}) {
  const storage = options.storage || localStore();
  const sessionStorage = options.sessionStorage || sessionStore();
  const userId = sessionStorage.getItem(LOCAL_SESSION_KEY);
  if (!userId) return null;
  const user = readUsers(storage).find((candidate) => candidate.id === userId);
  if (!user) {
    sessionStorage.removeItem(LOCAL_SESSION_KEY);
    return null;
  }
  return sessionFor(user);
}

export function onAuthStateChange(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
