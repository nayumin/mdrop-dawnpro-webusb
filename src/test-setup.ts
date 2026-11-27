import '@testing-library/jest-dom/vitest';

function ensureTestLocalStorage(): void {
  let hasWorkingLocalStorage = false;
  try {
    hasWorkingLocalStorage = typeof globalThis.localStorage?.clear === 'function';
  } catch {
    hasWorkingLocalStorage = false;
  }
  if (hasWorkingLocalStorage) {
    return;
  }

  let targetStorage: Storage | undefined;
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage?.clear === 'function') {
      targetStorage = window.localStorage;
    }
  } catch {
    targetStorage = undefined;
  }

  if (!targetStorage) {
    const store = new Map<string, string>();
    targetStorage = {
      get length() {
        return store.size;
      },
      clear() {
        store.clear();
      },
      getItem(key: string) {
        return store.get(key) ?? null;
      },
      key(index: number) {
        return Array.from(store.keys())[index] ?? null;
      },
      removeItem(key: string) {
        store.delete(key);
      },
      setItem(key: string, value: string) {
        store.set(key, String(value));
      },
    };
  }

  Object.defineProperty(globalThis, 'localStorage', {
    value: targetStorage,
    configurable: true,
    writable: true,
  });
}

ensureTestLocalStorage();
