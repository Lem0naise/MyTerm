import { useMemo } from "react";
import { useExams } from "../../data/useExams";
import { useModules } from "../../data/useModules";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { cx } from "../../lib/cx";
import { formatDuration } from "../../lib/duration";
import { moduleColor } from "../../lib/moduleColors";
import {
  computeExamCountdowns,
  formatShortDate,
  type ExamCountdown,
} from "../../lib/tasks";
import { formatExamTimeRange } from "../../lib/timetableStatus";
import { Badge } from "../ui/Feedback";

function daysLeftPill(daysLeft: number): { label: string; className: string } {
  if (daysLeft === 0) {
    return { label: "Today", className: "bg-rose-100 text-rose-600" };
  }
  if (daysLeft === 1) {
    return { label: "Tomorrow", className: "bg-rose-100 text-rose-600" };
  }
  if (daysLeft <= 7) {
    return { label: `${daysLeft}d`, className: "bg-rose-100 text-rose-600" };
  }
  if (daysLeft <= 14) {
    return { label: `${daysLeft}d`, className: "bg-amber-100 text-amber-700" };
  }
  return {
    label: `${daysLeft}d`,
    className: "bg-lavender-100 text-lavender-600",
  };
}

export function ExamCountdownBanner({
  today,
  onSelectExam,
  onGoToExams,
  compact = false,
  className,
}: {
  today: string;
  onSelectExam?: (exam: ExamCountdown) => void;
  onGoToExams?: () => void;
  compact?: boolean;
  className?: string;
}) {
  const { exams } = useExams();
  const { todos } = useTodos({ includeCompleted: false });
  const spent = useAggregatedSpent();
  const { planning } = usePlanning();
  const modules = useModules();

  const moduleById = useMemo(
    () => new Map(modules.map((mod) => [mod._id, mod])),
    [modules],
  );

  const countdowns = useMemo(
    () => computeExamCountdowns(exams, todos ?? [], spent, planning, today),
    [exams, todos, spent, planning, today],
  );

  if (countdowns.length === 0) return null;

  const defaultBudget = planning.defaultDailyBudgetMinutes ?? 0;

  return (
    <section className={cx("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-hand text-2xl leading-none text-stone-600">
            upcoming exams
          </h2>
          <span className="rounded bg-cream-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
            {countdowns.length}
          </span>
        </div>
        {onGoToExams && (
          <button
            type="button"
            onClick={onGoToExams}
            className="text-[11px] font-bold text-stone-400 transition-colors hover:text-rose-500"
          >
            All exams →
          </button>
        )}
      </div>

      <div
        className={cx(
          "grid grid-cols-1 gap-2.5 sm:grid-cols-2",
          !compact && "lg:grid-cols-3",
        )}
      >
        {countdowns.map((exam) => {
          const mod = exam.moduleId ? moduleById.get(exam.moduleId) : undefined;
          const accent = mod ? moduleColor(mod.name, mod.color) : "#c4b5e3";
          const pill = daysLeftPill(exam.daysLeft);

          const metaParts = [formatShortDate(exam.date)];
          const timeRange = formatExamTimeRange(exam.time, exam.endTime);
          if (timeRange) metaParts.push(timeRange);
          if (exam.location) metaParts.push(exam.location);
          const showStudyDays = exam.studyDaysLeft !== exam.daysLeft;

          const overDailyBudget =
            defaultBudget > 0 && exam.requiredMinutesPerDay > defaultBudget;

          const body = (
            <>
              <div className="flex items-start gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-stone-700">
                    {exam.title}
                  </span>
                  {mod && (
                    <Badge tone="lavender" className="max-w-[8rem] truncate">
                      {mod.name}
                    </Badge>
                  )}
                </div>
                <span
                  className={cx(
                    "flex-shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                    pill.className,
                  )}
                >
                  {pill.label}
                </span>
              </div>

              <p className="mt-1 truncate text-[11px] font-medium text-stone-400">
                {metaParts.join(" · ")}
                {showStudyDays ? ` · ${exam.studyDaysLeft} study d` : ""}
              </p>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                {exam.remainingMinutes > 0 ? (
                  <p
                    className={cx(
                      "text-[11px]",
                      overDailyBudget
                        ? "font-bold text-rose-500"
                        : "font-semibold text-stone-600",
                    )}
                  >
                    {formatDuration(exam.remainingMinutes)} left · ~
                    {formatDuration(exam.requiredMinutesPerDay)}/day
                  </p>
                ) : exam.linkedTaskCount > 0 ? (
                  <p className="text-[11px] font-semibold text-mint-600">
                    Linked work complete ✓
                  </p>
                ) : (
                  <p className="text-[11px] font-medium text-stone-400">
                    No linked tasks yet
                  </p>
                )}

                {exam.behindCount > 0 && (
                  <span className="flex-shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                    {exam.behindCount} behind ({exam.maxDaysBehind}d)
                  </span>
                )}
              </div>
            </>
          );

          const cardClass = cx(
            "w-full rounded-xl border border-cream-200 bg-white px-3 py-2.5 text-left shadow-sm transition-all",
            onSelectExam &&
              "cursor-pointer hover:border-lavender-200 hover:shadow-md",
          );

          if (onSelectExam) {
            return (
              <button
                key={exam.examId}
                type="button"
                onClick={() => onSelectExam(exam)}
                className={cardClass}
                style={{ borderLeft: `4px solid ${accent}` }}
              >
                {body}
              </button>
            );
          }

          return (
            <div
              key={exam.examId}
              className={cardClass}
              style={{ borderLeft: `4px solid ${accent}` }}
            >
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}
