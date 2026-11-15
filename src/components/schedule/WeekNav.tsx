import { IconButton } from "../ui/Button";
import { ChevronLeftIcon, ChevronRightIcon } from "../icons";

export function WeekNav({
  weekDays,
  selectedDate,
  todayStr,
  onSelectDay,
  onPrevWeek,
  onNextWeek,
}: {
  weekDays: {
    date: string;
    dayOfWeek: number;
    label: string;
    dateNum: number;
  }[];
  selectedDate: string;
  todayStr: string;
  onSelectDay: (date: string) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
}) {
  return (
    <div className="mb-4 flex items-center justify-between rounded-xl border border-cream-200 bg-white p-1.5 shadow-sm">
      <IconButton label="Previous week" onClick={onPrevWeek}>
        <ChevronLeftIcon />
      </IconButton>

      <div className="mx-2 flex flex-1 gap-1 sm:gap-2">
        {weekDays.map((day) => {
          const isSelected = day.date === selectedDate;
          const isToday = day.date === todayStr;
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectDay(day.date)}
              className={`flex flex-1 flex-col items-center rounded-lg py-1 transition-all sm:py-2 ${
                isSelected
                  ? "bg-rose-400 text-white shadow-sm"
                  : isToday
                    ? "bg-rose-50 text-rose-500 hover:bg-rose-100"
                    : "text-stone-400 hover:bg-cream-100"
              }`}
            >
              <span className="mb-0.5 text-[10px] font-bold uppercase tracking-wider opacity-80 sm:text-xs">
                {day.label}
              </span>
              <span className="text-sm font-black sm:text-base">
                {day.dateNum}
              </span>
            </button>
          );
        })}
      </div>

      <IconButton label="Next week" onClick={onNextWeek}>
        <ChevronRightIcon />
      </IconButton>
    </div>
  );
}
