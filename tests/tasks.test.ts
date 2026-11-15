import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTER,
  filterPending,
  groupByCategory,
  groupByDate,
  groupByModule,
  normalizeFilter,
  pickNextAction,
  selectMyDay,
  sortTodos,
  todoCounts,
  type FilterState,
} from "../src/lib/tasks";
import type { Module, Todo } from "../src/lib/types";

const TODAY = "2026-03-12";

function todo(overrides: Partial<Todo> & { _id: string; title: string }): Todo {
  return {
    completed: false,
    highPriority: false,
    createdAt: 0,
    ...overrides,
  };
}

const todos: Todo[] = [
  todo({
    _id: "overdue",
    title: "Overdue essay",
    dueDate: "2026-03-10",
    category: "other",
    moduleId: "m1",
    moduleName: "Comp",
  }),
  todo({
    _id: "today",
    title: "Today task",
    dueDate: TODAY,
    highPriority: true,
    category: "project",
    moduleId: "m1",
    moduleName: "Comp",
    subTasks: [
      { id: "a", title: "One", done: true },
      { id: "b", title: "Two", done: false },
    ],
  }),
  todo({
    _id: "myday",
    title: "My day task",
    dueDate: "2026-03-20",
    focusDate: TODAY,
    focusOrder: 2,
    category: "lecture_catchup",
    moduleName: "Web",
  }),
  todo({
    _id: "snoozed",
    title: "Snoozed task",
    focusDate: TODAY,
    focusOrder: 1,
    snoozedUntil: "2026-03-20",
  }),
  todo({
    _id: "done",
    title: "Done task",
    completed: true,
    completedAt: 5,
    createdAt: 1,
  }),
];

describe("task filters", () => {
  it("filters pending tasks by module, priority, due today and search", () => {
    expect(
      filterPending(todos, DEFAULT_FILTER, TODAY).map((t) => t._id),
    ).toEqual(["overdue", "today", "myday", "snoozed"]);

    expect(
      filterPending(todos, { ...DEFAULT_FILTER, moduleFilter: "m1" }, TODAY).map(
        (t) => t._id,
      ),
    ).toEqual(["overdue", "today"]);

    expect(
      filterPending(todos, { ...DEFAULT_FILTER, onlyHighPriority: true }, TODAY).map(
        (t) => t._id,
      ),
    ).toEqual(["today"]);

    expect(
      filterPending(todos, { ...DEFAULT_FILTER, onlyToday: true }, TODAY).map(
        (t) => t._id,
      ),
    ).toEqual(["today"]);

    expect(filterPending(todos, DEFAULT_FILTER, TODAY, "web").map((t) => t._id)).toEqual([
      "myday",
    ]);
    expect(filterPending(todos, DEFAULT_FILTER, TODAY, "one").map((t) => t._id)).toEqual(
      [],
    );
  });

  it("sorts by due date with undated tasks last", () => {
    const sorted = sortTodos(todos, "dueDateAsc").map((t) => t._id);
    expect(sorted[0]).toBe("overdue");
    expect(sorted[sorted.length - 1]).toBe("done");
    expect(sorted.indexOf("today")).toBeLessThan(sorted.indexOf("myday"));
    expect(sorted.indexOf("myday")).toBeLessThan(sorted.indexOf("snoozed"));
  });

  it("keeps manual order untouched", () => {
    const input = [todos[2], todos[0]];
    expect(sortTodos(input, "manual")).toEqual(input);
  });

  it("selects My Day without completed or snoozed tasks", () => {
    expect(selectMyDay(todos, TODAY).map((t) => t._id)).toEqual(["myday"]);
  });

  it("normalizes saved filters and drops unknown values", () => {
    expect(normalizeFilter(null)).toEqual(DEFAULT_FILTER);
    expect(
      normalizeFilter({
        sort: "bogus",
        groupBy: "date",
        onlyToday: true,
        moduleFilter: "m1",
      }),
    ).toMatchObject({
      sort: DEFAULT_FILTER.sort,
      groupBy: "date",
      onlyToday: true,
      moduleFilter: "m1",
    });
  });
});

describe("task groupings", () => {
  it("groups by category with catch-up module subgroups", () => {
    const groups = groupByCategory(
      todos.filter((t) => !t.completed),
      [{ _id: "m1", name: "Comp", patterns: [] }] as Module[],
    );
    expect(groups.map((group) => group.category)).toEqual([
      "project",
      "other",
      "lecture_catchup",
    ]);
    const catchup = groups.find((group) => group.category === "lecture_catchup");
    expect(catchup?.moduleGroups.map((group) => group.name)).toEqual(["Web"]);
  });

  it("groups by module with Other last", () => {
    const groups = groupByModule(
      [
        todo({ _id: "a", title: "No module" }),
        todo({ _id: "b", title: "Web", moduleName: "Web" }),
      ],
      [],
    );
    expect(groups.map((group) => group.name)).toEqual(["Web", "Other"]);
  });

  it("groups by date buckets", () => {
    const groups = groupByDate(
      [
        todo({ _id: "late", title: "Late", dueDate: "2026-03-01" }),
        todo({ _id: "today", title: "Today", dueDate: TODAY }),
        todo({ _id: "tomorrow", title: "Tomorrow", dueDate: "2026-03-13" }),
        todo({ _id: "none", title: "None" }),
      ],
      TODAY,
    );
    expect(groups.map((group) => group.label)).toEqual([
      "Overdue",
      "Today",
      "Tomorrow",
      "No date",
    ]);
  });
});

describe("next action and counts", () => {
  it("prefers overdue tasks, then high priority among equal due dates", () => {
    const next = pickNextAction(
      [
        todo({ _id: "late", title: "Late", dueDate: "2026-03-01" }),
        todo({ _id: "today", title: "Today", dueDate: TODAY }),
      ],
      TODAY,
    );
    expect(next?._id).toBe("late");

    const priority = pickNextAction(
      [
        todo({ _id: "a", title: "Due today", dueDate: TODAY }),
        todo({ _id: "b", title: "High", highPriority: true, dueDate: TODAY }),
      ],
      TODAY,
    );
    expect(priority?._id).toBe("b");
  });

  it("ignores snoozed tasks", () => {
    expect(
      pickNextAction([todo({ _id: "s", title: "Snoozed", snoozedUntil: "2026-04-01" })], TODAY),
    ).toBeNull();
  });

  it("counts open, overdue, due today, My Day and completed", () => {
    expect(todoCounts(todos, TODAY)).toEqual({
      total: 5,
      pending: 4,
      completed: 1,
      myDay: 1,
      overdue: 1,
      dueToday: 1,
    });
  });

  it("handles an empty list", () => {
    expect(todoCounts(undefined, TODAY)).toEqual({
      total: 0,
      pending: 0,
      completed: 0,
      myDay: 0,
      overdue: 0,
      dueToday: 0,
    });
  });
});

// Ensure the exported filter type stays compatible with saved data.
const _typeCheck: FilterState = DEFAULT_FILTER;
void _typeCheck;
