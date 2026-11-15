import { useTimetableForDate } from "../../data/useTimetableEvents";
import { moduleColor } from "../../lib/moduleColors";
import type { TimetableEvent } from "../../lib/types";

function getTimeOffset(timeStr: string) {
  const [hours, minutes] = timeStr.split(":").map(Number);
  const pxPerHour = 56;
  const offsetHours = Math.max(0, hours - 8 + minutes / 60);
  return offsetHours * pxPerHour;
}

export function DayColumn({
  day,
  todayStr,
  currentTime,
  onSelectEvent,
}: {
  day: { date: string; dayOfWeek: number; label: string; dateNum: number };
  todayStr: string;
  currentTime: string;
  onSelectEvent: (event: TimetableEvent) => void;
}) {
  const { events } = useTimetableForDate(day.date, day.dayOfWeek);
  const isToday = day.date === todayStr;

  return (
    <div
      className={`relative min-w-[100px] flex-1 border-r border-cream-100 ${
        isToday ? "bg-rose-50/10" : ""
      }`}
    >
      {Array.from({ length: 15 }, (_, index) => index + 8).map((hour) => (
        <div key={hour} className="h-[56px] border-b border-cream-50" />
      ))}

      {isToday && (
        <div
          className="absolute left-0 right-0 z-20 flex items-center border-t-2 border-rose-400"
          style={{ top: getTimeOffset(currentTime) }}
        >
          <div className="absolute -left-1 h-2 w-2 -translate-y-1/2 rounded-full bg-rose-400" />
        </div>
      )}

      {events?.map((event) => {
        const top = getTimeOffset(event.startTime);
        const height = event.endTime ? getTimeOffset(event.endTime) - top : 56;
        const status = event.occurrence?.status ?? "pending";
        const isDone = status === "done";
        const isTodo = status === "todo";
        const isSkipped = status === "skipped";
        const isPast =
          day.date < todayStr ||
          (isToday &&
            (event.endTime
              ? event.endTime < currentTime
              : event.startTime < currentTime));
        const isActive =
          isToday &&
          !isDone &&
          event.startTime <= currentTime &&
          (!event.endTime || event.endTime > currentTime);
        const needsCatchup = isPast && !isDone && !isTodo && !isSkipped;
        const accent = event.moduleName
          ? moduleColor(event.moduleName, event.moduleColor)
          : undefined;

        return (
          <button
            key={event._id}
            type="button"
            onClick={() => onSelectEvent(event)}
            className={`absolute left-1 right-1 block overflow-hidden rounded-md border p-1 text-left transition-all hover:z-30 hover:ring-1 ${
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
            } ${needsCatchup ? "animate-pulse" : ""}`}
            style={{
              top,
              height: Math.max(height, 22),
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
