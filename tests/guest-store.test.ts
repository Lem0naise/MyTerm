import { describe, expect, it } from "vitest";
import {
  createMemoryStorage,
  PersistentStore,
} from "../src/data/guestStore";
import {
  applyCarryOverFocus,
  applyGuestReorder,
  applyReorderFocus,
  applyRescheduleMoves,
  applySetFocus,
  applySubTaskPatch,
  applyTodoPatch,
  applyUpdateSubTasks,
} from "../src/data/guestTodos";
import { applySessionPatch } from "../src/data/guestPomo";
import { examInputToPatch } from "../src/data/useExams";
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

describe("guest sub-task and planning operations", () => {
  it("does not auto-complete parent todo when all sub-tasks are done", () => {
    const next = applyUpdateSubTasks(
      baseTodo,
      [{ id: "a", title: "Intro", done: true }],
      1234,
    );
    expect(next.completed).toBe(false);
    expect(next.completedAt).toBeUndefined();
    expect(next.subTasks?.[0]).toMatchObject({ done: true, completedAt: 1234 });
  });

  it("clears exam metadata when examId is set to null", () => {
    const withExam: Todo = {
      ...baseTodo,
      examId: "ex1",
      examTitle: "Midterm",
      examDate: "2026-04-01",
    };
    const next = applyTodoPatch(withExam, { examId: null });
    expect(next.examId).toBeUndefined();
    expect(next.examTitle).toBeUndefined();
    expect(next.examDate).toBeUndefined();
  });

  it("patches sub-task fields including links, notes, estimate and dates", () => {
    const patched = applySubTaskPatch(
      { id: "a", title: "Intro", done: false, dismissedDate: "2026-03-12" },
      {
        title: "  Outline  ",
        done: true,
        estimateMinutes: 45.4,
        plannedDate: "2026-03-12",
        notes: "  read ch 1  ",
        links: [
          { label: " Slides ", url: " https://example.com " },
          { label: "Empty", url: "   " },
        ],
      },
      999,
    );
    expect(patched).toEqual({
      id: "a",
      title: "Outline",
      done: true,
      completedAt: 999,
      estimateMinutes: 45,
      plannedDate: "2026-03-12",
      notes: "read ch 1",
      links: [{ label: "Slides", url: "https://example.com" }],
    });
  });

  it("sets and dismisses My Day focus on a specific sub-task", () => {
    const focused = applySetFocus(
      baseTodo,
      "2026-03-13",
      { subTaskId: "a" },
      500,
    );
    expect(focused.subTasks?.[0]).toMatchObject({
      focusDate: "2026-03-13",
      focusOrder: 500,
    });
    const dismissed = applySetFocus(
      focused,
      undefined,
      { subTaskId: "a", dismissDate: "2026-03-13" },
      600,
    );
    expect(dismissed.subTasks?.[0].focusDate).toBeUndefined();
    expect(dismissed.subTasks?.[0].focusOrder).toBeUndefined();
    expect(dismissed.subTasks?.[0].dismissedDate).toBe("2026-03-13");
  });

  it("reorders focus across tasks and sub-tasks", () => {
    const second: Todo = {
      ...baseTodo,
      _id: "t2",
      title: "Lab",
      subTasks: [{ id: "s1", title: "Step 1", done: false, focusDate: "2026-03-12" }],
    };
    const next = applyReorderFocus(
      [baseTodo, second],
      [
        { id: "t1", focusOrder: 20 },
        { id: "t2", subTaskId: "s1", focusOrder: 10 },
      ],
    );
    expect(next[0].focusOrder).toBe(20);
    expect(next[1].subTasks?.[0].focusOrder).toBe(10);
  });

  it("moves or dismisses carried-over focus items and applies reschedule moves", () => {
    const carried: Todo = {
      ...baseTodo,
      focusDate: "2026-03-10",
      subTasks: [
        {
          id: "a",
          title: "Intro",
          done: false,
          focusDate: "2026-03-10",
          dismissedDate: "2026-03-12",
        },
      ],
    };
    const moved = applyCarryOverFocus(
      [carried],
      "move_to_today",
      "2026-03-12",
      [{ id: "t1", subTaskId: "a" }],
      100,
    );
    expect(moved[0].subTasks?.[0]).toMatchObject({
      focusDate: "2026-03-12",
      focusOrder: 100,
    });
    expect(moved[0].subTasks?.[0].dismissedDate).toBeUndefined();

    const rescheduled = applyRescheduleMoves(moved, [
      { id: "t1", subTaskId: "a", plannedDate: "2026-03-15" },
    ]);
    expect(rescheduled[0].subTasks?.[0].plannedDate).toBe("2026-03-15");

    const timed = applySubTaskPatch(rescheduled[0].subTasks![0], {
      plannedStartTime: "09:30",
    });
    expect(timed.plannedStartTime).toBe("09:30");

    const movedKeepingTime = applyRescheduleMoves(
      [{ ...rescheduled[0], subTasks: [timed] }],
      [{ id: "t1", subTaskId: "a", plannedDate: "2026-03-16" }],
    );
    expect(movedKeepingTime[0].subTasks?.[0].plannedStartTime).toBe("09:30");

    const movedClearingTime = applyRescheduleMoves(movedKeepingTime, [
      { id: "t1", subTaskId: "a", plannedDate: "2026-03-17", plannedStartTime: null },
    ]);
    expect(movedClearingTime[0].subTasks?.[0].plannedStartTime).toBeUndefined();

    const dateCleared = applySubTaskPatch(timed, { plannedDate: null });
    expect(dateCleared.plannedDate).toBeUndefined();
    expect(dateCleared.plannedStartTime).toBeUndefined();

    const dismissed = applyCarryOverFocus(
      rescheduled,
      "dismiss",
      "2026-03-12",
      [{ id: "t1", subTaskId: "a" }],
    );
    expect(dismissed[0].subTasks?.[0].focusDate).toBeUndefined();
  });

  it("patches guest pomo session notes and clears subTask when switching tasks", () => {
    const patched = applySessionPatch(
      {
        _id: "s1",
        date: "2026-03-12",
        time: "10:00",
        minutes: 25,
        topic: "Comp",
        taskId: "t1",
        taskName: "Essay",
        subTaskId: "a",
        subTaskName: "Intro",
      },
      { notes: "  finished outline  ", taskId: "t2", taskName: "Lab" },
    );
    expect(patched).toMatchObject({
      notes: "finished outline",
      taskId: "t2",
      taskName: "Lab",
    });
    expect(patched.subTaskId).toBeUndefined();
    expect(patched.subTaskName).toBeUndefined();

    const cleared = applySessionPatch(patched, { notes: null, taskId: null });
    expect(cleared.notes).toBeUndefined();
    expect(cleared.taskId).toBeUndefined();
    expect(cleared.taskName).toBeUndefined();
  });
});

describe("examInputToPatch", () => {
  it("preserves trimmed endTime and clears omitted optional fields with null", () => {
    expect(
      examInputToPatch({
        title: "  Algorithms  ",
        date: " 2026-06-15 ",
        time: " 09:00 ",
        endTime: " 11:30 ",
        location: "  ",
        moduleId: "m1",
      }),
    ).toEqual({
      title: "Algorithms",
      date: "2026-06-15",
      time: "09:00",
      endTime: "11:30",
      location: null,
      notes: null,
      moduleId: "m1",
    });

    expect(
      examInputToPatch(
        {
          title: "Midterm",
          date: "2026-05-01",
          time: "14:00",
          endTime: "",
        },
        false,
      ),
    ).toEqual({
      title: "Midterm",
      date: "2026-05-01",
      time: "14:00",
      endTime: null,
      location: null,
      notes: null,
    });
  });
});
