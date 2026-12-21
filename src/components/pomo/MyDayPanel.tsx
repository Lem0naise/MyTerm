import { SunIcon } from "../icons";
import { DraggableTaskChip, ModuleBadge } from "./TaskChip";
import type { MyDayTask } from "./myDay";

/** Shared empty state for My Day panels/pickers. */
export function MyDayEmptyState({
  hint,
  onGoToTodos,
}: {
  hint: string;
  onGoToTodos?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50/30 p-3 text-center">
      <p className="text-[11px] font-semibold text-stone-500">
        Nothing in My Day yet.
      </p>
      <p className="text-[10px] text-stone-400 mt-0.5 leading-relaxed">{hint}</p>
      {onGoToTodos && (
        <button
          onClick={onGoToTodos}
          className="mt-2 text-[10px] font-bold uppercase tracking-wider px-2 py-1 bg-amber-100 text-amber-700 rounded-lg hover:bg-amber-200 transition-colors"
        >
          Plan my day
        </button>
      )}
    </div>
  );
}

export function MyDayTaskPicker({
  tasks,
  selectedId,
  onSelect,
  onGoToTodos,
  loading,
}: {
  tasks: MyDayTask[];
  selectedId: string;
  onSelect: (id: string) => void;
  onGoToTodos?: () => void;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-4">
        <div className="w-4 h-4 border-2 border-amber-300 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (tasks.length === 0) {
    return (
      <MyDayEmptyState
        hint="Add tasks to My Day from the Tasks tab."
        onGoToTodos={onGoToTodos}
      />
    );
  }

  return (
    <div className="flex gap-1.5 flex-wrap">
      {tasks.map((task) => {
        const key = task.key ?? task._id;
        const label = task.subTaskName
          ? `${task.title} → ${task.subTaskName}`
          : task.title;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            title={label}
            className={`inline-flex items-center gap-1.5 max-w-full text-xs px-2.5 py-1.5 rounded-lg font-medium transition-colors border ${
              selectedId === key
                ? "border-amber-300 bg-amber-50 text-amber-700"
                : "border-cream-200 bg-white text-stone-500 hover:border-amber-200"
            }`}
          >
            {task.moduleName && <ModuleBadge name={task.moduleName} />}
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function MyDayPanel({
  tasks,
  assignedLabels,
  armedTaskId,
  onArmTask,
  onGoToTodos,
  loading = false,
  className = "",
}: {
  tasks: MyDayTask[];
  assignedLabels?: Record<string, string[]>;
  armedTaskId: string | null;
  onArmTask: (id: string | null) => void;
  onGoToTodos?: () => void;
  loading?: boolean;
  className?: string;
}) {
  return (
    <aside
      className={`rounded-2xl border border-amber-200 bg-amber-50/30 p-3 ${className}`}
    >
      <div className="flex items-center gap-2 mb-2">
        <SunIcon filled className="w-4 h-4 text-amber-500" />
        <h3 className="font-hand text-2xl text-amber-700 leading-none">my day</h3>
        {tasks.length > 0 && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-md font-bold font-sans bg-amber-100 text-amber-700">
            {tasks.length}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-5">
          <div className="w-4 h-4 border-2 border-amber-300 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : tasks.length === 0 ? (
        <MyDayEmptyState
          hint="Add tasks from the Tasks tab to plan your focus."
          onGoToTodos={onGoToTodos}
        />
      ) : (
        <>
          <p className="text-[10px] text-stone-400 leading-relaxed mb-2">
            Drag onto a work block — or tap a task, then a block.
          </p>
          <div className="space-y-1">
            {tasks.map((task) => {
              const key = task.key ?? task._id;
              return (
                <DraggableTaskChip
                  key={key}
                  task={task}
                  assigned={assignedLabels?.[key] ?? []}
                  armed={armedTaskId === key}
                  onTap={() => onArmTask(armedTaskId === key ? null : key)}
                />
              );
            })}
          </div>
          {onGoToTodos && (
            <button
              onClick={onGoToTodos}
              className="mt-2 w-full text-[10px] font-bold uppercase tracking-wider text-amber-600 hover:text-amber-700 hover:bg-amber-100 rounded-lg py-1 transition-colors"
            >
              edit my day →
            </button>
          )}
        </>
      )}
    </aside>
  );
}
