import { useEventActions } from "../../data/useEventActions";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { useTaskEditor } from "../tasks/taskModalsContext";
import type { TimetableEvent } from "../../lib/types";
import { CalendarIcon } from "../icons";
import { EmptyState, Spinner } from "../ui/Feedback";
import { useConfirm } from "../ui/confirmContext";
import { EventCard } from "../schedule/EventCard";
import { PanelCard } from "./PanelCard";

export function SchedulePanel({
  todayStr,
  now,
  onGoToSchedule,
}: {
  todayStr: string;
  now: Date;
  onGoToSchedule: () => void;
}) {
  const dayOfWeek = new Date(todayStr + "T12:00:00").getDay();
  const { events, loading } = useTimetableForDate(todayStr, dayOfWeek);
  const actions = useEventActions();
  const { openEditTask } = useTaskEditor();
  const confirm = useConfirm();

  const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes(),
  ).padStart(2, "0")}`;

  const list = events ?? [];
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

  return (
    <PanelCard
      title="schedule"
      icon={<CalendarIcon />}
      badge={list.length > 0 ? `${doneCount}/${list.length}` : undefined}
      action={{ label: "full view", onClick: onGoToSchedule }}
      headerAction={
        <span className="rounded-lg bg-cream-100 px-2 py-1 text-[10px] font-bold text-stone-500">
          {currentTime}
        </span>
      }
    >
      {loading && events === undefined ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon />}
          title="No classes today"
          message="Import or add events in Settings → Timetable."
        />
      ) : (
        <div className="space-y-1">
          {list.map((event) => (
            <EventCard
              key={event._id}
              event={event}
              date={todayStr}
              today={todayStr}
              currentTime={currentTime}
              variant="compact"
              onToggleDone={() =>
                void actions.toggleDone(
                  event._id,
                  todayStr,
                  event.occurrence?.status ?? "pending",
                )
              }
              onAddTodo={() => void actions.addTodo(event._id, todayStr, todayStr)}
              onEditTodo={() => handleEditTodo(event)}
              onRemoveTodo={() => void handleRemoveTodo(event)}
              onSkip={() => void actions.setStatus(event._id, todayStr, "skipped")}
              onRestore={() =>
                void actions.setStatus(event._id, todayStr, "pending")
              }
            />
          ))}
        </div>
      )}
    </PanelCard>
  );
}
