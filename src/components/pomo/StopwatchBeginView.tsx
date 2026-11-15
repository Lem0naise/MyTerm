import { useState } from "react";
import { MyDayTaskPicker } from "./MyDayPanel";
import type { MyDayTask } from "./myDay";

/* ── Stopwatch Begin View ── */
export function StopwatchBeginView({
  myDayTasks,
  myDayLoading,
  onGoToTodos,
  onStart,
  onCancel,
}: {
  myDayTasks: MyDayTask[];
  myDayLoading: boolean;
  onGoToTodos?: () => void;
  onStart: (topic: string, taskName: string, taskId: string) => void;
  onCancel: () => void;
}) {
  const [selectedTask, setSelectedTask] = useState("");
  const selected = myDayTasks.find((t) => t._id === selectedTask);

  const handleStart = () => {
    if (!selected) return;
    onStart(selected.moduleName || selected.title, selected.title, selected._id);
  };

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold font-hand text-3xl text-stone-600">Start Stopwatch</h3>

      <div className="bg-white rounded-xl border border-cream-200 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <p className="text-xs font-bold text-stone-400 uppercase tracking-wider">
            Pick from My Day
          </p>
          {myDayTasks.length > 0 && (
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-bold">
              {myDayTasks.length}
            </span>
          )}
        </div>
        <MyDayTaskPicker
          tasks={myDayTasks}
          selectedId={selectedTask}
          onSelect={setSelectedTask}
          onGoToTodos={onGoToTodos}
          loading={myDayLoading}
        />
      </div>

      <div className="flex gap-3">
        <button onClick={onCancel} className="flex-1 py-2.5 bg-cream-100 hover:bg-cream-200 text-stone-500 font-bold rounded-xl text-sm transition-colors">
          Cancel
        </button>
        <button onClick={handleStart} disabled={!selected} className="flex-1 py-2.5 bg-amber-400 hover:bg-amber-500 disabled:bg-stone-200 text-white font-bold rounded-xl text-sm transition-colors shadow-sm">
          Start
        </button>
      </div>
    </div>
  );
}

