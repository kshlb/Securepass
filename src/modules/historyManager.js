import { getSession } from './authManager.js';

export const HISTORY_KEY = 'securepass-local-history-v2';
let fallbackId = 0;

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  fallbackId += 1;
  return `local-${Date.now()}-${fallbackId}`;
}

function safeStorage(storage = globalThis.localStorage) {
  try {
    const probe = '__securepass_history_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    throw new Error('local-storage-unavailable');
  }
}

function readBuckets(storage) {
  try {
    const value = JSON.parse(storage.getItem(HISTORY_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

async function historyContext(options = {}) {
  const storage = safeStorage(options.storage);
  const userId = options.userId || (await getSession())?.user?.id;
  if (!userId) throw new Error('not-authenticated');
  return { storage, userId };
}

export function sanitizeHistoryRecord(result) {
  return Object.freeze({
    id: String(result.id || createId()),
    timestamp: String(result.timestamp || new Date().toISOString()),
    mode: result.mode === 'passphrase' ? 'passphrase' : 'password',
    length: Number(result.length || 0),
    score: Number(result.score || 0),
    strength: String(result.strength || 'Unknown'),
    policyName: String(result.policyName || 'Unknown'),
    policyPassed: Boolean(result.policyPassed),
    breachStatus: ['found', 'not-found', 'unavailable'].includes(result.breachStatus)
      ? result.breachStatus
      : 'unavailable'
  });
}

export async function getHistory(options = {}) {
  const { storage, userId } = await historyContext(options);
  const records = readBuckets(storage)[userId];
  return Array.isArray(records) ? records.map(sanitizeHistoryRecord) : [];
}

export async function addHistoryRecord(result, options = {}) {
  const { storage, userId } = await historyContext(options);
  const buckets = readBuckets(storage);
  const record = sanitizeHistoryRecord(result);
  const existing = Array.isArray(buckets[userId]) ? buckets[userId] : [];
  buckets[userId] = [record, ...existing].slice(0, 100);
  storage.setItem(HISTORY_KEY, JSON.stringify(buckets));
  return record;
}

export async function deleteHistoryRecord(id, options = {}) {
  const { storage, userId } = await historyContext(options);
  const buckets = readBuckets(storage);
  const existing = Array.isArray(buckets[userId]) ? buckets[userId] : [];
  buckets[userId] = existing.filter((record) => record.id !== String(id));
  storage.setItem(HISTORY_KEY, JSON.stringify(buckets));
}

export async function clearHistory(options = {}) {
  const { storage, userId } = await historyContext(options);
  const buckets = readBuckets(storage);
  delete buckets[userId];
  storage.setItem(HISTORY_KEY, JSON.stringify(buckets));
}

