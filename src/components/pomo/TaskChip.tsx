import { useDraggable } from "@dnd-kit/core";
import type { MyDayTask } from "./myDay";

export function ModuleBadge({ name }: { name: string }) {
  return (
    <span className="flex-shrink-0 text-[8px] px-1 py-0.5 bg-lavender-100 text-lavender-600 rounded font-bold uppercase tracking-wider max-w-[70px] truncate">
      {name}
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
      <span className="truncate max-w-[160px]">{task.title}</span>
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
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `myday:${task._id}`,
    data: { type: "myday-task", taskId: task._id },
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      {...attributes}
      onClick={onTap}
      aria-label={actionLabel ? `${actionLabel} ${task.title}` : undefined}
      title={`${task.title}${assigned.length > 0 ? ` — assigned to ${assigned.join(", ")}` : ""}`}
      className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-left touch-none transition-colors ${
        armed
          ? "border-rose-300 bg-rose-50 ring-2 ring-rose-200"
          : "border-cream-200 bg-white hover:border-amber-300"
      } ${isDragging ? "opacity-40" : ""}`}
    >
      <span className="flex-1 min-w-0 text-[11px] font-semibold text-stone-700 truncate">
        {task.title}
      </span>
      {task.moduleName && <ModuleBadge name={task.moduleName} />}
      {assigned.length > 0 && (
        <span className="flex-shrink-0 text-[8px] px-1 py-0.5 bg-rose-100 text-rose-500 rounded font-bold uppercase tracking-wider">
          {assigned.join(" ")}
        </span>
      )}
    </button>
  );
}
