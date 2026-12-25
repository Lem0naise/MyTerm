import { useCallback, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useGuest } from "../hooks/useGuestMode";
import { useLocalCache } from "../hooks/useLocalCache";
import type {
  BulkTodoEdit,
  SubTask,
  SubTaskLink,
  SubTaskPatch,
  Todo,
  TodoInput,
  TodoPatch,
} from "../lib/types";
import {
  applyCarryOverFocus,
  applyReorderFocus,
  applyRescheduleMoves,
  applySetFocus,
  applySubTaskPatch,
  useGuestTodos,
} from "./guestTodos";
import { errorMessage, useToast } from "./toastContext";

type TodoListResult = NonNullable<FunctionReturnType<typeof api.todos.list>>;

const TODO_LIST_ARGS = [
  { includeCompleted: true },
  { includeCompleted: false },
] as const;

function patchTodoLists(
  localStore: OptimisticLocalStore,
  updater: (todos: TodoListResult, includeCompleted: boolean) => TodoListResult,
) {
  for (const args of TODO_LIST_ARGS) {
    const current = localStore.getQuery(api.todos.list, args);
    if (!current) continue;
    localStore.setQuery(api.todos.list, args, updater(current, args.includeCompleted));
  }
}

function optimisticComplete(
  localStore: OptimisticLocalStore,
  args: { id: Id<"todos">; completed: boolean },
) {
  const now = Date.now();
  patchTodoLists(localStore, (todos, includeCompleted) => {
    if (!includeCompleted && args.completed) {
      return todos.filter((todo) => todo._id !== args.id);
    }
    return todos.map((todo) =>
      todo._id === args.id
        ? {
            ...todo,
            completed: args.completed,
            completedAt: args.completed ? now : undefined,
          }
        : todo,
    );
  });
}

function optimisticUpdateSubTasks(
  localStore: OptimisticLocalStore,
  args: { id: Id<"todos">; subTasks: SubTask[] },
) {
  const now = Date.now();
  patchTodoLists(localStore, (todos) =>
    todos.map((todo) => {
      if (todo._id !== args.id) return todo;
      const prevById = new Map((todo.subTasks ?? []).map((s) => [s.id, s]));
      const nextSubTasks = args.subTasks.map((st) => ({
        ...st,
        completedAt: st.done
          ? (st.completedAt ?? prevById.get(st.id)?.completedAt ?? now)
          : undefined,
      }));
      return {
        ...todo,
        subTasks: nextSubTasks,
      };
    }),
  );
}

function optimisticPatchSubTask(
  localStore: OptimisticLocalStore,
  args: {
    id: Id<"todos">;
    subTaskId: string;
    title?: string;
    done?: boolean;
    estimateMinutes?: number | null;
    plannedDate?: string | null;
    plannedStartTime?: string | null;
    focusDate?: string | null;
    dismissedDate?: string | null;
    notes?: string | null;
    links?: SubTaskLink[] | null;
  },
) {
  const now = Date.now();
  patchTodoLists(localStore, (todos) =>
    todos.map((todo) => {
      if (todo._id !== args.id || !todo.subTasks) return todo;
      return {
        ...todo,
        subTasks: todo.subTasks.map((s) =>
          s.id === args.subTaskId ? applySubTaskPatch(s, args, now) : s,
        ),
      };
    }),
  );
}

function optimisticSetFocus(
  localStore: OptimisticLocalStore,
  args: {
    id: Id<"todos">;
    subTaskId?: string;
    focusDate?: string;
    dismissDate?: string;
  },
) {
  const now = Date.now();
  patchTodoLists(localStore, (todos) =>
    todos.map((todo) =>
      todo._id === args.id
        ? (applySetFocus(
            todo as unknown as Todo,
            args.focusDate,
            { subTaskId: args.subTaskId, dismissDate: args.dismissDate },
            now,
          ) as unknown as TodoListResult[number])
        : todo,
    ),
  );
}

export interface TodoActions {
  create: (input: TodoInput) => Promise<boolean>;
  update: (id: string, patch: TodoPatch) => Promise<boolean>;
  complete: (id: string, completed: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  reorder: (updates: { id: string; manualOrder: number }[]) => Promise<void>;
  updateSubTasks: (id: string, subTasks: SubTask[]) => Promise<void>;
  patchSubTask: (
    id: string,
    subTaskId: string,
    patch: SubTaskPatch,
  ) => Promise<void>;
  updateProgress: (id: string, value: number) => Promise<void>;
  setEstimate: (id: string, minutes: number | null) => Promise<void>;
  setFocus: (
    id: string,
    focusDate?: string,
    options?: { subTaskId?: string; dismissDate?: string },
  ) => Promise<void>;
  reorderFocus: (
    updates: { id: string; subTaskId?: string; focusOrder: number }[],
  ) => Promise<void>;
  carryOverFocus: (
    action: "move_to_today" | "dismiss",
    today: string,
    items: { id: string; subTaskId?: string }[],
  ) => Promise<void>;
  applyReschedule: (
    moves: {
      id: string;
      subTaskId: string;
      plannedDate: string;
      plannedStartTime?: string | null;
    }[],
  ) => Promise<void>;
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
  const updateMutation = useMutation(api.todos.update).withOptimisticUpdate(
    (localStore, args) => {
      patchTodoLists(localStore, (todos) =>
        todos.map((todo) => {
          if (todo._id !== args.id) return todo;
          const next = { ...todo };
          if (args.title !== undefined) next.title = args.title.trim();
          if (args.description !== undefined) {
            next.description = args.description?.trim() || undefined;
          }
          if (args.dueDate !== undefined) {
            next.dueDate = args.dueDate?.trim() || undefined;
          }
          if (args.highPriority !== undefined) next.highPriority = args.highPriority;
          if (args.category !== undefined) next.category = args.category ?? undefined;
          if (args.subTasks !== undefined) next.subTasks = args.subTasks;
          if (args.manualProgress !== undefined) {
            next.manualProgress = Math.min(100, Math.max(0, Math.round(args.manualProgress)));
          }
          if (args.estimateMinutes !== undefined) {
            next.estimateMinutes =
              args.estimateMinutes && args.estimateMinutes > 0
                ? Math.round(args.estimateMinutes)
                : undefined;
          }
          if (args.examId !== undefined) {
            next.examId = args.examId ?? undefined;
            if (args.examId === null) {
              next.examTitle = undefined;
              next.examDate = undefined;
            }
          }
          if (args.focusDate !== undefined) {
            next.focusDate = args.focusDate?.trim() || undefined;
            if (!next.focusDate) next.focusOrder = undefined;
          }
          if (args.focusOrder !== undefined) next.focusOrder = args.focusOrder;
          if (args.snoozedUntil !== undefined) {
            next.snoozedUntil = args.snoozedUntil?.trim() || undefined;
          }
          return next;
        }),
      );
    },
  );
  const completeMutation = useMutation(api.todos.complete).withOptimisticUpdate(
    optimisticComplete,
  );
  const removeMutation = useMutation(api.todos.remove).withOptimisticUpdate(
    (localStore, args) => {
      patchTodoLists(localStore, (todos) =>
        todos.filter((todo) => todo._id !== args.id),
      );
    },
  );
  const reorderMutation = useMutation(api.todos.reorder).withOptimisticUpdate(
    (localStore, args) => {
      const orderById = new Map(args.updates.map((u) => [u.id, u.manualOrder]));
      patchTodoLists(localStore, (todos) =>
        todos.map((todo) => {
          const manualOrder = orderById.get(todo._id);
          return manualOrder !== undefined ? { ...todo, manualOrder } : todo;
        }),
      );
    },
  );
  const subTasksMutation = useMutation(
    api.todos.updateSubTasks,
  ).withOptimisticUpdate(optimisticUpdateSubTasks);
  const patchSubTaskMutation = useMutation(
    api.todos.patchSubTask,
  ).withOptimisticUpdate(optimisticPatchSubTask);
  const progressMutation = useMutation(
    api.todos.updateProgress,
  ).withOptimisticUpdate((localStore, args) => {
    const manualProgress = Math.min(100, Math.max(0, Math.round(args.manualProgress)));
    patchTodoLists(localStore, (todos) =>
      todos.map((todo) =>
        todo._id === args.id ? { ...todo, manualProgress } : todo,
      ),
    );
  });
  const estimateMutation = useMutation(api.todos.setEstimate).withOptimisticUpdate(
    (localStore, args) => {
      const estimateMinutes =
        args.minutes !== null && args.minutes > 0
          ? Math.round(args.minutes)
          : undefined;
      patchTodoLists(localStore, (todos) =>
        todos.map((todo) =>
          todo._id === args.id ? { ...todo, estimateMinutes } : todo,
        ),
      );
    },
  );
  const focusMutation = useMutation(api.todos.setFocus).withOptimisticUpdate(
    optimisticSetFocus,
  );
  const reorderFocusMutation = useMutation(
    api.todos.reorderFocus,
  ).withOptimisticUpdate((localStore, args) => {
    patchTodoLists(
      localStore,
      (todos) =>
        applyReorderFocus(
          todos as unknown as Todo[],
          args.updates,
        ) as unknown as TodoListResult,
    );
  });
  const carryOverFocusMutation = useMutation(
    api.todos.carryOverFocus,
  ).withOptimisticUpdate((localStore, args) => {
    patchTodoLists(
      localStore,
      (todos) =>
        applyCarryOverFocus(
          todos as unknown as Todo[],
          args.action,
          args.today,
          args.items,
        ) as unknown as TodoListResult,
    );
  });
  const applyRescheduleMutation = useMutation(
    api.todos.applyReschedule,
  ).withOptimisticUpdate((localStore, args) => {
    patchTodoLists(
      localStore,
      (todos) =>
        applyRescheduleMoves(
          todos as unknown as Todo[],
          args.moves,
        ) as unknown as TodoListResult,
    );
  });
  const snoozeMutation = useMutation(api.todos.snooze).withOptimisticUpdate(
    (localStore, args) => {
      patchTodoLists(localStore, (todos) =>
        todos.map((todo) =>
          todo._id === args.id
            ? {
                ...todo,
                snoozedUntil: args.until,
                ...(args.until ? { focusDate: undefined, focusOrder: undefined } : {}),
              }
            : todo,
        ),
      );
    },
  );
  const bulkUpdateMutation = useMutation(api.todos.bulkUpdate).withOptimisticUpdate(
    (localStore, args) => {
      const byId = new Map(args.updates.map((u) => [u.id, u]));
      patchTodoLists(localStore, (todos) =>
        todos.map((todo) => {
          const edit = byId.get(todo._id);
          if (!edit) return todo;
          const next = { ...todo };
          if (edit.dueDate !== undefined) next.dueDate = edit.dueDate ?? undefined;
          if (edit.highPriority !== undefined) next.highPriority = edit.highPriority;
          if (edit.category !== undefined) next.category = edit.category ?? undefined;
          if (edit.snoozedUntil !== undefined) {
            next.snoozedUntil = edit.snoozedUntil ?? undefined;
          }
          if (edit.focusDate !== undefined) {
            next.focusDate = edit.focusDate ?? undefined;
            if (edit.focusDate === null) next.focusOrder = undefined;
          }
          return next;
        }),
      );
    },
  );
  const bulkRemoveMutation = useMutation(api.todos.bulkRemove).withOptimisticUpdate(
    (localStore, args) => {
      const removed = new Set(args.ids);
      patchTodoLists(localStore, (todos) =>
        todos.filter((todo) => !removed.has(todo._id)),
      );
    },
  );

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
              examId: input.examId as Id<"exams"> | undefined,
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
              examId:
                patch.examId === null
                  ? null
                  : (patch.examId as Id<"exams"> | undefined),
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
      patchSubTask: async (id, subTaskId, patch) => {
        await run(async () => {
          if (isGuest) guest.actions.patchSubTask(id, subTaskId, patch);
          else {
            await patchSubTaskMutation({
              id: id as Id<"todos">,
              subTaskId,
              ...patch,
            });
          }
        }, "Couldn't update step");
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
      setFocus: async (id, focusDate, options) => {
        await run(async () => {
          if (isGuest) guest.actions.setFocus(id, focusDate, options);
          else {
            await focusMutation({
              id: id as Id<"todos">,
              focusDate,
              subTaskId: options?.subTaskId,
              dismissDate: options?.dismissDate,
            });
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
                subTaskId: u.subTaskId,
                focusOrder: u.focusOrder,
              })),
            });
          }
        }, "Couldn't reorder My Day");
      },
      carryOverFocus: async (action, today, items) => {
        await run(async () => {
          if (isGuest) guest.actions.carryOverFocus(action, today, items);
          else {
            await carryOverFocusMutation({
              action,
              today,
              items: items.map((item) => ({
                id: item.id as Id<"todos">,
                subTaskId: item.subTaskId,
              })),
            });
          }
        }, "Couldn't update carried-over items");
      },
      applyReschedule: async (moves) => {
        await run(async () => {
          if (isGuest) guest.actions.applyReschedule(moves);
          else {
            await applyRescheduleMutation({
              moves: moves.map((m) => ({
                id: m.id as Id<"todos">,
                subTaskId: m.subTaskId,
                plannedDate: m.plannedDate,
                ...(m.plannedStartTime !== undefined
                  ? { plannedStartTime: m.plannedStartTime }
                  : {}),
              })),
            });
          }
        }, "Couldn't apply the rescheduled plan");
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
      patchSubTaskMutation,
      progressMutation,
      estimateMutation,
      focusMutation,
      reorderFocusMutation,
      carryOverFocusMutation,
      applyRescheduleMutation,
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
