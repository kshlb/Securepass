export const AUTH_SESSION_KEY = 'securepass-online-session-v1';

const environment = import.meta.env || {};
const configuredUrl = String(environment.VITE_SUPABASE_URL || '').trim().replace(/\/+$/u, '');
const configuredKey = String(environment.VITE_SUPABASE_ANON_KEY || '').trim();
const listeners = new Set();

function isAllowedUrl(value) {
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    return url.protocol === 'https:' || (url.protocol === 'http:' && loopback);
  } catch {
    return false;
  }
}

export const authConfiguration = Object.freeze({
  configured: isAllowedUrl(configuredUrl) && configuredKey.length >= 20,
  mode: 'supabase',
  url: configuredUrl
});

function configuration(options = {}) {
  const url = String(options.url || configuredUrl).trim().replace(/\/+$/u, '');
  const key = String(options.key || configuredKey).trim();
  if (!isAllowedUrl(url) || key.length < 20) throw new Error('auth-not-configured');
  return { url, key };
}

function storageFor(options = {}) {
  const storage = options.storage || globalThis.localStorage;
  if (!storage) throw new Error('local-storage-unavailable');
  return storage;
}

function fetchFor(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('auth-network-unavailable');
  return fetchImpl;
}

function redirectUrl(options = {}) {
  const location = options.location || globalThis.location;
  if (!location?.href) throw new Error('auth-redirect-unavailable');
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  return url.toString();
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function emit(event, session) {
  listeners.forEach((listener) => listener(event, session));
}

function readSession(storage) {
  try {
    const session = JSON.parse(storage.getItem(AUTH_SESSION_KEY) || 'null');
    return session?.access_token && session?.refresh_token ? session : null;
  } catch {
    return null;
  }
}

function writeSession(session, storage) {
  const expiresAt = Number(session.expires_at)
    || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600);
  const normalized = Object.freeze({
    access_token: String(session.access_token),
    refresh_token: String(session.refresh_token),
    expires_at: expiresAt,
    token_type: String(session.token_type || 'bearer'),
    user: session.user || null
  });
  storage.setItem(AUTH_SESSION_KEY, JSON.stringify(normalized));
  return normalized;
}

function clearSession(storage) {
  storage.removeItem(AUTH_SESSION_KEY);
}

async function request(path, { method = 'POST', body, token, ...options } = {}) {
  const { url, key } = configuration(options);
  const response = await fetchFor(options)(`${url}/auth/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token || key}`,
      'Content-Type': 'application/json'
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data.error_code
      || data.code
      || data.msg
      || data.error_description
      || data.message
      || 'auth-request-failed'
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

function verifiedUser(user) {
  if (!user?.id || !user?.email) throw new Error('auth-user-invalid');
  if (!user.email_confirmed_at && !user.confirmed_at) throw new Error('email-not-verified');
  return user;
}

async function refreshSession(session, options) {
  const data = await request('token?grant_type=refresh_token', {
    ...options,
    body: { refresh_token: session.refresh_token }
  });
  return writeSession(data, storageFor(options));
}

export async function signUp({ name, email, password }, options = {}) {
  if (String(name || '').trim().length < 2) throw new Error('display-name-too-short');
  if (String(password || '').length < 12) throw new Error('password-too-short');
  const data = await request(`signup?redirect_to=${encodeURIComponent(redirectUrl(options))}`, {
    ...options,
    body: {
      email: normalizeEmail(email),
      password: String(password),
      data: { display_name: String(name).trim() }
    }
  });
  if (data.access_token) {
    await request('logout', { ...options, token: data.access_token }).catch(() => {});
    throw new Error('email-verification-disabled');
  }
  return Object.freeze({ user: data.user || null, session: null, verificationRequired: true });
}

export async function signIn({ email, password }, options = {}) {
  const data = await request('token?grant_type=password', {
    ...options,
    body: { email: normalizeEmail(email), password: String(password) }
  });
  verifiedUser(data.user);
  const session = writeSession(data, storageFor(options));
  emit('SIGNED_IN', session);
  return Object.freeze({ user: session.user, session });
}

export async function signOut(options = {}) {
  const storage = storageFor(options);
  const session = readSession(storage);
  if (session) await request('logout', { ...options, token: session.access_token }).catch(() => {});
  clearSession(storage);
  emit('SIGNED_OUT', null);
}

export async function getSession(options = {}) {
  const storage = storageFor(options);
  let session = readSession(storage);
  if (!session) return null;
  try {
    if (session.expires_at <= Math.floor(Date.now() / 1000) + 60) {
      session = await refreshSession(session, options);
    }
    const user = verifiedUser(await request('user', {
      ...options,
      method: 'GET',
      token: session.access_token
    }));
    return writeSession({ ...session, user }, storage);
  } catch (error) {
    if (error.status === 401 || ['email-not-verified', 'auth-user-invalid'].includes(error.message)) {
      clearSession(storage);
      return null;
    }
    throw error;
  }
}

export async function resetPasswordForEmail(email, options = {}) {
  await request(`recover?redirect_to=${encodeURIComponent(redirectUrl(options))}`, {
    ...options,
    body: { email: normalizeEmail(email) }
  });
}

export async function updatePassword(password, options = {}) {
  if (String(password || '').length < 12) throw new Error('password-too-short');
  const storage = storageFor(options);
  const session = readSession(storage);
  if (!session) throw new Error('password-recovery-session-missing');
  const user = verifiedUser(await request('user', {
    ...options,
    method: 'PUT',
    token: session.access_token,
    body: { password: String(password) }
  }));
  const updated = writeSession({ ...session, user }, storage);
  emit('USER_UPDATED', updated);
  return updated;
}

export async function processAuthCallback(options = {}) {
  const location = options.location || globalThis.location;
  const parameters = new URLSearchParams(String(location?.hash || '').replace(/^#/u, ''));
  const callbackError = parameters.get('error_code') || parameters.get('error');
  if (callbackError) {
    const history = options.history || globalThis.history;
    history?.replaceState?.(null, '', `${location.pathname}${location.search}`);
    throw new Error(callbackError);
  }
  const accessToken = parameters.get('access_token');
  const refreshToken = parameters.get('refresh_token');
  if (!accessToken || !refreshToken) return null;
  const user = verifiedUser(await request('user', {
    ...options,
    method: 'GET',
    token: accessToken
  }));
  const session = writeSession({
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: Number(parameters.get('expires_in') || 3600),
    token_type: parameters.get('token_type') || 'bearer',
    user
  }, storageFor(options));
  const event = parameters.get('type') === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN';
  const history = options.history || globalThis.history;
  history?.replaceState?.(null, '', `${location.pathname}${location.search}`);
  emit(event, session);
  return Object.freeze({ event, session });
}

export function onAuthStateChange(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
