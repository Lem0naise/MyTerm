import { useMemo } from "react";
import { useGuest } from "../../hooks/useGuestMode";
import { navigateToSchedule } from "../../hooks/useHashTab";
import { useEventActions } from "../../data/useEventActions";
import { useExams } from "../../data/useExams";
import { useModules } from "../../data/useModules";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { usePlanning } from "../../data/usePlanning";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { useTodos } from "../../data/useTodos";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { moduleColor } from "../../lib/moduleColors";
import {
  selectPlannedWorkForDate,
  type PlannedWorkItem,
} from "../../lib/tasks";
import type { Exam, TimetableEvent } from "../../lib/types";
import type { StartableTask } from "../pomo/startForTask";
import { CalendarIcon } from "../icons";
import { EmptyState, Spinner } from "../ui/Feedback";
import { useConfirm } from "../ui/confirmContext";
import { EventCard } from "../schedule/EventCard";
import { ExamScheduleCard } from "../schedule/ExamScheduleCard";
import { PlannedStepCard } from "../schedule/PlannedStepCard";
import { PanelCard } from "./PanelCard";

export function SchedulePanel({
  todayStr,
  now,
  onGoToSchedule,
  onGoToExams,
  onStartPomo,
}: {
  todayStr: string;
  now: Date;
  onGoToSchedule: () => void;
  onGoToExams?: () => void;
  onStartPomo?: (task: StartableTask) => void;
}) {
  const { isGuest } = useGuest();
  const dayOfWeek = new Date(todayStr + "T12:00:00").getDay();
  const { events, loading } = useTimetableForDate(todayStr, dayOfWeek, !isGuest);
  const { exams } = useExams();
  const { todos, actions: todoActions } = useTodos({ includeCompleted: false });
  const spent = useAggregatedSpent();
  const { planning } = usePlanning();
  const modules = useModules();
  const actions = useEventActions();
  const { openEditTask, openTaskFocus } = useTaskEditor();
  const confirm = useConfirm();

  const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes(),
  ).padStart(2, "0")}`;

  const list = useMemo(() => (isGuest ? [] : (events ?? [])), [isGuest, events]);
  const todayExams = useMemo(
    () => exams.filter((exam) => exam.date === todayStr),
    [exams, todayStr],
  );
  const timeBlockedSteps = useMemo(
    () =>
      selectPlannedWorkForDate(
        todos ?? [],
        spent,
        todayStr,
        todayStr,
        planning.autoFillPlannedToMyDay,
      ).filter((item) => Boolean(item.plannedStartTime)),
    [todos, spent, todayStr, planning.autoFillPlannedToMyDay],
  );
  const moduleColorByName = useMemo(
    () =>
      new Map(
        modules.map((mod) => [mod.name, moduleColor(mod.name, mod.color)]),
      ),
    [modules],
  );
  const items = useMemo(() => {
    const combined: Array<
      | { kind: "exam"; exam: Exam; sortKey: string }
      | { kind: "event"; event: TimetableEvent; sortKey: string }
      | { kind: "planned"; item: PlannedWorkItem; sortKey: string }
    > = [
      ...todayExams.map((exam) => ({
        kind: "exam" as const,
        exam,
        sortKey: exam.time ?? "",
      })),
      ...list.map((event) => ({
        kind: "event" as const,
        event,
        sortKey: event.startTime,
      })),
      ...timeBlockedSteps.map((item) => ({
        kind: "planned" as const,
        item,
        sortKey: item.plannedStartTime ?? "",
      })),
    ];
    return combined.sort((a, b) => {
      const aUntimed = a.sortKey === "";
      const bUntimed = b.sortKey === "";
      if (aUntimed !== bUntimed) return aUntimed ? -1 : 1;
      if (a.sortKey !== b.sortKey) return a.sortKey.localeCompare(b.sortKey);
      if (a.kind !== b.kind) {
        const order = { exam: 0, event: 1, planned: 2 };
        return order[a.kind] - order[b.kind];
      }
      return 0;
    });
  }, [todayExams, list, timeBlockedSteps]);

  const handleOpenProject = (item: PlannedWorkItem) => {
    const todo = (todos ?? []).find((entry) => entry._id === item.taskId);
    if (todo) openTaskFocus(todo);
  };

  const doneCount = list.filter((event) => event.occurrence?.status === "done").length;

  const handleEditTodo = (event: TimetableEvent) => {
    if (event.occurrence?.linkedTodo) openEditTask(event.occurrence.linkedTodo);
  };

  const handleRemoveTodo = async (event: TimetableEvent) => {
    const ok = await confirm({
      title: "Remove the catch-up task?",
      message: `"${event.occurrence?.linkedTodo?.title ?? event.title}" will be deleted and the lecture marked as skipped.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    void actions.removeTodo(event._id, todayStr);
  };

  const badge =
    list.length > 0
      ? `${doneCount}/${list.length}`
      : todayExams.length > 0
        ? `${todayExams.length} ${todayExams.length === 1 ? "exam" : "exams"}`
        : timeBlockedSteps.length > 0
          ? `${timeBlockedSteps.length} ${timeBlockedSteps.length === 1 ? "step" : "steps"}`
          : undefined;

  return (
    <PanelCard
      title="schedule"
      icon={<CalendarIcon />}
      badge={badge}
      action={{ label: "full view", onClick: onGoToSchedule }}
      headerAction={
        <div className="flex items-center gap-1.5">
          <span className="rounded-lg bg-cream-100 px-2 py-1 text-[10px] font-bold text-stone-500">
            {currentTime}
          </span>
          <button
            type="button"
            onClick={() => navigateToSchedule({ view: "plan" })}
            className="rounded-lg border border-cream-200 bg-white px-2 py-1 text-[10px] font-bold text-stone-500 transition-colors hover:border-stone-300 hover:bg-cream-50"
          >
            Study plan
          </button>
        </div>
      }
    >
      {!isGuest && loading && events === undefined ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon />}
          title="No classes today"
          message="Import or add events in Settings → Timetable."
        />
      ) : (
        <div className="space-y-1">
          {items.map((item) => {
            if (item.kind === "exam") {
              return (
                <ExamScheduleCard
                  key={`exam-${item.exam._id}`}
                  exam={item.exam}
                  variant="compact"
                  onClick={onGoToExams}
                />
              );
            }
            if (item.kind === "event") {
              return (
                <EventCard
                  key={item.event._id}
                  event={item.event}
                  date={todayStr}
                  today={todayStr}
                  currentTime={currentTime}
                  variant="compact"
                  onToggleDone={() =>
                    void actions.toggleDone(
                      item.event._id,
                      todayStr,
                      item.event.occurrence?.status ?? "pending",
                    )
                  }
                  onAddTodo={() =>
                    void actions.addTodo(item.event._id, todayStr, todayStr)
                  }
                  onEditTodo={() => handleEditTodo(item.event)}
                  onRemoveTodo={() => void handleRemoveTodo(item.event)}
                  onSkip={() =>
                    void actions.setStatus(item.event._id, todayStr, "skipped")
                  }
                  onRestore={() =>
                    void actions.setStatus(item.event._id, todayStr, "pending")
                  }
                />
              );
            }
            return (
              <PlannedStepCard
                key={`planned-${item.item.key}`}
                item={item.item}
                variant="compact"
                isToday
                moduleColorHex={
                  item.item.moduleName
                    ? (moduleColorByName.get(item.item.moduleName) ??
                      moduleColor(item.item.moduleName))
                    : undefined
                }
                onToggleDone={() => {
                  if (item.item.kind === "subtask" && item.item.subTaskId) {
                    void todoActions.patchSubTask(
                      item.item.taskId,
                      item.item.subTaskId,
                      { done: !item.item.done },
                    );
                  } else {
                    void todoActions.complete(item.item.taskId, !item.item.done);
                  }
                }}
                onOpenProject={() => handleOpenProject(item.item)}
                onToggleMyDay={() => {
                  if (item.item.kind === "subtask" && item.item.subTaskId) {
                    void todoActions.setFocus(
                      item.item.taskId,
                      item.item.inMyDay ? undefined : todayStr,
                      {
                        subTaskId: item.item.subTaskId,
                        dismissDate: todayStr,
                      },
                    );
                  } else {
                    void todoActions.setFocus(
                      item.item.taskId,
                      item.item.inMyDay ? undefined : todayStr,
                    );
                  }
                }}
                onStartPomo={
                  onStartPomo
                    ? () =>
                        onStartPomo({
                          _id: item.item.taskId,
                          title: item.item.parentTitle ?? item.item.title,
                          moduleName: item.item.moduleName,
                          subTaskId: item.item.subTaskId,
                          subTaskName:
                            item.item.kind === "subtask"
                              ? item.item.title
                              : undefined,
                        })
                    : undefined
                }
              />
            );
          })}
        </div>
      )}
    </PanelCard>
  );
}
