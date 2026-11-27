import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STORAGE_KEY,
  createPreset,
  deletePreset,
  exportPresetsJson,
  importPresetsJson,
  loadPresets,
  renamePreset,
  savePresets,
} from './presets';

const sampleState = {
  filter: 'Slow Roll-Off Phase Compensated' as const,
  gain: 'High' as const,
  led: 'Off' as const,
  volume: 24,
};

describe('presets storage and JSON import/export', () => {
  beforeAll(() => {
    // Node 26 defines globalThis.localStorage as an undefined getter when --localstorage-file is omitted,
    // causing Vitest 3's jsdom populateGlobal to skip copying jsdom's Storage onto globalThis.
    if (typeof localStorage === 'undefined') {
      const jsdomStorage = (
        globalThis as { jsdom?: { window?: { localStorage?: Storage } } }
      ).jsdom?.window?.localStorage;
      if (jsdomStorage) {
        vi.stubGlobal('localStorage', jsdomStorage);
      }
    }
  });

  beforeEach(() => {
    localStorage.clear();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('saves, loads, renames, and deletes presets cleanly', () => {
    const p1 = createPreset('IEM Night', sampleState);
    savePresets([p1]);
    expect(loadPresets()).toHaveLength(1);

    const renamed = renamePreset(loadPresets(), p1.id, 'IEM Quiet');
    expect(renamed[0].name).toBe('IEM Quiet');

    const afterDelete = deletePreset(renamed, p1.id);
    expect(afterDelete).toHaveLength(0);
  });

  it('ignores blank names when renaming a preset', () => {
    const p1 = createPreset('IEM Night', sampleState);
    const result = renamePreset([p1], p1.id, '   ');
    expect(result[0].name).toBe('IEM Night');
  });

  it('recovers gracefully from corrupt localStorage JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json');
    expect(loadPresets()).toEqual([]);
  });

  it('ignores non-array or invalid entries in localStorage', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ not: 'an array' }));
    expect(loadPresets()).toEqual([]);

    const valid = createPreset('Valid', sampleState);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([valid, { id: 'bad', name: '', ...sampleState }, { id: 'bad2', name: 'BadVol', ...sampleState, volume: 99 }])
    );
    expect(loadPresets()).toEqual([valid]);
  });

  it('exports versioned JSON and merges imports without wiping existing presets', () => {
    const existing = [createPreset('Desk', sampleState)];
    const exported = exportPresetsJson(existing);
    const parsed = JSON.parse(exported);
    expect(parsed.version).toBe(1);
    expect(parsed.presets).toHaveLength(1);

    const result = importPresetsJson(existing, exported);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.importedCount).toBe(1);
      expect(result.presets).toHaveLength(2);
      expect(result.presets[0].id).toBe(existing[0].id);
      expect(result.presets[1].id).not.toBe(existing[0].id);
      expect(result.presets[1].name).toBe('Desk (imported)');
    }
  });

  it('deduplicates repeated imported preset names sequentially', () => {
    const existing = [
      createPreset('Desk', sampleState),
      createPreset('Desk (imported)', sampleState),
    ];
    const incoming = JSON.stringify({
      version: 1,
      exportedAt: '2026-11-27T00:00:00Z',
      presets: [
        { name: 'Desk', ...sampleState },
        { name: 'Desk', ...sampleState },
      ],
    });
    const result = importPresetsJson(existing, incoming);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.importedCount).toBe(2);
      expect(result.presets.map((p) => p.name)).toEqual([
        'Desk',
        'Desk (imported)',
        'Desk (imported 2)',
        'Desk (imported 3)',
      ]);
      expect(new Set(result.presets.map((p) => p.id)).size).toBe(4);
    }
  });

  it('treats valid empty presets array as a harmless no-op', () => {
    const existing = [createPreset('Desk', sampleState)];
    const result = importPresetsJson(
      existing,
      JSON.stringify({ version: 1, exportedAt: '2026-11-27T00:00:00Z', presets: [] })
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.importedCount).toBe(0);
      expect(result.presets).toEqual(existing);
    }
  });

  it.each([
    ['invalid JSON', '{bad'],
    ['non-object root', '[]'],
    ['missing version', JSON.stringify({ presets: [] })],
    ['wrong version', JSON.stringify({ version: 2, presets: [] })],
    ['missing presets array', JSON.stringify({ version: 1 })],
    ['non-object preset item', JSON.stringify({ version: 1, presets: ['bad'] })],
    ['non-integer volume', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, volume: 24.5 }] })],
    ['out-of-range volume', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, volume: 61 }] })],
    ['negative volume', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, volume: -1 }] })],
    ['invalid filter', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, filter: 'Fake' }] })],
    ['invalid gain', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, gain: 'Turbo' }] })],
    ['invalid led', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, led: 'Blink' }] })],
    ['blank name', JSON.stringify({ version: 1, presets: [{ name: '   ', ...sampleState }] })],
  ])('rejects invalid import payload (%s) without corrupting existing presets', (_label, raw) => {
    const existing = [createPreset('Keep Me', sampleState)];
    const result = importPresetsJson(existing, raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it('accepts boundary volumes 0 and 60 and rejects mixed valid/invalid arrays atomically', () => {
    const existing = [createPreset('Keep Me', sampleState)];
    const validBoundary = importPresetsJson(
      existing,
      JSON.stringify({
        version: 1,
        presets: [
          { name: 'MinVol', ...sampleState, volume: 0 },
          { name: 'MaxVol', ...sampleState, volume: 60 },
        ],
      })
    );
    expect(validBoundary.ok).toBe(true);
    if (validBoundary.ok) {
      expect(validBoundary.importedCount).toBe(2);
      expect(validBoundary.presets.slice(1).map((p) => p.volume)).toEqual([0, 60]);
    }

    const mixedInvalid = importPresetsJson(
      existing,
      JSON.stringify({
        version: 1,
        presets: [
          { name: 'Good', ...sampleState, volume: 30 },
          { name: 'Bad', ...sampleState, volume: 61 },
        ],
      })
    );
    expect(mixedInvalid.ok).toBe(false);
  });

  it('supports explicit Storage injection for savePresets and loadPresets', () => {
    const map = new Map<string, string>();
    const customStorage: Storage = {
      get length() {
        return map.size;
      },
      clear: () => map.clear(),
      getItem: (key) => map.get(key) ?? null,
      key: (index) => Array.from(map.keys())[index] ?? null,
      removeItem: (key) => {
        map.delete(key);
      },
      setItem: (key, value) => {
        map.set(key, value);
      },
    };
    const preset = createPreset('Injected', sampleState);
    expect(savePresets([preset], customStorage)).toBe(true);
    expect(loadPresets(customStorage)).toEqual([preset]);
    expect(loadPresets()).toEqual([]);
  });

  it('returns false without throwing when storage throws QuotaExceededError or is unavailable', () => {
    const quotaStorage: Storage = {
      length: 0,
      clear: () => {},
      getItem: () => null,
      key: () => null,
      removeItem: () => {},
      setItem: () => {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      },
    };
    const preset = createPreset('Too Big', sampleState);
    expect(savePresets([preset], quotaStorage)).toBe(false);

    const setItemSpy = vi
      .spyOn(window.localStorage, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      });
    try {
      expect(savePresets([preset])).toBe(false);
    } finally {
      setItemSpy.mockRestore();
    }
  });
});
