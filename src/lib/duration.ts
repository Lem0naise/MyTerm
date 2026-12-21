export function formatDuration(mins: number): string {
  const rounded = Math.round(mins);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h > 0) {
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  return `${m} min`;
}

/** Compact duration label (e.g. `50m`, `1h 30m`, `2h`) for tight badges and chips. */
export function formatCompactDuration(mins: number): string {
  const rounded = Math.round(mins);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h > 0) {
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  return `${m}m`;
}

/** Formats seconds as MM:SS, or H:MM:SS once elapsed/remaining reaches 1 hour. */
export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
