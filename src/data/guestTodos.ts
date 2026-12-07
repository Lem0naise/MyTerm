import { useCallback, useMemo } from "react";
import type {
  BulkTodoEdit,
  Category,
  SubTask,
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
    guestTodoStore.set((prev) =>
      prev.map((todo) => {
        if (todo._id !== id) return todo;
        const allDone = subTasks.length > 0 && subTasks.every((s) => s.done);
        return {
          ...todo,
          subTasks,
          completed: allDone,
          completedAt: allDone ? Date.now() : undefined,
        };
      }),
    );
  }, []);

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

  const setFocus = useCallback((id: string, focusDate?: string) => {
    guestTodoStore.set((prev) =>
      prev.map((todo) =>
        todo._id === id
          ? {
              ...todo,
              focusDate,
              focusOrder: focusDate ? Date.now() : undefined,
            }
          : todo,
      ),
    );
  }, []);

  const reorderFocus = useCallback(
    (updates: { id: string; focusOrder: number }[]) => {
      guestTodoStore.set((prev) =>
        prev.map((todo) => {
          const found = updates.find((update) => update.id === todo._id);
          return found ? { ...todo, focusOrder: found.focusOrder } : todo;
        }),
      );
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
      updateProgress,
      setFocus,
      reorderFocus,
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
      updateProgress,
      setFocus,
      reorderFocus,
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
