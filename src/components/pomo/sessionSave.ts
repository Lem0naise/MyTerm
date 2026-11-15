import { getTodayLocal } from "../../lib/date";
import type { AddSessionFn } from "../../lib/pomo";
import type { PomoTimer } from "./PomoTimer";

/** Persist worked minutes for the current timer, with a sane minimum. */
export function saveWorkMinutes(
  timer: PomoTimer,
  minutes: number,
  addSession: AddSessionFn,
): void {
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  const now = new Date();
  const topic = timer.topic || timer.taskName || "Work";
  const isStopwatch = timer.mode === "stopwatch";
  const taskId = isStopwatch ? timer.taskId : timer.phase?.taskId;
  const taskName = isStopwatch ? timer.taskName : timer.phase?.taskName;
  void addSession(
    getTodayLocal(),
    now.toTimeString().split(" ")[0],
    Math.max(1, Math.round(minutes)),
    topic,
    { taskId, taskName },
  );
}
