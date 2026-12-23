import { useMemo } from "react";
import { useGuest } from "../../hooks/useGuestMode";
import { useEventActions } from "../../data/useEventActions";
import { useExams } from "../../data/useExams";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { useTaskEditor } from "../tasks/taskModalsContext";
import type { Exam, TimetableEvent } from "../../lib/types";
import { CalendarIcon } from "../icons";
import { EmptyState, Spinner } from "../ui/Feedback";
import { useConfirm } from "../ui/confirmContext";
import { EventCard } from "../schedule/EventCard";
import { ExamScheduleCard } from "../schedule/ExamScheduleCard";
import { PanelCard } from "./PanelCard";

export function SchedulePanel({
  todayStr,
  now,
  onGoToSchedule,
  onGoToExams,
}: {
  todayStr: string;
  now: Date;
  onGoToSchedule: () => void;
  onGoToExams?: () => void;
}) {
  const { isGuest } = useGuest();
  const dayOfWeek = new Date(todayStr + "T12:00:00").getDay();
  const { events, loading } = useTimetableForDate(todayStr, dayOfWeek, !isGuest);
  const { exams } = useExams();
  const actions = useEventActions();
  const { openEditTask } = useTaskEditor();
  const confirm = useConfirm();

  const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes(),
  ).padStart(2, "0")}`;

  const list = useMemo(() => (isGuest ? [] : (events ?? [])), [isGuest, events]);
  const todayExams = useMemo(
    () => exams.filter((exam) => exam.date === todayStr),
    [exams, todayStr],
  );
  const items = useMemo(() => {
    const combined: Array<
      | { kind: "exam"; exam: Exam; sortKey: string }
      | { kind: "event"; event: TimetableEvent; sortKey: string }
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
    ];
    return combined.sort((a, b) => {
      const aUntimed = a.sortKey === "";
      const bUntimed = b.sortKey === "";
      if (aUntimed !== bUntimed) return aUntimed ? -1 : 1;
      if (a.sortKey !== b.sortKey) return a.sortKey.localeCompare(b.sortKey);
      if (a.kind !== b.kind) return a.kind === "exam" ? -1 : 1;
      return 0;
    });
  }, [todayExams, list]);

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
        : undefined;

  return (
    <PanelCard
      title="schedule"
      icon={<CalendarIcon />}
      badge={badge}
      action={{ label: "full view", onClick: onGoToSchedule }}
      headerAction={
        <span className="rounded-lg bg-cream-100 px-2 py-1 text-[10px] font-bold text-stone-500">
          {currentTime}
        </span>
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
          {items.map((item) =>
            item.kind === "exam" ? (
              <ExamScheduleCard
                key={`exam-${item.exam._id}`}
                exam={item.exam}
                variant="compact"
                onClick={onGoToExams}
              />
            ) : (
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
            ),
          )}
        </div>
      )}
    </PanelCard>
  );
}
