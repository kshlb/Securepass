import { describe, expect, it } from 'vitest';
import { AUTH_SESSION_KEY, authConfiguration } from '../src/modules/authManager.js';

describe('online account migration', () => {
  it('uses the online account session namespace', () => {
    expect(AUTH_SESSION_KEY).toBe('securepass-online-session-v1');
    expect(authConfiguration.mode).toBe('supabase');
  });
});
