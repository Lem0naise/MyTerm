import { DEFAULT_SETTINGS, normalizeSettings, type PomoSettings } from "./pomo";

export const DEFAULT_CATCHUP_LOOKBACK_DAYS = 14;

export interface Preferences {
  pomo: PomoSettings;
  splashSound: boolean;
  autoCatchup: boolean;
  catchupLookbackDays: number;
}

export const DEFAULT_PREFERENCES: Preferences = {
  pomo: DEFAULT_SETTINGS,
  splashSound: true,
  autoCatchup: true,
  catchupLookbackDays: DEFAULT_CATCHUP_LOOKBACK_DAYS,
};

function clampLookback(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CATCHUP_LOOKBACK_DAYS;
  return Math.min(60, Math.max(1, Math.round(value)));
}

/**
 * Normalizes persisted preferences and folds in legacy per-key values
 * (`unitrack:pomo:settings`, `unitrack:pomo:splashSound`) on first load.
 */
export function normalizePreferences(
  value: unknown,
  legacy?: { pomoSettings?: unknown; splashSound?: unknown },
): Preferences {
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const pomoSource = raw.pomo ?? legacy?.pomoSettings;
  const splashSource =
    typeof raw.splashSound === "boolean"
      ? raw.splashSound
      : typeof legacy?.splashSound === "boolean"
        ? legacy.splashSound
        : DEFAULT_PREFERENCES.splashSound;

  return {
    pomo: normalizeSettings(pomoSource),
    splashSound: splashSource,
    autoCatchup:
      typeof raw.autoCatchup === "boolean"
        ? raw.autoCatchup
        : DEFAULT_PREFERENCES.autoCatchup,
    catchupLookbackDays: clampLookback(
      typeof raw.catchupLookbackDays === "number"
        ? raw.catchupLookbackDays
        : DEFAULT_PREFERENCES.catchupLookbackDays,
    ),
  };
}
