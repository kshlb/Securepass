export const HANDOFF_EXPIRY_MS = 5 * 60 * 1000;
export const HANDOFF_KDF_ITERATIONS = 210_000;

const VERSION = 2;
const CODE_ALPHABET = '0123456789';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function cryptoApi(cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.subtle || !cryptoImpl?.getRandomValues) throw new Error('web-crypto-unavailable');
  return cryptoImpl;
}

function randomIndex(max, cryptoImpl) {
  const values = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  do cryptoImpl.getRandomValues(values); while (values[0] >= limit);
  return values[0] % max;
}

function createTransferCode(cryptoImpl) {
  return Array.from(
    { length: 4 },
    () => CODE_ALPHABET[randomIndex(CODE_ALPHABET.length, cryptoImpl)]
  ).join('');
}

function normalizeCode(value) {
  const code = String(value || '').replace(/\D/gu, '');
  if (code.length !== 4) {
    throw new Error('handoff-code-invalid');
  }
  return code;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return globalThis.btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/gu, '');
}

function base64UrlToBytes(value) {
  const normalized = String(value || '').replace(/-/gu, '+').replace(/_/gu, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Uint8Array.from(globalThis.atob(padded), (character) => character.charCodeAt(0));
}

function encodeEnvelope(envelope) {
  return bytesToBase64Url(encoder.encode(JSON.stringify(envelope)));
}

function decodeEnvelope(token) {
  try {
    const envelope = JSON.parse(decoder.decode(base64UrlToBytes(token)));
    if (
      envelope?.v !== VERSION
      || typeof envelope.s !== 'string'
      || typeof envelope.i !== 'string'
      || typeof envelope.c !== 'string'
      || !Number.isFinite(envelope.e)
    ) throw new Error('invalid-envelope');
    return envelope;
  } catch {
    throw new Error('handoff-invalid');
  }
}

async function deriveKey(code, salt, cryptoImpl) {
  const material = await cryptoImpl.subtle.importKey(
    'raw',
    encoder.encode(normalizeCode(code)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return cryptoImpl.subtle.deriveKey({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt,
    iterations: HANDOFF_KDF_ITERATIONS
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function additionalData(expiresAt) {
  return encoder.encode(`SecurePass:handoff:v${VERSION}:${expiresAt}`);
}

function requiredText(value, maximum, code) {
  const text = String(value || '').trim();
  if (!text || text.length > maximum) throw new Error(code);
  return text;
}

function optionalText(value, maximum, code) {
  const text = String(value || '').trim();
  if (text.length > maximum) throw new Error(code);
  return text;
}

function passwordText(value) {
  const password = String(value || '');
  if (!password || password.length > 512) throw new Error('handoff-password-invalid');
  return password;
}

function isLoopbackHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/gu, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function receiverUrl(value) {
  try {
    const url = new URL(String(value || ''));
    const securePublishedUrl = url.protocol === 'https:';
    const localPreviewUrl = url.protocol === 'http:' && isLoopbackHost(url.hostname);
    if (
      (!securePublishedUrl && !localPreviewUrl)
      || url.username
      || url.password
      || url.href.length > 500
    ) {
      throw new Error('invalid-receiver');
    }
    url.search = '';
    url.hash = '';
    return url;
  } catch {
    throw new Error('handoff-receiver-invalid');
  }
}

export function getHandoffToken(value = globalThis.location?.hash || '') {
  const source = String(value || '');
  const hash = source.startsWith('#') ? source : (() => {
    try { return new URL(source).hash; } catch { return ''; }
  })();
  const parameters = new URLSearchParams(hash.replace(/^#/u, ''));
  return parameters.get('handoff') || '';
}

export function hasHandoffToken(value) {
  return Boolean(getHandoffToken(value));
}

export function createWhatsAppShareUrl(handoffUrl, code) {
  const encryptedUrl = String(handoffUrl || '').trim();
  if (!hasHandoffToken(encryptedUrl)) throw new Error('handoff-invalid');
  const pin = normalizeCode(code);
  const shareUrl = new URL('https://wa.me/');
  shareUrl.searchParams.set(
    'text',
    `SecurePass password handoff\n${encryptedUrl}\nPIN: ${pin}\nExpires in 5 minutes.`
  );
  return shareUrl.toString();
}

export async function createCredentialHandoff(input, options = {}) {
  const cryptoImpl = cryptoApi(options.cryptoImpl);
  const now = Number(options.now ?? Date.now());
  const expiresAt = now + HANDOFF_EXPIRY_MS;
  const code = createTransferCode(cryptoImpl);
  const payload = {
    version: VERSION,
    sentinel: 'securepass-credential-handoff',
    service: requiredText(input.service, 100, 'handoff-service-invalid'),
    username: optionalText(input.username, 200, 'handoff-username-invalid'),
    password: passwordText(input.password),
    expiresAt
  };
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  cryptoImpl.getRandomValues(salt);
  cryptoImpl.getRandomValues(iv);
  const key = await deriveKey(code, salt, cryptoImpl);
  const ciphertext = await cryptoImpl.subtle.encrypt({
    name: 'AES-GCM',
    iv,
    additionalData: additionalData(expiresAt),
    tagLength: 128
  }, key, encoder.encode(JSON.stringify(payload)));
  const envelope = {
    v: VERSION,
    e: expiresAt,
    s: bytesToBase64Url(salt),
    i: bytesToBase64Url(iv),
    c: bytesToBase64Url(new Uint8Array(ciphertext))
  };
  const url = receiverUrl(input.receiverUrl);
  url.hash = `handoff=${encodeEnvelope(envelope)}`;
  return Object.freeze({ url: url.toString(), code, expiresAt });
}

export async function decryptCredentialHandoff(tokenOrUrl, code, options = {}) {
  const cryptoImpl = cryptoApi(options.cryptoImpl);
  const now = Number(options.now ?? Date.now());
  const token = String(tokenOrUrl || '').includes('handoff=')
    ? getHandoffToken(tokenOrUrl)
    : String(tokenOrUrl || '');
  if (!token) throw new Error('handoff-invalid');
  const envelope = decodeEnvelope(token);
  if (envelope.e <= now) throw new Error('handoff-expired');
  try {
    const key = await deriveKey(code, base64UrlToBytes(envelope.s), cryptoImpl);
    const plaintext = await cryptoImpl.subtle.decrypt({
      name: 'AES-GCM',
      iv: base64UrlToBytes(envelope.i),
      additionalData: additionalData(envelope.e),
      tagLength: 128
    }, key, base64UrlToBytes(envelope.c));
    const payload = JSON.parse(decoder.decode(plaintext));
    if (
      payload?.version !== VERSION
      || payload?.sentinel !== 'securepass-credential-handoff'
      || payload?.expiresAt !== envelope.e
      || payload.expiresAt <= now
      || typeof payload.password !== 'string'
    ) throw new Error('handoff-invalid');
    return Object.freeze({
      service: String(payload.service || 'Account'),
      username: String(payload.username || ''),
      password: payload.password,
      expiresAt: payload.expiresAt
    });
  } catch (error) {
    if (error?.message === 'handoff-invalid' || error?.message === 'handoff-expired') throw error;
    throw new Error('handoff-code-incorrect');
  }
}
