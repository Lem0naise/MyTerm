// Cross-tab single-writer election for the pomo timer.
//
// All tabs render the shared timer, but only one tab (the lock holder) runs the
// automatic phase-completion side effects (saving sessions, starting splashes).
// The Web Locks API releases automatically when a tab closes, and the returned
// cleanup function releases it early on sign-out or unmount.

let isOwner = false;

export function isTimerOwner(): boolean {
  return isOwner;
}

/**
 * Request the exclusive pomo-owner lock while mounted. Returns a cleanup
 * callback that releases the lock (or aborts a pending request) on unmount,
 * so a signed-out tab never starves other tabs. Falls back to single-tab
 * ownership if `navigator.locks` is unavailable (e.g. non-secure contexts).
 */
export function initTimerLeadership(onChange: (owner: boolean) => void): () => void {
  if (typeof navigator === "undefined" || !navigator.locks?.request) {
    isOwner = true;
    onChange(true);
    return () => {
      isOwner = false;
    };
  }

  let released = false;
  let releaseLock: (() => void) | null = null;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;

  navigator.locks
    .request(
      "unitrack:pomo-owner",
      controller ? { mode: "exclusive", signal: controller.signal } : { mode: "exclusive" },
      () => {
        if (released) return Promise.resolve();
        isOwner = true;
        onChange(true);
        return new Promise<void>((resolve) => {
          releaseLock = resolve;
        });
      },
    )
    .catch(() => {
      /* lock request aborted (e.g. unmount or tab teardown) */
    });

  return () => {
    released = true;
    if (releaseLock) {
      isOwner = false;
      releaseLock();
      releaseLock = null;
      onChange(false);
    } else {
      controller?.abort();
    }
  };
}
