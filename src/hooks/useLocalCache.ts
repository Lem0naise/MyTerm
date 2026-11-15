import { useEffect, useMemo } from "react";

function readCache<T>(key: string): T | undefined {
  try {
    const item = localStorage.getItem(`unitrack:${key}`);
    return item ? (JSON.parse(item) as T) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Shows the last known value for `key` while the live query is unavailable
 * (loading or offline). The cache is read per key, so switching dates or filters
 * never briefly shows another key's cached data.
 */
export function useLocalCache<T>(
  key: string,
  liveData: T | null | undefined,
): T | null | undefined {
  const cached = useMemo(() => readCache<T>(key), [key]);

  useEffect(() => {
    if (liveData !== undefined && liveData !== null) {
      try {
        localStorage.setItem(`unitrack:${key}`, JSON.stringify(liveData));
      } catch {
        // localStorage might be full
      }
    }
  }, [key, liveData]);

  return liveData ?? cached;
}
