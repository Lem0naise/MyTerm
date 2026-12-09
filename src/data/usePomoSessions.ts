import { useCallback, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useGuest } from "../hooks/useGuestMode";
import { useLocalCache } from "../hooks/useLocalCache";
import {
  aggregateTaskSpent,
  type AddSessionFn,
  type PomoSession,
  type SessionTaskRef,
  type TaskSpent,
} from "../lib/pomo";
import { useGuestPomoSessions } from "./guestPomo";
import { errorMessage, useToast } from "./toastContext";

/** Lightweight write-only hook so components like App don't subscribe to api.pomo.list. */
export function useAddPomoSession(): AddSessionFn {
  const { isGuest } = useGuest();
  const guest = useGuestPomoSessions(isGuest);
  const addMutation = useMutation(api.pomo.add);
  const { push } = useToast();

  return useCallback<AddSessionFn>(
    async (
      date: string,
      time: string,
      minutes: number,
      topic: string,
      task?: SessionTaskRef,
    ) => {
      const rounded = Math.max(1, Math.round(minutes));
      if (isGuest) {
        await guest.actions.addSession(date, time, rounded, topic, task);
        push(`${rounded}m of ${topic.trim() || "Work"} saved`, "success");
        return;
      }
      try {
        await addMutation({
          date,
          time,
          minutes: rounded,
          topic,
          taskId: task?.taskId as Id<"todos"> | undefined,
          taskName: task?.taskName,
        });
        push(`${rounded}m of ${topic.trim() || "Work"} saved`, "success");
      } catch (error) {
        push(errorMessage(error, "Couldn't save the focus session"), "error");
      }
    },
    [isGuest, guest.actions, addMutation, push],
  );
}

/**
 * Session data for both guest and signed-in mode. Saving is tolerant: a failed
 * write surfaces a toast instead of breaking the timer.
 */
export function usePomoSessions() {
  const { isGuest } = useGuest();
  const guest = useGuestPomoSessions(isGuest);
  const live = useQuery(api.pomo.list, isGuest ? "skip" : {});
  const cached = useLocalCache<PomoSession[]>("pomo:sessions", live);
  const addSession = useAddPomoSession();
  const removeMutation = useMutation(api.pomo.remove).withOptimisticUpdate(
    (localStore, args) => {
      const current = localStore.getQuery(api.pomo.list, {});
      if (!current) return;
      localStore.setQuery(
        api.pomo.list,
        {},
        current.filter((session) => session._id !== args.id),
      );
    },
  );
  const clearAllMutation = useMutation(api.pomo.clearAll).withOptimisticUpdate(
    (localStore) => {
      const current = localStore.getQuery(api.pomo.list, {});
      if (!current) return;
      localStore.setQuery(api.pomo.list, {}, []);
    },
  );
  const { push } = useToast();

  const removeSession = useCallback(
    async (id: string) => {
      if (isGuest) {
        await guest.actions.removeSession(id);
        return;
      }
      try {
        await removeMutation({ id: id as Id<"pomoSessions"> });
      } catch (error) {
        push(errorMessage(error, "Couldn't delete the session"), "error");
      }
    },
    [isGuest, guest.actions, removeMutation, push],
  );

  const clearAll = useCallback(async () => {
    if (isGuest) {
      await guest.actions.clearAll();
      return;
    }
    try {
      await clearAllMutation({});
    } catch (error) {
      push(errorMessage(error, "Couldn't clear sessions"), "error");
    }
  }, [isGuest, guest.actions, clearAllMutation, push]);

  const sessions: PomoSession[] = useMemo(
    () => (isGuest ? guest.sessions : ((cached ?? []) as PomoSession[])),
    [isGuest, guest.sessions, cached],
  );

  return useMemo(
    () => ({
      sessions,
      loading: !isGuest && cached === undefined,
      addSession,
      removeSession,
      clearAll,
    }),
    [sessions, isGuest, cached, addSession, removeSession, clearAll],
  );
}

/** Saved focus time per task, used by task rows and the focus modal. */
export function useTaskSpent(
  todos: { _id: string }[] | null | undefined,
): Map<string, TaskSpent> {
  const { sessions } = usePomoSessions();
  return useMemo(() => aggregateTaskSpent(todos, sessions), [todos, sessions]);
}
