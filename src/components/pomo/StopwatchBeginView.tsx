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
  onStart: (
    topic: string,
    taskName: string,
    taskId?: string,
    subTaskId?: string,
    subTaskName?: string,
  ) => void;
  onCancel: () => void;
}) {
  const [selectedTask, setSelectedTask] = useState("");
  const [customTopic, setCustomTopic] = useState("");
  const selected = myDayTasks.find((t) => (t.key ?? t._id) === selectedTask);

  const handleStart = () => {
    if (selected) {
      onStart(
        selected.moduleName || selected.title,
        selected.title,
        selected._id,
        selected.subTaskId,
        selected.subTaskName,
      );
      return;
    }
    const label = customTopic.trim() || "Focus";
    onStart(label, label);
  };

  return (
    <div className="space-y-4">
      <h3 className="font-hand text-3xl font-bold text-stone-600">Start Stopwatch</h3>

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
          onSelect={(id) => {
            setSelectedTask(id);
            if (id) setCustomTopic("");
          }}
          onGoToTodos={onGoToTodos}
          loading={myDayLoading}
        />

        <div className="border-t border-cream-100 pt-3">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1.5">
            Or start an unlinked session
          </label>
          <input
            type="text"
            value={customTopic}
            onChange={(e) => {
              setCustomTopic(e.target.value);
              if (e.target.value.trim()) setSelectedTask("");
            }}
            placeholder="Topic (optional, defaults to Focus)"
            className="w-full rounded-xl border border-cream-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 placeholder-stone-300 focus:border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-200"
          />
        </div>
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-2.5 bg-cream-100 hover:bg-cream-200 text-stone-500 font-bold rounded-xl text-sm transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleStart}
          className="flex-1 py-2.5 bg-amber-400 hover:bg-amber-500 text-white font-bold rounded-xl text-sm transition-colors shadow-sm"
        >
          {selected ? "Start" : customTopic.trim() ? "Start session" : "Quick start"}
        </button>
      </div>
    </div>
  );
}

