import { describe, expect, it } from 'vitest';
import { getSession, LOCAL_SESSION_KEY, LOCAL_USERS_KEY, signIn, signOut, signUp } from '../src/modules/authManager.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.get(key) ?? null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

describe('local profiles', () => {
  it('stores a derived verifier and supports session-scoped login', async () => {
    const storage = new MemoryStorage();
    const sessionStorage = new MemoryStorage();
    const password = 'Local-test-profile!2026';
    const created = await signUp({ name: 'Local User', email: 'USER@example.test', password }, { storage, sessionStorage });

    const persisted = storage.getItem(LOCAL_USERS_KEY);
    expect(persisted).toContain('verifier');
    expect(persisted).not.toContain(password);
    expect(created.user.email).toBe('user@example.test');
    expect(sessionStorage.getItem(LOCAL_SESSION_KEY)).toBe(created.user.id);

    await signOut({ sessionStorage });
    expect(await getSession({ storage, sessionStorage })).toBeNull();
    await expect(signIn({ email: 'user@example.test', password: 'Wrong-password!2026' }, { storage, sessionStorage })).rejects.toThrow('invalid-login-credentials');
    await signIn({ email: 'user@example.test', password }, { storage, sessionStorage });
    expect((await getSession({ storage, sessionStorage })).user.id).toBe(created.user.id);
  });
});
