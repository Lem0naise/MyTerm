import { useState } from "react";
import { useModules } from "../../data/useModules";
import { useTimetableList } from "../../data/useTimetableEvents";
import { formatDuration } from "../../lib/duration";
import {
  CATEGORY_ORDER,
  CATEGORY_META,
  ESTIMATE_PRESETS,
} from "../../lib/tasks";
import type { Category, LinkedTodo, SubTask } from "../../lib/types";
import { Button, IconButton } from "../ui/Button";
import { Field, Select, TextArea, TextInput, inputClassName } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { PlusIcon, StarIcon, TrashIcon } from "../icons";

export interface TodoFormValues {
  title: string;
  description: string | null;
  dueDate: string | null;
  highPriority: boolean;
  category: Category;
  subTasks: SubTask[];
  manualProgress: number;
  estimateMinutes: number | null;
  linkedEventId: string | null;
  moduleId: string | null;
}

function genId(): string {
  return Math.random().toString(36).slice(2, 10);
}

const CATEGORY_LABEL: Record<Category, string> = {
  other: "Task",
  project: "Project",
  lecture_catchup: "Catch-up",
};

export function TodoModal({
  initial,
  onClose,
  onSubmit,
}: {
  initial?: LinkedTodo;
  onClose: () => void;
  onSubmit: (values: TodoFormValues) => Promise<boolean | void> | boolean | void;
}) {
  const modules = useModules();
  const events = useTimetableList();

  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [highPriority, setHighPriority] = useState(initial?.highPriority ?? false);
  const [category, setCategory] = useState<Category>(initial?.category ?? "other");
  const [subTasks, setSubTasks] = useState<SubTask[]>(initial?.subTasks ?? []);
  const [newSubTask, setNewSubTask] = useState("");
  const [manualProgress, setManualProgress] = useState(initial?.manualProgress ?? 0);
  const [estimateHours, setEstimateHours] = useState(() => {
    if (!initial?.estimateMinutes) return "";
    return String(Math.round((initial.estimateMinutes / 60) * 100) / 100);
  });
  const [linkedEventId, setLinkedEventId] = useState(initial?.linkedEventId ?? "");
  const [moduleId, setModuleId] = useState(initial?.moduleId ?? "");
  const [saving, setSaving] = useState(false);

  const estimateMinutes = (() => {
    const hours = Number(estimateHours);
    if (!estimateHours.trim() || !Number.isFinite(hours) || hours <= 0) {
      return null;
    }
    return Math.round(hours * 60);
  })();

  const addSubTask = () => {
    const trimmed = newSubTask.trim();
    if (!trimmed) return;
    setSubTasks((prev) => [...prev, { id: genId(), title: trimmed, done: false }]);
    setNewSubTask("");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || saving) return;
    const pendingStep = newSubTask.trim();
    const finalSubTasks = pendingStep
      ? [...subTasks, { id: genId(), title: pendingStep, done: false }]
      : subTasks;
    setSaving(true);
    try {
      const ok = await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        dueDate: dueDate || null,
        highPriority,
        category,
        subTasks: finalSubTasks,
        manualProgress,
        estimateMinutes,
        linkedEventId: linkedEventId || null,
        moduleId: moduleId || null,
      });
      if (ok !== false) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      title={initial ? "edit task" : "new task"}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="todo-form"
            disabled={saving || !title.trim()}
          >
            {saving ? "Saving…" : initial ? "Save" : "Add task"}
          </Button>
        </>
      }
    >
      <form id="todo-form" onSubmit={handleSubmit} className="space-y-4">
        <TextInput
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What needs doing?"
          aria-label="Task title"
          required
        />

        <div>
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
            Type
          </p>
          <div className="grid grid-cols-3 gap-2">
            {CATEGORY_ORDER.map((value) => {
              const meta = CATEGORY_META[value];
              const active = category === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(value)}
                  className={`rounded-xl border py-2 text-xs font-bold transition-all ${
                    active
                      ? `${meta.bg} ${meta.color} border-stone-300`
                      : "border-cream-200 bg-white text-stone-400 hover:border-stone-300"
                  }`}
                >
                  {CATEGORY_LABEL[value]}
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Notes">
          <TextArea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Notes, links, details…"
            rows={3}
            className="min-h-[88px]"
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Module">
            <Select
              value={moduleId}
              onChange={(event) => setModuleId(event.target.value)}
            >
              <option value="">Auto / none</option>
              {modules.map((mod) => (
                <option key={mod._id} value={mod._id}>
                  {mod.name}
                </option>
              ))}
            </Select>
          </Field>
          {events.length > 0 && (
            <Field label="Link class">
              <Select
                value={linkedEventId}
                onChange={(event) => setLinkedEventId(event.target.value)}
              >
                <option value="">None</option>
                {events.map((event) => (
                  <option key={event._id} value={event._id}>
                    {event.title}
                    {event.moduleName ? ` (${event.moduleName})` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Due date">
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className={inputClassName}
            />
          </Field>
          <div>
            <Field
              label="Estimate"
              hint={
                estimateMinutes !== null ? formatDuration(estimateMinutes) : undefined
              }
            >
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={estimateHours}
                  onChange={(event) => setEstimateHours(event.target.value)}
                  placeholder="Hours"
                  className={`${inputClassName} pr-8`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">
                  h
                </span>
              </div>
            </Field>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ESTIMATE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setEstimateHours(String(preset.minutes / 60))}
                  className="rounded-lg bg-cream-100 px-2 py-1 text-[10px] font-bold text-stone-500 transition-colors hover:bg-cream-200"
                >
                  {preset.label}
                </button>
              ))}
              {estimateHours.trim() !== "" && (
                <button
                  type="button"
                  onClick={() => setEstimateHours("")}
                  className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-500 transition-colors hover:bg-rose-100"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {category === "project" && (
          <div className="space-y-3 rounded-xl border border-rose-100 bg-rose-50/40 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
              Steps
            </p>
            {subTasks.length > 0 && (
              <div className="space-y-1.5">
                {subTasks.map((subTask) => (
                  <div
                    key={subTask.id}
                    className="flex items-center gap-2 rounded-lg border border-rose-100 bg-white px-3 py-2"
                  >
                    <span
                      className={`flex-1 text-sm font-medium ${
                        subTask.done
                          ? "text-stone-400 line-through"
                          : "text-stone-700"
                      }`}
                    >
                      {subTask.title}
                    </span>
                    <IconButton
                      label={`Remove ${subTask.title}`}
                      onClick={() =>
                        setSubTasks((prev) =>
                          prev.filter((st) => st.id !== subTask.id),
                        )
                      }
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <TextInput
                value={newSubTask}
                onChange={(event) => setNewSubTask(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addSubTask();
                  }
                }}
                placeholder="Add a step…"
                className="flex-1"
              />
              <Button
                variant="secondary"
                onClick={addSubTask}
                disabled={!newSubTask.trim()}
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
            {subTasks.length === 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                    Progress
                  </span>
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-500">
                    {manualProgress}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={manualProgress}
                  onChange={(event) => setManualProgress(Number(event.target.value))}
                  className="w-full accent-rose-400"
                  aria-label="Manual progress"
                />
                <p className="mt-1 text-[10px] text-stone-400">
                  Used when you are not tracking steps.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button
            variant={highPriority ? "danger" : "secondary"}
            aria-pressed={highPriority}
            onClick={() => setHighPriority((value) => !value)}
          >
            <StarIcon filled={highPriority} className="h-3.5 w-3.5" />
            Important
          </Button>
        </div>
      </form>
    </Modal>
  );
}
