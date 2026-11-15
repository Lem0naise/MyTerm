import type { TimetableEvent } from "../../lib/types";
import { eventFlags } from "../../data/useEventActions";
import { STATUS_META } from "../../lib/timetableStatus";
import { moduleColor } from "../../lib/moduleColors";
import { BookmarkIcon, CheckIcon, EditIcon, RotateIcon, TrashIcon } from "../icons";

export interface EventCardProps {
  event: TimetableEvent;
  date: string;
  today: string;
  currentTime: string;
  variant?: "full" | "compact";
  onToggleDone: () => void;
  onAddTodo: () => void;
  onEditTodo: () => void;
  /** Unlinks (and deletes) the catch-up task; omitted where it is unavailable. */
  onRemoveTodo?: () => void;
  onSkip: () => void;
  onRestore: () => void;
}

export function EventCard({
  event,
  date,
  today,
  currentTime,
  variant = "full",
  onToggleDone,
  onAddTodo,
  onEditTodo,
  onRemoveTodo,
  onSkip,
  onRestore,
}: EventCardProps) {
  const flags = eventFlags(event, date, today, currentTime);
  const { isDone, isTodo, isSkipped, needsCatchup, timeState } = flags;
  const linked = event.occurrence?.linkedTodo;
  const status = STATUS_META[flags.status];
  const accent = event.moduleName
    ? moduleColor(event.moduleName, event.moduleColor)
    : undefined;

  const containerClass = isDone
    ? "border-stone-100 bg-stone-50 opacity-60"
    : isTodo
      ? "border-amber-200 bg-amber-50"
      : isSkipped
        ? "border-stone-200 bg-stone-50/60 opacity-70"
        : needsCatchup
          ? "border-rose-200 bg-rose-50 ring-1 ring-rose-100 shadow-sm"
          : timeState === "active"
            ? "border-lavender-200 bg-lavender-50 shadow-sm"
            : "border-cream-200 bg-white shadow-sm hover:border-cream-300";

  const timeLabel = `${event.startTime}${event.endTime ? `–${event.endTime}` : ""}`;

  return (
    <div
      className={`rounded-xl border p-3 text-sm transition-all ${
        variant === "compact" ? "px-2.5 py-2" : ""
      } ${containerClass}`}
      style={accent ? { borderLeft: `3px solid ${accent}` } : undefined}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={onToggleDone}
          aria-label={isDone ? "Mark as not done" : "Mark as done"}
          className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors ${
            isDone
              ? "border-mint-400 bg-mint-400"
              : "border-stone-300 bg-white hover:border-mint-400"
          }`}
        >
          {isDone && <CheckIcon className="h-2.5 w-2.5 text-white" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span
              className={`font-bold ${
                isDone ? "text-stone-400 line-through" : "text-stone-700"
              }`}
            >
              {event.title}
            </span>
            {event.moduleName && (
              <span className="max-w-[110px] truncate rounded bg-lavender-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lavender-600">
                {event.moduleName}
              </span>
            )}
            {needsCatchup && (
              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-500">
                Catch up?
              </span>
            )}
            {isSkipped && (
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${status.bg} ${status.color}`}>
                Skipped
              </span>
            )}
            {timeState === "active" && !isDone && (
              <span className="rounded bg-lavender-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lavender-600">
                Now
              </span>
            )}
            <span className="text-xs font-semibold text-stone-400">
              {timeLabel}
            </span>
          </div>
          {event.location && (
            <p className="text-xs font-medium text-stone-400">{event.location}</p>
          )}
          {variant === "full" && event.description && !isDone && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-snug text-stone-500">
              {event.description}
            </p>
          )}
        </div>

        {!isDone && (
          <div className="flex flex-shrink-0 flex-col items-end gap-1">
            {isTodo && linked ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onEditTodo}
                  title="Edit linked task"
                  className="flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-1.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200 transition-colors hover:bg-amber-200"
                >
                  <EditIcon className="h-3 w-3" />
                  Task
                </button>
                {onRemoveTodo && (
                  <button
                    type="button"
                    onClick={onRemoveTodo}
                    title="Remove the catch-up task"
                    aria-label="Remove the catch-up task"
                    className="rounded-lg bg-cream-100 px-1.5 py-1.5 text-stone-400 transition-colors hover:bg-rose-50 hover:text-rose-500"
                  >
                    <TrashIcon className="h-3 w-3" />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onAddTodo}
                title={isTodo ? "Open linked task" : "Add a catch-up task"}
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold transition-colors ${
                  isTodo
                    ? "bg-amber-100 text-amber-700 ring-1 ring-amber-200 hover:bg-amber-200"
                    : needsCatchup
                      ? "bg-rose-400 text-white shadow-sm hover:bg-rose-500"
                      : "bg-cream-100 text-stone-500 hover:bg-amber-50 hover:text-amber-700"
                }`}
              >
                <BookmarkIcon filled={isTodo} className="h-3 w-3" />
                {isTodo ? "Added" : "Task"}
              </button>
            )}
            {isSkipped ? (
              <button
                type="button"
                onClick={onRestore}
                title="Restore this lecture"
                className="flex items-center gap-1 rounded-lg bg-cream-100 px-2 py-1 text-[10px] font-bold text-stone-500 transition-colors hover:bg-cream-200"
              >
                <RotateIcon className="h-3 w-3" />
                Restore
              </button>
            ) : (
              needsCatchup && (
                <button
                  type="button"
                  onClick={onSkip}
                  className="rounded-lg px-2 py-1 text-[10px] font-bold text-stone-400 transition-colors hover:bg-cream-100 hover:text-stone-600"
                >
                  Skip
                </button>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
