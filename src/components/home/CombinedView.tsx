import { useEffect, useMemo, useState } from "react";
import { SchedulePanel } from "./SchedulePanel";
import { TasksPanel } from "./TasksPanel";
import { useGuest } from "../../hooks/useGuestMode";
import { useExams } from "../../data/useExams";
import { useTodos } from "../../data/useTodos";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent, usePomoSessions } from "../../data/usePomoSessions";
import { useDailyGoal } from "../../data/useDailyGoal";
import { formatLocalYmd } from "../../lib/date";
import { getTodayTotal } from "../../lib/pomo";
import {
  computeBehindSchedule,
  selectPlannedWorkForDate,
  todoCounts,
  type ExamCountdown,
} from "../../lib/tasks";
import type { StartableTask } from "../pomo/startForTask";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { ExamCountdownBanner } from "../todos/ExamCountdownBanner";
import { EmptyState } from "../ui/Feedback";

export function CombinedView({
  onGoToTodos,
  onGoToSchedule,
  onGoToPomo,
  onGoToExams,
  onStartPomo,
}: {
  onGoToTodos: () => void;
  onGoToSchedule: () => void;
  onGoToPomo: () => void;
  onGoToExams: () => void;
  onStartPomo: (task: StartableTask) => void;
}) {
  const { isGuest } = useGuest();
  const { openTaskFocus } = useTaskEditor();
  const [now, setNow] = useState(() => new Date());
  const todayStr = formatLocalYmd(now);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const { exams } = useExams();
  const { todos } = useTodos({ includeCompleted: false });
  const { sessions } = usePomoSessions();
  const spent = useAggregatedSpent();
  const { planning } = usePlanning();
  const { goal } = useDailyGoal(todayStr);
  const counts = todoCounts(todos, todayStr);
  const behindSchedule = useMemo(
    () => computeBehindSchedule(todos ?? [], todayStr),
    [todos, todayStr],
  );
  const upcomingExamsCount = useMemo(
    () => exams.filter((exam) => exam.date >= todayStr).length,
    [exams, todayStr],
  );
  const hasExamToday = useMemo(
    () => exams.some((exam) => exam.date === todayStr),
    [exams, todayStr],
  );
  const hasTimeBlockedToday = useMemo(
    () =>
      selectPlannedWorkForDate(
        todos ?? [],
        spent,
        todayStr,
        todayStr,
        planning.autoFillPlannedToMyDay,
      ).some((item) => Boolean(item.plannedStartTime)),
    [todos, spent, todayStr, planning.autoFillPlannedToMyDay],
  );
  const focusedMinutes = getTodayTotal(sessions, todayStr);

  const handleSelectExam = (exam: ExamCountdown) => {
    const linkedProjects = (todos ?? []).filter(
      (todo) =>
        !todo.completed &&
        todo.category === "project" &&
        (todo.examId === exam.examId ||
          (!todo.examId && Boolean(exam.moduleId) && todo.moduleId === exam.moduleId)),
    );
    if (linkedProjects.length === 1) {
      openTaskFocus(linkedProjects[0]);
    } else {
      onGoToTodos();
    }
  };

  const hour = now.getHours();
  const greeting =
    hour < 12 ? "good morning" : hour < 17 ? "good afternoon" : "good evening";
  const dateDisplay = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="bg-cream">
      <div className="px-4 pb-4 pt-6">
        <p className="mb-1 text-sm font-medium text-stone-400">{dateDisplay}</p>
        <h1 className="font-hand text-5xl font-bold leading-tight text-stone-700">
          {greeting}
        </h1>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-bold">
          <button
            type="button"
            onClick={onGoToTodos}
            className="rounded-lg bg-white px-2 py-1 text-stone-500 shadow-sm ring-1 ring-cream-200 transition-colors hover:text-stone-700"
          >
            {counts.pending} open
          </button>
          <button
            type="button"
            onClick={onGoToTodos}
            className={`rounded-lg px-2 py-1 shadow-sm ring-1 transition-colors ${
              counts.overdue > 0
                ? "bg-rose-50 text-rose-500 ring-rose-200"
                : "bg-white text-stone-500 ring-cream-200 hover:text-stone-700"
            }`}
          >
            {counts.dueToday} due today
            {counts.overdue > 0 ? ` · ${counts.overdue} overdue` : ""}
          </button>
          <button
            type="button"
            onClick={onGoToPomo}
            className="rounded-lg bg-white px-2 py-1 text-stone-500 shadow-sm ring-1 ring-cream-200 transition-colors hover:text-stone-700"
          >
            {focusedMinutes}m focused
            {goal > 0 ? ` / ${goal}m` : ""}
          </button>
          <button
            type="button"
            onClick={onGoToExams}
            className="rounded-lg bg-white px-2 py-1 text-stone-500 shadow-sm ring-1 ring-cream-200 transition-colors hover:text-stone-700"
          >
            {upcomingExamsCount > 0
              ? `${upcomingExamsCount} ${upcomingExamsCount === 1 ? "exam" : "exams"}`
              : "Exams"}
          </button>
          {behindSchedule.totalCount > 0 && (
            <button
              type="button"
              onClick={onGoToTodos}
              className="rounded-lg bg-rose-50 px-2 py-1 text-rose-600 shadow-sm ring-1 ring-rose-200 transition-colors hover:bg-rose-100"
            >
              {behindSchedule.totalCount} behind schedule
            </button>
          )}
        </div>
      </div>

      <ExamCountdownBanner
        today={todayStr}
        onSelectExam={handleSelectExam}
        onGoToExams={onGoToExams}
        className="mx-auto max-w-5xl px-4 pb-4 xl:max-w-7xl"
      />

      <div className="mx-auto max-w-5xl px-4 pb-6 xl:max-w-7xl">
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="lg:w-[55%]">
            {isGuest && !hasExamToday && !hasTimeBlockedToday ? (
              <div className="rounded-2xl border border-cream-200 bg-white">
                <EmptyState
                  title="Sign in to see your timetable"
                  message="Import your university timetable to track classes alongside your tasks."
                />
              </div>
            ) : (
              <SchedulePanel
                todayStr={todayStr}
                now={now}
                onGoToSchedule={onGoToSchedule}
                onGoToExams={onGoToExams}
                onStartPomo={onStartPomo}
              />
            )}
          </div>
          <div className="flex-1">
            <TasksPanel
              todayStr={todayStr}
              onGoToTodos={onGoToTodos}
              onStartPomo={onStartPomo}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
