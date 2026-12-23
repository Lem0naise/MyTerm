import { useEffect, useMemo, useState } from "react";
import { useGuest } from "../../hooks/useGuestMode";
import { readHashQueryParam } from "../../hooks/useHashTab";
import { useEventActions } from "../../data/useEventActions";
import { examInputToPatch, useExams } from "../../data/useExams";
import { useModules } from "../../data/useModules";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { useTodos } from "../../data/useTodos";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { addDaysLocal, startOfWeekLocal } from "../../lib/date";
import { formatCompactDuration } from "../../lib/duration";
import { renderLinkedText } from "../../lib/linkify";
import { computeProjectProgress } from "../../lib/tasks";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { STATUS_META } from "../../lib/timetableStatus";
import type { Exam, TimetableEvent } from "../../lib/types";
import { ExamForm } from "../settings/ExamManager";
import { Button } from "../ui/Button";
import { EmptyState, Spinner } from "../ui/Feedback";
import { Modal } from "../ui/Modal";
import { PageShell, PageHeader } from "../ui/PageShell";
import { useConfirm } from "../ui/confirmContext";
import { EventCard } from "./EventCard";
import { ExamScheduleCard } from "./ExamScheduleCard";
import { WeekNav } from "./WeekNav";
import { DayColumn } from "./DayColumn";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dateInfo(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00");
  return {
    dayOfWeek: d.getDay(),
    display: `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`,
  };
}

function weekDays(dateStr: string) {
  const monday = startOfWeekLocal(dateStr);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDaysLocal(monday, index);
    const day = new Date(date + "T12:00:00");
    return {
      date,
      dayOfWeek: day.getDay(),
      label: SHORT_DAYS[day.getDay()],
      dateNum: day.getDate(),
    };
  });
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function readDateParam(): string | null {
  const param = readHashQueryParam("date");
  return param && YMD_RE.test(param) ? param : null;
}

export function TodayView({
  onGoToTodos,
  onGoToExams,
}: {
  onGoToTodos: () => void;
  onGoToExams?: () => void;
}) {
  const { isGuest } = useGuest();
  const todayStr = useTodayLocal();
  // `null` means "follow today", so a tab left open moves to the new day.
  const [pickedDate, setPickedDate] = useState<string | null>(() => readDateParam());
  const selectedDate = pickedDate ?? todayStr;
  const [viewMode, setViewMode] = useState<"day" | "week">("week");
  const [selectedEvent, setSelectedEvent] = useState<{
    event: TimetableEvent;
    date: string;
  } | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [editingExam, setEditingExam] = useState(false);

  useEffect(() => {
    const syncDateParam = () => {
      const param = readDateParam();
      if (param) setPickedDate(param);
    };
    window.addEventListener("hashchange", syncDateParam);
    return () => window.removeEventListener("hashchange", syncDateParam);
  }, []);

  const info = dateInfo(selectedDate);
  const days = weekDays(selectedDate);
  const isToday = selectedDate === todayStr;
  const isFuture = selectedDate > todayStr;

  const { events, loading } = useTimetableForDate(
    selectedDate,
    info.dayOfWeek,
    !isGuest && viewMode === "day",
  );
  const { exams, actions: examActions } = useExams();
  const modules = useModules();
  const { todos } = useTodos({ includeCompleted: false });
  const spent = useAggregatedSpent();
  const actions = useEventActions();
  const { openEditTask, openTaskFocus } = useTaskEditor();
  const confirm = useConfirm();

  const selectedExam = useMemo(
    () => (selectedExamId ? exams.find((e) => e._id === selectedExamId) ?? null : null),
    [exams, selectedExamId],
  );

  const selectedExamLinkedTodos = useMemo(() => {
    if (!selectedExam) return [];
    return (todos ?? []).filter(
      (todo) =>
        !todo.completed &&
        (todo.examId === selectedExam._id ||
          (!todo.examId &&
            Boolean(selectedExam.moduleId) &&
            todo.moduleId === selectedExam.moduleId)),
    );
  }, [selectedExam, todos]);

  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const closeSheet = () => setSelectedEvent(null);
  const closeExamSheet = () => {
    setSelectedExamId(null);
    setEditingExam(false);
  };
  const openExamSheet = (exam: Exam) => {
    setSelectedExamId(exam._id);
    setEditingExam(false);
  };

  const handleToggleDone = (event: TimetableEvent, date: string) => {
    void actions.toggleDone(
      event._id,
      date,
      event.occurrence?.status ?? "pending",
    );
    closeSheet();
  };

  const handleAddTodo = (event: TimetableEvent, date: string) => {
    void actions.addTodo(event._id, date, todayStr);
    closeSheet();
  };

  const handleEditTodo = (event: TimetableEvent) => {
    if (event.occurrence?.linkedTodo) {
      openEditTask(event.occurrence.linkedTodo);
      closeSheet();
    }
  };

  const handleRemoveTodo = async (event: TimetableEvent, date: string) => {
    const ok = await confirm({
      title: "Remove the catch-up task?",
      message: `"${event.occurrence?.linkedTodo?.title ?? event.title}" will be deleted and the lecture marked as skipped.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    void actions.removeTodo(event._id, date);
    closeSheet();
  };

  const handleSkip = (event: TimetableEvent, date: string) => {
    void actions.setStatus(event._id, date, "skipped");
    closeSheet();
  };

  const handleRestore = (event: TimetableEvent, date: string) => {
    void actions.setStatus(event._id, date, "pending");
    closeSheet();
  };

  if (isGuest && exams.length === 0) {
    return (
      <PageShell width="md">
        <PageHeader
          title="schedule"
          actions={
            onGoToExams ? (
              <Button variant="secondary" size="sm" onClick={onGoToExams}>
                Exams
              </Button>
            ) : undefined
          }
        />
        <EmptyState
          title="Sign in to see your timetable"
          message="Import your university timetable to track classes and catch up on missed lectures."
          action={
            onGoToExams ? (
              <Button variant="primary" size="sm" onClick={onGoToExams}>
                Add an exam
              </Button>
            ) : undefined
          }
        />
      </PageShell>
    );
  }

  const list = isGuest ? [] : (events ?? []);
  const selectedDateExams = exams.filter((exam) => exam.date === selectedDate);
  const dayListItems: Array<
    | { kind: "exam"; exam: Exam; sortKey: string }
    | { kind: "event"; event: TimetableEvent; sortKey: string }
  > = [
    ...selectedDateExams.map((exam) => ({
      kind: "exam" as const,
      exam,
      sortKey: exam.time ?? "",
    })),
    ...list.map((event) => ({
      kind: "event" as const,
      event,
      sortKey: event.startTime,
    })),
  ].sort((a, b) => {
    const aUntimed = a.sortKey === "";
    const bUntimed = b.sortKey === "";
    if (aUntimed !== bUntimed) return aUntimed ? -1 : 1;
    if (a.sortKey !== b.sortKey) return a.sortKey.localeCompare(b.sortKey);
    if (a.kind !== b.kind) return a.kind === "exam" ? -1 : 1;
    return 0;
  });

  const doneCount = list.filter((e) => e.occurrence?.status === "done").length;
  const todoCount = list.filter((e) => e.occurrence?.status === "todo").length;
  const skippedCount = list.filter((e) => e.occurrence?.status === "skipped").length;
  const remaining = Math.max(0, list.length - doneCount - skippedCount - todoCount);

  const eventCardProps = (event: TimetableEvent, date: string) => ({
    event,
    date,
    today: todayStr,
    currentTime,
    onToggleDone: () => handleToggleDone(event, date),
    onAddTodo: () => handleAddTodo(event, date),
    onEditTodo: () => handleEditTodo(event),
    onRemoveTodo: () => void handleRemoveTodo(event, date),
    onSkip: () => handleSkip(event, date),
    onRestore: () => handleRestore(event, date),
  });

  return (
    <PageShell width="list">
      {isGuest && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
          Sign in to import university classes — your exams still show up here.
        </div>
      )}

      <WeekNav
        weekDays={days}
        selectedDate={selectedDate}
        todayStr={todayStr}
        onSelectDay={(date) => setPickedDate(date === todayStr ? null : date)}
        onPrevWeek={() => setPickedDate(addDaysLocal(selectedDate, -7))}
        onNextWeek={() => setPickedDate(addDaysLocal(selectedDate, 7))}
      />

      <PageHeader
        title={info.display}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            {isToday ? "Today" : isFuture ? "Upcoming" : "Past"}
            {todoCount > 0 && (
              <button
                type="button"
                onClick={onGoToTodos}
                className="font-bold text-amber-600 underline-offset-2 hover:underline"
              >
                · {todoCount} catch-up {todoCount === 1 ? "task" : "tasks"}
              </button>
            )}
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            {onGoToExams && (
              <Button variant="secondary" size="sm" onClick={onGoToExams}>
                Exams
              </Button>
            )}
            {!isToday && (
              <button
                type="button"
                onClick={() => setPickedDate(null)}
                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-500 transition-colors hover:bg-rose-100"
              >
                Today
              </button>
            )}
            <div className="flex rounded-lg bg-cream-100 p-1">
              {(["day", "week"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  className={`rounded-md px-3 py-1 text-xs font-bold transition-all ${
                    viewMode === mode
                      ? "bg-white text-stone-700 shadow-sm"
                      : "text-stone-400 hover:text-stone-600"
                  }`}
                >
                  {mode === "day" ? "List" : "Week"}
                </button>
              ))}
            </div>
          </div>
        }
      />

      {viewMode === "week" ? (
        <div className="overflow-x-auto pb-4">
          <div className="relative flex min-w-[700px] overflow-hidden rounded-xl border border-cream-200 bg-white">
            <div className="w-12 flex-shrink-0 border-r border-cream-100">
              <div className="h-10 border-b border-cream-200 bg-cream-50/60" />
              {Array.from({ length: 15 }, (_, i) => i + 8).map((hour) => (
                <div key={hour} className="relative h-[56px] border-b border-cream-50">
                  <span className="absolute -top-2 left-0 right-0 mx-1 bg-white text-center text-[9px] font-bold text-stone-400">
                    {String(hour).padStart(2, "0")}:00
                  </span>
                </div>
              ))}
            </div>
            {days.map((day) => (
              <DayColumn
                key={day.date}
                day={day}
                todayStr={todayStr}
                isSelected={day.date === selectedDate}
                currentTime={currentTime}
                exams={exams.filter((exam) => exam.date === day.date)}
                onSelectDay={(date) => setPickedDate(date === todayStr ? null : date)}
                onSelectEvent={(event) => setSelectedEvent({ event, date: day.date })}
                onSelectExam={openExamSheet}
              />
            ))}
          </div>
        </div>
      ) : !isGuest && loading && !events ? (
        <Spinner />
      ) : dayListItems.length === 0 ? (
        <EmptyState
          title={`No classes or exams ${isToday ? "today" : "on this day"}`}
          message="Import or add events in Settings → Timetable."
        />
      ) : (
        <>
          <div className="space-y-2">
            {dayListItems.map((item) =>
              item.kind === "exam" ? (
                <ExamScheduleCard
                  key={`exam-${item.exam._id}`}
                  exam={item.exam}
                  onClick={() => openExamSheet(item.exam)}
                />
              ) : (
                <EventCard
                  key={item.event._id}
                  {...eventCardProps(item.event, selectedDate)}
                />
              ),
            )}
          </div>
          {list.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-3 text-xs font-bold text-stone-400">
              <span className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${STATUS_META.done.dot}`} />
                {doneCount} done
              </span>
              <span className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${STATUS_META.todo.dot}`} />
                {todoCount} as tasks
              </span>
              <span className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${STATUS_META.pending.dot}`} />
                {remaining} remaining
              </span>
              {skippedCount > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${STATUS_META.skipped.dot}`} />
                  {skippedCount} skipped
                </span>
              )}
            </div>
          )}
        </>
      )}

      {selectedEvent && (
        <Modal
          onClose={closeSheet}
          title={new Date(selectedEvent.date + "T12:00:00").toLocaleDateString(
            "en-GB",
            {
              weekday: "short",
              month: "short",
              day: "numeric",
            },
          )}
          size="lg"
        >
          <EventCard
            {...eventCardProps(selectedEvent.event, selectedEvent.date)}
          />
          <div className="mt-4 flex justify-end">
            <Button variant="secondary" onClick={closeSheet}>
              Close
            </Button>
          </div>
        </Modal>
      )}

      {selectedExam && (
        <Modal
          onClose={closeExamSheet}
          title={new Date(selectedExam.date + "T12:00:00").toLocaleDateString(
            "en-GB",
            {
              weekday: "short",
              month: "short",
              day: "numeric",
            },
          )}
          size="md"
          footer={
            editingExam ? undefined : (
              <>
                <Button
                  variant="secondary"
                  onClick={() => setEditingExam(true)}
                >
                  Edit
                </Button>
                {onGoToExams && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      closeExamSheet();
                      onGoToExams();
                    }}
                  >
                    All exams
                  </Button>
                )}
                <Button variant="primary" onClick={closeExamSheet}>
                  Close
                </Button>
              </>
            )
          }
        >
          {editingExam ? (
            <ExamForm
              initial={selectedExam}
              modules={modules}
              showModuleSelect={modules.length > 0}
              onSubmit={(input) =>
                examActions.update(
                  selectedExam._id,
                  examInputToPatch(input, modules.length > 0),
                )
              }
              onCancel={() => setEditingExam(false)}
            />
          ) : (
            <div className="space-y-3">
              <ExamScheduleCard exam={selectedExam} variant="full" />

              {selectedExam.notes && (
                <div className="rounded-xl bg-cream-50 px-3 py-2 text-xs leading-relaxed text-stone-600">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Notes
                  </p>
                  <p className="whitespace-pre-wrap">
                    {renderLinkedText(selectedExam.notes)}
                  </p>
                </div>
              )}

              {selectedExamLinkedTodos.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Linked projects & tasks
                  </p>
                  {selectedExamLinkedTodos.map((todo) => {
                    const progress = computeProjectProgress(todo, spent);
                    return (
                      <button
                        key={todo._id}
                        type="button"
                        onClick={() => {
                          closeExamSheet();
                          openTaskFocus(todo);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg border border-cream-200 bg-white px-2.5 py-2 text-left transition-colors hover:border-lavender-200 hover:bg-lavender-50/40"
                      >
                        <span className="min-w-0 flex-1 truncate text-xs font-bold text-stone-700">
                          {todo.title}
                        </span>
                        {progress.progressPercent !== null && (
                          <span className="flex-shrink-0 rounded bg-mint-50 px-1.5 py-0.5 text-[10px] font-bold text-mint-600">
                            {progress.progressPercent}%
                          </span>
                        )}
                        {progress.estimateMinutes !== null && (
                          <span className="flex-shrink-0 text-[10px] font-bold text-stone-400">
                            {formatCompactDuration(progress.spentMinutes)} /{" "}
                            {formatCompactDuration(progress.estimateMinutes)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </PageShell>
  );
}
