import { getTodayLocal } from "../../lib/date";
import type { AddSessionFn } from "../../lib/pomo";
import type { PomoTimer } from "./PomoTimer";
import {
  attachLastSavedSessionId,
  setLastSavedSession,
  type LastSavedSession,
} from "./timerState";

/** Persist worked minutes for the current timer, with a sane minimum. */
export function saveWorkMinutes(
  timer: PomoTimer,
  minutes: number,
  addSession: AddSessionFn,
): void {
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  const now = new Date();
  const rounded = Math.max(1, Math.round(minutes));
  const topic = timer.topic || timer.taskName || "Work";
  const isStopwatch = timer.mode === "stopwatch";
  const taskId = isStopwatch ? timer.taskId : timer.phase?.taskId;
  const taskName = isStopwatch ? timer.taskName : timer.phase?.taskName;
  const subTaskId = isStopwatch ? timer.subTaskId : timer.phase?.subTaskId;
  const subTaskName = isStopwatch ? timer.subTaskName : timer.phase?.subTaskName;

  const entry: LastSavedSession = {
    sessionId: undefined,
    taskId,
    subTaskId,
    taskName,
    subTaskName,
    topic,
    minutes: rounded,
    completedAt: now.getTime(),
  };
  setLastSavedSession(entry);

  void addSession(
    getTodayLocal(),
    now.toTimeString().split(" ")[0],
    rounded,
    topic,
    { taskId, taskName, subTaskId, subTaskName },
  ).then((sessionId) => {
    if (sessionId) attachLastSavedSessionId(entry, sessionId);
  });
}
