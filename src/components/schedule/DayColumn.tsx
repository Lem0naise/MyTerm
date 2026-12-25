import { useMemo } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useGuest } from "../../hooks/useGuestMode";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { cx } from "../../lib/cx";
import { formatCompactDuration } from "../../lib/duration";
import { moduleColor } from "../../lib/moduleColors";
import type { PlannedWorkItem } from "../../lib/tasks";
import {
  eventTimeState,
  formatExamTimeRange,
} from "../../lib/timetableStatus";
import type { Exam, TimetableEvent } from "../../lib/types";
import { CheckIcon } from "../icons";

export const GRID_START_HOUR = 8;
export const GRID_HOURS = 15; // 08:00 – 23:00
export const PX_PER_HOUR = 56;
const GRID_HEIGHT = GRID_HOURS * PX_PER_HOUR;

export interface WeekDayInfo {
  date: string;
  dayOfWeek: number;
  label: string;
  dateNum: number;
}

export type ScheduleDragData = {
  type: "planned-item";
  item: PlannedWorkItem;
};

export type ScheduleDropData =
  | { type: "strip"; date: string }
  | { type: "slot"; date: string; startTime: string };

function timeToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

function getTimeOffset(timeStr: string): number {
  const offsetHours = (timeToMinutes(timeStr) - GRID_START_HOUR * 60) / 60;
  return Math.max(0, Math.min(GRID_HEIGHT, offsetHours * PX_PER_HOUR));
}

function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function resolveItemAccent(
  item: PlannedWorkItem,
  moduleColorById: Map<string, string>,
): string | undefined {
  if (item.moduleId && moduleColorById.has(item.moduleId)) {
    return moduleColorById.get(item.moduleId);
  }
  if (item.moduleName) return moduleColor(item.moduleName);
  return undefined;
}

type GridEntry =
  | {
      kind: "event";
      event: TimetableEvent;
      startTime: string;
      endTime?: string;
    }
  | { kind: "exam"; exam: Exam; startTime: string; endTime?: string }
  | {
      kind: "study";
      item: PlannedWorkItem;
      startTime: string;
      endTime: string;
    };

interface PositionedEntry {
  entry: GridEntry;
  top: number;
  height: number;
  column: number;
  columnCount: number;
}

/** Splits overlapping classes, timed exams, and time-blocked study steps into side-by-side columns. */
function layoutEntries(entries: GridEntry[]): PositionedEntry[] {
  if (entries.length === 0) return [];
  const items = entries
    .map((entry) => {
      const startMin = timeToMinutes(entry.startTime);
      const endMin = entry.endTime
        ? Math.max(startMin + 15, timeToMinutes(entry.endTime))
        : startMin + 60;
      return { entry, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const result: PositionedEntry[] = [];
  let cluster: { item: (typeof items)[number]; col: number }[] = [];
  let clusterEnd = -1;
  let colEnds: number[] = [];

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const totalCols = Math.max(1, colEnds.length);
    for (const { item, col } of cluster) {
      const top = getTimeOffset(item.entry.startTime);
      const bottom = item.entry.endTime
        ? getTimeOffset(item.entry.endTime)
        : Math.min(GRID_HEIGHT, top + PX_PER_HOUR);
      result.push({
        entry: item.entry,
        top,
        height: Math.max(bottom - top, 24),
        column: col,
        columnCount: totalCols,
      });
    }
    cluster = [];
    colEnds = [];
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    let col = colEnds.findIndex((end) => end <= item.startMin);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(item.endMin);
    } else {
      colEnds[col] = item.endMin;
    }
    cluster.push({ item, col });
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();
  return result;
}

function StripStudyChip({
  item,
  accent,
  onSelectStep,
  onToggleStepDone,
}: {
  item: PlannedWorkItem;
  accent?: string;
  onSelectStep?: (item: PlannedWorkItem) => void;
  onToggleStepDone?: (item: PlannedWorkItem) => void;
}) {
  const draggable = item.kind === "subtask" && Boolean(item.subTaskId);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `plan:${item.key}`,
    data: { type: "planned-item", item } satisfies ScheduleDragData,
    disabled: !draggable,
  });

  return (
    <div
      ref={setNodeRef}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      className={cx(
        "flex items-center gap-1 rounded border px-1 py-0.5 text-[9px] font-bold transition-colors",
        item.done
          ? "border-stone-200 bg-stone-50 text-stone-400 opacity-65"
          : "border-mint-200 bg-mint-50/90 text-stone-700 hover:border-mint-300 hover:bg-mint-100/80",
        draggable && "cursor-grab active:cursor-grabbing",
        isDragging && "opacity-30",
      )}
      style={{ borderLeft: `3px solid ${accent ?? "#98d9c2"}` }}
      title={item.parentTitle ? `${item.parentTitle} → ${item.title}` : item.title}
    >
      {onToggleStepDone && (
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onToggleStepDone(item);
          }}
          aria-label={item.done ? "Mark as not done" : "Mark as done"}
          aria-pressed={item.done}
          className={cx(
            "flex h-3 w-3 flex-shrink-0 items-center justify-center rounded border transition-colors",
            item.done
              ? "border-mint-500 bg-mint-500"
              : "border-stone-300 bg-white hover:border-mint-400",
          )}
        >
          {item.done && <CheckIcon className="h-2 w-2 text-white" />}
        </button>
      )}
      <button
        type="button"
        onClick={() => onSelectStep?.(item)}
        className="flex min-w-0 flex-1 items-center gap-1 text-left"
      >
        <span className={cx("min-w-0 flex-1 truncate", item.done && "line-through")}>
          {item.title}
        </span>
        {item.estimateMinutes && item.estimateMinutes > 0 && !item.done && (
          <span className="flex-shrink-0 text-[8px] font-semibold text-mint-600">
            {formatCompactDuration(item.estimateMinutes)}
          </span>
        )}
      </button>
    </div>
  );
}

function DraggableStudyBlock({
  item,
  accent,
  top,
  height,
  leftPct,
  widthPct,
  onSelectStep,
}: {
  item: PlannedWorkItem;
  accent?: string;
  top: number;
  height: number;
  leftPct: number;
  widthPct: number;
  onSelectStep?: (item: PlannedWorkItem) => void;
}) {
  const draggable = item.kind === "subtask" && Boolean(item.subTaskId);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `plan:${item.key}`,
    data: { type: "planned-item", item } satisfies ScheduleDragData,
    disabled: !draggable,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      onClick={() => onSelectStep?.(item)}
      className={cx(
        "absolute block overflow-hidden rounded-md border p-1 text-left transition-all hover:z-30 hover:ring-1 hover:ring-mint-400",
        item.done
          ? "border-stone-200 bg-stone-100 text-stone-400 opacity-65"
          : "border-mint-300 bg-mint-50 text-stone-700",
        draggable && "cursor-grab active:cursor-grabbing",
        isDragging && "opacity-30",
      )}
      style={{
        top,
        height,
        left: `calc(${leftPct}% + 2px)`,
        width: `calc(${widthPct}% - 4px)`,
        borderLeft: `3px solid ${accent ?? "#74c9ab"}`,
      }}
      title={item.parentTitle ? `${item.parentTitle} → ${item.title}` : item.title}
    >
      <div className="truncate text-[8px] font-bold uppercase tracking-wider leading-none text-mint-600">
        STUDY
      </div>
      <div
        className={cx(
          "truncate text-[10px] font-bold leading-tight",
          item.done && "line-through",
        )}
      >
        {item.title}
      </div>
      {height >= 38 && item.estimateMinutes && item.estimateMinutes > 0 && (
        <div className="truncate text-[9px] font-medium leading-none text-stone-500">
          {item.plannedStartTime} · {formatCompactDuration(item.estimateMinutes)}
        </div>
      )}
    </button>
  );
}

function HourSlotDroppable({
  date,
  hour,
}: {
  date: string;
  hour: number;
}) {
  const hh = String(hour).padStart(2, "0");
  const { setNodeRef, isOver } = useDroppable({
    id: `slot:${date}:${hh}`,
    data: { type: "slot", date, startTime: `${hh}:00` } satisfies ScheduleDropData,
  });

  return (
    <div
      ref={setNodeRef}
      className={cx(
        "h-[56px] border-b border-cream-50 transition-colors",
        isOver && "bg-mint-50/70 ring-1 ring-inset ring-mint-300",
      )}
    />
  );
}

export function DayStripCell({
  day,
  todayStr,
  isSelected = false,
  exams = [],
  stripItems,
  plannedMinutes,
  budgetMinutes,
  blockedLabel,
  moduleColorById,
  isDraggingStep = false,
  onSelectDay,
  onSelectExam,
  onSelectStep,
  onToggleStepDone,
}: {
  day: WeekDayInfo;
  todayStr: string;
  isSelected?: boolean;
  exams?: Exam[];
  stripItems: PlannedWorkItem[];
  plannedMinutes: number;
  budgetMinutes: number;
  blockedLabel?: string;
  moduleColorById: Map<string, string>;
  isDraggingStep?: boolean;
  onSelectDay?: (date: string) => void;
  onSelectExam?: (exam: Exam) => void;
  onSelectStep?: (item: PlannedWorkItem) => void;
  onToggleStepDone?: (item: PlannedWorkItem) => void;
}) {
  const isToday = day.date === todayStr;
  const untimedExams = useMemo(
    () => exams.filter((exam) => !exam.time),
    [exams],
  );

  const { setNodeRef, isOver } = useDroppable({
    id: `strip:${day.date}`,
    data: { type: "strip", date: day.date } satisfies ScheduleDropData,
  });

  const ratio = budgetMinutes > 0 ? plannedMinutes / budgetMinutes : 0;
  const isOverBudget = budgetMinutes > 0 && plannedMinutes > budgetMinutes;
  const workloadLabel =
    plannedMinutes > 0
      ? budgetMinutes > 0
        ? `${formatCompactDuration(plannedMinutes)} / ${formatCompactDuration(budgetMinutes)}`
        : formatCompactDuration(plannedMinutes)
      : budgetMinutes > 0
        ? `0m / ${formatCompactDuration(budgetMinutes)}`
        : null;

  const workloadTone = isOverBudget
    ? "bg-rose-100 text-rose-600"
    : budgetMinutes > 0 && ratio >= 0.85
      ? "bg-amber-100 text-amber-700"
      : "bg-mint-50 text-mint-600";

  return (
    <div
      className={cx(
        "flex min-w-[100px] flex-1 flex-col border-r border-cream-100 last:border-r-0",
        isToday
          ? "bg-rose-50/20"
          : blockedLabel
            ? "bg-lavender-50/30"
            : isSelected
              ? "bg-cream-50/70"
              : "bg-white",
      )}
    >
      <button
        type="button"
        onClick={() => onSelectDay?.(day.date)}
        aria-pressed={isSelected}
        className={cx(
          "flex h-[52px] flex-col items-center justify-center gap-0.5 border-b border-cream-200 px-1 transition-colors",
          isSelected
            ? "bg-rose-400 text-white"
            : isToday
              ? "bg-rose-50 text-rose-500"
              : "bg-white text-stone-500 hover:bg-cream-50",
        )}
      >
        <span className="flex items-center gap-1 text-[11px] font-bold">
          <span className="uppercase tracking-wider opacity-80">{day.label}</span>
          <span>{day.dateNum}</span>
        </span>
        {workloadLabel ? (
          <span
            className={cx(
              "rounded px-1.5 py-0.5 text-[9px] font-bold leading-none",
              isSelected ? "bg-white/25 text-white" : workloadTone,
            )}
          >
            {workloadLabel}
          </span>
        ) : (
          <span className="h-[14px]" aria-hidden="true" />
        )}
      </button>

      <div
        ref={setNodeRef}
        className={cx(
          "flex flex-1 flex-col gap-1 p-1 transition-colors",
          blockedLabel && "bg-lavender-50/40",
          isOver && "bg-mint-50/40 ring-2 ring-inset ring-mint-400",
        )}
      >
        {blockedLabel && (
          <div
            className="truncate rounded bg-lavender-100 px-1.5 py-0.5 text-[9px] font-bold text-lavender-600"
            title={`Blocked · ${blockedLabel}`}
          >
            Blocked · {blockedLabel}
          </div>
        )}

        {untimedExams.map((exam) => (
          <button
            key={exam._id}
            type="button"
            onClick={() => onSelectExam?.(exam)}
            className="w-full truncate rounded border border-rose-200 bg-rose-100 px-1.5 py-0.5 text-left text-[9px] font-bold text-rose-600 transition-colors hover:bg-rose-200"
            title={exam.title}
          >
            EXAM · {exam.title}
          </button>
        ))}

        {budgetMinutes > 0 && plannedMinutes > 0 && (
          <div className="h-1 w-full overflow-hidden rounded-full bg-cream-200">
            <div
              className={cx(
                "h-full rounded-full transition-all",
                isOverBudget
                  ? "bg-rose-400"
                  : ratio >= 0.85
                    ? "bg-amber-400"
                    : "bg-mint-400",
              )}
              style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }}
            />
          </div>
        )}

        {stripItems.map((item) => (
          <StripStudyChip
            key={item.key}
            item={item}
            accent={resolveItemAccent(item, moduleColorById)}
            onSelectStep={onSelectStep}
            onToggleStepDone={onToggleStepDone}
          />
        ))}

        {isDraggingStep &&
          stripItems.length === 0 &&
          untimedExams.length === 0 &&
          !blockedLabel && (
            <div className="flex flex-1 items-center justify-center rounded border border-dashed border-mint-200 py-1 text-[9px] font-bold text-mint-500">
              Drop here
            </div>
          )}
      </div>
    </div>
  );
}

export function DayGridColumn({
  day,
  todayStr,
  isSelected = false,
  currentTime,
  exams = [],
  timeBlockedItems,
  moduleColorById,
  blockedLabel,
  onSelectEvent,
  onSelectExam,
  onSelectStep,
}: {
  day: WeekDayInfo;
  todayStr: string;
  isSelected?: boolean;
  currentTime: string;
  exams?: Exam[];
  timeBlockedItems: PlannedWorkItem[];
  moduleColorById: Map<string, string>;
  blockedLabel?: string;
  onSelectEvent: (event: TimetableEvent) => void;
  onSelectExam?: (exam: Exam) => void;
  onSelectStep?: (item: PlannedWorkItem) => void;
}) {
  const { isGuest } = useGuest();
  const { events } = useTimetableForDate(day.date, day.dayOfWeek, !isGuest);
  const isToday = day.date === todayStr;

  const timedExams = useMemo(
    () => exams.filter((exam) => Boolean(exam.time)),
    [exams],
  );

  const positioned = useMemo(() => {
    const entries: GridEntry[] = [
      ...(events ?? []).map(
        (event): GridEntry => ({
          kind: "event",
          event,
          startTime: event.startTime,
          endTime: event.endTime,
        }),
      ),
      ...timedExams.map(
        (exam): GridEntry => ({
          kind: "exam",
          exam,
          startTime: exam.time as string,
          endTime: exam.endTime,
        }),
      ),
      ...timeBlockedItems
        .filter((item) => Boolean(item.plannedStartTime))
        .map((item): GridEntry => {
          const startTime = item.plannedStartTime as string;
          const duration =
            item.estimateMinutes && item.estimateMinutes > 0
              ? item.estimateMinutes
              : 30;
          return {
            kind: "study",
            item,
            startTime,
            endTime: minutesToTime(timeToMinutes(startTime) + duration),
          };
        }),
    ];
    return layoutEntries(entries);
  }, [events, timedExams, timeBlockedItems]);

  const currentMins = timeToMinutes(currentTime);
  const showNowLine =
    isToday &&
    currentMins >= GRID_START_HOUR * 60 &&
    currentMins <= (GRID_START_HOUR + GRID_HOURS) * 60;

  return (
    <div
      className={cx(
        "relative min-w-[100px] flex-1 border-r border-cream-100 last:border-r-0",
        isToday
          ? "bg-rose-50/20"
          : blockedLabel
            ? "bg-lavender-50/20"
            : isSelected
              ? "bg-cream-50/70"
              : "",
      )}
    >
      {Array.from(
        { length: GRID_HOURS },
        (_, index) => index + GRID_START_HOUR,
      ).map((hour) => (
        <HourSlotDroppable key={hour} date={day.date} hour={hour} />
      ))}

      {showNowLine && (
        <div
          className="pointer-events-none absolute left-0 right-0 z-20 flex items-center border-t-2 border-rose-400"
          style={{ top: getTimeOffset(currentTime) }}
        >
          <div className="absolute -left-1 h-2 w-2 -translate-y-1/2 rounded-full bg-rose-400" />
        </div>
      )}

      {positioned.map(({ entry, top, height, column, columnCount }) => {
        const widthPct = 100 / columnCount;
        const leftPct = column * widthPct;

        if (entry.kind === "study") {
          return (
            <DraggableStudyBlock
              key={`study-${entry.item.key}`}
              item={entry.item}
              accent={resolveItemAccent(entry.item, moduleColorById)}
              top={top}
              height={height}
              leftPct={leftPct}
              widthPct={widthPct}
              onSelectStep={onSelectStep}
            />
          );
        }

        if (entry.kind === "exam") {
          const { exam } = entry;
          const accent = exam.moduleName
            ? moduleColor(exam.moduleName, exam.moduleColor)
            : undefined;
          const timeRange = formatExamTimeRange(exam.time, exam.endTime);

          return (
            <button
              key={`exam-${exam._id}`}
              type="button"
              onClick={() => onSelectExam?.(exam)}
              className="absolute block overflow-hidden rounded-md border border-rose-300 bg-rose-100 p-1 text-left text-rose-600 transition-all hover:z-30 hover:ring-1 hover:ring-rose-300"
              style={{
                top,
                height,
                left: `calc(${leftPct}% + 2px)`,
                width: `calc(${widthPct}% - 4px)`,
                borderLeft: accent ? `3px solid ${accent}` : undefined,
              }}
            >
              <div className="truncate text-[8px] font-bold uppercase tracking-wider leading-none text-rose-500">
                EXAM
              </div>
              <div className="truncate text-[10px] font-bold leading-tight text-stone-700">
                {exam.title}
              </div>
              {height >= 36 && timeRange && (
                <div className="truncate text-[9px] font-medium leading-none text-rose-600">
                  {timeRange}
                </div>
              )}
              {height >= 50 && exam.location && (
                <div className="truncate text-[9px] font-medium leading-none text-stone-500">
                  {exam.location}
                </div>
              )}
            </button>
          );
        }

        const { event } = entry;
        const status = event.occurrence?.status ?? "pending";
        const isDone = status === "done";
        const isTodo = status === "todo";
        const isSkipped = status === "skipped";
        const timeState = eventTimeState(
          event.startTime,
          event.endTime,
          isToday,
          currentTime,
          day.date < todayStr,
        );
        const isPast = timeState === "past";
        const isActive = timeState === "active" && !isDone;
        const needsCatchup = isPast && !isDone && !isTodo && !isSkipped;
        const accent = event.moduleName
          ? moduleColor(event.moduleName, event.moduleColor)
          : undefined;

        return (
          <button
            key={event._id}
            type="button"
            onClick={() => onSelectEvent(event)}
            className={cx(
              "absolute block overflow-hidden rounded-md border p-1 text-left transition-all hover:z-30 hover:ring-1",
              isDone
                ? "border-stone-200 bg-stone-100 text-stone-400 opacity-60"
                : isTodo
                  ? "border-amber-200 bg-amber-100/80 text-amber-800"
                  : isSkipped
                    ? "border-stone-200 bg-stone-50 text-stone-400 opacity-70"
                    : needsCatchup
                      ? "border-rose-300 bg-rose-100 text-rose-600"
                      : isActive
                        ? "border-lavender-200 bg-lavender-50 text-lavender-800 shadow-sm"
                        : "border-lavender-200 bg-lavender-50/90 text-lavender-800",
              needsCatchup && "motion-safe:animate-pulse",
            )}
            style={{
              top,
              height,
              left: `calc(${leftPct}% + 2px)`,
              width: `calc(${widthPct}% - 4px)`,
              borderLeft: accent ? `3px solid ${accent}` : undefined,
            }}
          >
            <div className="truncate text-[10px] font-bold leading-tight">
              {event.title}
            </div>
            {event.moduleName && (
              <div className="truncate text-[9px] font-medium leading-none opacity-70">
                {event.moduleName}
              </div>
            )}
            {height >= 36 && event.location && (
              <div className="truncate text-[9px] font-medium leading-none opacity-80">
                {event.location}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function PlannedStepDragPreview({
  item,
  accent,
}: {
  item: PlannedWorkItem;
  accent?: string;
}) {
  return (
    <div
      className="pointer-events-none max-w-[200px] rounded-lg border border-mint-300 bg-mint-50 px-2.5 py-1.5 shadow-lg"
      style={{ borderLeft: `3px solid ${accent ?? "#74c9ab"}` }}
    >
      <div className="truncate text-[8px] font-bold uppercase tracking-wider text-mint-600">
        STUDY
      </div>
      <div className="truncate text-xs font-bold text-stone-700">
        {item.title}
      </div>
      {item.estimateMinutes && item.estimateMinutes > 0 && (
        <div className="text-[10px] font-semibold text-stone-500">
          {formatCompactDuration(item.estimateMinutes)}
        </div>
      )}
    </div>
  );
}
