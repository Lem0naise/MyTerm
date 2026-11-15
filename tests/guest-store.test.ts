import { describe, expect, it } from "vitest";
import {
  createMemoryStorage,
  PersistentStore,
} from "../src/data/guestStore";
import { applyGuestReorder, applyTodoPatch } from "../src/data/guestTodos";
import type { Todo } from "../src/lib/types";

const baseTodo: Todo = {
  _id: "t1",
  title: "Essay",
  description: "draft",
  dueDate: "2026-03-12",
  highPriority: false,
  completed: false,
  createdAt: 1,
  subTasks: [{ id: "a", title: "Intro", done: false }],
  focusDate: "2026-03-12",
  focusOrder: 3,
  moduleId: "m1",
  linkedEventId: "e1",
};

describe("persistent guest store", () => {
  it("persists, reloads and notifies subscribers", () => {
    const storage = createMemoryStorage();
    const store = new PersistentStore<number>(
      "unitrack:test",
      storage,
      0,
      (value) => (typeof value === "number" ? value : 0),
    );
    let notified = 0;
    const unsubscribe = store.subscribe(() => notified++);
    store.set(5);
    expect(store.getSnapshot()).toBe(5);
    expect(notified).toBe(1);

    const reloaded = new PersistentStore<number>(
      "unitrack:test",
      storage,
      0,
      (value) => (typeof value === "number" ? value : 0),
    );
    expect(reloaded.getSnapshot()).toBe(5);
    unsubscribe();
  });

  it("falls back on invalid or unavailable storage", () => {
    const broken = {
      getItem: () => "not-json",
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {},
    };
    const store = new PersistentStore<string[]>(
      "unitrack:broken",
      broken,
      [],
      (value) => (Array.isArray(value) ? (value as string[]) : []),
    );
    store.set(["kept"]);
    expect(store.getSnapshot()).toEqual(["kept"]);
  });
});

describe("guest todo patch semantics", () => {
  it("clears fields with null and leaves omitted fields untouched", () => {
    const next = applyTodoPatch(baseTodo, {
      description: null,
      dueDate: null,
      moduleId: null,
      linkedEventId: null,
      focusDate: null,
      snoozedUntil: "2026-04-01",
    });
    expect(next.description).toBeUndefined();
    expect(next.dueDate).toBeUndefined();
    expect(next.moduleId).toBeUndefined();
    expect(next.linkedEventId).toBeUndefined();
    expect(next.focusDate).toBeUndefined();
    expect(next.focusOrder).toBeUndefined();
    expect(next.snoozedUntil).toBe("2026-04-01");
    expect(next.title).toBe("Essay");
    expect(next.subTasks).toEqual(baseTodo.subTasks);
  });

  it("clamps progress and replaces subtasks", () => {
    const progress = applyTodoPatch(baseTodo, { manualProgress: 130 });
    expect(progress.manualProgress).toBe(100);
    const subtasks = applyTodoPatch(baseTodo, { subTasks: [] });
    expect(subtasks.subTasks).toEqual([]);
  });
});

describe("guest manual reorder", () => {
  const todo = (id: string): Todo => ({ ...baseTodo, _id: id, title: id });

  it("moves the reordered items and leaves the others in order", () => {
    const next = applyGuestReorder(
      [todo("a"), todo("b"), todo("c"), todo("d")],
      [
        { id: "d", manualOrder: 0 },
        { id: "b", manualOrder: 1 },
      ],
    );
    expect(next.map((item) => item._id)).toEqual(["d", "b", "a", "c"]);
  });

  it("keeps the requested order for the whole reordered group", () => {
    const next = applyGuestReorder(
      [todo("a"), todo("b"), todo("c")],
      [
        { id: "c", manualOrder: 0 },
        { id: "a", manualOrder: 1 },
        { id: "b", manualOrder: 2 },
      ],
    );
    expect(next.map((item) => item._id)).toEqual(["c", "a", "b"]);
  });
});
