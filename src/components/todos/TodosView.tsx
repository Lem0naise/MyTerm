import { useEffect, useMemo, useRef, useState } from "react";
import { useTodos } from "../../data/useTodos";
import { useModules } from "../../data/useModules";
import { useToast } from "../../data/toastContext";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { useConfirm } from "../ui/confirmContext";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import {
  DEFAULT_FILTER,
  filterPending,
  isFocusToday,
  normalizeFilter,
  selectMyDay,
  sortTodos,
  todoCounts,
  type FilterState,
} from "../../lib/tasks";
import type { BulkTodoEdit, Todo } from "../../lib/types";
import { Button } from "../ui/Button";
import { EmptyState, Spinner } from "../ui/Feedback";
import { PageHeader, PageShell } from "../ui/PageShell";
import { PlusIcon } from "../icons";
import { BulkActionBar } from "./BulkActionBar";
import { CompletedSection } from "./CompletedSection";
import { SortableTodoItem } from "./SortableTodoItem";
import { MyDaySection, TaskGroups } from "./TaskGroups";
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
}: {
  onStartPomo?: (task: import("../pomo/startForTask").StartableTask) => void;
}) {
  const { todos, actions } = useTodos({ includeCompleted: true });
  const modules = useModules();
  const { push } = useToast();
  const confirm = useConfirm();
  const { openCreateTask, openEditTask, openTaskFocus } = useTaskEditor();

  const today = useTodayLocal();
  const [filter, setFilter] = useState<FilterState>(loadFilter);
  const [search, setSearch] = useState("");
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDate, setBulkDate] = useState("");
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
  const counts = useMemo(() => todoCounts(todos, today), [todos, today]);
  const filteredPending = useMemo(
    () => filterPending(todos ?? [], filter, today, search),
    [todos, filter, today, search],
  );
  const myDay = useMemo(
    () => selectMyDay(filteredPending, today),
    [filteredPending, today],
  );
  const backlog = useMemo(() => {
    const myDayIds = new Set(myDay.map((todo) => todo._id));
    return sortTodos(
      filteredPending.filter((todo) => !myDayIds.has(todo._id)),
      filter.sort,
    );
  }, [filteredPending, myDay, filter.sort]);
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
    () => new Set([...myDay, ...backlog].map((todo) => todo._id)),
    [myDay, backlog],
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
    setSelected(new Set([...myDay, ...backlog].map((todo) => todo._id)));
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
    if (myDay.length === 0) return;
    void actions.bulkUpdate(myDay.map((todo) => ({ id: todo._id, focusDate: null })));
  };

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

  const renderRow = (
    todo: Todo,
    options: { isCatchup?: boolean; sortable?: boolean } = {},
  ) => (
    <SortableTodoItem
      key={todo._id}
      todo={todo}
      onOpen={() => openTaskFocus(todo)}
      onToggleDone={() => completeTodo(todo)}
      onEdit={() => openEditTask(todo)}
      onDelete={() => void deleteTodo(todo)}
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
    myDay.length === 0 &&
    backlog.length === 0;
  const showBacklog = backlogOpen || myDay.length === 0 || isFiltering;

  const clearFilters = () => {
    setSearch("");
    setFilter((prev) => ({
      ...prev,
      moduleFilter: "all",
      onlyHighPriority: false,
      onlyToday: false,
    }));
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
              <Button variant="primary" size="md" onClick={openCreateTask}>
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
        <EmptyState
          icon={
            <svg className="h-14 w-14 text-mint-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
          title="No tasks yet"
          message="Press N or use New to add your first task."
        />
      ) : (
        <>
          <MyDaySection
            items={myDay}
            today={today}
            renderRow={renderRow}
            onReorder={(updates) => void actions.reorderFocus(updates)}
            onClear={clearMyDay}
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

          {(backlog.length > 0 || myDay.length > 0) && (
            <div>
              <div className="flex items-center gap-2">
                {myDay.length > 0 ? (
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
    </PageShell>
  );
}
