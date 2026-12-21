import { useEffect, useState } from "react";
import { useAggregatedSpent, usePomoSessions } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { formatDuration } from "../../lib/duration";
import { subTaskSpentKey } from "../../lib/tasks";
import { CheckIcon, CloseIcon } from "../icons";
import {
  clearLastSavedSession,
  useLastSavedSession,
} from "./timerState";

/**
 * Warm, non-blocking post-session wrap-up card so the user can tick off the
 * finished step/task and capture a 1-line note without leaving Focus.
 */
export function SessionWrapUpCard({ className = "" }: { className?: string }) {
  const lastSaved = useLastSavedSession();
  const { todos, actions } = useTodos({ includeCompleted: true });
  const { updateSession } = usePomoSessions();
  const spent = useAggregatedSpent();

  const [note, setNote] = useState("");
  const [savedForKey, setSavedForKey] = useState<number | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  const completedAt = lastSaved?.completedAt ?? null;
  useEffect(() => {
    setNote("");
    setSavedForKey(null);
  }, [completedAt]);

  if (!lastSaved) return null;

  const linkedTodo = lastSaved.taskId
    ? todos?.find((t) => t._id === lastSaved.taskId)
    : undefined;
  const linkedSubTask =
    linkedTodo && lastSaved.subTaskId
      ? linkedTodo.subTasks?.find((s) => s.id === lastSaved.subTaskId)
      : undefined;

  const label = linkedSubTask
    ? `${linkedTodo?.title ?? lastSaved.taskName ?? ""} → ${linkedSubTask.title}`
    : lastSaved.subTaskName && lastSaved.taskName
      ? `${lastSaved.taskName} → ${lastSaved.subTaskName}`
      : linkedTodo?.title || lastSaved.taskName || lastSaved.topic || "Focus";

  const spentMinutes = lastSaved.taskId
    ? lastSaved.subTaskId
      ? (spent.bySubTask.get(
          subTaskSpentKey(lastSaved.taskId, lastSaved.subTaskId),
        )?.minutes ?? 0)
      : (spent.byTask.get(lastSaved.taskId)?.minutes ?? 0)
    : 0;
  const estimateMinutes = linkedSubTask
    ? linkedSubTask.estimateMinutes
    : linkedTodo?.estimateMinutes;

  const noteSaved = savedForKey === lastSaved.completedAt;
  const canSaveNote = Boolean(lastSaved.sessionId) && note.trim().length > 0 && !savingNote;

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastSaved.sessionId || !note.trim() || savingNote) return;
    setSavingNote(true);
    try {
      await updateSession(lastSaved.sessionId, { notes: note.trim() });
      setSavedForKey(lastSaved.completedAt);
    } finally {
      setSavingNote(false);
    }
  };

  const handleToggleSubTask = () => {
    if (!linkedTodo || !linkedSubTask) return;
    void actions.patchSubTask(linkedTodo._id, linkedSubTask.id, {
      done: !linkedSubTask.done,
    });
  };

  const handleToggleTask = () => {
    if (!linkedTodo) return;
    void actions.complete(linkedTodo._id, !linkedTodo.completed);
  };

  return (
    <div
      className={`rounded-2xl border border-mint-200 bg-mint-50/60 p-3.5 text-left shadow-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-mint-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-mint-600">
              Just finished · {formatDuration(lastSaved.minutes)}
            </span>
            {lastSaved.taskId && (spentMinutes > 0 || estimateMinutes) && (
              <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
                {estimateMinutes
                  ? `${formatDuration(spentMinutes)} / ${formatDuration(estimateMinutes)}`
                  : `${formatDuration(spentMinutes)} total`}
              </span>
            )}
          </div>
          <p
            className="mt-1 truncate text-sm font-bold text-stone-700"
            title={label}
          >
            {label}
          </p>
        </div>
        <button
          type="button"
          onClick={clearLastSavedSession}
          aria-label="Dismiss wrap-up"
          className="flex-shrink-0 rounded-lg p-1 text-stone-400 transition-colors hover:bg-white hover:text-stone-600"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {linkedTodo && linkedSubTask ? (
          <button
            type="button"
            onClick={handleToggleSubTask}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              linkedSubTask.done
                ? "bg-mint-500 text-white hover:bg-mint-600"
                : "border border-mint-300 bg-white text-mint-600 hover:bg-mint-100"
            }`}
          >
            <CheckIcon className="h-3.5 w-3.5" />
            <span>{linkedSubTask.done ? "Step done ✓" : "Mark step done ✓"}</span>
          </button>
        ) : linkedTodo ? (
          <button
            type="button"
            onClick={handleToggleTask}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              linkedTodo.completed
                ? "bg-mint-500 text-white hover:bg-mint-600"
                : "border border-mint-300 bg-white text-mint-600 hover:bg-mint-100"
            }`}
          >
            <CheckIcon className="h-3.5 w-3.5" />
            <span>{linkedTodo.completed ? "Task done ✓" : "Mark task done ✓"}</span>
          </button>
        ) : null}

        {linkedTodo && (linkedSubTask?.done || linkedTodo.completed) && (
          <span className="text-[10px] font-medium text-stone-400">
            tap to undo
          </span>
        )}
      </div>

      <form onSubmit={handleSaveNote} className="mt-2.5 flex gap-1.5">
        <input
          type="text"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            if (savedForKey !== null) setSavedForKey(null);
          }}
          placeholder="What I did / what's left…"
          aria-label="Session note"
          className="min-w-0 flex-1 rounded-xl border border-mint-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 placeholder-stone-300 focus:border-mint-400 focus:outline-none focus:ring-2 focus:ring-mint-200"
        />
        <button
          type="submit"
          disabled={!lastSaved.sessionId || (!canSaveNote && !noteSaved)}
          className={`flex-shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
            noteSaved
              ? "bg-mint-100 text-mint-600"
              : canSaveNote
                ? "bg-mint-500 text-white hover:bg-mint-600"
                : "cursor-not-allowed bg-stone-100 text-stone-400"
          }`}
        >
          {!lastSaved.sessionId
            ? "Saving…"
            : savingNote
              ? "Saving…"
              : noteSaved
                ? "Saved"
                : "Save note"}
        </button>
      </form>
    </div>
  );
}
