import { PlusIcon } from "../icons";
import { MyDayEmptyState } from "./MyDayPanel";
import { DraggableTaskChip } from "./TaskChip";
import type { MyDayTask } from "./myDay";

/**
 * Focus-only palette for building a cycle. It reads today's My Day tasks but
 * does not edit them; tapping one appends/fills a work block.
 */
export function CyclePalette({
  tasks,
  assignedLabels,
  onTaskTap,
  onAddBreak,
  breakMinutes,
  onGoToTodos,
  loading = false,
  className = "",
}: {
  tasks: MyDayTask[];
  assignedLabels?: Record<string, string[]>;
  onTaskTap: (taskId: string) => void;
  onAddBreak: (type: "short-break" | "long-break") => void;
  breakMinutes: { short: number; long: number };
  onGoToTodos?: () => void;
  loading?: boolean;
  className?: string;
}) {
  return (
    <aside
      className={`rounded-2xl border border-rose-200 bg-rose-50/30 p-3 ${className}`}
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-rose-100 text-rose-500">
          <PlusIcon className="h-3.5 w-3.5" />
        </span>
        <h3 className="font-hand text-2xl leading-none text-rose-600">
          add to cycle
        </h3>
        <span className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
          from My Day
        </span>
      </div>

      <p className="mb-2 text-[10px] leading-relaxed text-stone-400">
        Tap a task to add a work block. Add a break wherever you want a pause.
        Drag a task onto an existing block to replace its task.
      </p>

      {loading ? (
        <div className="flex items-center justify-center py-5">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-rose-300 border-t-transparent" />
        </div>
      ) : tasks.length === 0 ? (
        <MyDayEmptyState
          hint="Add tasks to My Day from the Tasks tab to plan your focus."
          onGoToTodos={onGoToTodos}
        />
      ) : (
        <div className="space-y-1">
          {tasks.map((task) => {
            const key = task.key ?? task._id;
            return (
              <DraggableTaskChip
                key={key}
                task={task}
                assigned={assignedLabels?.[key] ?? []}
                onTap={() => onTaskTap(key)}
                actionLabel="Add to cycle:"
              />
            );
          })}
        </div>
      )}

      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onAddBreak("short-break")}
          className="rounded-lg border border-mint-200 bg-mint-50 px-2 py-1.5 text-[10px] font-bold text-mint-600 transition-colors hover:bg-mint-100"
        >
          Break · {breakMinutes.short}m
        </button>
        <button
          type="button"
          onClick={() => onAddBreak("long-break")}
          className="rounded-lg border border-mint-200 bg-mint-50 px-2 py-1.5 text-[10px] font-bold text-mint-600 transition-colors hover:bg-mint-100"
        >
          Long break · {breakMinutes.long}m
        </button>
      </div>

      {onGoToTodos && (
        <button
          type="button"
          onClick={onGoToTodos}
          className="mt-2 w-full rounded-lg py-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 transition-colors hover:bg-amber-100 hover:text-amber-700"
        >
          edit my day →
        </button>
      )}
    </aside>
  );
}
