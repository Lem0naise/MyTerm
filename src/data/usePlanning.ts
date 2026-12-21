import { useCallback, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useGuest } from "../hooks/useGuestMode";
import { useLocalCache } from "../hooks/useLocalCache";
import { withDailyGoal, type Preferences } from "../lib/preferences";
import type {
  BlockedRange,
  DailyBudgetEntry,
  PlanningPatch,
  PlanningSettings,
} from "../lib/types";
import {
  getPreferences,
  preferencesStore,
  updatePreferences,
  usePreferences,
} from "./preferencesStore";
import { errorMessage, useToast } from "./toastContext";

const DEFAULT_PLANNING: PlanningSettings = {
  defaultDailyBudgetMinutes: null,
  dailyBudgets: [],
  blockedRanges: [],
  autoFillPlannedToMyDay: true,
};

function sanitizeGuestDailyBudgets(entries: DailyBudgetEntry[]): Record<string, number> {
  const next: Record<string, number> = {};
  for (const entry of entries) {
    if (entry.minutes > 0) next[entry.date] = Math.round(entry.minutes);
  }
  return next;
}

export interface PlanningActions {
  update: (patch: PlanningPatch) => Promise<boolean>;
  setDailyBudget: (date: string, minutes: number | null) => Promise<boolean>;
  upsertBlockedRange: (range: BlockedRange) => Promise<boolean>;
  removeBlockedRange: (id: string) => Promise<boolean>;
}

/**
 * Unified planning settings hook. Signed-in users persist to Convex
 * (`userPlanning`) with offline cache and optimistic updates; guests persist
 * inside `preferencesStore`.
 */
export function usePlanning() {
  const { isGuest } = useGuest();
  const prefs = usePreferences();
  const live = useQuery(api.planning.get, isGuest ? "skip" : {});
  const cached = useLocalCache<PlanningSettings>(
    "planning",
    live as PlanningSettings | null | undefined,
  );
  const { push } = useToast();

  const updateMutation = useMutation(api.planning.update).withOptimisticUpdate(
    (localStore, args) => {
      const current = localStore.getQuery(api.planning.get, {}) ?? DEFAULT_PLANNING;
      localStore.setQuery(api.planning.get, {}, {
        defaultDailyBudgetMinutes:
          args.defaultDailyBudgetMinutes !== undefined
            ? args.defaultDailyBudgetMinutes
            : current.defaultDailyBudgetMinutes,
        dailyBudgets: args.dailyBudgets ?? current.dailyBudgets,
        blockedRanges: args.blockedRanges ?? current.blockedRanges,
        autoFillPlannedToMyDay:
          args.autoFillPlannedToMyDay ?? current.autoFillPlannedToMyDay,
      });
    },
  );

  const setDailyBudgetMutation = useMutation(
    api.planning.setDailyBudget,
  ).withOptimisticUpdate((localStore, args) => {
    const current = localStore.getQuery(api.planning.get, {}) ?? DEFAULT_PLANNING;
    const next = current.dailyBudgets.filter((b) => b.date !== args.date);
    if (args.minutes !== null && Number.isFinite(args.minutes) && args.minutes >= 0) {
      next.push({ date: args.date, minutes: Math.round(args.minutes) });
      next.sort((a, b) => a.date.localeCompare(b.date));
    }
    localStore.setQuery(api.planning.get, {}, {
      ...current,
      dailyBudgets: next,
    });
  });

  const upsertBlockedRangeMutation = useMutation(
    api.planning.upsertBlockedRange,
  ).withOptimisticUpdate((localStore, range) => {
    const current = localStore.getQuery(api.planning.get, {}) ?? DEFAULT_PLANNING;
    const next = [...current.blockedRanges.filter((r) => r.id !== range.id), range].sort(
      (a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate),
    );
    localStore.setQuery(api.planning.get, {}, {
      ...current,
      blockedRanges: next,
    });
  });

  const removeBlockedRangeMutation = useMutation(
    api.planning.removeBlockedRange,
  ).withOptimisticUpdate((localStore, args) => {
    const current = localStore.getQuery(api.planning.get, {}) ?? DEFAULT_PLANNING;
    localStore.setQuery(api.planning.get, {}, {
      ...current,
      blockedRanges: current.blockedRanges.filter((r) => r.id !== args.id),
    });
  });

  const update = useCallback(
    async (patch: PlanningPatch): Promise<boolean> => {
      if (isGuest) {
        const nextPatch: Partial<Preferences> = {};
        if (patch.defaultDailyBudgetMinutes !== undefined) {
          nextPatch.defaultDailyBudgetMinutes =
            patch.defaultDailyBudgetMinutes === null
              ? undefined
              : Math.max(0, Math.round(patch.defaultDailyBudgetMinutes));
        }
        if (patch.dailyBudgets !== undefined) {
          nextPatch.dailyGoals = sanitizeGuestDailyBudgets(patch.dailyBudgets);
        }
        if (patch.blockedRanges !== undefined) {
          nextPatch.blockedRanges = [...patch.blockedRanges].sort(
            (a, b) =>
              a.startDate.localeCompare(b.startDate) ||
              a.endDate.localeCompare(b.endDate),
          );
        }
        if (patch.autoFillPlannedToMyDay !== undefined) {
          nextPatch.autoFillPlannedToMyDay = patch.autoFillPlannedToMyDay;
        }
        updatePreferences(nextPatch);
        return true;
      }
      try {
        await updateMutation(patch);
        return true;
      } catch (error) {
        push(errorMessage(error, "Couldn't save planning settings"), "error");
        return false;
      }
    },
    [isGuest, updateMutation, push],
  );

  const setDailyBudget = useCallback(
    async (date: string, minutes: number | null): Promise<boolean> => {
      if (isGuest) {
        const next = withDailyGoal(
          getPreferences(),
          date,
          minutes === null ? 0 : minutes,
        );
        preferencesStore.set(next);
        return true;
      }
      try {
        await setDailyBudgetMutation({ date, minutes });
        return true;
      } catch (error) {
        push(errorMessage(error, "Couldn't update the daily budget"), "error");
        return false;
      }
    },
    [isGuest, setDailyBudgetMutation, push],
  );

  const upsertBlockedRange = useCallback(
    async (range: BlockedRange): Promise<boolean> => {
      if (isGuest) {
        const current = getPreferences().blockedRanges;
        const next = [...current.filter((r) => r.id !== range.id), range].sort(
          (a, b) =>
            a.startDate.localeCompare(b.startDate) ||
            a.endDate.localeCompare(b.endDate),
        );
        updatePreferences({ blockedRanges: next });
        return true;
      }
      try {
        await upsertBlockedRangeMutation(range);
        return true;
      } catch (error) {
        push(errorMessage(error, "Couldn't save the blocked date range"), "error");
        return false;
      }
    },
    [isGuest, upsertBlockedRangeMutation, push],
  );

  const removeBlockedRange = useCallback(
    async (id: string): Promise<boolean> => {
      if (isGuest) {
        const current = getPreferences().blockedRanges;
        updatePreferences({
          blockedRanges: current.filter((r) => r.id !== id),
        });
        return true;
      }
      try {
        await removeBlockedRangeMutation({ id });
        return true;
      } catch (error) {
        push(errorMessage(error, "Couldn't remove the blocked date range"), "error");
        return false;
      }
    },
    [isGuest, removeBlockedRangeMutation, push],
  );

  const guestPlanning = useMemo<PlanningSettings>(
    () => ({
      defaultDailyBudgetMinutes: prefs.defaultDailyBudgetMinutes ?? null,
      dailyBudgets: Object.entries(prefs.dailyGoals)
        .map(([date, minutes]) => ({ date, minutes }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      blockedRanges: prefs.blockedRanges,
      autoFillPlannedToMyDay: prefs.autoFillPlannedToMyDay,
    }),
    [
      prefs.defaultDailyBudgetMinutes,
      prefs.dailyGoals,
      prefs.blockedRanges,
      prefs.autoFillPlannedToMyDay,
    ],
  );

  const planning = isGuest
    ? guestPlanning
    : (cached ?? DEFAULT_PLANNING);

  const actions = useMemo<PlanningActions>(
    () => ({
      update,
      setDailyBudget,
      upsertBlockedRange,
      removeBlockedRange,
    }),
    [update, setDailyBudget, upsertBlockedRange, removeBlockedRange],
  );

  return {
    planning,
    loading: !isGuest && cached === undefined,
    actions,
  };
}
