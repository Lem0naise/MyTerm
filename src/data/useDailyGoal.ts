import { useCallback } from "react";
import { getEffectiveDailyBudget } from "../../convex/lib/planning";
import { useGuest } from "../hooks/useGuestMode";
import { getDailyGoal } from "../lib/preferences";
import {
  setDailyGoal as setLocalDailyGoal,
  usePreferences,
} from "./preferencesStore";
import { usePlanning } from "./usePlanning";

/**
 * Today's focus goal (0 means no goal). Backed by `usePlanning()` so signed-in
 * users sync daily budgets across devices while falling back to any legacy
 * device-local goal when no Convex override or default budget exists yet.
 */
export function useDailyGoal(date: string) {
  const { isGuest } = useGuest();
  const { planning, actions } = usePlanning();
  const preferences = usePreferences();

  const hasRemoteOverride = planning.dailyBudgets.some((b) => b.date === date);
  const effective = getEffectiveDailyBudget(planning, date);
  const goal =
    !isGuest && !hasRemoteOverride && effective === 0
      ? getDailyGoal(preferences, date)
      : effective;

  const setGoal = useCallback(
    (minutes: number) => {
      const normalized = Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null;
      void actions.setDailyBudget(date, normalized);
      if (!isGuest && normalized === null) {
        setLocalDailyGoal(date, 0);
      }
    },
    [actions, date, isGuest],
  );

  return { goal, setGoal };
}
