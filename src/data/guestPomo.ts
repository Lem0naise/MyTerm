import { useCallback, useMemo } from "react";
import type { PomoSession, SessionTaskRef } from "../lib/pomo";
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
    });
  }
  return sessions.sort((a, b) =>
    `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`),
  );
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
    ) => {
      const safeMinutes = Number.isFinite(minutes)
        ? Math.min(1440, Math.max(1, Math.round(minutes)))
        : 1;
      const session: PomoSession = {
        _id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date,
        time: (time || sessionTime()).slice(0, 5),
        minutes: safeMinutes,
        topic: topic.trim() || "Work",
        taskId: task?.taskId,
        taskName: task?.taskName,
      };
      guestPomoStore.set((prev) => [session, ...prev]);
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
    () => ({ addSession, removeSession, clearAll }),
    [addSession, removeSession, clearAll],
  );

  return { sessions: active ? sessions : [], actions };
}

export function clearGuestPomoSessions(): void {
  guestPomoStore.set([]);
}
