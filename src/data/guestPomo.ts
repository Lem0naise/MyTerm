import { useCallback, useMemo } from "react";
import type {
  PomoSession,
  SessionTaskRef,
  SessionUpdatePatch,
} from "../lib/pomo";
import { getLocalStorage, PersistentStore, useStoreValue } from "./guestStore";

const KEY = "unitrack:guest:pomo:sessions";

function normalizeSessions(value: unknown): PomoSession[] {
  if (!Array.isArray(value)) return [];
  const sessions: PomoSession[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (
      typeof raw._id !== "string" ||
      typeof raw.date !== "string" ||
      typeof raw.minutes !== "number"
    ) {
      continue;
    }
    sessions.push({
      _id: raw._id,
      date: raw.date,
      time: typeof raw.time === "string" ? raw.time : "00:00",
      minutes: raw.minutes,
      topic: typeof raw.topic === "string" ? raw.topic : "Work",
      taskId: typeof raw.taskId === "string" ? raw.taskId : undefined,
      taskName: typeof raw.taskName === "string" ? raw.taskName : undefined,
      subTaskId: typeof raw.subTaskId === "string" ? raw.subTaskId : undefined,
      subTaskName:
        typeof raw.subTaskName === "string" ? raw.subTaskName : undefined,
      notes: typeof raw.notes === "string" ? raw.notes : undefined,
    });
  }
  return sessions.sort((a, b) =>
    `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`),
  );
}

/** Pure session patch application, shared by the hook and tests. */
export function applySessionPatch(
  session: PomoSession,
  patch: SessionUpdatePatch,
): PomoSession {
  const next: PomoSession = { ...session };
  if (patch.notes !== undefined) {
    next.notes = patch.notes === null ? undefined : (patch.notes.trim() || undefined);
  }
  if (patch.topic !== undefined) {
    next.topic = patch.topic.trim() || "Work";
  }
  if (patch.taskId !== undefined) {
    if (patch.taskId === null) {
      next.taskId = undefined;
      next.taskName =
        patch.taskName === undefined || patch.taskName === null
          ? undefined
          : (patch.taskName.trim() || undefined);
      next.subTaskId = undefined;
      next.subTaskName = undefined;
    } else {
      const switched = patch.taskId !== session.taskId;
      next.taskId = patch.taskId;
      if (patch.taskName !== undefined) {
        next.taskName =
          patch.taskName === null ? undefined : (patch.taskName.trim() || undefined);
      }
      if (switched && patch.subTaskId === undefined) {
        next.subTaskId = undefined;
        next.subTaskName = undefined;
      }
    }
  } else if (patch.taskName !== undefined) {
    next.taskName =
      patch.taskName === null ? undefined : (patch.taskName.trim() || undefined);
  }

  if (patch.subTaskId !== undefined && patch.taskId !== null) {
    if (patch.subTaskId === null) {
      next.subTaskId = undefined;
      next.subTaskName = undefined;
    } else {
      const trimmed = patch.subTaskId.trim();
      if (!trimmed) {
        next.subTaskId = undefined;
        next.subTaskName = undefined;
      } else {
        next.subTaskId = trimmed;
        if (patch.subTaskName !== undefined) {
          next.subTaskName =
            patch.subTaskName === null
              ? undefined
              : (patch.subTaskName.trim() || undefined);
        }
      }
    }
  } else if (patch.subTaskName !== undefined && patch.taskId !== null) {
    next.subTaskName =
      patch.subTaskName === null
        ? undefined
        : (patch.subTaskName.trim() || undefined);
  }

  return next;
}

export const guestPomoStore = new PersistentStore<PomoSession[]>(
  KEY,
  getLocalStorage(),
  [],
  normalizeSessions,
);

function sessionTime(date = new Date()): string {
  return date.toTimeString().split(" ")[0].slice(0, 5);
}

export function useGuestPomoSessions(active: boolean) {
  const sessions = useStoreValue(guestPomoStore);

  const addSession = useCallback(
    async (
      date: string,
      time: string,
      minutes: number,
      topic: string,
      task?: SessionTaskRef,
    ): Promise<string> => {
      const safeMinutes = Number.isFinite(minutes)
        ? Math.min(1440, Math.max(1, Math.round(minutes)))
        : 1;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const session: PomoSession = {
        _id: id,
        date,
        time: (time || sessionTime()).slice(0, 5),
        minutes: safeMinutes,
        topic: topic.trim() || "Work",
        taskId: task?.taskId,
        taskName: task?.taskName,
        subTaskId: task?.subTaskId,
        subTaskName: task?.subTaskName,
        notes: task?.notes?.trim() || undefined,
      };
      guestPomoStore.set((prev) => [session, ...prev]);
      return id;
    },
    [],
  );

  const updateSession = useCallback(
    async (id: string, patch: SessionUpdatePatch) => {
      guestPomoStore.set((prev) =>
        prev.map((s) => (s._id === id ? applySessionPatch(s, patch) : s)),
      );
    },
    [],
  );

  const removeSession = useCallback(async (id: string) => {
    guestPomoStore.set((prev) => prev.filter((s) => s._id !== id));
  }, []);

  const clearAll = useCallback(async () => {
    guestPomoStore.set([]);
  }, []);

  const actions = useMemo(
    () => ({ addSession, updateSession, removeSession, clearAll }),
    [addSession, updateSession, removeSession, clearAll],
  );

  return { sessions: active ? sessions : [], actions };
}

export function clearGuestPomoSessions(): void {
  guestPomoStore.set([]);
}
