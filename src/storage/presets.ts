import {
  FILTER_OPTIONS,
  GAIN_OPTIONS,
  LED_OPTIONS,
  VOLUME_MAX,
  VOLUME_MIN,
  type DawnProState,
  type FilterMode,
  type GainMode,
  type LedMode,
} from '../protocol/constants';

export const STORAGE_KEY = 'dawnpro_web_presets_v1';

export interface Preset extends DawnProState {
  id: string;
  name: string;
  createdAt: string;
}

export interface PresetExportBundle {
  version: 1;
  exportedAt: string;
  presets: Preset[];
}

export type ImportResult =
  | { ok: true; presets: Preset[]; importedCount: number; message: string }
  | { ok: false; error: string };

interface ValidatedPresetInput extends DawnProState {
  id?: string;
  name: string;
  createdAt?: string;
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) {
    return storage;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionMember<T extends string>(options: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value);
}

function isValidVolume(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= VOLUME_MIN &&
    value <= VOLUME_MAX
  );
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function generateUniqueId(usedIds: Set<string>, preferred?: string): string {
  if (preferred && !usedIds.has(preferred)) {
    usedIds.add(preferred);
    return preferred;
  }
  let candidate = generateId();
  while (usedIds.has(candidate)) {
    candidate = generateId();
  }
  usedIds.add(candidate);
  return candidate;
}

function deduplicateName(baseName: string, usedNames: Set<string>): string {
  if (!usedNames.has(baseName)) {
    usedNames.add(baseName);
    return baseName;
  }
  const firstCandidate = `${baseName} (imported)`;
  if (!usedNames.has(firstCandidate)) {
    usedNames.add(firstCandidate);
    return firstCandidate;
  }
  let suffix = 2;
  while (usedNames.has(`${baseName} (imported ${suffix})`)) {
    suffix += 1;
  }
  const uniqueName = `${baseName} (imported ${suffix})`;
  usedNames.add(uniqueName);
  return uniqueName;
}

function validatePresetCandidate(
  raw: unknown,
  index: number
): { ok: true; value: ValidatedPresetInput } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: `Preset #${index + 1} must be an object.` };
  }

  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) {
    return { ok: false, error: `Preset #${index + 1} must have a non-empty name.` };
  }

  if (!isOptionMember<FilterMode>(FILTER_OPTIONS, raw.filter)) {
    return { ok: false, error: `Preset "${raw.name.trim()}" has an invalid filter mode.` };
  }

  if (!isOptionMember<GainMode>(GAIN_OPTIONS, raw.gain)) {
    return { ok: false, error: `Preset "${raw.name.trim()}" has an invalid gain mode.` };
  }

  if (!isOptionMember<LedMode>(LED_OPTIONS, raw.led)) {
    return { ok: false, error: `Preset "${raw.name.trim()}" has an invalid LED mode.` };
  }

  if (!isValidVolume(raw.volume)) {
    return {
      ok: false,
      error: `Preset "${raw.name.trim()}" volume must be an integer between ${VOLUME_MIN} and ${VOLUME_MAX}.`,
    };
  }

  const id = typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id.trim() : undefined;
  const createdAt =
    typeof raw.createdAt === 'string' && raw.createdAt.trim().length > 0
      ? raw.createdAt.trim()
      : undefined;

  return {
    ok: true,
    value: {
      id,
      name: raw.name.trim(),
      createdAt,
      filter: raw.filter,
      gain: raw.gain,
      led: raw.led,
      volume: raw.volume,
    },
  };
}

/**
 * Loads and validates saved presets from `localStorage`, returning an empty array if missing or corrupt.
 */
export function loadPresets(storage?: Storage): Preset[] {
  const store = resolveStorage(storage);
  if (!store) {
    return [];
  }

  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return [];
  }

  if (!raw) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const loaded: Preset[] = [];
  for (let i = 0; i < parsed.length; i += 1) {
    const validated = validatePresetCandidate(parsed[i], i);
    if (validated.ok && validated.value.id && validated.value.createdAt) {
      loaded.push({
        id: validated.value.id,
        name: validated.value.name,
        createdAt: validated.value.createdAt,
        filter: validated.value.filter,
        gain: validated.value.gain,
        led: validated.value.led,
        volume: validated.value.volume,
      });
    }
  }
  return loaded;
}

/**
 * Persists the given preset list to `localStorage`, returning `false` if storage is unavailable or throws.
 */
export function savePresets(presets: Preset[], storage?: Storage): boolean {
  const store = resolveStorage(storage);
  if (!store) {
    return false;
  }
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a new named preset from a Dawn Pro hardware state snapshot.
 */
export function createPreset(name: string, settings: DawnProState): Preset {
  const trimmedName = name.trim() || 'Untitled Preset';
  const normalizedVolume = Number.isFinite(settings.volume)
    ? Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(settings.volume)))
    : VOLUME_MIN;

  return {
    id: generateId(),
    name: trimmedName,
    createdAt: new Date().toISOString(),
    filter: settings.filter,
    gain: settings.gain,
    led: settings.led,
    volume: normalizedVolume,
  };
}

/**
 * Renames a preset by ID when the new name is non-blank.
 */
export function renamePreset(presets: Preset[], id: string, newName: string): Preset[] {
  const trimmed = newName.trim();
  if (!trimmed) {
    return presets;
  }
  return presets.map((preset) => (preset.id === id ? { ...preset, name: trimmed } : preset));
}

/**
 * Deletes a preset by ID without mutating the input array.
 */
export function deletePreset(presets: Preset[], id: string): Preset[] {
  return presets.filter((preset) => preset.id !== id);
}

/**
 * Serializes presets into a versioned JSON export bundle.
 */
export function exportPresetsJson(presets: Preset[]): string {
  const bundle: PresetExportBundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    presets,
  };
  return JSON.stringify(bundle, null, 2);
}

/**
 * Validates a versioned preset JSON bundle and merges imported presets with deduplicated IDs and names.
 */
export function importPresetsJson(existing: Preset[], rawJson: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON file.' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Preset file must contain a JSON object.' };
  }

  if (parsed.version !== 1) {
    return {
      ok: false,
      error: 'Unsupported or missing preset bundle version (expected version 1).',
    };
  }

  if (!Array.isArray(parsed.presets)) {
    return { ok: false, error: 'Preset bundle must include a "presets" array.' };
  }

  const validatedInputs: ValidatedPresetInput[] = [];
  for (let i = 0; i < parsed.presets.length; i += 1) {
    const check = validatePresetCandidate(parsed.presets[i], i);
    if (!check.ok) {
      return check;
    }
    validatedInputs.push(check.value);
  }

  if (validatedInputs.length === 0) {
    return {
      ok: true,
      presets: [...existing],
      importedCount: 0,
      message: 'No presets found in file; existing presets unchanged.',
    };
  }

  const usedIds = new Set(existing.map((preset) => preset.id));
  const usedNames = new Set(existing.map((preset) => preset.name));
  const nowIso = new Date().toISOString();

  const imported: Preset[] = validatedInputs.map((item) => ({
    id: generateUniqueId(usedIds, item.id),
    name: deduplicateName(item.name, usedNames),
    createdAt: item.createdAt ?? nowIso,
    filter: item.filter,
    gain: item.gain,
    led: item.led,
    volume: item.volume,
  }));

  const count = imported.length;
  return {
    ok: true,
    presets: [...existing, ...imported],
    importedCount: count,
    message: `Imported ${count} preset${count === 1 ? '' : 's'}.`,
  };
}
