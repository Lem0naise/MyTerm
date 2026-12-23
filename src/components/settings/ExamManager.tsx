import { useState } from "react";
import { getTodayLocal } from "../../lib/date";
import { formatDuration } from "../../lib/duration";
import { formatShortDate } from "../../lib/tasks";
import {
  durationBetweenTimes,
  formatExamTimeRange,
} from "../../lib/timetableStatus";
import type { Exam, ExamInput, ExamPatch, Module } from "../../lib/types";
import { useConfirm } from "../ui/confirmContext";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";
import { Field, Select, TextArea, TextInput } from "../ui/Field";

function toExamPatch(input: ExamInput, includeModule: boolean): ExamPatch {
  const patch: ExamPatch = {
    title: input.title.trim(),
    date: input.date.trim(),
    time: input.time?.trim() ? input.time.trim() : null,
    endTime: input.endTime?.trim() ? input.endTime.trim() : null,
    location: input.location?.trim() ? input.location.trim() : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
  if (includeModule) {
    patch.moduleId = input.moduleId ? input.moduleId : null;
  }
  return patch;
}

export function ExamForm({
  initial,
  defaultModuleId,
  modules,
  showModuleSelect = false,
  placeholderTitle = "e.g. Algorithms Final",
  onSubmit,
  onCancel,
}: {
  initial?: Exam;
  defaultModuleId?: string;
  modules?: Module[];
  showModuleSelect?: boolean;
  placeholderTitle?: string;
  onSubmit: (input: ExamInput) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(initial?.date ?? getTodayLocal());
  const [time, setTime] = useState(initial?.time ?? "");
  const [endTime, setEndTime] = useState(initial?.endTime ?? "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [moduleId, setModuleId] = useState(
    initial?.moduleId ?? defaultModuleId ?? "",
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const trimmedTime = time.trim();
  const trimmedEndTime = endTime.trim();
  const timeRangeInvalid =
    Boolean(trimmedTime) &&
    Boolean(trimmedEndTime) &&
    trimmedEndTime <= trimmedTime;
  const durationMinutes =
    trimmedTime && trimmedEndTime && !timeRangeInvalid
      ? durationBetweenTimes(trimmedTime, trimmedEndTime)
      : null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedDate = date.trim();
    if (!trimmedTitle) {
      setError("Enter an exam title.");
      return;
    }
    if (!trimmedDate) {
      setError("Choose an exam date.");
      return;
    }
    if (timeRangeInvalid) {
      setError("End time must be after start time");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const ok = await onSubmit({
        title: trimmedTitle,
        date: trimmedDate,
        time: trimmedTime || undefined,
        endTime: trimmedEndTime || undefined,
        location: location.trim() || undefined,
        notes: notes.trim() || undefined,
        moduleId: showModuleSelect
          ? moduleId || undefined
          : defaultModuleId || initial?.moduleId || undefined,
      });
      if (ok) onCancel();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-2.5 rounded-xl border border-dashed border-cream-300 bg-white p-3"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <Field label="Title">
          <TextInput
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError("");
            }}
            placeholder={placeholderTitle}
            autoFocus
            required
          />
        </Field>
        <Field label="Date">
          <TextInput
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              if (error) setError("");
            }}
            required
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Field label="Start time" hint="optional">
          <TextInput
            type="time"
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              if (error) setError("");
            }}
          />
        </Field>
        <Field
          label="End time"
          hint={
            durationMinutes !== null
              ? formatDuration(durationMinutes)
              : "optional"
          }
        >
          <TextInput
            type="time"
            value={endTime}
            onChange={(event) => {
              setEndTime(event.target.value);
              if (error) setError("");
            }}
          />
        </Field>
        <Field label="Location" hint="optional">
          <TextInput
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="e.g. Exam Hall A"
          />
        </Field>
      </div>

      {timeRangeInvalid && !error && (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-500">
          End time must be after start time
        </p>
      )}

      {showModuleSelect && modules && modules.length > 0 && (
        <Field label="Module" hint="optional">
          <Select
            value={moduleId}
            onChange={(event) => setModuleId(event.target.value)}
          >
            <option value="">None (standalone)</option>
            {modules.map((module) => (
              <option key={module._id} value={module._id}>
                {module.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Field label="Notes" hint="optional">
        <TextArea
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Seat number, allowed materials, topics…"
        />
      </Field>

      {error && (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-500">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={saving}>
          {saving ? "Saving…" : initial ? "Save exam" : "Add exam"}
        </Button>
      </div>
    </form>
  );
}

export function ExamRow({
  exam,
  modules,
  showModuleSelect = false,
  onUpdate,
  onRemove,
}: {
  exam: Exam;
  modules?: Module[];
  showModuleSelect?: boolean;
  onUpdate: (id: string, patch: ExamPatch) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <ExamForm
        initial={exam}
        modules={modules}
        showModuleSelect={showModuleSelect}
        onSubmit={(input) => onUpdate(exam._id, toExamPatch(input, showModuleSelect))}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const metaParts = [formatShortDate(exam.date)];
  const timeRange = formatExamTimeRange(exam.time, exam.endTime);
  if (timeRange) metaParts.push(timeRange);
  if (exam.location) metaParts.push(exam.location);

  const handleDelete = async () => {
    const ok = await confirm({
      title: "Delete exam?",
      message: `Remove "${exam.title}"? Linked tasks will keep their content but lose this exam link.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (ok) await onRemove(exam._id);
  };

  return (
    <div className="flex items-center gap-2 rounded-lg border border-cream-200 bg-white px-2.5 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold text-stone-700">{exam.title}</p>
        <p className="truncate text-[11px] font-medium text-stone-400">
          {metaParts.join(" · ")}
        </p>
      </div>
      <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
        Edit
      </Button>
      <Button
        variant="danger"
        size="sm"
        onClick={() => void handleDelete()}
      >
        Delete
      </Button>
    </div>
  );
}

export function ExamsCard({
  title,
  emptyMessage,
  addButtonLabel,
  exams,
  modules,
  showModuleSelect = false,
  onCreate,
  onUpdate,
  onRemove,
}: {
  title: string;
  emptyMessage: string;
  addButtonLabel: string;
  exams: Exam[];
  modules?: Module[];
  showModuleSelect?: boolean;
  onCreate: (input: ExamInput) => Promise<string | undefined>;
  onUpdate: (id: string, patch: ExamPatch) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
}) {
  const [adding, setAdding] = useState(false);

  const sorted = [...exams].sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
  );

  return (
    <Card>
      <SectionTitle
        right={
          <Button
            variant={adding ? "ghost" : "secondary"}
            size="sm"
            onClick={() => setAdding((prev) => !prev)}
          >
            {adding ? "Close" : addButtonLabel}
          </Button>
        }
      >
        {title}
      </SectionTitle>

      <div className="space-y-2">
        {adding && (
          <ExamForm
            modules={modules}
            showModuleSelect={showModuleSelect}
            onSubmit={async (input) => Boolean(await onCreate(input))}
            onCancel={() => setAdding(false)}
          />
        )}

        {sorted.length === 0 ? (
          !adding && (
            <p className="text-xs text-stone-400">{emptyMessage}</p>
          )
        ) : (
          <div className="space-y-1.5">
            {sorted.map((exam) => (
              <ExamRow
                key={exam._id}
                exam={exam}
                modules={modules}
                showModuleSelect={showModuleSelect}
                onUpdate={onUpdate}
                onRemove={onRemove}
              />
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
