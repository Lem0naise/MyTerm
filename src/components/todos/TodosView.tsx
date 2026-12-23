import { useEffect, useMemo, useRef, useState } from "react";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { useTodos } from "../../data/useTodos";
import { useModules } from "../../data/useModules";
import { useToast } from "../../data/toastContext";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { useConfirm } from "../ui/confirmContext";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { sumTimetableMinutes } from "../../lib/timetableStatus";
import {
  DEFAULT_FILTER,
  computeBehindSchedule,
  filterPending,
  isFocusToday,
  normalizeFilter,
  selectCarryOverEntries,
  selectMyDayEntries,
  sortTodos,
  todoCounts,
  type ExamCountdown,
  type FilterState,
  type MyDayEntry,
} from "../../lib/tasks";
import type { BulkTodoEdit, Todo } from "../../lib/types";
import { Button } from "../ui/Button";
import { EmptyState, Spinner } from "../ui/Feedback";
import { PageHeader, PageShell } from "../ui/PageShell";
import { PlusIcon } from "../icons";
import { BehindScheduleSection } from "./BehindScheduleSection";
import { BulkActionBar } from "./BulkActionBar";
import { CompletedSection } from "./CompletedSection";
import { ExamCountdownBanner } from "./ExamCountdownBanner";
import { RescheduleModal } from "./RescheduleModal";
import { SortableTodoItem } from "./SortableTodoItem";
import { MyDaySection, TaskGroups, type RowOptions } from "./TaskGroups";
import { TaskToolbar } from "./TaskToolbar";

const FILTER_KEY = "unitrack:filter";

function loadFilter(): FilterState {
  try {
    const raw = localStorage.getItem(FILTER_KEY);
    if (raw) return normalizeFilter(JSON.parse(raw));
  } catch {
    // Ignore malformed filter preferences
  }
  return DEFAULT_FILTER;
}

export function TodosView({
  onStartPomo,
  onGoToExams,
}: {
  onStartPomo?: (task: import("../pomo/startForTask").StartableTask) => void;
  onGoToExams?: () => void;
}) {
  const { todos, actions } = useTodos({ includeCompleted: true });
  const { planning } = usePlanning();
  const spent = useAggregatedSpent();
  const modules = useModules();
  const { push } = useToast();
  const confirm = useConfirm();
  const { openCreateTask, openEditTask, openTaskFocus } = useTaskEditor();

  const today = useTodayLocal();
  const dayOfWeek = new Date(today + "T12:00:00").getDay();
  const { events: todayEvents } = useTimetableForDate(today, dayOfWeek);
  const classMinutesToday = useMemo(
    () => sumTimetableMinutes(todayEvents ?? []),
    [todayEvents],
  );
  const [filter, setFilter] = useState<FilterState>(loadFilter);
  const [search, setSearch] = useState("");
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDate, setBulkDate] = useState("");
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    open: boolean;
    taskId?: string;
  }>({ open: false });
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(filter));
    } catch {
      // Storage can be unavailable; the filter still works for the session.
    }
  }, [filter]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === "/" && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "Escape" && selectMode) {
        setSelectMode(false);
        setSelected(new Set());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectMode]);

  const pendingAll = useMemo(
    () => (todos ?? []).filter((todo) => !todo.completed),
    [todos],
  );
  const counts = useMemo(
    () => todoCounts(todos, today, planning.autoFillPlannedToMyDay),
    [todos, today, planning.autoFillPlannedToMyDay],
  );
  const filteredPending = useMemo(
    () => filterPending(todos ?? [], filter, today, search),
    [todos, filter, today, search],
  );
  const myDayEntries = useMemo(
    () =>
      selectMyDayEntries(
        filteredPending,
        today,
        planning.autoFillPlannedToMyDay,
      ),
    [filteredPending, today, planning.autoFillPlannedToMyDay],
  );
  const carryOverEntries = useMemo(
    () => selectCarryOverEntries(pendingAll, today),
    [pendingAll, today],
  );
  const behindSchedule = useMemo(
    () => computeBehindSchedule(pendingAll, today),
    [pendingAll, today],
  );
  // Only exclude standalone whole-task My Day items from backlog so parent
  // projects with a few steps in My Day stay reachable in All tasks.
  const backlog = useMemo(() => {
    const myDayTaskIds = new Set(
      myDayEntries
        .filter((entry) => entry.kind === "task")
        .map((entry) => entry.taskId),
    );
    return sortTodos(
      filteredPending.filter((todo) => !myDayTaskIds.has(todo._id)),
      filter.sort,
    );
  }, [filteredPending, myDayEntries, filter.sort]);
  const done = useMemo(
    () =>
      (todos ?? [])
        .filter((todo) => todo.completed)
        .sort(
          (a, b) =>
            (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt),
        ),
    [todos],
  );
  const availableModules = useMemo(() => {
    const used = new Set(pendingAll.map((todo) => todo.moduleId));
    return modules.filter(
      (module) =>
        used.has(module._id) ||
        (filter.moduleFilter !== "all" && module._id === filter.moduleFilter),
    );
  }, [modules, pendingAll, filter.moduleFilter]);

  const visibleIds = useMemo(
    () =>
      new Set([
        ...myDayEntries.map((entry) => entry.taskId),
        ...backlog.map((todo) => todo._id),
      ]),
    [myDayEntries, backlog],
  );
  const visibleSelected = useMemo(() => {
    if (selected.size === 0) return selected;
    const next = new Set<string>();
    for (const id of selected) {
      if (visibleIds.has(id)) next.add(id);
    }
    return next;
  }, [selected, visibleIds]);

  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectMode(true);
    setSelected(
      new Set([
        ...myDayEntries.map((entry) => entry.taskId),
        ...backlog.map((todo) => todo._id),
      ]),
    );
  };

  const applyToSelected = (fields: Omit<BulkTodoEdit, "id">) => {
    const ids = [...visibleSelected];
    if (ids.length === 0) return;
    void actions.bulkUpdate(ids.map((id) => ({ id, ...fields })));
  };

  const deleteSelected = async () => {
    const ids = [...visibleSelected];
    if (ids.length === 0) return;
    const ok = await confirm({
      title: `Delete ${ids.length} task${ids.length === 1 ? "" : "s"}?`,
      message: "This cannot be undone. Linked lectures will be marked as skipped.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    await actions.bulkRemove(ids);
    exitSelect();
  };

  const clearMyDay = () => {
    if (myDayEntries.length === 0) return;
    const taskEdits = myDayEntries
      .filter((entry) => entry.kind === "task")
      .map((entry) => ({ id: entry.taskId, focusDate: null }));
    if (taskEdits.length > 0) {
      void actions.bulkUpdate(taskEdits);
    }
    for (const entry of myDayEntries) {
      if (entry.kind === "subtask") {
        void actions.setFocus(entry.taskId, undefined, {
          subTaskId: entry.subTaskId,
          dismissDate: today,
        });
      }
    }
  };

  const removeFromMyDay = (entry: MyDayEntry<Todo>) => {
    if (entry.kind === "subtask") {
      void actions.setFocus(entry.taskId, undefined, {
        subTaskId: entry.subTaskId,
        dismissDate: today,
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

  const completeTodo = (todo: Todo) => {
    void actions.complete(todo._id, true);
    push("Task completed");
  };

  const deleteTodo = async (todo: Todo) => {
    const ok = await confirm({
      title: "Delete task?",
      message: `"${todo.title}" will be removed. A linked lecture will be marked as skipped.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (ok) await actions.remove(todo._id);
  };

  const renderRow = (todo: Todo, options: RowOptions = {}) => (
    <SortableTodoItem
      key={todo._id}
      todo={todo}
      spent={spent}
      onOpen={() => openTaskFocus(todo)}
      onToggleDone={() => completeTodo(todo)}
      onEdit={() => openEditTask(todo)}
      onDelete={() => void deleteTodo(todo)}
      dragHandleProps={options.dragHandleProps}
      isCatchup={options.isCatchup}
      isFocus={isFocusToday(todo, today)}
      onToggleFocus={() =>
        void actions.setFocus(
          todo._id,
          isFocusToday(todo, today) ? undefined : today,
        )
      }
      onSnooze={(until) => void actions.snooze(todo._id, until)}
      onStartPomo={
        onStartPomo
          ? () =>
              onStartPomo({
                _id: todo._id,
                title: todo.title,
                moduleName: todo.moduleName,
              })
          : undefined
      }
      selectable={selectMode}
      selected={visibleSelected.has(todo._id)}
      onSelect={() => toggleSelect(todo._id)}
      sortable={options.sortable}
    />
  );

  const isFiltering =
    search.trim().length > 0 ||
    filter.moduleFilter !== "all" ||
    filter.onlyHighPriority ||
    filter.onlyToday;
  const noneAtAll = pendingAll.length === 0 && done.length === 0;
  const noMatches =
    !noneAtAll &&
    pendingAll.length > 0 &&
    myDayEntries.length === 0 &&
    backlog.length === 0;
  const showBacklog =
    backlogOpen || myDayEntries.length === 0 || isFiltering;

  const clearFilters = () => {
    setSearch("");
    setFilter((prev) => ({
      ...prev,
      moduleFilter: "all",
      onlyHighPriority: false,
      onlyToday: false,
    }));
  };

  const handleSelectExam = (exam: ExamCountdown) => {
    if (exam.moduleId) {
      setFilter((prev) => ({
        ...prev,
        moduleFilter: prev.moduleFilter === exam.moduleId ? "all" : exam.moduleId!,
      }));
      return;
    }
    const linkedProjects = pendingAll.filter(
      (todo) => todo.category === "project" && todo.examId === exam.examId,
    );
    if (linkedProjects.length > 0) {
      openTaskFocus(linkedProjects[0]);
    }
  };

  return (
    <PageShell width="wide">
      <PageHeader
        title="tasks"
        subtitle={
          todos === undefined
            ? "Loading…"
            : `${counts.pending} open · ${counts.myDay} in My Day · ${counts.completed} done`
        }
        actions={
          selectMode ? (
            <>
              <Button variant="secondary" size="md" onClick={selectAll}>
                Select all
              </Button>
              <Button variant="primary" size="md" onClick={exitSelect}>
                Done ({visibleSelected.size})
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setSelectMode(true)}
              >
                Select
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => openCreateTask()}
              >
                <PlusIcon className="h-4 w-4" />
                New
                <span className="ml-1 hidden text-[10px] uppercase opacity-60 sm:inline">
                  N
                </span>
              </Button>
            </>
          )
        }
      />

      <div className="mb-3">
        <TaskToolbar
          filter={filter}
          onChange={setFilter}
          modules={availableModules}
          search={search}
          onSearch={setSearch}
          searchRef={searchRef}
        />
      </div>

      {todos === undefined ? (
        <Spinner />
      ) : noneAtAll ? (
        <>
          <ExamCountdownBanner
            today={today}
            onSelectExam={handleSelectExam}
            onGoToExams={onGoToExams}
            className="mb-4"
          />
          <EmptyState
            icon={
              <svg className="h-14 w-14 text-mint-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
            title="No tasks yet"
            message="Press N or use New to add your first task."
          />
        </>
      ) : (
        <>
          <ExamCountdownBanner
            today={today}
            onSelectExam={handleSelectExam}
            onGoToExams={onGoToExams}
            className="mb-4"
          />
          <MyDaySection
            entries={myDayEntries}
            carryOver={carryOverEntries}
            spent={spent}
            today={today}
            classMinutesToday={classMinutesToday}
            renderRow={renderRow}
            onReorder={(updates) => void actions.reorderFocus(updates)}
            onClear={clearMyDay}
            onOpenTask={openTaskFocus}
            onToggleTaskDone={completeTodo}
            onToggleSubTaskDone={(todo, subTaskId, nextDone) =>
              void actions.patchSubTask(todo._id, subTaskId, { done: nextDone })
            }
            onRemoveFromMyDay={removeFromMyDay}
            onStartPomo={onStartPomo}
            onCarryOverMoveAll={() =>
              void actions.carryOverFocus(
                "move_to_today",
                today,
                toCarryOverRefs(carryOverEntries),
              )
            }
            onCarryOverDismissAll={() =>
              void actions.carryOverFocus(
                "dismiss",
                today,
                toCarryOverRefs(carryOverEntries),
              )
            }
            onCarryOverMoveItem={(entry) =>
              void actions.carryOverFocus(
                "move_to_today",
                today,
                toCarryOverRefs([entry]),
              )
            }
            onCarryOverDismissItem={(entry) =>
              void actions.carryOverFocus(
                "dismiss",
                today,
                toCarryOverRefs([entry]),
              )
            }
          />

          <BehindScheduleSection
            summary={behindSchedule}
            todos={pendingAll}
            today={today}
            onOpenTodo={openTaskFocus}
            onToggleSubTaskDone={(todoId, subTaskId) =>
              void actions.patchSubTask(todoId, subTaskId, { done: true })
            }
            onAddSubTaskToMyDay={(todoId, subTaskId) =>
              void actions.setFocus(todoId, today, { subTaskId })
            }
            onReschedule={(taskId) =>
              setRescheduleTarget({ open: true, taskId })
            }
          />

          {noMatches && (
            <EmptyState
              title="No matching tasks"
              message="Try adjusting your search or active filters."
              action={
                isFiltering ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          )}

          {(backlog.length > 0 || myDayEntries.length > 0) && (
            <div>
              <div className="flex items-center gap-2">
                {myDayEntries.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setBacklogOpen((open) => !open)}
                    aria-expanded={showBacklog}
                    className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-400 transition-colors hover:text-stone-600"
                  >
                    <svg
                      className={`h-3 w-3 transition-transform ${showBacklog ? "rotate-90" : ""}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={3}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                    All tasks
                    <span className="rounded bg-cream-200 px-1.5 py-0.5 text-[10px] text-stone-500">
                      {backlog.length}
                    </span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-400">
                    All tasks
                    <span className="rounded bg-cream-200 px-1.5 py-0.5 text-[10px] text-stone-500">
                      {backlog.length}
                    </span>
                  </div>
                )}
                {backlog.length === 0 && (
                  <span className="text-xs font-medium text-stone-400">
                    {search ? "No matches" : "Nothing else waiting"}
                  </span>
                )}
              </div>
              {showBacklog && backlog.length > 0 && (
                <div className="mt-3">
                  <TaskGroups
                    groupBy={filter.groupBy}
                    items={backlog}
                    modules={modules}
                    renderRow={renderRow}
                    onReorder={(updates) => void actions.reorder(updates)}
                    manualSort={filter.sort === "manual"}
                  />
                </div>
              )}
            </div>
          )}

          <div className="mt-4">
            <CompletedSection
              items={done}
              showCompleted={filter.showCompleted}
              onToggleShow={() =>
                setFilter({ ...filter, showCompleted: !filter.showCompleted })
              }
              onOpen={openTaskFocus}
              onToggleDone={(todo) => void actions.complete(todo._id, false)}
            />
          </div>
        </>
      )}

      {selectMode && (
        <BulkActionBar
          selectedCount={visibleSelected.size}
          bulkDate={bulkDate}
          onBulkDateChange={setBulkDate}
          onApply={applyToSelected}
          onDelete={() => void deleteSelected()}
          onExit={exitSelect}
        />
      )}

      {rescheduleTarget.open && (
        <RescheduleModal
          initialTaskId={rescheduleTarget.taskId}
          today={today}
          onClose={() => setRescheduleTarget({ open: false })}
        />
      )}
    </PageShell>
  );
}
