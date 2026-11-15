import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useGuest } from "../hooks/useGuestMode";
import { guestPomoStore } from "./guestPomo";
import { guestTodoStore } from "./guestTodos";
import { useStoreValue } from "./guestStore";
import { errorMessage, useToast } from "./toastContext";

const importedKey = (userId: string) => `unitrack:guest:imported:${userId}`;
const promptedKey = (userId: string) => `unitrack:guest:import-prompted:${userId}`;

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
  const viewer = useQuery(api.users.viewer);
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
    if (!userId || busy) return;
    if (counts.todos === 0 && counts.sessions === 0) return;
    setBusy(true);
    try {
      let importedTodos = 0;
      let importedSessions = 0;
      if (counts.todos > 0) {
        importedTodos = await importTodos({
          items: guestTodos.map((todo) => ({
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
            snoozedUntil: todo.snoozedUntil,
            completed: todo.completed,
            completedAt: todo.completedAt,
            createdAt: todo.createdAt,
          })),
        });
      }
      if (counts.sessions > 0) {
        importedSessions = await importSessions({
          items: guestSessions.map((session) => ({
            date: session.date,
            time: session.time,
            minutes: session.minutes,
            topic: session.topic,
            taskName: session.taskName,
          })),
        });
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
      setBusy(false);
    }
  }, [
    userId,
    busy,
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
