import { useMemo } from "react";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { useTodos } from "../../data/useTodos";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { formatDuration } from "../../lib/duration";
import { sumTimetableMinutes } from "../../lib/timetableStatus";
import {
  computeProjectProgress,
  effectiveCategory,
  effectiveTodoEstimate,
  formatDue,
  groupHomeTasks,
  isFocusToday,
  isSnoozed,
  pickNextAction,
  selectCarryOverEntries,
  selectMyDayEntries,
  type AggregatedSpent,
  type MyDayEntry,
} from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import type { StartableTask } from "../pomo/startForTask";
import { CheckIcon, PlayIcon, SunIcon } from "../icons";
import { DailyCapacityBar } from "../todos/DailyCapacityBar";
import { CarryOverTray, MyDayGroupedEntries } from "../todos/MyDayList";
import { Badge, EmptyState, Spinner } from "../ui/Feedback";
import { useToast } from "../../data/toastContext";
import { PanelCard } from "./PanelCard";

const OVERLOAD_THRESHOLD = 12;
const GROUP_CAP = 5;

function ListIcon() {
  return (
    <svg className="w-4 h-4 text-lavender-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
    </svg>
  );
}

export function TasksPanel({
  todayStr,
  onGoToTodos,
  onStartPomo,
}: {
  todayStr: string;
  onGoToTodos: () => void;
  onStartPomo: (task: StartableTask) => void;
}) {
  const { todos, actions } = useTodos({ includeCompleted: false });
  const { planning } = usePlanning();
  const spent = useAggregatedSpent();
  const dayOfWeek = new Date(todayStr + "T12:00:00").getDay();
  const { events: todayEvents } = useTimetableForDate(todayStr, dayOfWeek);
  const classMinutesToday = useMemo(
    () => sumTimetableMinutes(todayEvents ?? []),
    [todayEvents],
  );
  const { push } = useToast();
  const { openCreateTask, openTaskFocus } = useTaskEditor();

  const visible = (todos ?? []).filter((todo) => !isSnoozed(todo, todayStr));
  const myDayEntries = selectMyDayEntries(
    visible,
    todayStr,
    planning.autoFillPlannedToMyDay,
  );
  const carryOverEntries = selectCarryOverEntries(visible, todayStr);
  const nextEntry = myDayEntries[0] ?? null;
  const fallbackNext = nextEntry ? null : pickNextAction(visible, todayStr);
  const groups = groupHomeTasks(visible, todayStr);
  const totalCount = (todos ?? []).length;
  const showNudge =
    totalCount >= OVERLOAD_THRESHOLD && myDayEntries.length === 0;

  const startPomo = (todo: Todo) => {
    onStartPomo({
      _id: todo._id,
      title: todo.title,
      moduleName: todo.moduleName,
    });
  };

  const complete = (todo: Todo) => {
    void actions.complete(todo._id, true);
    push("Task completed");
  };

  const toggleFocus = (todo: Todo) => {
    const focused = isFocusToday(todo, todayStr);
    void actions.setFocus(todo._id, focused ? undefined : todayStr);
  };

  const removeFromMyDay = (entry: MyDayEntry<Todo>) => {
    if (entry.kind === "subtask") {
      void actions.setFocus(entry.taskId, undefined, {
        subTaskId: entry.subTaskId,
        dismissDate: todayStr,
      });
    } else {
      void actions.setFocus(entry.taskId, undefined);
    }
  };

  const toCarryOverRefs = (entries: MyDayEntry<Todo>[]) =>
    entries.map((entry) => ({
      id: entry.taskId,
      subTaskId: entry.kind === "subtask" ? entry.subTaskId : undefined,
    }));

  const nextTask = nextEntry ? nextEntry.todo : fallbackNext;
  const nextSubTask =
    nextEntry && nextEntry.kind === "subtask" ? nextEntry.subTask : null;

  return (
    <PanelCard
      title="tasks"
      isFullHeight
      icon={<ListIcon />}
      badge={totalCount > 0 ? `${totalCount} open` : undefined}
      action={{ label: "all tasks", onClick: onGoToTodos }}
      headerAction={
        <button
          type="button"
          onClick={() => openCreateTask()}
          className="flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-500 transition-colors hover:bg-rose-100"
        >
          <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add
        </button>
      }
    >
      {todos === undefined ? (
        <Spinner />
      ) : visible.length === 0 && !nextTask ? (
        <EmptyState title="All caught up" message="Nothing urgent right now." />
      ) : (
        <div className="space-y-3">
          {showNudge && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
              <p className="text-xs font-bold text-amber-700">
                {totalCount} open tasks
              </p>
              <p className="mt-0.5 text-[11px] text-amber-600/80">
                Pick a few to focus on today and let the rest wait.
              </p>
              <button
                type="button"
                onClick={onGoToTodos}
                className="mt-2 rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-700 transition-colors hover:bg-amber-200"
              >
                Plan my day
              </button>
            </div>
          )}

          {nextTask && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-rose-500">
                Next up
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    nextSubTask
                      ? onStartPomo({
                          _id: nextTask._id,
                          title: nextTask.title,
                          moduleName: nextTask.moduleName,
                          subTaskId: nextSubTask.id,
                          subTaskName: nextSubTask.title,
                        })
                      : startPomo(nextTask)
                  }
                  title="Start a focus session"
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-rose-400 text-white shadow-sm transition-colors hover:bg-rose-500"
                >
                  <PlayIcon />
                </button>
                <button
                  type="button"
                  onClick={() => openTaskFocus(nextTask)}
                  className="min-w-0 flex-1 text-left"
                >
                  {nextSubTask ? (
                    <>
                      <span className="block truncate text-[10px] font-bold text-stone-400">
                        {nextTask.title}
                      </span>
                      <span className="block truncate text-sm font-semibold text-stone-700">
                        {nextSubTask.title}
                      </span>
                    </>
                  ) : (
                    <span className="block truncate text-sm font-semibold text-stone-700">
                      {nextTask.title}
                    </span>
                  )}
                </button>
                {nextTask.moduleName && (
                  <Badge tone="lavender" className="max-w-[80px] truncate">
                    {nextTask.moduleName}
                  </Badge>
                )}
                {!nextSubTask && (
                  <button
                    type="button"
                    onClick={() => toggleFocus(nextTask)}
                    aria-label={
                      isFocusToday(nextTask, todayStr)
                        ? "Remove from My Day"
                        : "Add to My Day"
                    }
                    className={`flex-shrink-0 rounded p-1 transition-colors ${
                      isFocusToday(nextTask, todayStr)
                        ? "text-amber-500 hover:bg-amber-100"
                        : "text-stone-300 hover:bg-amber-100 hover:text-amber-500"
                    }`}
                  >
                    <SunIcon filled={isFocusToday(nextTask, todayStr)} />
                  </button>
                )}
              </div>
            </div>
          )}

          {(myDayEntries.length > 0 || carryOverEntries.length > 0) && (
            <div className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-2.5">
              <div className="flex items-center gap-1.5">
                <SunIcon filled className="h-3.5 w-3.5 text-amber-500" />
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  My Day
                </p>
                {myDayEntries.length > 0 && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">
                    {myDayEntries.length}
                  </span>
                )}
              </div>

              {myDayEntries.length > 0 && (
                <DailyCapacityBar
                  entries={myDayEntries}
                  spent={spent}
                  today={todayStr}
                  classMinutesToday={classMinutesToday}
                  compact
                />
              )}

              {carryOverEntries.length > 0 && (
                <CarryOverTray
                  entries={carryOverEntries}
                  compact
                  onMoveAll={() =>
                    void actions.carryOverFocus(
                      "move_to_today",
                      todayStr,
                      toCarryOverRefs(carryOverEntries),
                    )
                  }
                  onDismissAll={() =>
                    void actions.carryOverFocus(
                      "dismiss",
                      todayStr,
                      toCarryOverRefs(carryOverEntries),
                    )
                  }
                  onMoveItem={(entry) =>
                    void actions.carryOverFocus(
                      "move_to_today",
                      todayStr,
                      toCarryOverRefs([entry]),
                    )
                  }
                  onDismissItem={(entry) =>
                    void actions.carryOverFocus(
                      "dismiss",
                      todayStr,
                      toCarryOverRefs([entry]),
                    )
                  }
                  onOpenTask={openTaskFocus}
                />
              )}

              {myDayEntries.length > 0 && (
                <MyDayGroupedEntries
                  entries={myDayEntries}
                  spent={spent}
                  compact
                  renderStandaloneRow={(todo) => (
                    <TodoRow
                      todo={todo}
                      todayStr={todayStr}
                      spent={spent}
                      onComplete={() => complete(todo)}
                      onStartPomo={() => startPomo(todo)}
                      onToggleFocus={() => toggleFocus(todo)}
                      onOpen={() => openTaskFocus(todo)}
                    />
                  )}
                  onOpenTask={openTaskFocus}
                  onToggleTaskDone={complete}
                  onToggleSubTaskDone={(todo, subTaskId, done) =>
                    void actions.patchSubTask(todo._id, subTaskId, { done })
                  }
                  onRemoveFromMyDay={removeFromMyDay}
                  onStartPomo={onStartPomo}
                />
              )}
            </div>
          )}

          {groups.map((group) => (
            <TodoGroup
              key={group.label}
              label={group.label}
              labelColor={group.labelColor}
              bgFade={group.bgFade}
              todos={group.items}
              todayStr={todayStr}
              spent={spent}
              onComplete={complete}
              onStartPomo={startPomo}
              onToggleFocus={toggleFocus}
              onOpen={openTaskFocus}
              onMore={group.items.length > GROUP_CAP ? onGoToTodos : undefined}
            />
          ))}
        </div>
      )}
    </PanelCard>
  );
}

function TodoGroup({
  label,
  labelColor,
  bgFade,
  todos,
  todayStr,
  spent,
  onComplete,
  onStartPomo,
  onToggleFocus,
  onOpen,
  onMore,
  forceAll,
}: {
  label: string;
  labelColor: string;
  bgFade: string;
  todos: Todo[];
  todayStr: string;
  spent: AggregatedSpent;
  onComplete: (todo: Todo) => void;
  onStartPomo: (todo: Todo) => void;
  onToggleFocus: (todo: Todo) => void;
  onOpen: (todo: Todo) => void;
  onMore?: () => void;
  forceAll?: boolean;
}) {
  const shown = forceAll ? todos : todos.slice(0, GROUP_CAP);
  const hidden = todos.length - shown.length;

  return (
    <div className={`rounded-xl border border-cream-200 p-2.5 ${bgFade || "bg-cream-50/30"}`}>
      <p className={`mb-2 text-[10px] font-bold uppercase tracking-wider ${labelColor}`}>
        {label}
      </p>
      <div className="space-y-1">
        {shown.map((todo) => (
          <TodoRow
            key={todo._id}
            todo={todo}
            todayStr={todayStr}
            spent={spent}
            onComplete={() => onComplete(todo)}
            onStartPomo={() => onStartPomo(todo)}
            onToggleFocus={() => onToggleFocus(todo)}
            onOpen={() => onOpen(todo)}
          />
        ))}
      </div>
      {onMore && hidden > 0 && (
        <button
          type="button"
          onClick={onMore}
          className="mt-1.5 text-[10px] font-bold text-stone-400 transition-colors hover:text-stone-600"
        >
          +{hidden} more
        </button>
      )}
    </div>
  );
}

function TodoRow({
  todo,
  todayStr,
  spent,
  onComplete,
  onStartPomo,
  onToggleFocus,
  onOpen,
}: {
  todo: Todo;
  todayStr: string;
  spent: AggregatedSpent;
  onComplete: () => void;
  onStartPomo: () => void;
  onToggleFocus: () => void;
  onOpen: () => void;
}) {
  const due = todo.dueDate ? formatDue(todo.dueDate) : null;
  const isProject = effectiveCategory(todo) === "project";
  const progress = computeProjectProgress(todo, spent);
  const effectiveEst = effectiveTodoEstimate(todo);
  const focused = isFocusToday(todo, todayStr);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (!target.closest("button, a, input, textarea, select")) onOpen();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={`flex cursor-pointer flex-col gap-1 rounded-lg border px-2.5 py-1.5 transition-all ${
        todo.highPriority
          ? "border-rose-100 bg-rose-50"
          : isProject
            ? "border-rose-100/60 bg-rose-50/30"
            : "border-cream-200 bg-white"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onComplete}
          aria-label={`Complete ${todo.title}`}
          className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border border-stone-300 bg-white transition-colors hover:border-mint-400"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-stone-700">{todo.title}</p>
        </div>
        {!todo.completed && progress.allStepsDone && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onComplete();
            }}
            className="inline-flex flex-shrink-0 items-center gap-1 rounded-md bg-mint-500 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs transition-colors hover:bg-mint-600"
          >
            <CheckIcon className="h-2.5 w-2.5" />
            Complete
          </button>
        )}
        {todo.moduleName && (
          <Badge tone="lavender" className="max-w-[80px] truncate">
            {todo.moduleName}
          </Badge>
        )}
        {progress.spentMinutes > 0 && !effectiveEst && (
          <span className="flex-shrink-0 text-[9px] font-bold text-mint-600">
            {formatDuration(progress.spentMinutes)}
          </span>
        )}
        {effectiveEst ? (
          <span
            className="flex-shrink-0 rounded bg-stone-100 px-1 py-0.5 text-[9px] font-bold text-stone-500"
            title="Estimated effort"
          >
            {progress.spentMinutes > 0
              ? `${formatDuration(progress.spentMinutes)} / ${formatDuration(effectiveEst)}`
              : formatDuration(effectiveEst)}
          </span>
        ) : null}
        {due && (
          <span
            className={`flex-shrink-0 text-[10px] font-bold ${
              due.overdue ? "text-rose-500" : due.today ? "text-rose-400" : "text-stone-400"
            }`}
          >
            {due.text}
          </span>
        )}
        <button
          type="button"
          onClick={onStartPomo}
          aria-label={`Start a focus session for ${todo.title}`}
          className="flex-shrink-0 rounded p-1 text-stone-300 transition-colors hover:bg-rose-50 hover:text-rose-500"
        >
          <PlayIcon />
        </button>
        <button
          type="button"
          onClick={onToggleFocus}
          aria-label={focused ? "Remove from My Day" : "Add to My Day"}
          className={`flex-shrink-0 rounded p-1 transition-colors ${
            focused
              ? "text-amber-500 hover:bg-amber-100"
              : "text-stone-300 hover:bg-amber-100 hover:text-amber-500"
          }`}
        >
          <SunIcon filled={focused} />
        </button>
      </div>
      {(isProject || progress.totalSteps > 0) &&
        progress.progressPercent !== null && (
          <div className="flex items-center gap-2 pl-6.5">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-rose-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progress.allStepsDone ? "bg-mint-500" : "bg-rose-300"
                }`}
                style={{ width: `${progress.progressPercent}%` }}
              />
            </div>
            <span
              className={`flex-shrink-0 text-right text-[9px] font-bold ${
                progress.allStepsDone ? "text-mint-600" : "text-rose-400"
              }`}
            >
              {progress.totalSteps > 0
                ? `${progress.completedSteps}/${progress.totalSteps} · `
                : ""}
              {progress.progressPercent}%
            </span>
          </div>
        )}
    </div>
  );
}
