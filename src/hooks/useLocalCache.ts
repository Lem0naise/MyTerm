import { useEffect, useState } from "react";

const MAX_TIMETABLE_CACHE_ENTRIES = 21;

function readCache<T>(key: string): T | undefined {
  try {
    const item = localStorage.getItem(`unitrack:${key}`);
    return item ? (JSON.parse(item) as T) : undefined;
  } catch {
    return undefined;
  }
}

function pruneTimetableCache(): void {
  try {
    const keys = Object.keys(localStorage)
      .filter((k) => k.startsWith("unitrack:timetable:"))
      .sort();
    if (keys.length <= MAX_TIMETABLE_CACHE_ENTRIES) return;
    const toRemove = keys.length - MAX_TIMETABLE_CACHE_ENTRIES;
    for (let i = 0; i < toRemove; i++) {
      localStorage.removeItem(keys[i]);
    }
  } catch {
    // Ignore storage failures.
  }
}

/**
 * Shows the last known value for `key` while the live query is loading or
 * offline. Explicitly unauthenticated (`liveData === null`) never falls back to
 * stale cached account data, and timetable cache keys are bounded to avoid
 * exhausting localStorage quota.
 */
export function useLocalCache<T>(
  key: string,
  liveData: T | null | undefined,
): T | null | undefined {
  const [cached, setCached] = useState<{ key: string; value: T | undefined }>(() => ({
    key,
    value: readCache<T>(key),
  }));

  // Refresh cached snapshot synchronously when `key` changes or live data arrives.
  if (cached.key !== key) {
    setCached({ key, value: liveData !== undefined && liveData !== null ? liveData : readCache<T>(key) });
  } else if (liveData !== undefined && liveData !== null && liveData !== cached.value) {
    setCached({ key, value: liveData });
  }

  useEffect(() => {
    if (liveData !== undefined && liveData !== null) {
      try {
        localStorage.setItem(`unitrack:${key}`, JSON.stringify(liveData));
        if (key.startsWith("timetable:")) {
          pruneTimetableCache();
        }
      } catch {
        // localStorage might be full
      }
    }
  }, [key, liveData]);

  if (liveData === null) return null;
  if (liveData !== undefined) return liveData;
  return cached.key === key ? cached.value : readCache<T>(key);
}
