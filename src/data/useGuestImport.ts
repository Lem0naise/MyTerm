import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useGuest } from "../hooks/useGuestMode";
import { guestPomoStore } from "./guestPomo";
import { guestTodoStore } from "./guestTodos";
import { useStoreValue } from "./guestStore";
import { errorMessage, useToast } from "./toastContext";

const importedKey = (userId: string) => `unitrack:guest:imported:${userId}`;
const promptedKey = (userId: string) => `unitrack:guest:import-prompted:${userId}`;

// Guest libraries can be large, so send them in batches. Both mutations are
// idempotent, which makes a retry (or a second tab) safe.
const TODO_CHUNK = 200;
const SESSION_CHUNK = 500;

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Ignore storage failures; the import still succeeded.
  }
}

/**
 * One-time migration of browser guest data into a signed-in account. The guest
 * copy is deliberately preserved so nothing is lost if the user wants it back.
 */
export function useGuestImport() {
  const { isGuest } = useGuest();
  const viewer = useQuery(api.users.viewer, isGuest ? "skip" : {});
  const userId = viewer?.id;
  const guestTodos = useStoreValue(guestTodoStore);
  const guestSessions = useStoreValue(guestPomoStore);
  const importTodos = useMutation(api.todos.importMany);
  const importSessions = useMutation(api.pomo.importMany);
  const { push } = useToast();

  const [dismissed, setDismissed] = useState(() => {
    if (!userId) return true;
    return readFlag(promptedKey(userId)) || readFlag(importedKey(userId));
  });
  const [alreadyImported, setAlreadyImported] = useState(() =>
    userId ? readFlag(importedKey(userId)) : false,
  );
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!userId) {
      setDismissed(true);
      setAlreadyImported(false);
      return;
    }
    setDismissed(readFlag(promptedKey(userId)) || readFlag(importedKey(userId)));
    setAlreadyImported(readFlag(importedKey(userId)));
  }, [userId]);

  const counts = {
    todos: guestTodos.length,
    sessions: guestSessions.length,
  };

  const showPrompt =
    !isGuest &&
    !!userId &&
    !dismissed &&
    !alreadyImported &&
    (counts.todos > 0 || counts.sessions > 0);

  const importAll = useCallback(async () => {
    if (!userId || busyRef.current) return;
    if (counts.todos === 0 && counts.sessions === 0) return;
    // Read the flag fresh: the prompt and Settings→Data each hold a hook
    // instance, and another tab may already have imported this browser.
    if (readFlag(importedKey(userId))) {
      setAlreadyImported(true);
      setDismissed(true);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      let importedTodos = 0;
      let importedSessions = 0;
      // Guest task id → account task id, so imported sessions keep their link.
      const accountIdByGuestId = new Map<string, Id<"todos">>();

      for (let start = 0; start < guestTodos.length; start += TODO_CHUNK) {
        const chunk = guestTodos.slice(start, start + TODO_CHUNK);
        const result = await importTodos({
          items: chunk.map((todo) => ({
            title: todo.title,
            description: todo.description,
            dueDate: todo.dueDate,
            highPriority: todo.highPriority,
            category: todo.category,
            subTasks: todo.subTasks,
            manualProgress: todo.manualProgress,
            estimateMinutes: todo.estimateMinutes,
            focusDate: todo.focusDate,
            focusOrder: todo.focusOrder,
            manualOrder: todo.manualOrder,
            snoozedUntil: todo.snoozedUntil,
            completed: todo.completed,
            completedAt: todo.completedAt,
            createdAt: todo.createdAt,
          })),
        });
        importedTodos += result.imported;
        result.ids.forEach((id, index) => {
          if (id) accountIdByGuestId.set(chunk[index]._id, id);
        });
      }

      for (let start = 0; start < guestSessions.length; start += SESSION_CHUNK) {
        const chunk = guestSessions.slice(start, start + SESSION_CHUNK);
        const result = await importSessions({
          items: chunk.map((session) => {
            const taskId = session.taskId
              ? accountIdByGuestId.get(session.taskId)
              : undefined;
            return {
              date: session.date,
              time: session.time,
              minutes: session.minutes,
              topic: session.topic,
              taskId,
              taskName: session.taskName,
              subTaskId: taskId ? session.subTaskId : undefined,
              subTaskName: session.subTaskName,
              notes: session.notes,
            };
          }),
        });
        importedSessions += result.imported;
      }

      writeFlag(importedKey(userId));
      setAlreadyImported(true);
      setDismissed(true);
      push(
        `Imported ${importedTodos} task${importedTodos === 1 ? "" : "s"} and ${importedSessions} focus session${importedSessions === 1 ? "" : "s"}`,
      );
    } catch (error) {
      push(errorMessage(error, "Couldn't import guest data"), "error");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [
    userId,
    counts.todos,
    counts.sessions,
    guestTodos,
    guestSessions,
    importTodos,
    importSessions,
    push,
  ]);

  const dismiss = useCallback(() => {
    if (userId) writeFlag(promptedKey(userId));
    setDismissed(true);
  }, [userId]);

  return { showPrompt, counts, importAll, dismiss, busy, alreadyImported };
}
