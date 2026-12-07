// Dedicated Web Worker heartbeat for the Pomodoro timer.
// Main-thread setInterval is heavily throttled in background tabs; a worker
// thread keeps completion detection responsive when the user switches tabs.

let intervalId: ReturnType<typeof setInterval> | null = null;

self.onmessage = (event: MessageEvent<{ command: "start" | "stop"; intervalMs?: number }>) => {
  if (event.data.command === "start") {
    if (intervalId !== null) clearInterval(intervalId);
    const ms = event.data.intervalMs ?? 250;
    intervalId = setInterval(() => {
      self.postMessage("tick");
    }, ms);
  } else if (event.data.command === "stop") {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }
};
