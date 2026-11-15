import { useEffect, useState } from "react";
import { getTodayLocal } from "../lib/date";

/**
 * The current local date, refreshed at most once a minute so an app left open
 * across midnight moves to the next day's goal and summary range.
 */
export function useTodayLocal(): string {
  const [today, setToday] = useState(getTodayLocal);

  useEffect(() => {
    const id = setInterval(() => {
      const next = getTodayLocal();
      setToday((previous) => (previous === next ? previous : next));
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  return today;
}
