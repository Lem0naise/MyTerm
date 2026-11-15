import { useState } from "react";
import { getTodayLocal } from "../../lib/date";
import type { AddSessionFn } from "../../lib/pomo";

/* ── Log View ── */
export function LogView({
  todos,
  modules,
  addSession,
  onDone,
  onCancel,
}: {
  todos: { _id: string; title: string; moduleName?: string; category?: string }[];
  modules: { _id: string; name: string }[];
  addSession: AddSessionFn;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(getTodayLocal());
  const [minutes, setMinutes] = useState("25");
  const [topic, setTopic] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState("");

  const subjectOptions = [...new Set([
    ...modules.map(m => m.name),
    ...todos.flatMap((t) => (t.moduleName ? [t.moduleName] : [])),
  ])].sort();

  const handleTaskSelect = (id: string) => {
    setSelectedTaskId(id);
    if (id) {
      const t = todos.find(td => td._id === id);
      if (t) {
        setTopic(t.moduleName || "");
      }
    }
  };

  const handleSave = async () => {
    const mins = parseFloat(minutes);
    if (!date || !mins || mins <= 0) return;
    const selectedTask = todos.find((t) => t._id === selectedTaskId);
    await addSession(date, new Date().toTimeString().split(" ")[0], mins, topic.trim(), {
      taskId: selectedTaskId || undefined,
      taskName: selectedTask?.title,
    });
    onDone();
  };

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold font-hand text-3xl text-stone-600">Log Session</h3>

      <div className="bg-white rounded-xl border border-cream-200 p-4 space-y-3.5">
        <div>
          <label className="block text-xs font-bold text-stone-400 uppercase tracking-wider mb-1">Date</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-cream-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-300"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-stone-400 uppercase tracking-wider mb-1">Minutes</label>
          <input
            type="number"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            min="1"
            step="1"
            className="w-full px-3 py-2 text-sm border border-cream-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-300"
            onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-stone-400 uppercase tracking-wider mb-1">Task</label>
          <select
            value={selectedTaskId}
            onChange={(e) => handleTaskSelect(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-cream-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-300 bg-white text-stone-600"
          >
            <option value="">— None —</option>
            {todos.map(t => (
              <option key={t._id} value={t._id}>
                {t.moduleName ? `${t.moduleName} — ` : ""}{t.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-stone-400 uppercase tracking-wider mb-1">
            Subject
          </label>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-cream-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-300 bg-white text-stone-600"
          >
            <option value="">— None —</option>
            {subjectOptions.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex gap-3">
        <button onClick={onCancel} className="flex-1 py-2.5 bg-cream-100 hover:bg-cream-200 text-stone-500 font-bold rounded-xl text-sm transition-colors">
          Cancel
        </button>
        <button onClick={handleSave} className="flex-1 py-2.5 bg-rose-400 hover:bg-rose-500 text-white font-bold rounded-xl text-sm transition-colors shadow-sm">
          Save
        </button>
      </div>
    </div>
  );
}

