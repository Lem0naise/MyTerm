import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import {
  formatDue,
  formatShortDate,
  computeProgress,
  effectiveCategory,
  estimateTier,
  isSnoozed,
  SNOOZE_PRESETS,
} from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import { addDaysLocal } from "../../lib/date";
import { formatDuration } from "../../lib/duration";
import {
  CheckIcon,
  ClockIcon,
  EditIcon,
  GripIcon,
  PlayIcon,
  SunIcon,
  TrashIcon,
} from "../icons";

export function TodoItem({
  todo,
  onOpen,
  onToggleDone,
  onEdit,
  onDelete,
  dragHandleProps,
  isCatchup,
  isFocus,
  onToggleFocus,
  onSnooze,
  onStartPomo,
  selectable,
  selected,
  onSelect,
}: {
  todo: Todo;
  onOpen: () => void;
  onToggleDone: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  dragHandleProps?: Record<string, unknown>;
  isCatchup?: boolean;
  isFocus?: boolean;
  onToggleFocus?: () => void;
  onSnooze?: (until?: string) => void;
  onStartPomo?: () => void;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const [showSnooze, setShowSnooze] = useState(false);
  const [snoozePos, setSnoozePos] = useState<{ top: number; right: number } | null>(null);
  const snoozeBtnRef = useRef<HTMLButtonElement>(null);
  const [completing, setCompleting] = useState(false);
  const completeTimer = useRef<number | null>(null);
  const today = useTodayLocal();

  useEffect(() => {
    if (!showSnooze) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setShowSnooze(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showSnooze]);
  const due = todo.dueDate ? formatDue(todo.dueDate) : null;
  const progress = computeProgress(todo);
  const cat = effectiveCategory(todo);
  const isProject = cat === "project";
  const snoozed = !todo.completed && isSnoozed(todo, today);

  // Bigger estimates get more visual weight so effort is scannable at a glance.
  const tier = todo.completed ? "none" : estimateTier(todo.estimateMinutes);
  const rowSize =
    tier === "small"
      ? "px-3 py-1.5"
      : tier === "large"
        ? "px-3.5 py-2.5"
        : tier === "xl"
          ? "px-4 py-3"
          : "px-3 py-2";
  const titleSize =
    tier === "small"
      ? "text-[13px]"
      : tier === "large"
        ? "text-[15px]"
        : tier === "xl"
          ? "text-base"
          : "text-sm";
  const accent =
    tier === "large"
      ? "border-l-2 border-l-amber-200"
      : tier === "xl"
        ? "border-l-2 border-l-rose-300"
        : "";
  const estimateChip = todo.completed
    ? "bg-stone-100 text-stone-400"
    : tier === "small"
      ? "bg-mint-100 text-mint-600"
      : tier === "large"
        ? "bg-amber-100 text-amber-700"
        : tier === "xl"
          ? "bg-rose-100 text-rose-600"
          : "bg-stone-100 text-stone-500";

  const rowBg = todo.completed
    ? "bg-stone-50/60 border-stone-200/40"
    : todo.highPriority
      ? "bg-rose-50/40 border-rose-100"
      : isProject
        ? "bg-rose-50/20 border-rose-100/60"
        : cat === "lecture_catchup"
          ? "bg-lavender-50/30 border-lavender-100/60"
          : "bg-white border-stone-200/60 hover:border-stone-300/80";

  // Drop the pending completion if the row unmounts mid-animation
  useEffect(
    () => () => {
      if (completeTimer.current !== null) window.clearTimeout(completeTimer.current);
    },
    [],
  );

  // Safety net: never leave the box stuck "completing" if a mutation fails
  useEffect(() => {
    if (!completing) return;
    const t = window.setTimeout(() => setCompleting(false), 2500);
    return () => window.clearTimeout(t);
  }, [completing]);

  const handleDoneClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (todo.completed || completing) {
      if (todo.completed) onToggleDone();
      return;
    }
    // Let the tick animation play before the row leaves the list.
    setCompleting(true);
    completeTimer.current = window.setTimeout(() => {
      completeTimer.current = null;
      onToggleDone();
    }, 380);
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, textarea, select, [data-no-open]")) return;
    if (selectable) {
      onSelect?.();
      return;
    }
    onOpen();
  };

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (selectable) {
      onSelect?.();
      return;
    }
    onOpen();
  };

  return (
    <div
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
      tabIndex={0}
      className={`rounded-lg border transition-all text-sm cursor-pointer ${rowSize} ${accent} ${rowBg} ${
        snoozed ? "opacity-60" : ""
      } ${selected ? "ring-2 ring-lavender-300" : ""} ${
        completing ? "task-complete-flash" : ""
      }`}
    >
      <div className="flex items-start gap-2">
        {selectable ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.();
            }}
            aria-label={selected ? `Deselect ${todo.title}` : `Select ${todo.title}`}
            className={`mt-0.5 w-4 h-4 rounded flex-shrink-0 flex items-center justify-center border transition-colors ${
              selected
                ? "bg-lavender-400 border-lavender-400"
                : "border-stone-300 bg-white hover:border-lavender-400"
            }`}
          >
            {selected && <CheckIcon className="h-3 w-3 text-white" />}
          </button>
        ) : (
          !todo.completed &&
          !isCatchup &&
          dragHandleProps && (
            <div
              {...dragHandleProps}
              data-no-open
              aria-label={`Reorder ${todo.title}`}
              className="mt-0.5 cursor-grab active:cursor-grabbing touch-none text-stone-300 hover:text-stone-500 p-0.5 -ml-1"
            >
              <GripIcon />
            </div>
          )
        )}

        {!selectable && (
          <button
            type="button"
            onClick={handleDoneClick}
            aria-label={
              todo.completed
                ? `Mark ${todo.title} incomplete`
                : `Mark ${todo.title} complete`
            }
            className={`mt-0.5 w-4 h-4 rounded flex-shrink-0 flex items-center justify-center border transition-colors ${
              todo.completed || completing
                ? "bg-mint-500 border-mint-500"
                : "border-stone-300 hover:border-mint-400 bg-white"
            } ${completing ? "task-pop" : ""}`}
          >
            {(todo.completed || completing) && (
              <CheckIcon className="h-3 w-3 text-white" />
            )}
          </button>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`font-semibold ${titleSize} ${
                todo.completed
                  ? "line-through text-stone-400"
                  : "text-stone-800"
              }`}
            >
              {todo.title}
            </span>
            {todo.highPriority && !todo.completed && (
              <span className="text-[10px] px-1.5 py-0.5 bg-rose-100 text-rose-600 rounded font-bold uppercase tracking-wider">
                !
              </span>
            )}
            {isFocus && !todo.completed && (
              <span className="text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider bg-amber-100 text-amber-700">
                today
              </span>
            )}
            {todo.moduleName && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider truncate max-w-[100px] bg-lavender-100 text-lavender-600"
                title={todo.moduleName}
              >
                {todo.moduleName}
              </span>
            )}
            {todo.linkedEventTitle && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider truncate max-w-[100px] bg-cream-200 text-stone-600"
                title={todo.linkedEventTitle}
              >
                {todo.linkedEventTitle}
              </span>
            )}
            {todo.estimateMinutes ? (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${estimateChip}`}
                title="Estimated effort"
              >
                {formatDuration(todo.estimateMinutes)}
              </span>
            ) : null}
            {snoozed && todo.snoozedUntil && (
              <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-stone-100 text-stone-500">
                until {formatShortDate(todo.snoozedUntil)}
              </span>
            )}
            {!todo.completed && due && !isProject && !snoozed && (
              <span
                className={`text-[10px] font-bold ${
                  due.overdue
                    ? "text-rose-500"
                    : due.today
                      ? "text-amber-600"
                      : "text-stone-400"
                }`}
              >
                {due.text}
              </span>
            )}
            {!todo.completed && due && isProject && !snoozed && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                  due.overdue
                    ? "bg-rose-100 text-rose-600"
                    : due.today
                      ? "bg-amber-100 text-amber-700"
                      : "bg-stone-100 text-stone-500"
                }`}
              >
                {due.text}
              </span>
            )}
          </div>

          {isProject && !todo.completed && progress !== null && (
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1 h-1.5 bg-rose-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-400 rounded-full transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="text-[10px] text-rose-500 font-bold w-7 text-right">
                {progress}%
              </span>
            </div>
          )}
        </div>

        {!todo.completed && !selectable && (
          <div className="flex items-center gap-0.5 flex-shrink-0">
            {onStartPomo && (
              <button
                type="button"
                onClick={onStartPomo}
                title="Start a pomo for this task"
                aria-label={`Start focus timer for ${todo.title}`}
                className="p-1 text-stone-300 hover:text-rose-500 hover:bg-rose-50 rounded transition-colors"
              >
                <PlayIcon />
              </button>
            )}
            {onToggleFocus && (
              <button
                type="button"
                onClick={onToggleFocus}
                title={isFocus ? "Remove from My Day" : "Add to My Day"}
                aria-label={
                  isFocus
                    ? `Remove ${todo.title} from My Day`
                    : `Add ${todo.title} to My Day`
                }
                aria-pressed={isFocus}
                className={`p-1 rounded transition-colors ${
                  isFocus
                    ? "text-amber-500 hover:bg-amber-50"
                    : "text-stone-300 hover:text-amber-500 hover:bg-amber-50"
                }`}
              >
                <SunIcon filled={isFocus} />
              </button>
            )}
            {onSnooze && (
              <div className="relative" data-no-open>
                <button
                  ref={snoozeBtnRef}
                  type="button"
                  onClick={() => {
                    setShowSnooze((open) => {
                      if (!open && snoozeBtnRef.current) {
                        const rect = snoozeBtnRef.current.getBoundingClientRect();
                        const menuHeight = snoozed ? 176 : 140;
                        const fitsBelow = rect.bottom + 4 + menuHeight < window.innerHeight;
                        setSnoozePos({
                          top: fitsBelow ? rect.bottom + 4 : Math.max(8, rect.top - menuHeight - 4),
                          right: Math.max(8, window.innerWidth - rect.right),
                        });
                      }
                      return !open;
                    });
                  }}
                  title="Snooze"
                  aria-label={`Snooze ${todo.title}`}
                  aria-expanded={showSnooze}
                  aria-haspopup="menu"
                  className={`p-1 rounded transition-colors ${
                    snoozed
                      ? "text-lavender-500 hover:bg-lavender-50"
                      : "text-stone-300 hover:text-lavender-500 hover:bg-lavender-50"
                  }`}
                >
                  <ClockIcon />
                </button>
                {showSnooze &&
                  snoozePos &&
                  createPortal(
                    <>
                      <div
                        className="fixed inset-0 z-[70]"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowSnooze(false);
                        }}
                      />
                      <div
                        role="menu"
                        aria-label="Snooze options"
                        style={{ top: snoozePos.top, right: snoozePos.right }}
                        className="fixed z-[80] w-36 bg-white border border-cream-200 rounded-xl shadow-lg p-1"
                      >
                        <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400 px-2 py-1">
                          Snooze until
                        </p>
                        {SNOOZE_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSnooze(addDaysLocal(today, p.days));
                              setShowSnooze(false);
                            }}
                            className="w-full text-left px-2 py-1.5 text-xs font-semibold text-stone-600 hover:bg-cream-100 rounded-lg"
                          >
                            {p.label}
                          </button>
                        ))}
                        {snoozed && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSnooze(undefined);
                              setShowSnooze(false);
                            }}
                            className="w-full text-left px-2 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-50 rounded-lg"
                          >
                            Clear snooze
                          </button>
                        )}
                      </div>
                    </>,
                    document.body,
                  )}
              </div>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                title="Edit task"
                aria-label={`Edit ${todo.title}`}
                className="p-1 text-stone-300 hover:text-rose-500 rounded hover:bg-rose-50 transition-colors"
              >
                <EditIcon />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                title="Delete task"
                aria-label={`Delete ${todo.title}`}
                className="p-1 text-stone-300 hover:text-rose-500 rounded hover:bg-rose-50 transition-colors"
              >
                <TrashIcon />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
