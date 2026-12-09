import { useCallback, useMemo } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { eventTimeState, type EventTimeState } from "../lib/timetableStatus";
import type { TimetableEvent } from "../lib/types";
import { errorMessage, useToast } from "./toastContext";

export type SettableStatus = "pending" | "done" | "skipped";

export interface EventActions {
  setStatus: (eventId: string, date: string, status: SettableStatus) => Promise<void>;
  toggleDone: (eventId: string, date: string, currentStatus: string) => Promise<void>;
  addTodo: (eventId: string, date: string, today: string) => Promise<void>;
  removeTodo: (eventId: string, date: string) => Promise<void>;
}

function optimisticSetStatus(
  localStore: Parameters<
    ReturnType<typeof useMutation<typeof api.occurrences.setStatus>>["withOptimisticUpdate"]
  >[0] extends (ls: infer L, ...rest: never[]) => unknown
    ? L
    : never,
  args: { eventId: Id<"timetableEvents">; date: string; status: SettableStatus },
) {
  const dayOfWeek = new Date(args.date + "T12:00:00").getDay();
  const queryArgs = { date: args.date, dayOfWeek };
  const current = localStore.getQuery(api.timetable.getForDate, queryArgs);
  if (!current) return;
  const now = Date.now();
  localStore.setQuery(
    api.timetable.getForDate,
    queryArgs,
    current.map((event) => {
      if (event._id !== args.eventId) return event;
      if (!event.occurrence) {
        return {
          ...event,
          occurrence: {
            _id: `optimistic:${args.eventId}:${args.date}` as Id<"occurrences">,
            _creationTime: now,
            userId: event.userId,
            eventId: event._id,
            date: args.date,
            status: args.status,
            completedAt: args.status === "done" ? now : undefined,
            linkedTodo: undefined,
          },
        };
      }
      return {
        ...event,
        occurrence: {
          ...event.occurrence,
          status: args.status,
          completedAt: args.status === "done" ? now : undefined,
          linkedTodo: event.occurrence.linkedTodo
            ? {
                ...event.occurrence.linkedTodo,
                completed: args.status === "done",
              }
            : undefined,
        },
      };
    }),
  );
}

/**
 * One implementation of the timetable ↔ task actions for the day list, week
 * grid, Home panel and detail sheet.
 */
export function useEventActions(): EventActions {
  const setStatusMutation = useMutation(
    api.occurrences.setStatus,
  ).withOptimisticUpdate(optimisticSetStatus);
  const convertMutation = useMutation(api.occurrences.convertToTodo);
  const unlinkMutation = useMutation(
    api.occurrences.unlinkTodo,
  ).withOptimisticUpdate((localStore, args) => {
    const dayOfWeek = new Date(args.date + "T12:00:00").getDay();
    const queryArgs = { date: args.date, dayOfWeek };
    const current = localStore.getQuery(api.timetable.getForDate, queryArgs);
    if (!current) return;
    let removedTodoId: Id<"todos"> | undefined;
    localStore.setQuery(
      api.timetable.getForDate,
      queryArgs,
      current.map((event) => {
        if (event._id !== args.eventId) return event;
        removedTodoId = event.occurrence?.linkedTodo?._id ?? event.occurrence?.todoId;
        return {
          ...event,
          occurrence: event.occurrence
            ? {
                ...event.occurrence,
                status: "skipped" as const,
                todoId: undefined,
                linkedTodo: undefined,
              }
            : null,
        };
      }),
    );
    if (removedTodoId) {
      for (const listArgs of [
        { includeCompleted: true },
        { includeCompleted: false },
      ] as const) {
        const todos = localStore.getQuery(api.todos.list, listArgs);
        if (!todos) continue;
        localStore.setQuery(
          api.todos.list,
          listArgs,
          todos.filter((todo) => todo._id !== removedTodoId),
        );
      }
    }
  });
  const { push } = useToast();

  const setStatus = useCallback(
    async (eventId: string, date: string, status: SettableStatus) => {
      try {
        await setStatusMutation({
          eventId: eventId as Id<"timetableEvents">,
          date,
          status,
        });
      } catch (error) {
        push(errorMessage(error, "Couldn't update the lecture"), "error");
      }
    },
    [setStatusMutation, push],
  );

  const toggleDone = useCallback(
    async (eventId: string, date: string, currentStatus: string) => {
      await setStatus(eventId, date, currentStatus === "done" ? "pending" : "done");
    },
    [setStatus],
  );

  const addTodo = useCallback(
    async (eventId: string, date: string, today: string) => {
      try {
        await convertMutation({
          eventId: eventId as Id<"timetableEvents">,
          date,
          today,
        });
        push("Catch-up task added");
      } catch (error) {
        push(errorMessage(error, "Couldn't add the catch-up task"), "error");
      }
    },
    [convertMutation, push],
  );

  const removeTodo = useCallback(
    async (eventId: string, date: string) => {
      try {
        await unlinkMutation({
          eventId: eventId as Id<"timetableEvents">,
          date,
        });
        push("Removed from tasks");
      } catch (error) {
        push(errorMessage(error, "Couldn't remove the task"), "error");
      }
    },
    [unlinkMutation, push],
  );

  return useMemo(
    () => ({ setStatus, toggleDone, addTodo, removeTodo }),
    [setStatus, toggleDone, addTodo, removeTodo],
  );
}

export interface EventFlags {
  status: "pending" | "done" | "todo" | "skipped";
  timeState: EventTimeState;
  isDone: boolean;
  isTodo: boolean;
  isSkipped: boolean;
  needsCatchup: boolean;
}

export function eventFlags(
  event: TimetableEvent,
  date: string,
  today: string,
  currentTime: string,
): EventFlags {
  const status = event.occurrence?.status ?? "pending";
  const isPastDate = date < today;
  const timeState = eventTimeState(
    event.startTime,
    event.endTime,
    date === today,
    currentTime,
    isPastDate,
  );
  const isDone = status === "done";
  const isTodo = status === "todo";
  const isSkipped = status === "skipped";
  return {
    status,
    timeState,
    isDone,
    isTodo,
    isSkipped,
    needsCatchup: timeState === "past" && !isDone && !isTodo && !isSkipped,
  };
}
