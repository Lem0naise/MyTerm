import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DEFAULT_COLORS } from "../../lib/tasks";
import { moduleColor } from "../../lib/moduleColors";
import type { Module } from "../../lib/types";
import { useExams } from "../../data/useExams";
import { useToast, errorMessage } from "../../data/toastContext";
import { useConfirm } from "../ui/confirmContext";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";
import { Field, Select, TextArea, TextInput } from "../ui/Field";
import { ExamForm, ExamRow, ExamsCard } from "./ExamManager";

type SettingsEvent = {
  _id: string;
  title: string;
  source: "ical" | "manual";
  moduleId?: string;
  moduleName?: string;
};

function validPatterns(patterns: string): string | null {
  for (const line of patterns.split("\n")) {
    const pattern = line.trim();
    if (!pattern) continue;
    try {
      new RegExp(pattern);
    } catch {
      return `Invalid regex: ${pattern}`;
    }
  }
  return null;
}

export function ModulesSettings() {
  const modules = useQuery(api.modules.list) as Module[] | null | undefined;
  const events = useQuery(api.timetable.list) as SettingsEvent[] | null | undefined;
  const createModule = useMutation(api.modules.create);
  const updateModule = useMutation(api.modules.update);
  const removeModule = useMutation(api.modules.remove);
  const assignEvent = useMutation(api.modules.assignEvent);
  const autoAssignAll = useMutation(api.modules.autoAssignAll);
  const { exams, actions: examActions } = useExams();
  const { push } = useToast();
  const confirm = useConfirm();

  const [name, setName] = useState("");
  const [patterns, setPatterns] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const [editing, setEditing] = useState<Module | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [autoAssigning, setAutoAssigning] = useState(false);
  const [addingExamForModuleId, setAddingExamForModuleId] = useState<string | null>(
    null,
  );

  const standaloneExams = exams.filter((exam) => !exam.moduleId);

  const reset = () => {
    setName("");
    setPatterns("");
    setColor(null);
    setEditing(null);
    setError(null);
  };

  const startEdit = (module: Module) => {
    setEditing(module);
    setName(module.name);
    setPatterns(module.patterns.join("\n"));
    setColor(module.color ?? null);
    setError(null);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !patterns.trim()) return;
    const invalid = validPatterns(patterns);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    try {
      const patternList = patterns
        .split("\n")
        .map((pattern) => pattern.trim())
        .filter(Boolean);
      if (editing) {
        await updateModule({
          id: editing._id as Id<"modules">,
          name: name.trim(),
          patterns: patternList,
          color: color ?? null,
        });
        push("Module updated");
      } else {
        await createModule({
          name: name.trim(),
          patterns: patternList,
          color: color ?? undefined,
        });
        push("Module added");
      }
      reset();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the module"));
    } finally {
      setSaving(false);
    }
  };

  const deleteModule = async (module: Module) => {
    const ok = await confirm({
      title: "Delete module?",
      message: `Remove "${module.name}"? Events and tasks will keep their content but lose this module.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await removeModule({ id: module._id as Id<"modules"> });
      if (editing?._id === module._id) reset();
      push("Module deleted");
    } catch (err) {
      push(errorMessage(err, "Couldn't delete the module"), "error");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>{editing ? "Edit module" : "Add module"}</SectionTitle>
        <form onSubmit={save} className="space-y-3">
          <Field label="Module name">
            <TextInput
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Computer Systems"
              required
            />
          </Field>
          <Field
            label="Patterns"
            hint="one regex per line"
          >
            <TextArea
              value={patterns}
              onChange={(event) => setPatterns(event.target.value)}
              placeholder={"COMP\\d{4}\nComputer Systems"}
              rows={3}
              className="font-mono"
              required
            />
          </Field>
          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Colour
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {DEFAULT_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Use colour ${swatch}`}
                  aria-pressed={color === swatch}
                  onClick={() => setColor(color === swatch ? null : swatch)}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    color === swatch
                      ? "scale-110 border-stone-600"
                      : "border-white shadow-sm"
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
              <button
                type="button"
                onClick={() => setColor(null)}
                className="ml-1 text-[10px] font-bold text-stone-400 hover:text-stone-600"
              >
                Auto
              </button>
            </div>
          </div>
          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-500">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            {editing && (
              <Button variant="ghost" onClick={reset}>
                Cancel
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save module" : "Add module"}
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <SectionTitle>Modules</SectionTitle>
        {modules == null ? (
          <p className="text-xs text-stone-400">Loading…</p>
        ) : modules.length === 0 ? (
          <p className="text-xs text-stone-400">
            No modules yet. Add modules to group events and tasks.
          </p>
        ) : (
          <div className="space-y-2">
            {modules.map((module) => {
              const accent = moduleColor(module.name, module.color);
              const moduleExams = exams
                .filter((exam) => exam.moduleId === module._id)
                .sort(
                  (a, b) =>
                    a.date.localeCompare(b.date) ||
                    a.title.localeCompare(b.title),
                );
              const isAddingExam = addingExamForModuleId === module._id;
              return (
                <div
                  key={module._id}
                  className="rounded-lg border border-cream-200 bg-cream-50 px-3 py-2"
                  style={{ borderLeft: `3px solid ${accent}` }}
                >
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-stone-700">
                        {module.name}
                      </p>
                      <p className="truncate text-xs text-stone-400">
                        {module.patterns.join(", ")}
                      </p>
                    </div>
                    <Button
                      variant={isAddingExam ? "ghost" : "secondary"}
                      size="sm"
                      onClick={() =>
                        setAddingExamForModuleId((prev) =>
                          prev === module._id ? null : module._id,
                        )
                      }
                    >
                      {isAddingExam ? "Close" : "+ Exam"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => startEdit(module)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => void deleteModule(module)}
                    >
                      Delete
                    </Button>
                  </div>

                  {(moduleExams.length > 0 || isAddingExam) && (
                    <div className="mt-2 space-y-1.5 border-t border-cream-200 pt-2">
                      {moduleExams.map((exam) => (
                        <ExamRow
                          key={exam._id}
                          exam={exam}
                          onUpdate={examActions.update}
                          onRemove={examActions.remove}
                        />
                      ))}
                      {isAddingExam && (
                        <ExamForm
                          defaultModuleId={module._id}
                          placeholderTitle={`${module.name} Exam`}
                          onSubmit={async (input) =>
                            Boolean(await examActions.create(input))
                          }
                          onCancel={() => setAddingExamForModuleId(null)}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ExamsCard
        title="Other exams"
        emptyMessage="No standalone exams yet. Add exams not tied to a module here."
        addButtonLabel="+ Add standalone exam"
        exams={standaloneExams}
        modules={modules ?? []}
        showModuleSelect
        onCreate={examActions.create}
        onUpdate={examActions.update}
        onRemove={examActions.remove}
      />

      <Card>
        <SectionTitle
          right={
            <Button
              variant="secondary"
              size="sm"
              disabled={autoAssigning || !(modules?.length)}
              onClick={async () => {
                setAutoAssigning(true);
                try {
                  const result = await autoAssignAll({});
                  push(
                    result.assigned === 0
                      ? "Everything already matched"
                      : `Assigned ${result.assigned} item${result.assigned === 1 ? "" : "s"}`,
                  );
                } catch (err) {
                  push(errorMessage(err, "Auto-detect failed"), "error");
                } finally {
                  setAutoAssigning(false);
                }
              }}
            >
              {autoAssigning ? "Running…" : "Auto-detect"}
            </Button>
          }
        >
          Assign modules to events
        </SectionTitle>
        {events == null ? (
          <p className="text-xs text-stone-400">Loading…</p>
        ) : events.length === 0 ? (
          <p className="text-xs text-stone-400">No events to assign.</p>
        ) : (
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {events.map((event) => (
              <div
                key={event._id}
                className="flex items-center justify-between gap-2 rounded-lg bg-cream-50 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-stone-700">
                    {event.title}
                  </p>
                  <p className="text-xs text-stone-400">
                    {event.source === "ical" ? "iCal" : "Manual"}
                    {event.moduleName ? ` · ${event.moduleName}` : ""}
                  </p>
                </div>
                <Select
                  aria-label={`Module for ${event.title}`}
                  value={event.moduleId ?? ""}
                  onChange={(changeEvent) => {
                    const value = changeEvent.target.value;
                    void assignEvent({
                      eventId: event._id as Id<"timetableEvents">,
                      moduleId: value ? (value as Id<"modules">) : undefined,
                    });
                  }}
                  className="w-auto flex-shrink-0 text-xs"
                >
                  <option value="">None</option>
                  {(modules ?? []).map((module) => (
                    <option key={module._id} value={module._id}>
                      {module.name}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
