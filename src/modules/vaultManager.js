import { getSession } from './authManager.js';

export const VAULTS_KEY = 'securepass-local-vaults-v1';
export const VAULT_KDF_ITERATIONS = 310_000;
export const VAULT_AUTO_LOCK_MINUTES = 5;

const VAULT_VERSION = 1;
const MAX_ENTRIES = 250;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
let activeVault = null;

function safeStorage(storage = globalThis.localStorage) {
  try {
    const probe = '__securepass_vault_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    throw new Error('vault-storage-unavailable');
  }
}

function readBuckets(storage) {
  try {
    const value = JSON.parse(storage.getItem(VAULTS_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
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

function cryptoApi(cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.subtle || !cryptoImpl?.getRandomValues) throw new Error('web-crypto-unavailable');
  return cryptoImpl;
}

async function context(options = {}) {
  const storage = safeStorage(options.storage);
  const userId = options.userId || (await getSession())?.user?.id;
  if (!userId) throw new Error('not-authenticated');
  return { storage, userId: String(userId), cryptoImpl: cryptoApi(options.cryptoImpl) };
}

async function deriveEncryptionKey(password, salt, iterations, cryptoImpl) {
  const material = await cryptoImpl.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return cryptoImpl.subtle.deriveKey({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt,
    iterations
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function additionalData(userId) {
  return encoder.encode(`SecurePass:vault:${userId}:v${VAULT_VERSION}`);
}

async function encryptPayload(payload, key, userId, cryptoImpl) {
  const iv = new Uint8Array(12);
  cryptoImpl.getRandomValues(iv);
  const ciphertext = await cryptoImpl.subtle.encrypt({
    name: 'AES-GCM',
    iv,
    additionalData: additionalData(userId),
    tagLength: 128
  }, key, encoder.encode(JSON.stringify(payload)));
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
}

async function decryptPayload(record, key, userId, cryptoImpl) {
  try {
    const plaintext = await cryptoImpl.subtle.decrypt({
      name: 'AES-GCM',
      iv: base64ToBytes(record.iv),
      additionalData: additionalData(userId),
      tagLength: 128
    }, key, base64ToBytes(record.ciphertext));
    const payload = JSON.parse(decoder.decode(plaintext));
    if (payload?.version !== VAULT_VERSION || payload?.sentinel !== 'securepass-vault' || !Array.isArray(payload.entries)) {
      throw new Error('vault-data-invalid');
    }
    return payload;
  } catch (error) {
    if (error?.message === 'vault-data-invalid') throw error;
    throw new Error('vault-password-incorrect');
  }
}

function validateVaultPassword(password) {
  if (String(password || '').length < 12) throw new Error('vault-password-too-short');
}

function normalizeWebsite(value) {
  const website = String(value || '').trim();
  if (!website) return '';
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/iu.test(website) ? website : `https://${website}`);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid-protocol');
    return url.toString();
  } catch {
    throw new Error('vault-website-invalid');
  }
}

function requiredText(value, maximum, errorCode) {
  const text = String(value || '').trim();
  if (!text || text.length > maximum) throw new Error(errorCode);
  return text;
}

function optionalText(value, maximum, errorCode) {
  const text = String(value || '').trim();
  if (text.length > maximum) throw new Error(errorCode);
  return text;
}

function sanitizeEntry(input, existing = {}) {
  const timestamp = new Date().toISOString();
  const password = String(input.password || '');
  if (!password || password.length > 512) throw new Error('vault-password-invalid');
  return {
    id: String(existing.id || globalThis.crypto.randomUUID()),
    service: requiredText(input.service, 100, 'vault-service-invalid'),
    username: optionalText(input.username, 200, 'vault-username-invalid'),
    password,
    website: normalizeWebsite(input.website),
    notes: optionalText(input.notes, 1000, 'vault-notes-invalid'),
    createdAt: String(existing.createdAt || timestamp),
    updatedAt: timestamp
  };
}

function publicEntry(entry) {
  return Object.freeze({ ...entry });
}

function requireUnlocked(storage, userId) {
  if (!activeVault || activeVault.userId !== userId || activeVault.storage !== storage) {
    throw new Error('vault-locked');
  }
  return activeVault;
}

async function persistActiveVault(vault) {
  const encrypted = await encryptPayload(vault.payload, vault.key, vault.userId, vault.cryptoImpl);
  const buckets = readBuckets(vault.storage);
  const previous = buckets[vault.userId];
  buckets[vault.userId] = {
    version: VAULT_VERSION,
    iterations: VAULT_KDF_ITERATIONS,
    salt: vault.salt,
    ...encrypted,
    createdAt: previous?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  vault.storage.setItem(VAULTS_KEY, JSON.stringify(buckets));
}

export async function getVaultStatus(options = {}) {
  const { storage, userId } = await context(options);
  const activated = Boolean(readBuckets(storage)[userId]);
  const unlocked = activated && Boolean(activeVault && activeVault.userId === userId && activeVault.storage === storage);
  return Object.freeze({
    activated,
    unlocked,
    entryCount: unlocked ? activeVault.payload.entries.length : null
  });
}

export async function activateVault(password, options = {}) {
  validateVaultPassword(password);
  const { storage, userId, cryptoImpl } = await context(options);
  const buckets = readBuckets(storage);
  if (buckets[userId]) throw new Error('vault-already-activated');

  const saltBytes = new Uint8Array(16);
  cryptoImpl.getRandomValues(saltBytes);
  const key = await deriveEncryptionKey(password, saltBytes, VAULT_KDF_ITERATIONS, cryptoImpl);
  activeVault = {
    storage,
    userId,
    cryptoImpl,
    key,
    salt: bytesToBase64(saltBytes),
    payload: { version: VAULT_VERSION, sentinel: 'securepass-vault', entries: [] }
  };
  await persistActiveVault(activeVault);
  return getVaultStatus({ storage, userId, cryptoImpl });
}

export async function unlockVault(password, options = {}) {
  const { storage, userId, cryptoImpl } = await context(options);
  const record = readBuckets(storage)[userId];
  if (!record) throw new Error('vault-not-activated');
  if (record.version !== VAULT_VERSION) throw new Error('vault-version-unsupported');
  const key = await deriveEncryptionKey(
    password,
    base64ToBytes(record.salt),
    Number(record.iterations || VAULT_KDF_ITERATIONS),
    cryptoImpl
  );
  const payload = await decryptPayload(record, key, userId, cryptoImpl);
  activeVault = { storage, userId, cryptoImpl, key, salt: record.salt, payload };
  return getVaultEntries({ storage, userId, cryptoImpl });
}

export function lockVault() {
  activeVault = null;
}

export async function getVaultEntries(options = {}) {
  const { storage, userId } = await context(options);
  const vault = requireUnlocked(storage, userId);
  return vault.payload.entries
    .map(publicEntry)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export async function addVaultEntry(input, options = {}) {
  const { storage, userId } = await context(options);
  const vault = requireUnlocked(storage, userId);
  if (vault.payload.entries.length >= MAX_ENTRIES) throw new Error('vault-entry-limit');
  const entry = sanitizeEntry(input);
  vault.payload.entries.push(entry);
  await persistActiveVault(vault);
  return publicEntry(entry);
}

export async function updateVaultEntry(id, input, options = {}) {
  const { storage, userId } = await context(options);
  const vault = requireUnlocked(storage, userId);
  const index = vault.payload.entries.findIndex((entry) => entry.id === String(id));
  if (index < 0) throw new Error('vault-entry-not-found');
  const entry = sanitizeEntry(input, vault.payload.entries[index]);
  vault.payload.entries[index] = entry;
  await persistActiveVault(vault);
  return publicEntry(entry);
}

export async function deleteVaultEntry(id, options = {}) {
  const { storage, userId } = await context(options);
  const vault = requireUnlocked(storage, userId);
  const nextEntries = vault.payload.entries.filter((entry) => entry.id !== String(id));
  if (nextEntries.length === vault.payload.entries.length) throw new Error('vault-entry-not-found');
  vault.payload.entries = nextEntries;
  await persistActiveVault(vault);
}

export async function deactivateVault(options = {}) {
  const { storage, userId } = await context(options);
  requireUnlocked(storage, userId);
  const buckets = readBuckets(storage);
  delete buckets[userId];
  storage.setItem(VAULTS_KEY, JSON.stringify(buckets));
  lockVault();
}
