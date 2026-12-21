import { isYmdLocal } from "./date";
import { DEFAULT_SETTINGS, normalizeSettings, type PomoSettings } from "./pomo";
import type { BlockedRange } from "./types";

export const DEFAULT_CATCHUP_LOOKBACK_DAYS = 14;
export const MAX_DAILY_GOALS = 400;
export const MAX_DAILY_GOAL_MINUTES = 1440;

export interface Preferences {
  pomo: PomoSettings;
  splashSound: boolean;
  autoCatchup: boolean;
  catchupLookbackDays: number;
  /** Focus goal in minutes, keyed by local calendar date (YYYY-MM-DD). */
  dailyGoals: Record<string, number>;
  defaultDailyBudgetMinutes?: number;
  blockedRanges: BlockedRange[];
  autoFillPlannedToMyDay: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  pomo: DEFAULT_SETTINGS,
  splashSound: true,
  autoCatchup: true,
  catchupLookbackDays: DEFAULT_CATCHUP_LOOKBACK_DAYS,
  dailyGoals: {},
  defaultDailyBudgetMinutes: undefined,
  blockedRanges: [],
  autoFillPlannedToMyDay: true,
};

export function clampLookback(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CATCHUP_LOOKBACK_DAYS;
  return Math.min(60, Math.max(1, Math.round(value)));
}

function pruneGoals(entries: [string, number][]): Record<string, number> {
  entries.sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries.slice(-MAX_DAILY_GOALS));
}

/** Validates a persisted goal map and drops zero/invalid entries. */
export function normalizeDailyGoals(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries: [string, number][] = [];
  for (const [date, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!isYmdLocal(date)) continue;
    const minutes = Number(raw);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    entries.push([
      date,
      Math.min(MAX_DAILY_GOAL_MINUTES, Math.max(1, Math.round(minutes))),
    ]);
  }
  return pruneGoals(entries);
}

export function getDailyGoal(preferences: Preferences, date: string): number {
  return preferences.dailyGoals[date] ?? 0;
}

/** Set (or clear with 0) a single date's goal without touching other dates. */
export function withDailyGoal(
  preferences: Preferences,
  date: string,
  minutes: number,
): Preferences {
  if (!isYmdLocal(date)) return preferences;
  const dailyGoals = { ...preferences.dailyGoals };
  if (!Number.isFinite(minutes) || minutes <= 0) {
    delete dailyGoals[date];
  } else {
    dailyGoals[date] = Math.min(
      MAX_DAILY_GOAL_MINUTES,
      Math.max(1, Math.round(minutes)),
    );
  }
  return {
    ...preferences,
    dailyGoals: pruneGoals(Object.entries(dailyGoals)),
  };
}

export function normalizeBlockedRanges(value: unknown): BlockedRange[] {
  if (!Array.isArray(value)) return [];
  const out: BlockedRange[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (
      typeof raw.id !== "string" ||
      !raw.id.trim() ||
      typeof raw.startDate !== "string" ||
      typeof raw.endDate !== "string" ||
      !isYmdLocal(raw.startDate) ||
      !isYmdLocal(raw.endDate) ||
      raw.startDate > raw.endDate
    ) {
      continue;
    }
    const label = typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : "Blocked";
    out.push({
      id: raw.id.trim(),
      startDate: raw.startDate,
      endDate: raw.endDate,
      label,
    });
  }
  return out.sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate),
  );
}

/**
 * Normalizes persisted preferences and folds in legacy per-key values
 * (`unitrack:pomo:settings`, `unitrack:pomo:splashSound`) on first load.
 * The old global `dailyGoal` is intentionally ignored.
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

  const rawDefaultBudget = raw.defaultDailyBudgetMinutes;
  const defaultDailyBudgetMinutes =
    typeof rawDefaultBudget === "number" &&
    Number.isFinite(rawDefaultBudget) &&
    rawDefaultBudget >= 0
      ? Math.min(MAX_DAILY_GOAL_MINUTES, Math.round(rawDefaultBudget))
      : undefined;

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
    dailyGoals: normalizeDailyGoals(raw.dailyGoals),
    defaultDailyBudgetMinutes,
    blockedRanges: normalizeBlockedRanges(raw.blockedRanges),
    autoFillPlannedToMyDay:
      typeof raw.autoFillPlannedToMyDay === "boolean"
        ? raw.autoFillPlannedToMyDay
        : DEFAULT_PREFERENCES.autoFillPlannedToMyDay,
  };
}
