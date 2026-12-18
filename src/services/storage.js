/**
 * LocalStorage persistence with versioned keys and safe fallbacks
 * (private browsing, disabled storage, corrupted JSON).
 */
const PREFIX = 'echostep:v1:';
const memory = new Map();

function available() {
  try {
    const k = `${PREFIX}__test`;
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

const hasStorage = typeof localStorage !== 'undefined' && available();

export function load(key, fallback) {
  try {
    const raw = hasStorage ? localStorage.getItem(PREFIX + key) : memory.get(key);
    if (raw == null) return structuredClone(fallback);
    const parsed = JSON.parse(raw);
    if (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
      return { ...structuredClone(fallback), ...parsed };
    }
    return parsed;
  } catch {
    return structuredClone(fallback);
  }
}

export function save(key, value) {
  const raw = JSON.stringify(value);
  try {
    if (hasStorage) localStorage.setItem(PREFIX + key, raw);
    else memory.set(key, raw);
  } catch {
    memory.set(key, raw);
  }
}

export function remove(key) {
  try {
    if (hasStorage) localStorage.removeItem(PREFIX + key);
  } catch { /* ignore */ }
  memory.delete(key);
}

export const persistent = hasStorage;
