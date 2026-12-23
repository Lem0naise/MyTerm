import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { formatPatternLabel } from "../../../convex/lib/patternDeriver";
import { isSafeModulePattern } from "../../../convex/lib/patterns";
import { DEFAULT_COLORS } from "../../lib/tasks";
import { moduleColor } from "../../lib/moduleColors";
import type { Module } from "../../lib/types";
import { useExams } from "../../data/useExams";
import { useToast, errorMessage } from "../../data/toastContext";
import { useConfirm } from "../ui/confirmContext";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";
import { Field, TextArea, TextInput } from "../ui/Field";
import { CaretIcon, CloseIcon } from "../icons";
import { ExamForm, ExamRow, ExamsCard } from "./ExamManager";
import { ClassCategoriser, type SettingsEvent } from "./ClassCategoriser";

function validateSinglePattern(raw: string): string | null {
  const pattern = raw.trim();
  if (!pattern) return "Enter a rule to add.";
  if (!isSafeModulePattern(pattern)) {
    return "Rule is too long or too complex to match safely.";
  }
  try {
    new RegExp(pattern, "i");
  } catch {
    return `Invalid regex: ${pattern}`;
  }
  return null;
}

function validPatterns(patterns: string): string | null {
  for (const line of patterns.split("\n")) {
    const pattern = line.trim();
    if (!pattern) continue;
    const error = validateSinglePattern(pattern);
    if (error) return error;
  }
  return null;
}

export function ModulesSettings({
  onGoToExams,
}: {
  onGoToExams?: () => void;
} = {}) {
  const modules = useQuery(api.modules.list) as Module[] | null | undefined;
  const events = useQuery(api.timetable.list) as SettingsEvent[] | null | undefined;
  const createModule = useMutation(api.modules.create);
  const updateModule = useMutation(api.modules.update);
  const removeModule = useMutation(api.modules.remove);
  const { exams, actions: examActions } = useExams();
  const { push } = useToast();
  const confirm = useConfirm();

  const [name, setName] = useState("");
  const [patterns, setPatterns] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const [editing, setEditing] = useState<Module | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [addingExamForModuleId, setAddingExamForModuleId] = useState<string | null>(
    null,
  );
  const [openRulesModuleId, setOpenRulesModuleId] = useState<string | null>(null);
  const [newRuleDrafts, setNewRuleDrafts] = useState<Record<string, string>>({});
  const [ruleErrors, setRuleErrors] = useState<Record<string, string | null>>({});
  const [updatingRuleModuleId, setUpdatingRuleModuleId] = useState<string | null>(
    null,
  );

  const standaloneExams = exams.filter((exam) => !exam.moduleId);

  const eventCountByModuleId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of events ?? []) {
      if (!event.moduleId) continue;
      counts.set(event.moduleId, (counts.get(event.moduleId) ?? 0) + 1);
    }
    return counts;
  }, [events]);

  const reset = () => {
    setName("");
    setPatterns("");
    setColor(null);
    setEditing(null);
    setShowAdvanced(false);
    setError(null);
  };

  const startEdit = (module: Module) => {
    setEditing(module);
    setName(module.name);
    setPatterns(module.patterns.join("\n"));
    setColor(module.color ?? null);
    setShowAdvanced(false);
    setError(null);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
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
          name: trimmedName,
          patterns: patternList,
          color: color ?? null,
        });
        push("Module updated");
      } else {
        await createModule({
          name: trimmedName,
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
      if (openRulesModuleId === module._id) setOpenRulesModuleId(null);
      push("Module deleted");
    } catch (err) {
      push(errorMessage(err, "Couldn't delete the module"), "error");
    }
  };

  const removeRule = async (module: Module, patternToRemove: string) => {
    setUpdatingRuleModuleId(module._id);
    setRuleErrors((prev) => ({ ...prev, [module._id]: null }));
    try {
      const nextPatterns = module.patterns.filter((p) => p !== patternToRemove);
      await updateModule({
        id: module._id as Id<"modules">,
        patterns: nextPatterns,
      });
      if (editing?._id === module._id) {
        setPatterns(nextPatterns.join("\n"));
      }
      push("Rule removed");
    } catch (err) {
      push(errorMessage(err, "Couldn't remove rule"), "error");
    } finally {
      setUpdatingRuleModuleId(null);
    }
  };

  const addRule = async (module: Module) => {
    const raw = (newRuleDrafts[module._id] ?? "").trim();
    const invalid = validateSinglePattern(raw);
    if (invalid) {
      setRuleErrors((prev) => ({ ...prev, [module._id]: invalid }));
      return;
    }
    if (
      module.patterns.some((p) => p.trim().toLowerCase() === raw.toLowerCase())
    ) {
      setRuleErrors((prev) => ({ ...prev, [module._id]: "Rule already exists." }));
      return;
    }
    setUpdatingRuleModuleId(module._id);
    setRuleErrors((prev) => ({ ...prev, [module._id]: null }));
    try {
      const nextPatterns = [...module.patterns, raw];
      await updateModule({
        id: module._id as Id<"modules">,
        patterns: nextPatterns,
      });
      if (editing?._id === module._id) {
        setPatterns(nextPatterns.join("\n"));
      }
      setNewRuleDrafts((prev) => ({ ...prev, [module._id]: "" }));
      push("Rule added");
    } catch (err) {
      setRuleErrors((prev) => ({
        ...prev,
        [module._id]: errorMessage(err, "Couldn't add rule"),
      }));
    } finally {
      setUpdatingRuleModuleId(null);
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
          <p className="text-xs text-stone-400">
            Just add your module names — sort your classes below in one click to
            teach automatic matching.
          </p>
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

          <div>
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-400 transition-colors hover:text-stone-600"
            >
              <CaretIcon open={showAdvanced} className="h-3 w-3" />
              <span>Advanced: manual matching rules</span>
            </button>
            {showAdvanced && (
              <div className="mt-2">
                <Field label="Patterns" hint="optional · one regex per line">
                  <TextArea
                    value={patterns}
                    onChange={(event) => setPatterns(event.target.value)}
                    placeholder={"COMP\\d{4}\nComputer Systems"}
                    rows={3}
                    className="font-mono"
                  />
                </Field>
              </div>
            )}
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
        <SectionTitle
          right={
            onGoToExams ? (
              <Button variant="secondary" size="sm" onClick={onGoToExams}>
                Exams →
              </Button>
            ) : undefined
          }
        >
          Modules
        </SectionTitle>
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
              const isRulesOpen = openRulesModuleId === module._id;
              const classCount = eventCountByModuleId.get(module._id) ?? 0;
              const ruleSummary =
                module.patterns.length > 0
                  ? module.patterns.map((p) => formatPatternLabel(p)).join(", ")
                  : "No rules yet — sort a class below";
              const ruleError = ruleErrors[module._id];
              const isUpdatingRule = updatingRuleModuleId === module._id;

              return (
                <div
                  key={module._id}
                  className="rounded-lg border border-cream-200 bg-cream-50 px-3 py-2"
                  style={{ borderLeft: `3px solid ${accent}` }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-stone-700">
                          {module.name}
                        </p>
                        {events != null && (
                          <span className="flex-shrink-0 text-[10px] font-bold text-stone-400">
                            {classCount} {classCount === 1 ? "class" : "classes"}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-stone-400">
                        {ruleSummary}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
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
                        variant={isRulesOpen ? "ghost" : "secondary"}
                        size="sm"
                        aria-expanded={isRulesOpen}
                        onClick={() =>
                          setOpenRulesModuleId((prev) =>
                            prev === module._id ? null : module._id,
                          )
                        }
                      >
                        Rules ({module.patterns.length})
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
                  </div>

                  {isRulesOpen && (
                    <div className="mt-2 space-y-2 border-t border-cream-200 pt-2">
                      {module.patterns.length === 0 ? (
                        <p className="text-xs text-stone-400">
                          No matching rules yet. Sort a class below to teach one
                          automatically, or add one here.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {module.patterns.map((pattern) => (
                            <span
                              key={pattern}
                              title={pattern}
                              className="inline-flex items-center gap-1 rounded-lg border border-cream-200 bg-white px-2 py-1 text-xs font-semibold text-stone-600"
                            >
                              <span>{formatPatternLabel(pattern)}</span>
                              <button
                                type="button"
                                disabled={isUpdatingRule}
                                aria-label={`Remove rule ${formatPatternLabel(pattern)}`}
                                onClick={() => void removeRule(module, pattern)}
                                className="rounded p-0.5 text-stone-400 transition-colors hover:bg-rose-50 hover:text-rose-500 disabled:opacity-40"
                              >
                                <CloseIcon className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void addRule(module);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <TextInput
                          value={newRuleDrafts[module._id] ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNewRuleDrafts((prev) => ({
                              ...prev,
                              [module._id]: val,
                            }));
                            if (ruleError) {
                              setRuleErrors((prev) => ({
                                ...prev,
                                [module._id]: null,
                              }));
                            }
                          }}
                          placeholder="Add rule (text or regex)…"
                          aria-label={`Add rule for ${module.name}`}
                          className="py-1.5 text-xs font-mono"
                        />
                        <Button
                          type="submit"
                          variant="secondary"
                          size="sm"
                          disabled={isUpdatingRule}
                          className="flex-shrink-0"
                        >
                          Add rule
                        </Button>
                      </form>
                      {ruleError && (
                        <p className="text-xs text-rose-500">{ruleError}</p>
                      )}
                    </div>
                  )}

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

      <ClassCategoriser modules={modules} events={events} />
    </div>
  );
}
