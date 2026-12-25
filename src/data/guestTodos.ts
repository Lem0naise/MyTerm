import { useCallback, useMemo } from "react";
import type {
  BulkTodoEdit,
  Category,
  SubTask,
  SubTaskLink,
  SubTaskPatch,
  Todo,
  TodoInput,
  TodoPatch,
} from "../lib/types";
import { getLocalStorage, PersistentStore, useStoreValue } from "./guestStore";

const KEY = "unitrack:guest:todos";

function normalizeGuestTodos(value: unknown): Todo[] {
  if (!Array.isArray(value)) return [];
  const todos: Todo[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw._id !== "string" || typeof raw.title !== "string") continue;
    todos.push({
      ...(raw as unknown as Todo),
      highPriority: raw.highPriority === true,
      completed: raw.completed === true,
      createdAt:
        typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
    });
  }
  return todos;
}

export const guestTodoStore = new PersistentStore<Todo[]>(
  KEY,
  getLocalStorage(),
  [],
  normalizeGuestTodos,
);

export function newGuestId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeEstimateMinutes(value: number | null | undefined): number | undefined {
  if (value === null || value === undefined || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : undefined;
}

/** Pure patch application, shared by the hook and tests. */
export function applyTodoPatch(todo: Todo, patch: TodoPatch): Todo {
  const next: Todo = { ...todo };
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (trimmed) next.title = trimmed;
  }
  if (patch.description !== undefined) {
    next.description = patch.description?.trim() || undefined;
  }
  if (patch.dueDate !== undefined) next.dueDate = patch.dueDate ?? undefined;
  if (patch.highPriority !== undefined) next.highPriority = patch.highPriority;
  if (patch.category !== undefined) next.category = patch.category ?? undefined;
  if (patch.subTasks !== undefined) next.subTasks = patch.subTasks;
  if (patch.manualProgress !== undefined) {
    next.manualProgress = Math.min(100, Math.max(0, Math.round(patch.manualProgress)));
  }
  if (patch.estimateMinutes !== undefined) {
    next.estimateMinutes = normalizeEstimateMinutes(patch.estimateMinutes);
  }
  if (patch.linkedEventId !== undefined) {
    next.linkedEventId = patch.linkedEventId ?? undefined;
  }
  if (patch.moduleId !== undefined) next.moduleId = patch.moduleId ?? undefined;
  if (patch.examId !== undefined) {
    next.examId = patch.examId ?? undefined;
    if (patch.examId === null) {
      next.examTitle = undefined;
      next.examDate = undefined;
    }
  }
  if (patch.focusDate !== undefined) {
    next.focusDate = patch.focusDate ?? undefined;
    if (patch.focusDate === null) next.focusOrder = undefined;
  }
  if (patch.snoozedUntil !== undefined) {
    next.snoozedUntil = patch.snoozedUntil ?? undefined;
    if (patch.snoozedUntil) {
      next.focusDate = undefined;
      next.focusOrder = undefined;
    }
  }
  return next;
}

function applyBulkEdit(todo: Todo, edit: Omit<BulkTodoEdit, "id">): Todo {
  const patch: TodoPatch = {};
  if (edit.dueDate !== undefined) patch.dueDate = edit.dueDate;
  if (edit.highPriority !== undefined) patch.highPriority = edit.highPriority;
  if (edit.category !== undefined) patch.category = edit.category;
  if (edit.snoozedUntil !== undefined) patch.snoozedUntil = edit.snoozedUntil;
  if (edit.focusDate !== undefined) patch.focusDate = edit.focusDate;
  return applyTodoPatch(todo, patch);
}

/**
 * Applies drag-to-reorder positions to the stored array. The guest list renders
 * in store order for "manual" sort, so the array itself has to move; items the
 * reorder did not mention keep their relative order.
 */
export function applyGuestReorder(
  todos: Todo[],
  updates: { id: string; manualOrder: number }[],
): Todo[] {
  const order = new Map(updates.map((update) => [update.id, update.manualOrder]));
  return todos
    .map((todo, index) => ({ todo, index }))
    .sort((a, b) => {
      const orderA = order.get(a.todo._id);
      const orderB = order.get(b.todo._id);
      if (orderA === undefined && orderB === undefined) return a.index - b.index;
      if (orderA === undefined) return 1;
      if (orderB === undefined) return -1;
      return orderA - orderB;
    })
    .map(({ todo }) => todo);
}

function sanitizeLinks(
  links: SubTaskLink[] | undefined,
): SubTaskLink[] | undefined {
  if (!links) return undefined;
  const cleaned: SubTaskLink[] = [];
  for (const link of links) {
    const url = link.url.trim();
    if (!url) continue;
    const label = link.label?.trim();
    cleaned.push(label ? { label, url } : { url });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

/** Pure sub-task patch application, shared by the hook and tests. */
export function applySubTaskPatch(
  existing: SubTask,
  patch: SubTaskPatch,
  now = Date.now(),
): SubTask {
  const updated: SubTask = { ...existing };

  if (patch.title !== undefined) {
    const title = patch.title.trim();
    if (title) updated.title = title;
  }
  if (patch.done !== undefined) {
    updated.done = patch.done;
    updated.completedAt = patch.done
      ? (existing.completedAt ?? now)
      : undefined;
  }
  if (patch.estimateMinutes !== undefined) {
    updated.estimateMinutes = normalizeEstimateMinutes(patch.estimateMinutes);
  }
  if (patch.plannedDate !== undefined) {
    const planned = patch.plannedDate?.trim() || undefined;
    updated.plannedDate = planned;
    if (!planned && patch.plannedStartTime === undefined) {
      updated.plannedStartTime = undefined;
    }
    if (planned && updated.dismissedDate === planned) {
      updated.dismissedDate = undefined;
    }
  }
  if (patch.plannedStartTime !== undefined) {
    updated.plannedStartTime = patch.plannedStartTime?.trim() || undefined;
  }
  if (patch.focusDate !== undefined) {
    const focus = patch.focusDate?.trim() || undefined;
    updated.focusDate = focus;
    if (focus) {
      if (!existing.focusOrder) updated.focusOrder = now;
      if (updated.dismissedDate === focus) updated.dismissedDate = undefined;
    } else {
      updated.focusOrder = undefined;
    }
  }
  if (patch.dismissedDate !== undefined) {
    updated.dismissedDate = patch.dismissedDate?.trim() || undefined;
  }
  if (patch.notes !== undefined) {
    updated.notes = patch.notes?.trim() || undefined;
  }
  if (patch.links !== undefined) {
    updated.links =
      patch.links === null ? undefined : sanitizeLinks(patch.links);
  }

  return updated;
}

/** Pure My Day focus update for a task or sub-task. */
export function applySetFocus(
  todo: Todo,
  focusDate?: string,
  options?: { subTaskId?: string; dismissDate?: string },
  now = Date.now(),
): Todo {
  const normalized = focusDate?.trim() || undefined;
  const normalizedDismiss = options?.dismissDate?.trim() || undefined;

  if (options?.subTaskId) {
    const current = todo.subTasks ?? [];
    if (!current.some((s) => s.id === options.subTaskId)) return todo;
    const subTasks = current.map((s) => {
      if (s.id !== options.subTaskId) return s;
      const updated: SubTask = { ...s };
      if (normalized) {
        updated.focusDate = normalized;
        updated.focusOrder = now;
        if (updated.dismissedDate === normalized) {
          updated.dismissedDate = undefined;
        }
      } else {
        updated.focusDate = undefined;
        updated.focusOrder = undefined;
        if (normalizedDismiss) {
          updated.dismissedDate = normalizedDismiss;
        }
      }
      return updated;
    });
    return { ...todo, subTasks };
  }

  return {
    ...todo,
    focusDate: normalized,
    focusOrder: normalized ? now : undefined,
  };
}

/** Pure My Day reorder across tasks and sub-tasks. */
export function applyReorderFocus(
  todos: Todo[],
  updates: { id: string; subTaskId?: string; focusOrder: number }[],
): Todo[] {
  const taskOrders = new Map<string, number>();
  const subOrders = new Map<string, Map<string, number>>();
  for (const u of updates) {
    if (u.subTaskId) {
      const map = subOrders.get(u.id) ?? new Map<string, number>();
      map.set(u.subTaskId, Math.round(u.focusOrder));
      subOrders.set(u.id, map);
    } else {
      taskOrders.set(u.id, Math.round(u.focusOrder));
    }
  }
  return todos.map((todo) => {
    const taskOrder = taskOrders.get(todo._id);
    const subMap = subOrders.get(todo._id);
    if (taskOrder === undefined && !subMap) return todo;
    let next = todo;
    if (taskOrder !== undefined) next = { ...next, focusOrder: taskOrder };
    if (subMap && next.subTasks) {
      next = {
        ...next,
        subTasks: next.subTasks.map((s) => {
          const order = subMap.get(s.id);
          return order !== undefined ? { ...s, focusOrder: order } : s;
        }),
      };
    }
    return next;
  });
}

/** Pure carry-over action for unfinished My Day tasks/sub-tasks from past dates. */
export function applyCarryOverFocus(
  todos: Todo[],
  action: "move_to_today" | "dismiss",
  today: string,
  items: { id: string; subTaskId?: string }[],
  baseOrder = Date.now(),
): Todo[] {
  const taskOrders = new Map<string, number>();
  const subOrders = new Map<string, Map<string, number>>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const order = baseOrder + i;
    if (item.subTaskId) {
      const map = subOrders.get(item.id) ?? new Map<string, number>();
      map.set(item.subTaskId, order);
      subOrders.set(item.id, map);
    } else {
      taskOrders.set(item.id, order);
    }
  }

  return todos.map((todo) => {
    const taskOrder = taskOrders.get(todo._id);
    const subMap = subOrders.get(todo._id);
    if (taskOrder === undefined && !subMap) return todo;
    let next = todo;
    if (taskOrder !== undefined) {
      next =
        action === "move_to_today"
          ? { ...next, focusDate: today, focusOrder: taskOrder }
          : { ...next, focusDate: undefined, focusOrder: undefined };
    }
    if (subMap && next.subTasks) {
      next = {
        ...next,
        subTasks: next.subTasks.map((s) => {
          const order = subMap.get(s.id);
          if (order === undefined) return s;
          if (action === "move_to_today") {
            return {
              ...s,
              focusDate: today,
              focusOrder: order,
              dismissedDate:
                s.dismissedDate === today ? undefined : s.dismissedDate,
            };
          }
          return {
            ...s,
            focusDate: undefined,
            focusOrder: undefined,
          };
        }),
      };
    }
    return next;
  });
}

/** Pure reschedule application updating sub-task planned dates (and optional times). */
export function applyRescheduleMoves(
  todos: Todo[],
  moves: {
    id: string;
    subTaskId: string;
    plannedDate: string;
    plannedStartTime?: string | null;
  }[],
): Todo[] {
  const byTodo = new Map<
    string,
    Map<string, { plannedDate: string; plannedStartTime?: string | null }>
  >();
  for (const move of moves) {
    const map =
      byTodo.get(move.id) ??
      new Map<string, { plannedDate: string; plannedStartTime?: string | null }>();
    map.set(move.subTaskId, {
      plannedDate: move.plannedDate,
      plannedStartTime: move.plannedStartTime,
    });
    byTodo.set(move.id, map);
  }
  return todos.map((todo) => {
    const moveMap = byTodo.get(todo._id);
    if (!moveMap || !todo.subTasks) return todo;
    return {
      ...todo,
      subTasks: todo.subTasks.map((s) => {
        const move = moveMap.get(s.id);
        if (!move) return s;
        const updated: SubTask = {
          ...s,
          plannedDate: move.plannedDate,
          dismissedDate:
            s.dismissedDate === move.plannedDate ? undefined : s.dismissedDate,
        };
        if (move.plannedStartTime !== undefined) {
          updated.plannedStartTime = move.plannedStartTime?.trim() || undefined;
        }
        return updated;
      }),
    };
  });
}

/** Pure sub-task list replacement (never auto-completes the parent task). */
export function applyUpdateSubTasks(
  todo: Todo,
  subTasks: SubTask[],
  now = Date.now(),
): Todo {
  const prevById = new Map((todo.subTasks ?? []).map((s) => [s.id, s]));
  const nextSubTasks = subTasks.map((st) => ({
    ...st,
    completedAt: st.done
      ? (st.completedAt ?? prevById.get(st.id)?.completedAt ?? now)
      : undefined,
  }));
  return { ...todo, subTasks: nextSubTasks };
}

export function useGuestTodos(active: boolean) {
  const stores = useStoreValue(guestTodoStore);

  const create = useCallback(
    (input: TodoInput): string => {
      const title = input.title.trim();
      if (!title) throw new Error("Title is required");
      const createdAt = Date.now();
      const id = newGuestId();
      const todo: Todo = {
        _id: id,
        title,
        description: input.description?.trim() || undefined,
        dueDate: input.dueDate,
        highPriority: input.highPriority ?? false,
        completed: false,
        createdAt,
        category: input.category,
        subTasks: input.subTasks,
        manualProgress: input.manualProgress,
        estimateMinutes: normalizeEstimateMinutes(input.estimateMinutes),
        linkedEventId: input.linkedEventId,
        moduleId: input.moduleId,
        examId: input.examId,
        focusDate: input.focusDate,
        snoozedUntil: input.snoozedUntil,
      };
      guestTodoStore.set((prev) => [todo, ...prev]);
      return id;
    },
    [],
  );

  const update = useCallback((id: string, patch: TodoPatch) => {
    guestTodoStore.set((prev) =>
      prev.map((todo) => (todo._id === id ? applyTodoPatch(todo, patch) : todo)),
    );
  }, []);

  const complete = useCallback((id: string, completed: boolean) => {
    guestTodoStore.set((prev) =>
      prev.map((todo) =>
        todo._id === id
          ? {
              ...todo,
              completed,
              completedAt: completed ? Date.now() : undefined,
            }
          : todo,
      ),
    );
  }, []);

  const remove = useCallback((id: string) => {
    guestTodoStore.set((prev) => prev.filter((todo) => todo._id !== id));
  }, []);

  const reorder = useCallback(
    (updates: { id: string; manualOrder: number }[]) => {
      const order = new Map(updates.map((update) => [update.id, update.manualOrder]));
      guestTodoStore.set((prev) =>
        applyGuestReorder(prev, updates).map((todo) => {
          const manualOrder = order.get(todo._id);
          return manualOrder === undefined ? todo : { ...todo, manualOrder };
        }),
      );
    },
    [],
  );

  const updateSubTasks = useCallback((id: string, subTasks: SubTask[]) => {
    const now = Date.now();
    guestTodoStore.set((prev) =>
      prev.map((todo) =>
        todo._id === id ? applyUpdateSubTasks(todo, subTasks, now) : todo,
      ),
    );
  }, []);

  const patchSubTask = useCallback(
    (id: string, subTaskId: string, patch: SubTaskPatch) => {
      const now = Date.now();
      guestTodoStore.set((prev) =>
        prev.map((todo) => {
          if (todo._id !== id || !todo.subTasks) return todo;
          return {
            ...todo,
            subTasks: todo.subTasks.map((s) =>
              s.id === subTaskId ? applySubTaskPatch(s, patch, now) : s,
            ),
          };
        }),
      );
    },
    [],
  );

  const updateProgress = useCallback((id: string, manualProgress: number) => {
    guestTodoStore.set((prev) =>
      prev.map((todo) =>
        todo._id === id
          ? {
              ...todo,
              manualProgress: Math.min(
                100,
                Math.max(0, Math.round(manualProgress)),
              ),
            }
          : todo,
      ),
    );
  }, []);

  const setFocus = useCallback(
    (
      id: string,
      focusDate?: string,
      options?: { subTaskId?: string; dismissDate?: string },
    ) => {
      const now = Date.now();
      guestTodoStore.set((prev) =>
        prev.map((todo) =>
          todo._id === id ? applySetFocus(todo, focusDate, options, now) : todo,
        ),
      );
    },
    [],
  );

  const reorderFocus = useCallback(
    (updates: { id: string; subTaskId?: string; focusOrder: number }[]) => {
      guestTodoStore.set((prev) => applyReorderFocus(prev, updates));
    },
    [],
  );

  const carryOverFocus = useCallback(
    (
      action: "move_to_today" | "dismiss",
      today: string,
      items: { id: string; subTaskId?: string }[],
    ) => {
      guestTodoStore.set((prev) =>
        applyCarryOverFocus(prev, action, today, items),
      );
    },
    [],
  );

  const applyReschedule = useCallback(
    (
      moves: {
        id: string;
        subTaskId: string;
        plannedDate: string;
        plannedStartTime?: string | null;
      }[],
    ) => {
      guestTodoStore.set((prev) => applyRescheduleMoves(prev, moves));
    },
    [],
  );

  const snooze = useCallback((id: string, until?: string) => {
    guestTodoStore.set((prev) =>
      prev.map((todo) =>
        todo._id === id
          ? {
              ...todo,
              snoozedUntil: until,
              ...(until ? { focusDate: undefined, focusOrder: undefined } : {}),
            }
          : todo,
      ),
    );
  }, []);

  const bulkUpdate = useCallback((edits: BulkTodoEdit[]) => {
    guestTodoStore.set((prev) =>
      prev.map((todo) => {
        const edit = edits.find((e) => e.id === todo._id);
        return edit ? applyBulkEdit(todo, edit) : todo;
      }),
    );
  }, []);

  const bulkRemove = useCallback((ids: string[]) => {
    guestTodoStore.set((prev) => prev.filter((todo) => !ids.includes(todo._id)));
  }, []);

  const actions = useMemo(
    () => ({
      create,
      update,
      complete,
      remove,
      reorder,
      updateSubTasks,
      patchSubTask,
      updateProgress,
      setFocus,
      reorderFocus,
      carryOverFocus,
      applyReschedule,
      snooze,
      bulkUpdate,
      bulkRemove,
    }),
    [
      create,
      update,
      complete,
      remove,
      reorder,
      updateSubTasks,
      patchSubTask,
      updateProgress,
      setFocus,
      reorderFocus,
      carryOverFocus,
      applyReschedule,
      snooze,
      bulkUpdate,
      bulkRemove,
    ],
  );

  return { todos: active ? stores : [], actions };
}

export function clearGuestTodos(): void {
  guestTodoStore.set([]);
}

export type { Category };
