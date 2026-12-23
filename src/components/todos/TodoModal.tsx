import { useState } from "react";
import { useExams } from "../../data/useExams";
import { useModules } from "../../data/useModules";
import { useTimetableList } from "../../data/useTimetableEvents";
import { formatDuration } from "../../lib/duration";
import { safeLinkUrl } from "../../lib/linkify";
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  ESTIMATE_PRESETS,
  formatShortDate,
} from "../../lib/tasks";
import type { Category, LinkedTodo, SubTask, SubTaskLink } from "../../lib/types";
import { Button, IconButton } from "../ui/Button";
import { Field, Select, TextArea, TextInput, inputClassName } from "../ui/Field";
import { Modal } from "../ui/Modal";
import {
  CloseIcon,
  ExternalLinkIcon,
  PlusIcon,
  StarIcon,
  TrashIcon,
} from "../icons";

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
  examId: string | null;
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
  defaults,
  onClose,
  onSubmit,
}: {
  initial?: LinkedTodo;
  defaults?: Partial<LinkedTodo>;
  onClose: () => void;
  onSubmit: (values: TodoFormValues) => Promise<boolean | void> | boolean | void;
}) {
  const modules = useModules();
  const { exams } = useExams();
  const events = useTimetableList();
  const seed = initial ?? defaults;

  const [title, setTitle] = useState(seed?.title ?? "");
  const [description, setDescription] = useState(seed?.description ?? "");
  const [dueDate, setDueDate] = useState(seed?.dueDate ?? "");
  const [highPriority, setHighPriority] = useState(seed?.highPriority ?? false);
  const [category, setCategory] = useState<Category>(seed?.category ?? "other");
  const [subTasks, setSubTasks] = useState<SubTask[]>(seed?.subTasks ?? []);
  const [newSubTask, setNewSubTask] = useState("");
  const [newSubTaskEst, setNewSubTaskEst] = useState("");
  const [newSubTaskDate, setNewSubTaskDate] = useState("");
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  const [stepLinkDrafts, setStepLinkDrafts] = useState<
    Record<string, { label: string; url: string }>
  >({});
  const [manualProgress, setManualProgress] = useState(seed?.manualProgress ?? 0);
  const [estimateHours, setEstimateHours] = useState(() => {
    if (!seed?.estimateMinutes) return "";
    return String(Math.round((seed.estimateMinutes / 60) * 100) / 100);
  });
  const [linkedEventId, setLinkedEventId] = useState(seed?.linkedEventId ?? "");
  const [moduleId, setModuleId] = useState(seed?.moduleId ?? "");
  const [examId, setExamId] = useState(seed?.examId ?? "");
  const [saving, setSaving] = useState(false);

  const selectedExam = exams.find((exam) => exam._id === examId) ?? null;

  const estimateMinutes = (() => {
    const hours = Number(estimateHours);
    if (!estimateHours.trim() || !Number.isFinite(hours) || hours <= 0) {
      return null;
    }
    return Math.round(hours * 60);
  })();

  const handleExamChange = (nextExamId: string) => {
    setExamId(nextExamId);
    const chosen = exams.find((exam) => exam._id === nextExamId);
    if (!chosen) return;
    if (chosen.moduleId && !moduleId) {
      setModuleId(chosen.moduleId);
    }
    if (!initial && !dueDate) {
      setDueDate(chosen.date);
    }
  };

  const addSubTask = () => {
    const trimmed = newSubTask.trim();
    if (!trimmed) return;
    const est = Number(newSubTaskEst);
    setSubTasks((prev) => [
      ...prev,
      {
        id: genId(),
        title: trimmed,
        done: false,
        estimateMinutes:
          newSubTaskEst.trim() && Number.isFinite(est) && est > 0
            ? Math.round(est)
            : undefined,
        plannedDate: newSubTaskDate || undefined,
      },
    ]);
    setNewSubTask("");
    setNewSubTaskEst("");
    setNewSubTaskDate("");
  };

  const patchLocalSubTask = (id: string, patch: Partial<SubTask>) => {
    setSubTasks((prev) =>
      prev.map((st) => (st.id === id ? { ...st, ...patch } : st)),
    );
  };

  const getStepLinkDraft = (id: string) =>
    stepLinkDrafts[id] ?? { label: "", url: "" };

  const setStepLinkDraft = (
    id: string,
    patch: Partial<{ label: string; url: string }>,
  ) => {
    setStepLinkDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? { label: "", url: "" }), ...patch },
    }));
  };

  const addSubTaskLink = (subTaskId: string) => {
    const draft = getStepLinkDraft(subTaskId);
    const url = draft.url.trim();
    if (!url) return;
    const label = draft.label.trim();
    const newLink: SubTaskLink = label ? { label, url } : { url };
    setSubTasks((prev) =>
      prev.map((st) =>
        st.id === subTaskId
          ? { ...st, links: [...(st.links ?? []), newLink] }
          : st,
      ),
    );
    setStepLinkDrafts((prev) => {
      const next = { ...prev };
      delete next[subTaskId];
      return next;
    });
  };

  const removeSubTaskLink = (subTaskId: string, linkIndex: number) => {
    setSubTasks((prev) =>
      prev.map((st) => {
        if (st.id !== subTaskId) return st;
        const nextLinks = (st.links ?? []).filter((_, i) => i !== linkIndex);
        return {
          ...st,
          links: nextLinks.length > 0 ? nextLinks : undefined,
        };
      }),
    );
  };

  const moveSubTask = (index: number, dir: -1 | 1) => {
    setSubTasks((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || saving) return;
    const pendingStep = newSubTask.trim();
    const pendingEst = Number(newSubTaskEst);
    const finalSubTasks = pendingStep
      ? [
          ...subTasks,
          {
            id: genId(),
            title: pendingStep,
            done: false,
            estimateMinutes:
              newSubTaskEst.trim() && Number.isFinite(pendingEst) && pendingEst > 0
                ? Math.round(pendingEst)
                : undefined,
            plannedDate: newSubTaskDate || undefined,
          },
        ]
      : subTasks;
    const cleanedSubTasks = finalSubTasks.map((st) => {
      const draft = stepLinkDrafts[st.id];
      const pendingUrl = draft?.url.trim() ?? "";
      const pendingLabel = draft?.label.trim() ?? "";
      const mergedLinks: SubTaskLink[] = [
        ...(st.links ?? []),
        ...(pendingUrl
          ? [pendingLabel ? { label: pendingLabel, url: pendingUrl } : { url: pendingUrl }]
          : []),
      ];
      const normalizedLinks = mergedLinks
        .map((link) => {
          const url = link.url.trim();
          const label = link.label?.trim();
          return url ? (label ? { label, url } : { url }) : null;
        })
        .filter((link): link is SubTaskLink => link !== null);
      return {
        ...st,
        title: st.title.trim() || st.title,
        notes: st.notes?.trim() || undefined,
        links: normalizedLinks.length > 0 ? normalizedLinks : undefined,
      };
    });
    setSaving(true);
    try {
      const ok = await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        dueDate: dueDate || null,
        highPriority,
        category,
        subTasks: cleanedSubTasks,
        manualProgress,
        estimateMinutes,
        linkedEventId: linkedEventId || null,
        moduleId: moduleId || null,
        examId: examId || null,
      });
      if (ok !== false) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const showStepsSection = category === "project" || subTasks.length > 0;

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

          <Field label="Exam">
            <Select
              value={examId}
              onChange={(event) => handleExamChange(event.target.value)}
            >
              <option value="">None</option>
              {exams.map((exam) => (
                <option key={exam._id} value={exam._id}>
                  {exam.title} ({formatShortDate(exam.date)})
                </option>
              ))}
            </Select>
          </Field>

          {events.length > 0 && (
            <Field label="Link class" className="sm:col-span-2">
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
          <div>
            <Field label="Due date">
              <input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className={inputClassName}
              />
            </Field>
            {selectedExam && dueDate !== selectedExam.date && (
              <button
                type="button"
                onClick={() => setDueDate(selectedExam.date)}
                className="mt-1.5 rounded-lg bg-lavender-50 px-2 py-1 text-[10px] font-bold text-lavender-600 transition-colors hover:bg-lavender-100"
              >
                Use exam date ({formatShortDate(selectedExam.date)})
              </button>
            )}
          </div>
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

        {showStepsSection && (
          <div className="space-y-3 rounded-xl border border-rose-100 bg-rose-50/40 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                Steps
              </p>
              {category !== "project" && subTasks.length > 0 && (
                <span className="text-[10px] font-medium text-stone-400">
                  Preserved on save
                </span>
              )}
            </div>

            {subTasks.length > 0 && (
              <div className="space-y-1.5">
                {subTasks.map((subTask, index) => {
                  const noteCount = subTask.notes?.trim() ? 1 : 0;
                  const linkCount = subTask.links?.length ?? 0;
                  const detailCount = noteCount + linkCount;
                  const detailsExpanded = expandedStepId === subTask.id;
                  const linkDraft = getStepLinkDraft(subTask.id);
                  return (
                    <div
                      key={subTask.id}
                      className={`overflow-hidden rounded-lg border bg-white ${
                        detailsExpanded ? "border-lavender-300" : "border-rose-100"
                      }`}
                    >
                      <div className="space-y-1.5 p-2">
                        <div className="flex items-center gap-1.5">
                          <div className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => moveSubTask(index, -1)}
                              disabled={index === 0}
                              aria-label={`Move ${subTask.title} up`}
                              className="text-[10px] leading-none text-stone-300 hover:text-stone-600 disabled:opacity-25"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              onClick={() => moveSubTask(index, 1)}
                              disabled={index === subTasks.length - 1}
                              aria-label={`Move ${subTask.title} down`}
                              className="text-[10px] leading-none text-stone-300 hover:text-stone-600 disabled:opacity-25"
                            >
                              ▼
                            </button>
                          </div>
                          <input
                            type="text"
                            value={subTask.title}
                            onChange={(e) =>
                              patchLocalSubTask(subTask.id, { title: e.target.value })
                            }
                            aria-label="Step title"
                            className={`min-w-0 flex-1 rounded-lg border border-cream-200 px-2 py-1 text-xs font-semibold focus:border-rose-300 focus:outline-none focus:ring-1 focus:ring-rose-300 ${
                              subTask.done
                                ? "text-stone-400 line-through"
                                : "text-stone-700"
                            }`}
                          />
                          <IconButton
                            label={`Remove ${subTask.title}`}
                            onClick={() => {
                              setSubTasks((prev) =>
                                prev.filter((st) => st.id !== subTask.id),
                              );
                              setExpandedStepId((prev) =>
                                prev === subTask.id ? null : prev,
                              );
                              setStepLinkDrafts((prev) => {
                                if (!(subTask.id in prev)) return prev;
                                const next = { ...prev };
                                delete next[subTask.id];
                                return next;
                              });
                            }}
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pl-5">
                          <label className="flex items-center gap-1 text-[10px] font-bold text-stone-400">
                            <span>Est</span>
                            <input
                              type="number"
                              min={0}
                              step={5}
                              value={subTask.estimateMinutes ?? ""}
                              onChange={(e) => {
                                const val = e.target.value.trim();
                                const n = Number(val);
                                patchLocalSubTask(subTask.id, {
                                  estimateMinutes:
                                    val && Number.isFinite(n) && n > 0
                                      ? Math.round(n)
                                      : undefined,
                                });
                              }}
                              placeholder="min"
                              aria-label={`Estimate in minutes for ${subTask.title}`}
                              className="w-16 rounded-md border border-cream-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-600 focus:border-rose-300 focus:outline-none"
                            />
                            <span>m</span>
                          </label>
                          <label className="flex items-center gap-1 text-[10px] font-bold text-stone-400">
                            <span>Plan</span>
                            <input
                              type="date"
                              value={subTask.plannedDate ?? ""}
                              onChange={(e) =>
                                patchLocalSubTask(subTask.id, {
                                  plannedDate: e.target.value || undefined,
                                })
                              }
                              aria-label={`Planned date for ${subTask.title}`}
                              className="rounded-md border border-cream-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-600 focus:border-rose-300 focus:outline-none"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStepId((prev) =>
                                prev === subTask.id ? null : subTask.id,
                              )
                            }
                            aria-expanded={detailsExpanded}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                              detailsExpanded
                                ? "border-lavender-300 bg-lavender-100 text-lavender-600 hover:bg-lavender-200"
                                : "border-lavender-200/70 bg-lavender-50 text-lavender-600 hover:bg-lavender-100"
                            }`}
                          >
                            <ExternalLinkIcon className="h-2.5 w-2.5" />
                            <span>
                              {detailCount > 0
                                ? `Notes & links (${detailCount})`
                                : "Add notes / links"}
                            </span>
                          </button>
                        </div>
                      </div>

                      {detailsExpanded && (
                        <div className="space-y-2.5 border-t border-cream-100 bg-cream-50/70 px-3 py-2.5">
                          <div>
                            <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-stone-400">
                              Notes
                            </label>
                            <textarea
                              value={subTask.notes ?? ""}
                              onChange={(e) =>
                                patchLocalSubTask(subTask.id, {
                                  notes: e.target.value,
                                })
                              }
                              rows={2}
                              placeholder="Notes for this step…"
                              aria-label={`Notes for ${subTask.title}`}
                              className="w-full resize-none rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 placeholder-stone-300 focus:border-lavender-300 focus:outline-none focus:ring-1 focus:ring-lavender-300"
                            />
                          </div>

                          <div>
                            <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                              Links
                            </p>
                            {subTask.links && subTask.links.length > 0 && (
                              <div className="mb-1.5 flex flex-wrap gap-1.5">
                                {subTask.links.map((link, linkIdx) => {
                                  const href = safeLinkUrl(link.url);
                                  const text = link.label || link.url;
                                  return (
                                    <span
                                      key={`${link.url}-${linkIdx}`}
                                      className="inline-flex max-w-full items-center gap-1 rounded-md border border-lavender-200 bg-lavender-50 px-2 py-0.5 text-[11px] font-semibold text-lavender-600"
                                    >
                                      {href ? (
                                        <a
                                          href={href}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex min-w-0 items-center gap-1 hover:underline"
                                        >
                                          <ExternalLinkIcon className="h-2.5 w-2.5 flex-shrink-0" />
                                          <span className="max-w-[12rem] truncate">
                                            {text}
                                          </span>
                                        </a>
                                      ) : (
                                        <span className="max-w-[12rem] truncate text-stone-500">
                                          {text}
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removeSubTaskLink(subTask.id, linkIdx)
                                        }
                                        aria-label={`Remove link ${text}`}
                                        className="ml-0.5 flex-shrink-0 rounded text-lavender-400 transition-colors hover:text-rose-500"
                                      >
                                        <CloseIcon className="h-3 w-3" />
                                      </button>
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            <div className="flex flex-wrap gap-1.5">
                              <input
                                type="text"
                                value={linkDraft.label}
                                onChange={(e) =>
                                  setStepLinkDraft(subTask.id, {
                                    label: e.target.value,
                                  })
                                }
                                placeholder="Label (optional)"
                                aria-label={`Link label for ${subTask.title}`}
                                className="w-28 rounded-lg border border-cream-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 placeholder-stone-300 focus:border-lavender-300 focus:outline-none"
                              />
                              <input
                                type="text"
                                value={linkDraft.url}
                                onChange={(e) =>
                                  setStepLinkDraft(subTask.id, {
                                    url: e.target.value,
                                  })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    addSubTaskLink(subTask.id);
                                  }
                                }}
                                placeholder="https://…"
                                aria-label={`Link URL for ${subTask.title}`}
                                className="min-w-[130px] flex-1 rounded-lg border border-cream-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 placeholder-stone-300 focus:border-lavender-300 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => addSubTaskLink(subTask.id)}
                                disabled={!linkDraft.url.trim()}
                                className="rounded-lg bg-lavender-100 px-2.5 py-1 text-[10px] font-bold text-lavender-600 transition-colors hover:bg-lavender-200 disabled:opacity-40"
                              >
                                + Add
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5">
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
              <div className="flex flex-wrap items-center gap-2 pl-1">
                <label className="flex items-center gap-1 text-[10px] font-bold text-stone-400">
                  <span>Est</span>
                  <input
                    type="number"
                    min={0}
                    step={5}
                    value={newSubTaskEst}
                    onChange={(e) => setNewSubTaskEst(e.target.value)}
                    placeholder="min"
                    className="w-16 rounded-md border border-cream-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-stone-600 focus:border-rose-300 focus:outline-none"
                  />
                  <span>m</span>
                </label>
                <label className="flex items-center gap-1 text-[10px] font-bold text-stone-400">
                  <span>Plan</span>
                  <input
                    type="date"
                    value={newSubTaskDate}
                    onChange={(e) => setNewSubTaskDate(e.target.value)}
                    className="rounded-md border border-cream-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-stone-600 focus:border-rose-300 focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {category === "project" && subTasks.length === 0 && (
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
