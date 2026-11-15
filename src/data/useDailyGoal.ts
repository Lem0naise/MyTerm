import { useCallback } from "react";
import { getDailyGoal } from "../lib/preferences";
import { setDailyGoal, usePreferences } from "./preferencesStore";

/**
 * Today's focus goal (0 means no goal). Goals are device-local and keyed by
 * date, so tomorrow starts at 0 independently.
 */
export function useDailyGoal(date: string) {
  const preferences = usePreferences();
  const goal = getDailyGoal(preferences, date);
  const setGoal = useCallback(
    (minutes: number) => setDailyGoal(date, minutes),
    [date],
  );
  return { goal, setGoal };
}
