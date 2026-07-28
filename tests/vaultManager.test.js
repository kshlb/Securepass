import { beforeEach, describe, expect, it } from 'vitest';
import {
  VAULTS_KEY,
  activateVault,
  addVaultEntry,
  deactivateVault,
  deleteVaultEntry,
  getVaultEntries,
  getVaultStatus,
  lockVault,
  unlockVault,
  updateVaultEntry
} from '../src/modules/vaultManager.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.get(key) ?? null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

describe('optional encrypted local vault', () => {
  beforeEach(() => lockVault());

  it('stores only ciphertext and requires the vault password after locking', async () => {
    const storage = new MemoryStorage();
    const options = { storage, userId: 'profile-a' };
    const vaultPassword = 'A separate vault password!2026';
    const savedPassword = 'Private-entry-password!77';

    expect(await getVaultStatus(options)).toMatchObject({ activated: false, unlocked: false });
    await activateVault(vaultPassword, options);
    await addVaultEntry({
      service: 'Example Mail',
      username: 'user@example.test',
      password: savedPassword,
      website: 'example.test',
      notes: 'Recovery codes are stored elsewhere.'
    }, options);

    const persisted = storage.getItem(VAULTS_KEY);
    expect(persisted).toContain('ciphertext');
    expect(persisted).not.toContain(savedPassword);
    expect(persisted).not.toContain('Example Mail');
    expect(persisted).not.toContain('user@example.test');

    lockVault();
    await expect(getVaultEntries(options)).rejects.toThrow('vault-locked');
    await expect(unlockVault('Wrong vault password!2026', options)).rejects.toThrow('vault-password-incorrect');
    await unlockVault(vaultPassword, options);
    const [entry] = await getVaultEntries(options);
    expect(entry).toMatchObject({
      service: 'Example Mail',
      username: 'user@example.test',
      password: savedPassword,
      website: 'https://example.test/'
    });
  });

  it('updates, deletes, and isolates entries by local profile', async () => {
    const storage = new MemoryStorage();
    const profileA = { storage, userId: 'profile-a' };
    const profileB = { storage, userId: 'profile-b' };

    await activateVault('Profile A vault password!2026', profileA);
    const entry = await addVaultEntry({ service: 'Portal', password: 'First-password!' }, profileA);
    await updateVaultEntry(entry.id, { service: 'Portal', username: 'katia', password: 'Updated-password!' }, profileA);
    expect((await getVaultEntries(profileA))[0].password).toBe('Updated-password!');
    await deleteVaultEntry(entry.id, profileA);
    expect(await getVaultEntries(profileA)).toEqual([]);

    lockVault();
    await activateVault('Profile B vault password!2026', profileB);
    await addVaultEntry({ service: 'Other account', password: 'Profile-B-password!' }, profileB);
    expect(await getVaultEntries(profileB)).toHaveLength(1);
    expect(await getVaultStatus(profileA)).toMatchObject({ activated: true, unlocked: false });

    await deactivateVault(profileB);
    expect(await getVaultStatus(profileB)).toMatchObject({ activated: false, unlocked: false });
    expect(await getVaultStatus(profileA)).toMatchObject({ activated: true, unlocked: false });
  });
});
