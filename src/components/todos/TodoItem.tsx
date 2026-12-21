import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import {
  computeProjectProgress,
  effectiveCategory,
  effectiveTodoEstimate,
  estimateTier,
  formatDue,
  formatShortDate,
  isSnoozed,
  SNOOZE_PRESETS,
  type AggregatedSpent,
} from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import { addDaysLocal } from "../../lib/date";
import { formatDuration } from "../../lib/duration";
import {
  CheckIcon,
  ClockIcon,
  EditIcon,
  GripIcon,
  MoreVerticalIcon,
  PlayIcon,
  SunIcon,
  TrashIcon,
} from "../icons";

export function TodoItem({
  todo,
  spent,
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
  spent?: AggregatedSpent;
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
  const [showMenu, setShowMenu] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const [completing, setCompleting] = useState(false);
  const completeTimer = useRef<number | null>(null);
  const today = useTodayLocal();

  useEffect(() => {
    if (!showMenu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setShowMenu(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showMenu]);
  const due = todo.dueDate ? formatDue(todo.dueDate) : null;
  const progress = computeProjectProgress(todo, spent);
  const effectiveEst = effectiveTodoEstimate(todo);
  const cat = effectiveCategory(todo);
  const isProject = cat === "project";
  const snoozed = !todo.completed && isSnoozed(todo, today);

  // Bigger estimates get more visual weight so effort is scannable at a glance.
  const tier = todo.completed ? "none" : estimateTier(effectiveEst ?? undefined);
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
            {effectiveEst ? (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${estimateChip}`}
                title="Estimated effort"
              >
                {progress.spentMinutes > 0
                  ? `${formatDuration(progress.spentMinutes)} / ${formatDuration(effectiveEst)}`
                  : formatDuration(effectiveEst)}
              </span>
            ) : progress.spentMinutes > 0 ? (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-mint-50 text-mint-600"
                title="Time spent"
              >
                {formatDuration(progress.spentMinutes)}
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

          {(isProject || progress.totalSteps > 0) &&
            !todo.completed &&
            progress.progressPercent !== null && (
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-rose-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        progress.allStepsDone ? "bg-mint-500" : "bg-rose-400"
                      }`}
                      style={{ width: `${progress.progressPercent}%` }}
                    />
                  </div>
                  <span
                    className={`text-[10px] font-bold flex-shrink-0 ${
                      progress.allStepsDone ? "text-mint-600" : "text-rose-500"
                    }`}
                  >
                    {progress.totalSteps > 0
                      ? `${progress.completedSteps}/${progress.totalSteps} · `
                      : ""}
                    {progress.progressPercent}%
                  </span>
                </div>
                {progress.allStepsDone && (
                  <button
                    type="button"
                    onClick={handleDoneClick}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-mint-500 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm transition-colors hover:bg-mint-600"
                  >
                    <CheckIcon className="h-3 w-3" />
                    <span>All steps done · Complete project</span>
                  </button>
                )}
              </div>
            )}
        </div>

        {!todo.completed && !selectable && (
          <div className="flex items-center gap-1 flex-shrink-0">
            {onToggleFocus && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFocus();
                }}
                title={isFocus ? "Remove from My Day" : "Add to My Day"}
                aria-label={
                  isFocus
                    ? `Remove ${todo.title} from My Day`
                    : `Add ${todo.title} to My Day`
                }
                aria-pressed={isFocus}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                  isFocus
                    ? "border-amber-300 bg-amber-100 text-amber-700 hover:bg-amber-200/80"
                    : "border-amber-200/90 bg-amber-50/70 text-amber-700 hover:bg-amber-100 hover:border-amber-300"
                }`}
              >
                <SunIcon filled={isFocus} className="w-3.5 h-3.5 text-amber-500" />
                <span>My Day</span>
              </button>
            )}
            {(onStartPomo || onSnooze || onEdit || onDelete) && (
              <div className="relative" data-no-open>
                <button
                  ref={menuBtnRef}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowMenu((open) => {
                      if (!open && menuBtnRef.current) {
                        const rect = menuBtnRef.current.getBoundingClientRect();
                        const menuHeight =
                          (onStartPomo ? 36 : 0) +
                          (onEdit ? 36 : 0) +
                          (onSnooze ? (snoozed ? 168 : 136) : 0) +
                          (onDelete ? 44 : 0) +
                          16;
                        const fitsBelow = rect.bottom + 4 + menuHeight < window.innerHeight;
                        setMenuPos({
                          top: fitsBelow
                            ? rect.bottom + 4
                            : Math.max(8, rect.top - menuHeight - 4),
                          right: Math.max(8, window.innerWidth - rect.right),
                        });
                      }
                      return !open;
                    });
                  }}
                  title="Task actions"
                  aria-label={`More actions for ${todo.title}`}
                  aria-expanded={showMenu}
                  aria-haspopup="menu"
                  className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-cream-100 rounded-lg transition-colors"
                >
                  <MoreVerticalIcon className="w-4 h-4" />
                </button>
                {showMenu &&
                  menuPos &&
                  createPortal(
                    <>
                      <div
                        className="fixed inset-0 z-[70]"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowMenu(false);
                        }}
                      />
                      <div
                        role="menu"
                        aria-label={`Actions for ${todo.title}`}
                        style={{ top: menuPos.top, right: menuPos.right }}
                        className="fixed z-[80] w-44 bg-white border border-cream-200 rounded-xl shadow-lg p-1.5 space-y-0.5"
                      >
                        {onStartPomo && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowMenu(false);
                              onStartPomo();
                            }}
                            className="w-full flex items-center gap-2 text-left px-2 py-1.5 text-xs font-semibold text-stone-700 hover:bg-rose-50 hover:text-rose-600 rounded-lg transition-colors"
                          >
                            <PlayIcon className="w-3.5 h-3.5 text-rose-400" />
                            <span>Start focus</span>
                          </button>
                        )}
                        {onEdit && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowMenu(false);
                              onEdit();
                            }}
                            className="w-full flex items-center gap-2 text-left px-2 py-1.5 text-xs font-semibold text-stone-700 hover:bg-cream-100 rounded-lg transition-colors"
                          >
                            <EditIcon className="w-3.5 h-3.5 text-stone-400" />
                            <span>Edit task</span>
                          </button>
                        )}
                        {onSnooze && (
                          <div className={onStartPomo || onEdit ? "pt-1 mt-1 border-t border-cream-100" : ""}>
                            <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-stone-400 px-2 py-1">
                              <ClockIcon className="w-3 h-3 text-lavender-400" />
                              <span>Snooze until</span>
                            </p>
                            {SNOOZE_PRESETS.map((p) => (
                              <button
                                key={p.label}
                                type="button"
                                role="menuitem"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSnooze(addDaysLocal(today, p.days));
                                  setShowMenu(false);
                                }}
                                className="w-full text-left px-2 py-1.5 text-xs font-semibold text-stone-600 hover:bg-lavender-50 hover:text-lavender-600 rounded-lg transition-colors"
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
                                  setShowMenu(false);
                                }}
                                className="w-full text-left px-2 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                              >
                                Clear snooze
                              </button>
                            )}
                          </div>
                        )}
                        {onDelete && (
                          <div className={onStartPomo || onEdit || onSnooze ? "pt-1 mt-1 border-t border-cream-100" : ""}>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowMenu(false);
                                onDelete();
                              }}
                              className="w-full flex items-center gap-2 text-left px-2 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                            >
                              <TrashIcon className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </>,
                    document.body,
                  )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
