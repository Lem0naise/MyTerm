import { cx } from "../../lib/cx";
import { formatCompactDuration } from "../../lib/duration";
import { moduleColor } from "../../lib/moduleColors";
import {
  durationBetweenTimes,
  formatExamTimeRange,
} from "../../lib/timetableStatus";
import type { Exam } from "../../lib/types";
import { Badge } from "../ui/Feedback";

export function ExamScheduleCard({
  exam,
  variant = "full",
  onClick,
  className,
}: {
  exam: Exam;
  variant?: "full" | "compact";
  onClick?: () => void;
  className?: string;
}) {
  const accent = exam.moduleName
    ? moduleColor(exam.moduleName, exam.moduleColor)
    : "#e7768f";
  const timeRange = formatExamTimeRange(exam.time, exam.endTime);
  const duration = durationBetweenTimes(exam.time, exam.endTime);
  const timeLabel = timeRange
    ? duration !== null
      ? `${timeRange} (${formatCompactDuration(duration)})`
      : timeRange
    : "All day";

  const content = (
    <div className="flex items-start gap-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="rose">EXAM</Badge>
          <span className="truncate text-sm font-bold text-stone-700">
            {exam.title}
          </span>
          {exam.moduleName && (
            <Badge tone="lavender" className="max-w-[110px] truncate">
              {exam.moduleName}
            </Badge>
          )}
          <span className="text-xs font-semibold text-rose-600">
            {timeLabel}
          </span>
        </div>
        {exam.location && (
          <p className="mt-0.5 text-xs font-medium text-stone-500">
            {exam.location}
          </p>
        )}
        {variant === "full" && exam.notes && (
          <p className="mt-1.5 line-clamp-2 text-xs leading-snug text-stone-500">
            {exam.notes}
          </p>
        )}
      </div>
    </div>
  );

  const classes = cx(
    "w-full rounded-xl border border-rose-200 bg-rose-50/50 text-left shadow-sm transition-all",
    variant === "compact" ? "px-2.5 py-2" : "p-3",
    onClick && "cursor-pointer hover:border-rose-300 hover:bg-rose-50",
    className,
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={classes}
        style={{ borderLeft: `3px solid ${accent}` }}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={classes}
      style={{ borderLeft: `3px solid ${accent}` }}
    >
      {content}
    </div>
  );
}
