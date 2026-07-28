export const THEME_KEY = 'securepass-theme';

export function resolveTheme(preference, media = globalThis.matchMedia?.('(prefers-color-scheme: light)')) {
  return preference === 'system' ? (media?.matches ? 'light' : 'dark') : preference;
}

export function applyTheme(preference, root = document.documentElement, storage = globalThis.localStorage) {
  const safePreference = ['dark', 'light', 'system'].includes(preference) ? preference : 'system';
  root.dataset.theme = resolveTheme(safePreference);
  root.dataset.themePreference = safePreference;
  try { storage.setItem(THEME_KEY, safePreference); } catch { /* theme persistence is optional */ }
  return safePreference;
}

export function getThemePreference(storage = globalThis.localStorage) {
  try {
    const saved = storage.getItem(THEME_KEY);
    return ['dark', 'light', 'system'].includes(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
}
