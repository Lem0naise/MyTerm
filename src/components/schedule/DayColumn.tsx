import { useMemo } from "react";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { moduleColor } from "../../lib/moduleColors";
import { eventTimeState } from "../../lib/timetableStatus";
import type { TimetableEvent } from "../../lib/types";

const GRID_START_HOUR = 8;
const GRID_HOURS = 15; // 08:00 – 23:00
const PX_PER_HOUR = 56;
const GRID_HEIGHT = GRID_HOURS * PX_PER_HOUR;

function timeToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

function getTimeOffset(timeStr: string): number {
  const offsetHours = (timeToMinutes(timeStr) - GRID_START_HOUR * 60) / 60;
  return Math.max(0, Math.min(GRID_HEIGHT, offsetHours * PX_PER_HOUR));
}

interface PositionedEvent {
  event: TimetableEvent;
  top: number;
  height: number;
  column: number;
  columnCount: number;
}

/** Splits overlapping timetable events into side-by-side columns so none are hidden. */
function layoutEvents(events: TimetableEvent[]): PositionedEvent[] {
  if (events.length === 0) return [];
  const items = events
    .map((event) => {
      const startMin = timeToMinutes(event.startTime);
      const endMin = event.endTime
        ? Math.max(startMin + 15, timeToMinutes(event.endTime))
        : startMin + 60;
      return { event, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const result: PositionedEvent[] = [];
  let cluster: { item: (typeof items)[number]; col: number }[] = [];
  let clusterEnd = -1;
  let colEnds: number[] = [];

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const totalCols = Math.max(1, colEnds.length);
    for (const { item, col } of cluster) {
      const top = getTimeOffset(item.event.startTime);
      const bottom = item.event.endTime
        ? getTimeOffset(item.event.endTime)
        : Math.min(GRID_HEIGHT, top + PX_PER_HOUR);
      result.push({
        event: item.event,
        top,
        height: Math.max(bottom - top, 22),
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

export function DayColumn({
  day,
  todayStr,
  isSelected = false,
  currentTime,
  onSelectDay,
  onSelectEvent,
}: {
  day: { date: string; dayOfWeek: number; label: string; dateNum: number };
  todayStr: string;
  isSelected?: boolean;
  currentTime: string;
  onSelectDay?: (date: string) => void;
  onSelectEvent: (event: TimetableEvent) => void;
}) {
  const { events } = useTimetableForDate(day.date, day.dayOfWeek);
  const isToday = day.date === todayStr;
  const positioned = useMemo(() => layoutEvents(events ?? []), [events]);

  const currentMins = timeToMinutes(currentTime);
  const showNowLine =
    isToday &&
    currentMins >= GRID_START_HOUR * 60 &&
    currentMins <= (GRID_START_HOUR + GRID_HOURS) * 60;

  return (
    <div
      className={`flex min-w-[100px] flex-1 flex-col border-r border-cream-100 last:border-r-0 ${
        isToday
          ? "bg-rose-50/20"
          : isSelected
            ? "bg-cream-50/70"
            : ""
      }`}
    >
      <button
        type="button"
        onClick={() => onSelectDay?.(day.date)}
        aria-pressed={isSelected}
        className={`sticky top-0 z-20 flex h-10 items-center justify-center gap-1 border-b border-cream-200 px-1 text-[11px] font-bold transition-colors ${
          isSelected
            ? "bg-rose-400 text-white"
            : isToday
              ? "bg-rose-50 text-rose-500"
              : "bg-white text-stone-500 hover:bg-cream-50"
        }`}
      >
        <span className="uppercase tracking-wider opacity-80">{day.label}</span>
        <span>{day.dateNum}</span>
      </button>

      <div className="relative">
        {Array.from({ length: GRID_HOURS }, (_, index) => index + GRID_START_HOUR).map(
          (hour) => (
            <div key={hour} className="h-[56px] border-b border-cream-50" />
          ),
        )}

        {showNowLine && (
          <div
            className="pointer-events-none absolute left-0 right-0 z-20 flex items-center border-t-2 border-rose-400"
            style={{ top: getTimeOffset(currentTime) }}
          >
            <div className="absolute -left-1 h-2 w-2 -translate-y-1/2 rounded-full bg-rose-400" />
          </div>
        )}

        {positioned.map(({ event, top, height, column, columnCount }) => {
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
          const widthPct = 100 / columnCount;
          const leftPct = column * widthPct;

          return (
            <button
              key={event._id}
              type="button"
              onClick={() => onSelectEvent(event)}
              className={`absolute block overflow-hidden rounded-md border p-1 text-left transition-all hover:z-30 hover:ring-1 ${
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
                          : "border-lavender-200 bg-lavender-50/90 text-lavender-800"
              } ${needsCatchup ? "motion-safe:animate-pulse" : ""}`}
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
    </div>
  );
}
