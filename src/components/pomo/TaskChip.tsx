import { useDraggable } from "@dnd-kit/core";
import { formatCompactDuration } from "../../lib/duration";
import type { MyDayTask } from "./myDay";

export function ModuleBadge({ name }: { name: string }) {
  return (
    <span className="flex-shrink-0 text-[8px] px-1 py-0.5 bg-lavender-100 text-lavender-600 rounded font-bold uppercase tracking-wider max-w-[70px] truncate">
      {name}
    </span>
  );
}

function EffortBadge({
  spentMinutes,
  estimateMinutes,
}: {
  spentMinutes?: number;
  estimateMinutes?: number;
}) {
  const spent = spentMinutes ?? 0;
  const est = estimateMinutes ?? 0;
  if (spent <= 0 && est <= 0) return null;
  const label =
    est > 0
      ? spent > 0
        ? `${formatCompactDuration(spent)}/${formatCompactDuration(est)}`
        : formatCompactDuration(est)
      : formatCompactDuration(spent);
  return (
    <span className="flex-shrink-0 rounded bg-cream-100 px-1 py-0.5 text-[8px] font-bold text-stone-500">
      {label}
    </span>
  );
}

/** Presentational chip, also used inside the drag overlay. */
export function TaskDragChip({
  task,
  className = "",
}: {
  task: MyDayTask;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-amber-200 bg-white text-[11px] font-semibold text-stone-700 ${className}`}
    >
      <div className="min-w-0 max-w-[160px]">
        {task.subTaskName ? (
          <>
            <span className="block truncate text-[9px] font-medium text-stone-400 leading-tight">
              {task.title}
            </span>
            <span className="block truncate leading-tight">
              {task.subTaskName}
            </span>
          </>
        ) : (
          <span className="block truncate">{task.title}</span>
        )}
      </div>
      {task.moduleName && <ModuleBadge name={task.moduleName} />}
    </div>
  );
}

/**
 * A draggable task chip. The click action is supplied by the parent: the Focus
 * builder appends a block, while the timer view arms a task for phase assign.
 */
export function DraggableTaskChip({
  task,
  assigned,
  armed = false,
  onTap,
  actionLabel,
}: {
  task: MyDayTask;
  assigned: string[];
  armed?: boolean;
  onTap: () => void;
  actionLabel?: string;
}) {
  const key = task.key ?? task._id;
  const fullLabel = task.subTaskName
    ? `${task.title} → ${task.subTaskName}`
    : task.title;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `myday:${key}`,
    data: {
      type: "myday-task",
      taskKey: key,
      taskId: task._id,
      subTaskId: task.subTaskId,
    },
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      {...attributes}
      onClick={onTap}
      aria-label={actionLabel ? `${actionLabel} ${fullLabel}` : undefined}
      title={`${fullLabel}${assigned.length > 0 ? ` — assigned to ${assigned.join(", ")}` : ""}`}
      className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-left touch-none transition-colors ${
        armed
          ? "border-rose-300 bg-rose-50 ring-2 ring-rose-200"
          : "border-cream-200 bg-white hover:border-amber-300"
      } ${isDragging ? "opacity-40" : ""}`}
    >
      <div className="flex-1 min-w-0">
        {task.subTaskName ? (
          <>
            <span className="block truncate text-[9px] font-medium text-stone-400 leading-tight">
              {task.title}
            </span>
            <span className="block truncate text-[11px] font-semibold text-stone-700 leading-tight">
              {task.subTaskName}
            </span>
          </>
        ) : (
          <span className="block truncate text-[11px] font-semibold text-stone-700">
            {task.title}
          </span>
        )}
      </div>
      <EffortBadge
        spentMinutes={task.spentMinutes}
        estimateMinutes={task.estimateMinutes}
      />
      {task.moduleName && <ModuleBadge name={task.moduleName} />}
      {assigned.length > 0 && (
        <span className="flex-shrink-0 text-[8px] px-1 py-0.5 bg-rose-100 text-rose-500 rounded font-bold uppercase tracking-wider">
          {assigned.join(" ")}
        </span>
      )}
    </button>
  );
}
