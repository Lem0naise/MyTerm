import type { PomoSettings } from "../lib/pomo";
import {
  normalizePreferences,
  withDailyGoal,
  type Preferences,
} from "../lib/preferences";
import { getLocalStorage, PersistentStore, useStoreValue } from "./guestStore";

const PREFS_KEY = "unitrack:prefs";
const LEGACY_SETTINGS_KEY = "unitrack:pomo:settings";
const LEGACY_SOUND_KEY = "unitrack:pomo:splashSound";

interface LegacyValues {
  pomoSettings?: unknown;
  splashSound?: unknown;
}

function readLegacy(): LegacyValues {
  const storage = getLocalStorage();
  if (!storage) return {};
  let pomoSettings: unknown;
  let splashSound: unknown;
  try {
    const raw = storage.getItem(LEGACY_SETTINGS_KEY);
    if (raw) pomoSettings = JSON.parse(raw);
  } catch {
    // Ignore malformed legacy settings
  }
  try {
    const raw = storage.getItem(LEGACY_SOUND_KEY);
    if (raw !== null) splashSound = raw !== "false";
  } catch {
    // Ignore unavailable storage
  }
  return { pomoSettings, splashSound };
}

function writeLegacy(preferences: Preferences): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(LEGACY_SETTINGS_KEY, JSON.stringify(preferences.pomo));
    storage.setItem(LEGACY_SOUND_KEY, String(preferences.splashSound));
  } catch {
    // Best-effort mirror for older readers.
  }
}

// Merge legacy per-key settings when no unified preferences exist yet.
const initialPreferences = normalizePreferences(undefined, readLegacy());

export const preferencesStore = new PersistentStore<Preferences>(
  PREFS_KEY,
  getLocalStorage(),
  initialPreferences,
  (value) => normalizePreferences(value, readLegacy()),
);

export function getPreferences(): Preferences {
  return preferencesStore.getSnapshot();
}

export function updatePreferences(patch: Partial<Preferences>): Preferences {
  const next: Preferences = {
    ...preferencesStore.getSnapshot(),
    ...patch,
    pomo: { ...preferencesStore.getSnapshot().pomo, ...(patch.pomo ?? {}) },
  };
  preferencesStore.set(next);
  writeLegacy(next);
  return next;
}

export function updatePomoSettings(patch: Partial<PomoSettings>): Preferences {
  return updatePreferences({ pomo: { ...getPreferences().pomo, ...patch } });
}

/** Set (or clear with 0) the focus goal for one local date. */
export function setDailyGoal(date: string, minutes: number): Preferences {
  const next = withDailyGoal(getPreferences(), date, minutes);
  preferencesStore.set(next);
  writeLegacy(next);
  return next;
}

export function isSplashSoundEnabled(): boolean {
  return getPreferences().splashSound;
}

export function toggleSplashSound(): boolean {
  const next = !getPreferences().splashSound;
  updatePreferences({ splashSound: next });
  return next;
}

export function usePreferences(): Preferences {
  return useStoreValue(preferencesStore);
}
