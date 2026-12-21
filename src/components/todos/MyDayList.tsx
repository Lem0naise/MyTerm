import { useState, type ReactNode } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { formatDuration } from "../../lib/duration";
import {
  computeProjectProgress,
  formatShortDate,
  subTaskSpentKey,
  type AggregatedSpent,
  type MyDayEntry,
} from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import type { StartableTask } from "../pomo/startForTask";
import {
  CaretIcon,
  CheckIcon,
  CloseIcon,
  ExternalLinkIcon,
  GripIcon,
  PlayIcon,
  SunIcon,
} from "../icons";

type SubTaskEntry = Extract<MyDayEntry<Todo>, { kind: "subtask" }>;
type TaskEntry = Extract<MyDayEntry<Todo>, { kind: "task" }>;

type MyDayBlock =
  | { kind: "task"; id: string; entry: TaskEntry }
  | { kind: "project"; id: string; todo: Todo; entries: SubTaskEntry[] };

function groupMyDayBlocks(entries: MyDayEntry<Todo>[]): MyDayBlock[] {
  const blocks: MyDayBlock[] = [];
  const projectBlockById = new Map<string, Extract<MyDayBlock, { kind: "project" }>>();

  for (const entry of entries) {
    if (entry.kind === "task") {
      blocks.push({ kind: "task", id: `task:${entry.taskId}`, entry });
      continue;
    }
    const existing = projectBlockById.get(entry.taskId);
    if (existing) {
      existing.entries.push(entry);
    } else {
      const block: Extract<MyDayBlock, { kind: "project" }> = {
        kind: "project",
        id: `project:${entry.taskId}`,
        todo: entry.todo,
        entries: [entry],
      };
      projectBlockById.set(entry.taskId, block);
      blocks.push(block);
    }
  }
  return blocks;
}

function safeLinkUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export function CarryOverTray({
  entries,
  compact = false,
  onMoveAll,
  onDismissAll,
  onMoveItem,
  onDismissItem,
  onOpenTask,
}: {
  entries: MyDayEntry<Todo>[];
  compact?: boolean;
  onMoveAll: () => void;
  onDismissAll: () => void;
  onMoveItem: (entry: MyDayEntry<Todo>) => void;
  onDismissItem: (entry: MyDayEntry<Todo>) => void;
  onOpenTask: (todo: Todo) => void;
}) {
  const [expanded, setExpanded] = useState(!compact && entries.length <= 5);
  if (entries.length === 0) return null;

  return (
    <div
      className={`rounded-xl border border-amber-200/90 bg-amber-50/70 ${
        compact ? "p-2" : "mb-2.5 px-3 py-2"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <CaretIcon open={expanded} className="h-3 w-3 text-amber-600" />
          <span
            className={`font-bold text-amber-800 ${
              compact ? "text-[11px]" : "text-xs"
            }`}
          >
            {entries.length} unfinished from earlier
          </span>
        </button>
        <div className="flex flex-shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onMoveAll}
            className="rounded-lg bg-amber-200/80 px-2 py-1 text-[10px] font-bold text-amber-900 transition-colors hover:bg-amber-300/80"
          >
            Move all to today
          </button>
          <button
            type="button"
            onClick={onDismissAll}
            className="rounded-lg px-2 py-1 text-[10px] font-bold text-amber-700/80 transition-colors hover:bg-amber-100 hover:text-amber-900"
          >
            Dismiss all
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-2 space-y-1 border-t border-amber-200/60 pt-2">
          {entries.map((entry) => {
            const originDate =
              entry.kind === "subtask"
                ? entry.subTask.focusDate
                : entry.todo.focusDate;
            const label =
              entry.kind === "subtask"
                ? `${entry.todo.title} → ${entry.subTask.title}`
                : entry.todo.title;

            return (
              <div
                key={entry.key}
                className="flex items-center gap-2 rounded-lg bg-white/80 px-2 py-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onOpenTask(entry.todo)}
                  className="min-w-0 flex-1 truncate text-left font-medium text-stone-700 hover:text-stone-900"
                  title={label}
                >
                  {entry.kind === "subtask" ? (
                    <>
                      <span className="text-stone-400">{entry.todo.title} → </span>
                      <span className="font-semibold text-stone-700">
                        {entry.subTask.title}
                      </span>
                    </>
                  ) : (
                    <span className="font-semibold">{entry.todo.title}</span>
                  )}
                </button>
                {originDate && (
                  <span className="flex-shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                    {formatShortDate(originDate)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onMoveItem(entry)}
                  title="Move to today"
                  aria-label={`Move ${label} to today`}
                  className="flex-shrink-0 rounded-md p-1 text-amber-600 transition-colors hover:bg-amber-100 hover:text-amber-800"
                >
                  <SunIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDismissItem(entry)}
                  title="Dismiss"
                  aria-label={`Dismiss ${label}`}
                  className="flex-shrink-0 rounded-md p-1 text-stone-400 transition-colors hover:bg-rose-50 hover:text-rose-500"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProjectMyDayCard({
  block,
  spent,
  compact,
  dragHandleProps,
  onOpenTask,
  onToggleTaskDone,
  onToggleSubTaskDone,
  onRemoveFromMyDay,
  onStartPomo,
}: {
  block: Extract<MyDayBlock, { kind: "project" }>;
  spent?: AggregatedSpent;
  compact: boolean;
  dragHandleProps?: Record<string, unknown>;
  onOpenTask: (todo: Todo) => void;
  onToggleTaskDone: (todo: Todo) => void;
  onToggleSubTaskDone: (todo: Todo, subTaskId: string, done: boolean) => void;
  onRemoveFromMyDay: (entry: MyDayEntry<Todo>) => void;
  onStartPomo?: (task: StartableTask) => void;
}) {
  const { todo, entries } = block;
  const progress = computeProjectProgress(todo, spent);

  return (
    <div
      className={`rounded-xl border border-rose-100/90 bg-white/95 shadow-xs ${
        compact ? "p-2" : "px-3 py-2.5"
      }`}
    >
      <div className="flex items-center gap-2">
        {dragHandleProps && (
          <div
            {...dragHandleProps}
            data-no-open
            aria-label={`Reorder ${todo.title}`}
            className="cursor-grab touch-none p-0.5 -ml-1 text-stone-300 hover:text-stone-500 active:cursor-grabbing"
          >
            <GripIcon />
          </div>
        )}
        <button
          type="button"
          onClick={() => onOpenTask(todo)}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-left"
        >
          <span
            className={`truncate font-bold text-stone-800 hover:text-rose-600 ${
              compact ? "text-xs" : "text-sm"
            }`}
          >
            {todo.title}
          </span>
          {todo.moduleName && (
            <span className="max-w-[100px] truncate rounded bg-lavender-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-lavender-600">
              {todo.moduleName}
            </span>
          )}
          {progress.totalSteps > 0 && (
            <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-500">
              {progress.completedSteps}/{progress.totalSteps}
              {progress.progressPercent !== null
                ? ` · ${progress.progressPercent}%`
                : ""}
            </span>
          )}
          <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">
            {entries.length} today
          </span>
        </button>

        {!todo.completed && progress.allStepsDone && (
          <button
            type="button"
            onClick={() => onToggleTaskDone(todo)}
            className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg bg-mint-500 px-2 py-1 text-[10px] font-bold text-white shadow-sm transition-colors hover:bg-mint-600"
          >
            <CheckIcon className="h-3 w-3" />
            <span>{compact ? "Complete" : "Complete project"}</span>
          </button>
        )}
      </div>

      <div className="mt-2 space-y-1 border-t border-cream-100 pt-1.5">
        {entries.map((entry) => {
          const st = entry.subTask;
          const subSpent =
            spent?.bySubTask.get(subTaskSpentKey(todo._id, st.id))?.minutes ?? 0;
          const est = st.estimateMinutes;
          const hasEffort = subSpent > 0 || Boolean(est && est > 0);
          const firstLinkHref =
            st.links && st.links.length > 0 ? safeLinkUrl(st.links[0].url) : null;
          const firstLinkLabel =
            st.links && st.links.length > 0
              ? st.links[0].label || "Open resource link"
              : "Open resource link";

          return (
            <div
              key={entry.key}
              className={`flex items-center gap-2 rounded-lg border border-cream-200/80 bg-cream-50/50 transition-colors hover:border-amber-200 ${
                compact ? "px-2 py-1.5" : "px-2.5 py-1.5"
              }`}
            >
              <button
                type="button"
                onClick={() => onToggleSubTaskDone(todo, st.id, !st.done)}
                aria-label={
                  st.done
                    ? `Mark ${st.title} incomplete`
                    : `Mark ${st.title} complete`
                }
                className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors ${
                  st.done
                    ? "border-mint-500 bg-mint-500"
                    : "border-stone-300 bg-white hover:border-mint-400"
                }`}
              >
                {st.done && <CheckIcon className="h-3 w-3 text-white" />}
              </button>

              <button
                type="button"
                onClick={() => onOpenTask(todo)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                <span
                  className={`truncate font-semibold ${
                    compact ? "text-xs" : "text-[13px]"
                  } ${st.done ? "text-stone-400 line-through" : "text-stone-700"}`}
                >
                  {st.title}
                </span>
                {entry.autoFilled && (
                  <span className="flex-shrink-0 rounded bg-amber-100/70 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-700">
                    planned
                  </span>
                )}
              </button>

              {hasEffort && (
                <span
                  className={`flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    est && subSpent > est
                      ? "bg-amber-100 text-amber-700"
                      : subSpent > 0
                        ? "bg-mint-50 text-mint-600"
                        : "bg-stone-100 text-stone-500"
                  }`}
                >
                  {est && est > 0
                    ? subSpent > 0
                      ? `${formatDuration(subSpent)} / ${formatDuration(est)}`
                      : formatDuration(est)
                    : formatDuration(subSpent)}
                </span>
              )}

              {firstLinkHref && (
                <a
                  href={firstLinkHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title={firstLinkLabel}
                  aria-label={`Open link for ${st.title}`}
                  className="flex-shrink-0 rounded p-1 text-lavender-500 transition-colors hover:bg-lavender-50 hover:text-lavender-600"
                >
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                </a>
              )}

              {onStartPomo && (
                <button
                  type="button"
                  onClick={() =>
                    onStartPomo({
                      _id: todo._id,
                      title: todo.title,
                      moduleName: todo.moduleName,
                      subTaskId: st.id,
                      subTaskName: st.title,
                    })
                  }
                  title="Start focus session for this step"
                  aria-label={`Start focus for ${st.title}`}
                  className="flex-shrink-0 rounded p-1 text-stone-400 transition-colors hover:bg-rose-50 hover:text-rose-500"
                >
                  <PlayIcon className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onRemoveFromMyDay(entry)}
                title={
                  entry.autoFilled
                    ? "Dismiss from My Day for today"
                    : "Remove from My Day"
                }
                aria-label={`Remove ${st.title} from My Day`}
                className="flex-shrink-0 rounded p-1 text-stone-300 transition-colors hover:bg-amber-100 hover:text-amber-700"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SortableProjectBlock({
  block,
  spent,
  compact,
  onOpenTask,
  onToggleTaskDone,
  onToggleSubTaskDone,
  onRemoveFromMyDay,
  onStartPomo,
}: {
  block: Extract<MyDayBlock, { kind: "project" }>;
  spent?: AggregatedSpent;
  compact: boolean;
  onOpenTask: (todo: Todo) => void;
  onToggleTaskDone: (todo: Todo) => void;
  onToggleSubTaskDone: (todo: Todo, subTaskId: string, done: boolean) => void;
  onRemoveFromMyDay: (entry: MyDayEntry<Todo>) => void;
  onStartPomo?: (task: StartableTask) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: block.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : "auto",
    opacity: isDragging ? 0.75 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      <ProjectMyDayCard
        block={block}
        spent={spent}
        compact={compact}
        dragHandleProps={{ ...attributes, ...listeners }}
        onOpenTask={onOpenTask}
        onToggleTaskDone={onToggleTaskDone}
        onToggleSubTaskDone={onToggleSubTaskDone}
        onRemoveFromMyDay={onRemoveFromMyDay}
        onStartPomo={onStartPomo}
      />
    </div>
  );
}

function SortableStandaloneBlock({
  id,
  children,
}: {
  id: string;
  children: (dragHandleProps: Record<string, unknown>) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : "auto",
    opacity: isDragging ? 0.75 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({ ...attributes, ...listeners })}
    </div>
  );
}

export function MyDayGroupedEntries({
  entries,
  spent,
  compact = false,
  sortable = false,
  renderStandaloneRow,
  onOpenTask,
  onToggleTaskDone,
  onToggleSubTaskDone,
  onRemoveFromMyDay,
  onStartPomo,
  onReorder,
}: {
  entries: MyDayEntry<Todo>[];
  spent?: AggregatedSpent;
  compact?: boolean;
  sortable?: boolean;
  renderStandaloneRow: (
    todo: Todo,
    options?: {
      isCatchup?: boolean;
      sortable?: boolean;
      dragHandleProps?: Record<string, unknown>;
    },
  ) => ReactNode;
  onOpenTask: (todo: Todo) => void;
  onToggleTaskDone: (todo: Todo) => void;
  onToggleSubTaskDone: (todo: Todo, subTaskId: string, done: boolean) => void;
  onRemoveFromMyDay: (entry: MyDayEntry<Todo>) => void;
  onStartPomo?: (task: StartableTask) => void;
  onReorder?: (
    updates: { id: string; subTaskId?: string; focusOrder: number }[],
  ) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const blocks = groupMyDayBlocks(entries);
  if (blocks.length === 0) return null;

  const canDrag = sortable && Boolean(onReorder);

  const handleDragEnd = (event: DragEndEvent) => {
    if (!onReorder) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = blocks.findIndex((b) => b.id === active.id);
    const newIndex = blocks.findIndex((b) => b.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reorderedBlocks = arrayMove(blocks, oldIndex, newIndex);
    const flattened: MyDayEntry<Todo>[] = [];
    for (const block of reorderedBlocks) {
      if (block.kind === "task") flattened.push(block.entry);
      else flattened.push(...block.entries);
    }
    onReorder(
      flattened.map((entry, index) => ({
        id: entry.taskId,
        subTaskId: entry.kind === "subtask" ? entry.subTaskId : undefined,
        focusOrder: index,
      })),
    );
  };

  const content = blocks.map((block) => {
    if (block.kind === "project") {
      return canDrag ? (
        <SortableProjectBlock
          key={block.id}
          block={block}
          spent={spent}
          compact={compact}
          onOpenTask={onOpenTask}
          onToggleTaskDone={onToggleTaskDone}
          onToggleSubTaskDone={onToggleSubTaskDone}
          onRemoveFromMyDay={onRemoveFromMyDay}
          onStartPomo={onStartPomo}
        />
      ) : (
        <ProjectMyDayCard
          key={block.id}
          block={block}
          spent={spent}
          compact={compact}
          onOpenTask={onOpenTask}
          onToggleTaskDone={onToggleTaskDone}
          onToggleSubTaskDone={onToggleSubTaskDone}
          onRemoveFromMyDay={onRemoveFromMyDay}
          onStartPomo={onStartPomo}
        />
      );
    }

    const isCatchup = (block.entry.todo.category ?? "other") === "lecture_catchup";
    if (canDrag) {
      return (
        <SortableStandaloneBlock key={block.id} id={block.id}>
          {(dragHandleProps) =>
            renderStandaloneRow(block.entry.todo, {
              isCatchup,
              sortable: false,
              dragHandleProps,
            })
          }
        </SortableStandaloneBlock>
      );
    }

    return (
      <div key={block.id}>
        {renderStandaloneRow(block.entry.todo, { isCatchup, sortable: false })}
      </div>
    );
  });

  if (!canDrag) {
    return <div className="space-y-1.5">{content}</div>;
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={blocks.map((block) => block.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-1.5">{content}</div>
      </SortableContext>
    </DndContext>
  );
}
