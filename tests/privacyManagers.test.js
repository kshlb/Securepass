import { describe, expect, it } from 'vitest';
import { addHistoryRecord, getHistory, sanitizeHistoryRecord } from '../src/modules/historyManager.js';
import { sanitizeAnalysisForExport } from '../src/modules/exportManager.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.get(key) ?? null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

describe('privacy-safe persistence and exports', () => {
  const unsafe = {
    id: 'test-id', timestamp: '2026-07-20T00:00:00.000Z', mode: 'password', length: 18,
    score: 82, strength: 'Strong', policyName: 'Corporate', policyPassed: true,
    breachStatus: 'not-found', password: 'Never-store-this-demo', hash: 'ABCDEF', fragment: 'Never'
  };

  it('stores only allowlisted history under the active local profile', async () => {
    const storage = new MemoryStorage();
    await addHistoryRecord(unsafe, { storage, userId: 'profile-a' });
    const [record] = await getHistory({ storage, userId: 'profile-a' });
    expect(record.password).toBeUndefined();
    expect(record.hash).toBeUndefined();
    expect(JSON.stringify([...storage.map])).not.toContain('Never-store-this-demo');
    expect(await getHistory({ storage, userId: 'profile-b' })).toEqual([]);
  });

  it('sanitizes direct records and exported results', () => {
    expect(sanitizeHistoryRecord(unsafe)).not.toHaveProperty('password');
    const exported = sanitizeAnalysisForExport({
      ...unsafe, analysisTimestamp: unsafe.timestamp, entropyEstimate: 79,
      policyRules: [{ label: 'Minimum length', passed: true }], detectedPatternCategories: [], recommendations: ['Use MFA']
    });
    expect(exported).not.toHaveProperty('password');
    expect(exported).not.toHaveProperty('hash');
    expect(JSON.stringify(exported)).not.toContain('Never-store-this-demo');
  });
});
