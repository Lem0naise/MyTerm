import { useCallback, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useGuest } from "../hooks/useGuestMode";
import { useLocalCache } from "../hooks/useLocalCache";
import type {
  BulkTodoEdit,
  SubTask,
  Todo,
  TodoInput,
  TodoPatch,
} from "../lib/types";
import { useGuestTodos } from "./guestTodos";
import { errorMessage, useToast } from "./toastContext";

export interface TodoActions {
  create: (input: TodoInput) => Promise<boolean>;
  update: (id: string, patch: TodoPatch) => Promise<boolean>;
  complete: (id: string, completed: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  reorder: (updates: { id: string; manualOrder: number }[]) => Promise<void>;
  updateSubTasks: (id: string, subTasks: SubTask[]) => Promise<void>;
  updateProgress: (id: string, value: number) => Promise<void>;
  setEstimate: (id: string, minutes: number | null) => Promise<void>;
  setFocus: (id: string, focusDate?: string) => Promise<void>;
  reorderFocus: (updates: { id: string; focusOrder: number }[]) => Promise<void>;
  snooze: (id: string, until?: string) => Promise<void>;
  bulkUpdate: (edits: BulkTodoEdit[]) => Promise<void>;
  bulkRemove: (ids: string[]) => Promise<void>;
}

/**
 * The only way views read/write tasks. Guest actions go to the shared
 * localStorage store, authenticated actions to Convex; both expose the same
 * shape so components never branch on guest mode for mutations.
 */
export function useTodos(options: { includeCompleted?: boolean } = {}) {
  const includeCompleted = options.includeCompleted ?? true;
  const { isGuest } = useGuest();
  const guest = useGuestTodos(isGuest);
  const live = useQuery(api.todos.list, isGuest ? "skip" : { includeCompleted });
  const cached = useLocalCache<Todo[]>(
    includeCompleted ? "todos:all" : "todos:pending",
    live as Todo[] | null | undefined,
  );
  const { push } = useToast();

  const createMutation = useMutation(api.todos.create);
  const updateMutation = useMutation(api.todos.update);
  const completeMutation = useMutation(api.todos.complete);
  const removeMutation = useMutation(api.todos.remove);
  const reorderMutation = useMutation(api.todos.reorder);
  const subTasksMutation = useMutation(api.todos.updateSubTasks);
  const progressMutation = useMutation(api.todos.updateProgress);
  const estimateMutation = useMutation(api.todos.setEstimate);
  const focusMutation = useMutation(api.todos.setFocus);
  const reorderFocusMutation = useMutation(api.todos.reorderFocus);
  const snoozeMutation = useMutation(api.todos.snooze);
  const bulkUpdateMutation = useMutation(api.todos.bulkUpdate);
  const bulkRemoveMutation = useMutation(api.todos.bulkRemove);

  const run = useCallback(
    async (action: () => Promise<unknown>, fallback: string): Promise<boolean> => {
      try {
        await action();
        return true;
      } catch (error) {
        push(errorMessage(error, fallback), "error");
        return false;
      }
    },
    [push],
  );

  const actions = useMemo<TodoActions>(
    () => ({
      create: async (input) =>
        run(async () => {
          if (isGuest) {
            guest.actions.create(input);
          } else {
            await createMutation({
              ...input,
              title: input.title.trim(),
              highPriority: input.highPriority ?? false,
              linkedEventId: input.linkedEventId as
                | Id<"timetableEvents">
                | undefined,
              moduleId: input.moduleId as Id<"modules"> | undefined,
            });
          }
        }, "Couldn't create the task"),
      update: async (id, patch) =>
        run(async () => {
          if (isGuest) guest.actions.update(id, patch);
          else {
            await updateMutation({
              ...patch,
              id: id as Id<"todos">,
              linkedEventId:
                patch.linkedEventId === null
                  ? null
                  : (patch.linkedEventId as
                      | Id<"timetableEvents">
                      | undefined),
              moduleId:
                patch.moduleId === null
                  ? null
                  : (patch.moduleId as Id<"modules"> | undefined),
            });
          }
        }, "Couldn't save the task"),
      complete: async (id, completed) => {
        await run(async () => {
          if (isGuest) guest.actions.complete(id, completed);
          else await completeMutation({ id: id as Id<"todos">, completed });
        }, "Couldn't update the task");
      },
      remove: async (id) => {
        await run(async () => {
          if (isGuest) guest.actions.remove(id);
          else await removeMutation({ id: id as Id<"todos"> });
        }, "Couldn't delete the task");
      },
      reorder: async (updates) => {
        await run(async () => {
          if (isGuest) guest.actions.reorder(updates);
          else {
            await reorderMutation({
              updates: updates.map((u) => ({
                id: u.id as Id<"todos">,
                manualOrder: u.manualOrder,
              })),
            });
          }
        }, "Couldn't reorder tasks");
      },
      updateSubTasks: async (id, subTasks) => {
        await run(async () => {
          if (isGuest) guest.actions.updateSubTasks(id, subTasks);
          else {
            await subTasksMutation({ id: id as Id<"todos">, subTasks });
          }
        }, "Couldn't update steps");
      },
      updateProgress: async (id, value) => {
        await run(async () => {
          if (isGuest) guest.actions.updateProgress(id, value);
          else {
            await progressMutation({
              id: id as Id<"todos">,
              manualProgress: value,
            });
          }
        }, "Couldn't update progress");
      },
      setEstimate: async (id, minutes) => {
        await run(async () => {
          if (isGuest) {
            guest.actions.update(id, { estimateMinutes: minutes });
          } else {
            await estimateMutation({ id: id as Id<"todos">, minutes });
          }
        }, "Couldn't update the estimate");
      },
      setFocus: async (id, focusDate) => {
        await run(async () => {
          if (isGuest) guest.actions.setFocus(id, focusDate);
          else {
            await focusMutation({ id: id as Id<"todos">, focusDate });
          }
        }, "Couldn't update My Day");
      },
      reorderFocus: async (updates) => {
        await run(async () => {
          if (isGuest) guest.actions.reorderFocus(updates);
          else {
            await reorderFocusMutation({
              updates: updates.map((u) => ({
                id: u.id as Id<"todos">,
                focusOrder: u.focusOrder,
              })),
            });
          }
        }, "Couldn't reorder My Day");
      },
      snooze: async (id, until) => {
        await run(async () => {
          if (isGuest) guest.actions.snooze(id, until);
          else await snoozeMutation({ id: id as Id<"todos">, until });
        }, "Couldn't snooze the task");
      },
      bulkUpdate: async (edits) => {
        await run(async () => {
          if (isGuest) {
            guest.actions.bulkUpdate(edits);
          } else {
            await bulkUpdateMutation({
              updates: edits.map((edit) => ({
                id: edit.id as Id<"todos">,
                dueDate: edit.dueDate,
                highPriority: edit.highPriority,
                category: edit.category,
                snoozedUntil: edit.snoozedUntil,
                focusDate: edit.focusDate,
              })),
            });
          }
        }, "Couldn't update the selected tasks");
      },
      bulkRemove: async (ids) => {
        await run(async () => {
          if (isGuest) guest.actions.bulkRemove(ids);
          else {
            await bulkRemoveMutation({ ids: ids as Id<"todos">[] });
          }
        }, "Couldn't delete the selected tasks");
      },
    }),
    [
      run,
      isGuest,
      guest.actions,
      createMutation,
      updateMutation,
      completeMutation,
      removeMutation,
      reorderMutation,
      subTasksMutation,
      progressMutation,
      estimateMutation,
      focusMutation,
      reorderFocusMutation,
      snoozeMutation,
      bulkUpdateMutation,
      bulkRemoveMutation,
    ],
  );

  const todos: Todo[] | undefined = isGuest
    ? includeCompleted
      ? guest.todos
      : guest.todos.filter((todo) => !todo.completed)
    : ((cached ?? undefined) as Todo[] | undefined);

  return {
    todos,
    loading: !isGuest && todos === undefined,
    actions,
  };
}
