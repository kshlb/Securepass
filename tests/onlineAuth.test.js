import { describe, expect, it, vi } from 'vitest';
import {
  AUTH_SESSION_KEY,
  getSession,
  processAuthCallback,
  resetPasswordForEmail,
  signIn,
  signOut,
  signUp,
  updatePassword
} from '../src/modules/authManager.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.get(key) ?? null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data
  };
}

const configuration = {
  url: 'https://securepass-test.supabase.co',
  key: 'test-public-anon-key-1234567890'
};

describe('verified online accounts', () => {
  it('requires email verification, then stores an authenticated session', async () => {
    const storage = new MemoryStorage();
    const verifiedUser = {
      id: 'user-1',
      email: 'user@example.com',
      email_confirmed_at: '2026-07-29T00:00:00.000Z',
      user_metadata: { display_name: 'Online User' }
    };
    const fetchImpl = vi.fn(async (url, options) => {
      if (url.includes('/signup?')) {
        const body = JSON.parse(options.body);
        expect(body.email).toBe('user@example.com');
        expect(body.password).toBe('Online-test-profile!2026');
        expect(body.data.display_name).toBe('Online User');
        return response({ user: { id: 'pending-user', email: body.email } });
      }
      if (url.includes('grant_type=password')) {
        return response({
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          expires_in: 3600,
          user: verifiedUser
        });
      }
      if (url.endsWith('/auth/v1/user')) return response(verifiedUser);
      if (url.endsWith('/auth/v1/logout')) return response({});
      return response({}, 404);
    });
    const options = {
      ...configuration,
      storage,
      fetchImpl,
      location: { href: 'https://kshlb.github.io/Securepass/' }
    };

    const registration = await signUp({
      name: 'Online User',
      email: 'USER@example.com',
      password: 'Online-test-profile!2026'
    }, options);
    expect(registration.verificationRequired).toBe(true);
    expect(registration.session).toBeNull();

    const signedIn = await signIn({
      email: 'user@example.com',
      password: 'Online-test-profile!2026'
    }, options);
    expect(signedIn.user.email_confirmed_at).toBeTruthy();
    expect(storage.getItem(AUTH_SESSION_KEY)).not.toContain('Online-test-profile!2026');
    expect((await getSession(options)).user.id).toBe('user-1');

    await signOut(options);
    expect(storage.getItem(AUTH_SESSION_KEY)).toBeNull();
  });

  it('supports reset emails and password recovery callbacks', async () => {
    const storage = new MemoryStorage();
    const verifiedUser = {
      id: 'user-2',
      email: 'reset@example.com',
      email_confirmed_at: '2026-07-29T00:00:00.000Z',
      user_metadata: { display_name: 'Reset User' }
    };
    const fetchImpl = vi.fn(async (url, options) => {
      if (url.includes('/recover?')) {
        expect(JSON.parse(options.body).email).toBe('reset@example.com');
        return response({});
      }
      if (url.endsWith('/auth/v1/user') && options.method === 'PUT') {
        expect(JSON.parse(options.body).password).toBe('Updated-password!2026');
        return response(verifiedUser);
      }
      if (url.endsWith('/auth/v1/user')) return response(verifiedUser);
      return response({}, 404);
    });
    const location = {
      href: 'https://kshlb.github.io/Securepass/#access_token=recovery-access&refresh_token=recovery-refresh&expires_in=3600&type=recovery',
      hash: '#access_token=recovery-access&refresh_token=recovery-refresh&expires_in=3600&type=recovery',
      pathname: '/Securepass/',
      search: ''
    };
    const history = { replaceState: vi.fn() };
    const options = { ...configuration, storage, fetchImpl, location, history };

    await resetPasswordForEmail('RESET@example.com', options);
    const callback = await processAuthCallback(options);
    expect(callback.event).toBe('PASSWORD_RECOVERY');
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/Securepass/');

    const session = await updatePassword('Updated-password!2026', options);
    expect(session.user.id).toBe('user-2');
  });
});
