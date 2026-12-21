import { formatClock } from "../../lib/duration";
import type { PomoTimer } from "./PomoTimer";
import { useTimerTick } from "./timerState";

export function FloatingPomo({
  timer,
  onNavigate,
}: {
  timer: PomoTimer;
  tick?: number;
  onNavigate: () => void;
}) {
  useTimerTick();
  const isStopwatch = timer.mode === "stopwatch";
  const seconds = isStopwatch ? timer.getElapsedSeconds() : timer.getTimeLeft();
  const bg = isStopwatch ? "bg-amber-400" : timer.phase?.type === "break" ? "bg-mint-500" : "bg-rose-400";
  const pulse = timer.isPaused ? "" : "motion-safe:animate-pulse";

  return (
    <button
      type="button"
      onClick={onNavigate}
      aria-label="Open active focus timer"
      className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-3 py-2 rounded-xl shadow-lg text-white text-sm font-bold transition-all hover:scale-105 ${bg} ${pulse}`}
    >
      <div className={`w-2.5 h-2.5 rounded-full ${timer.isPaused ? "bg-white/80" : "bg-white"}`} />
      <span className="font-pomo">
        {timer.isPaused ? "paused" : formatClock(seconds)}
      </span>
      <span className="text-xs opacity-80">
        {isStopwatch
          ? (timer.subTaskName || timer.taskName || timer.topic || "work").slice(0, 14)
          : timer.phase?.type === "break"
            ? "break"
            : (timer.subTaskName || timer.taskName || timer.topic || "work").slice(0, 14)}
      </span>
    </button>
  );
}
