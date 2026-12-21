import { useCallback, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { aggregateSpent, type AggregatedSpent } from "../../convex/lib/planning";
import { useGuest } from "../hooks/useGuestMode";
import { useLocalCache } from "../hooks/useLocalCache";
import {
  aggregateTaskSpent,
  type AddSessionFn,
  type PomoSession,
  type SessionTaskRef,
  type SessionUpdatePatch,
  type TaskSpent,
} from "../lib/pomo";
import { applySessionPatch, useGuestPomoSessions } from "./guestPomo";
import { errorMessage, useToast } from "./toastContext";

type PomoListResult = NonNullable<FunctionReturnType<typeof api.pomo.list>>;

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
    ): Promise<string | undefined> => {
      const rounded = Math.max(1, Math.round(minutes));
      if (isGuest) {
        const id = await guest.actions.addSession(date, time, rounded, topic, task);
        push(`${rounded}m of ${topic.trim() || "Work"} saved`, "success");
        return id;
      }
      try {
        const id = await addMutation({
          date,
          time,
          minutes: rounded,
          topic,
          taskId: task?.taskId as Id<"todos"> | undefined,
          taskName: task?.taskName,
          subTaskId: task?.subTaskId,
          subTaskName: task?.subTaskName,
          notes: task?.notes?.trim() || undefined,
        });
        push(`${rounded}m of ${topic.trim() || "Work"} saved`, "success");
        return id as string;
      } catch (error) {
        push(errorMessage(error, "Couldn't save the focus session"), "error");
        return undefined;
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
  const updateMutation = useMutation(api.pomo.update).withOptimisticUpdate(
    (localStore, args) => {
      const current = localStore.getQuery(api.pomo.list, {});
      if (!current) return;
      localStore.setQuery(
        api.pomo.list,
        {},
        current.map((session) =>
          session._id === args.id
            ? (applySessionPatch(
                session as unknown as PomoSession,
                args,
              ) as unknown as PomoListResult[number])
            : session,
        ),
      );
    },
  );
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

  const updateSession = useCallback(
    async (id: string, patch: SessionUpdatePatch) => {
      if (isGuest) {
        await guest.actions.updateSession(id, patch);
        return;
      }
      try {
        await updateMutation({
          id: id as Id<"pomoSessions">,
          notes: patch.notes,
          topic: patch.topic,
          taskId:
            patch.taskId === null
              ? null
              : (patch.taskId as Id<"todos"> | undefined),
          taskName: patch.taskName,
          subTaskId: patch.subTaskId,
          subTaskName: patch.subTaskName,
        });
      } catch (error) {
        push(errorMessage(error, "Couldn't update the session"), "error");
      }
    },
    [isGuest, guest.actions, updateMutation, push],
  );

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
      updateSession,
      removeSession,
      clearAll,
    }),
    [sessions, isGuest, cached, addSession, updateSession, removeSession, clearAll],
  );
}

/** Saved focus time per task, used by task rows and the focus modal. */
export function useTaskSpent(
  todos: { _id: string }[] | null | undefined,
): Map<string, TaskSpent> {
  const { sessions } = usePomoSessions();
  return useMemo(() => aggregateTaskSpent(todos, sessions), [todos, sessions]);
}

/** Shared task + sub-task spent totals consumed by planning/progress helpers. */
export function useAggregatedSpent(): AggregatedSpent {
  const { sessions } = usePomoSessions();
  return useMemo(() => aggregateSpent(sessions), [sessions]);
}
