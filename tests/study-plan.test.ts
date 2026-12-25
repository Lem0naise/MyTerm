import { describe, expect, it } from "vitest";
import { addDaysYmd } from "../convex/lib/dates";
import {
  aggregateSpent,
  buildStudyPlanDays,
  computeDefaultPlanHorizon,
  getBlockedRangeForDate,
  selectPlannedWorkForDate,
  selectUnscheduledSubTasks,
  type ExamLike,
  type PlannedWorkItem,
  type PlanningConfigLike,
  type TodoPlanningLike,
} from "../convex/lib/planning";

function byKey(items: PlannedWorkItem[], key: string): PlannedWorkItem | undefined {
  return items.find((item) => item.key === key);
}

describe("selectPlannedWorkForDate", () => {
  const date = "2026-10-10";

  it("selects subtasks planned for the date, including done and completed-parent subtasks, and standalone todos once", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Completed Project",
        completed: true,
        subTasks: [
          { id: "s1", title: "Done step", done: true, plannedDate: date, estimateMinutes: 45 },
          { id: "s2", title: "Open step", done: false, plannedDate: date, estimateMinutes: 30 },
          { id: "s5", title: "Other day", done: false, plannedDate: "2026-10-11" },
          { id: "s6", title: "Unplanned", done: false },
        ],
      },
      {
        _id: "p2",
        title: "Project With Due Date",
        dueDate: date,
        focusDate: date,
        subTasks: [{ id: "x1", title: "Elsewhere", done: false, plannedDate: "2026-10-12" }],
      },
      {
        _id: "t1",
        title: "Due and focus task",
        dueDate: date,
        focusDate: date,
        estimateMinutes: 50,
      },
      {
        _id: "t2",
        title: "Focus only task",
        focusDate: date,
      },
      {
        _id: "t3",
        title: "Due only task",
        dueDate: date,
      },
      {
        _id: "t4",
        title: "Future focus task",
        dueDate: "2026-10-11",
        focusDate: "2026-10-12",
      },
      {
        _id: "p3",
        title: "Snoozed Project",
        snoozedUntil: "2026-10-12",
        subTasks: [
          { id: "z1", title: "Snoozed planned step", done: false, plannedDate: date, estimateMinutes: 25 },
        ],
      },
      {
        _id: "t5",
        title: "Snoozed task",
        dueDate: date,
        snoozedUntil: "2026-10-12",
      },
      {
        _id: "t6",
        title: "Snooze boundary task",
        dueDate: date,
        snoozedUntil: date,
      },
    ];

    const items = selectPlannedWorkForDate(todos, aggregateSpent([]), date, date);
    const keys = items.map((i) => i.key);

    expect(keys).toContain("p1::s1");
    expect(keys).toContain("p1::s2");
    expect(keys).not.toContain("p1::s5");
    expect(keys).not.toContain("p1::s6");
    expect(keys).not.toContain("p2::x1");
    expect(keys).not.toContain("p2");
    expect(keys).not.toContain("p3::z1");
    expect(keys).not.toContain("t5");
    expect(keys).toContain("t1");
    expect(keys).toContain("t2");
    expect(keys).toContain("t3");
    expect(keys).toContain("t6");
    expect(keys).not.toContain("t4");
    expect(items.filter((i) => i.taskId === "t1")).toHaveLength(1);
    expect(items.filter((i) => i.taskId === "p2")).toHaveLength(0);

    expect(byKey(items, "p1::s1")).toMatchObject({ kind: "subtask", done: true, remainingMinutes: 0 });
    expect(byKey(items, "p1::s2")).toMatchObject({ kind: "subtask", done: false, remainingMinutes: 30 });
    expect(byKey(items, "p2::x1")).toBeUndefined();
  });

  it("sorts incomplete before done, timed chronologically before untimed, then by title and computes metrics", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Algo Revision",
        moduleId: "m1",
        moduleName: "Algorithms",
        examId: "e1",
        completed: true,
        subTasks: [
          { id: "s1", title: "Done step", done: true, plannedDate: date, estimateMinutes: 45 },
          {
            id: "s2",
            title: "Timed late",
            done: false,
            plannedDate: date,
            plannedStartTime: "14:00",
            estimateMinutes: 60,
          },
          { id: "s3", title: "Untimed A", done: false, plannedDate: date },
          {
            id: "s4",
            title: "Timed early",
            done: false,
            plannedDate: date,
            plannedStartTime: "09:30",
            estimateMinutes: 30,
            notes: "review",
            links: [{ label: "Slides", url: "https://example.com/slides" }],
          },
          { id: "s5", title: "Other day", done: false, plannedDate: "2026-10-11", estimateMinutes: 30 },
          { id: "s6", title: "Unplanned", done: false },
        ],
      },
      {
        _id: "t1",
        title: "Standalone Task",
        moduleId: "m2",
        moduleName: "History",
        examId: "e2",
        dueDate: date,
        focusDate: date,
        estimateMinutes: 50,
      },
      { _id: "t2", title: "Snoozed Task", dueDate: date, snoozedUntil: "2026-10-12" },
      { _id: "t3", title: "Done standalone", completed: true, dueDate: date, estimateMinutes: 40 },
      { _id: "t4", title: "Snooze boundary", dueDate: date, snoozedUntil: date },
    ];
    const spent = aggregateSpent([
      { taskId: "p1", subTaskId: "s4", minutes: 10, topic: "Algo" },
      { taskId: "t1", minutes: 20, topic: "History" },
      { taskId: "t3", minutes: 15, topic: "History" },
      { taskId: "unrelated", minutes: 100, topic: "Other" },
      { taskId: "p1", subTaskId: "s4", minutes: 10, topic: "Break" },
    ]);

    const items = selectPlannedWorkForDate(todos, spent, date, date);

    expect(items.map((i) => i.title)).toEqual([
      "Timed early",
      "Timed late",
      "Snooze boundary",
      "Standalone Task",
      "Untimed A",
      "Done standalone",
      "Done step",
    ]);

    expect(byKey(items, "p1::s4")).toMatchObject({
      kind: "subtask",
      taskId: "p1",
      subTaskId: "s4",
      parentTitle: "Algo Revision",
      moduleId: "m1",
      moduleName: "Algorithms",
      examId: "e1",
      date,
      plannedStartTime: "09:30",
      done: false,
      estimateMinutes: 30,
      spentMinutes: 10,
      remainingMinutes: 20,
      hasEstimate: true,
      inMyDay: false,
      notes: "review",
      links: [{ label: "Slides", url: "https://example.com/slides" }],
    });
    expect(byKey(items, "p1::s2")).toMatchObject({
      plannedStartTime: "14:00",
      estimateMinutes: 60,
      spentMinutes: 0,
      remainingMinutes: 60,
      hasEstimate: true,
    });
    expect(byKey(items, "t4")).toMatchObject({
      kind: "task",
      key: "t4",
      taskId: "t4",
      estimateMinutes: null,
      spentMinutes: 0,
      remainingMinutes: 0,
      hasEstimate: false,
      inMyDay: false,
    });
    expect(byKey(items, "t1")).toMatchObject({
      kind: "task",
      moduleId: "m2",
      moduleName: "History",
      examId: "e2",
      estimateMinutes: 50,
      spentMinutes: 20,
      remainingMinutes: 30,
      hasEstimate: true,
      inMyDay: true,
    });
    expect(byKey(items, "p1::s3")).toMatchObject({
      estimateMinutes: null,
      spentMinutes: 0,
      remainingMinutes: 0,
      hasEstimate: false,
    });
    expect(byKey(items, "t3")).toMatchObject({
      done: true,
      estimateMinutes: 40,
      spentMinutes: 15,
      remainingMinutes: 0,
      inMyDay: false,
    });
    expect(byKey(items, "p1::s1")).toMatchObject({
      done: true,
      estimateMinutes: 45,
      spentMinutes: 0,
      remainingMinutes: 0,
    });
  });

  it("clamps remaining minutes to zero when spent exceeds the estimate", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p",
        title: "Overspent",
        subTasks: [
          { id: "s", title: "Spent beyond", done: false, plannedDate: date, estimateMinutes: 30 },
        ],
      },
      { _id: "t", title: "Overspent task", dueDate: date, estimateMinutes: 20 },
      { _id: "u", title: "Unestimated task", dueDate: date },
    ];
    const spent = aggregateSpent([
      { taskId: "p", subTaskId: "s", minutes: 45, topic: "X" },
      { taskId: "t", minutes: 35, topic: "X" },
    ]);

    const items = selectPlannedWorkForDate(todos, spent, date, date);
    expect(byKey(items, "p::s")).toMatchObject({
      estimateMinutes: 30,
      spentMinutes: 45,
      remainingMinutes: 0,
      hasEstimate: true,
    });
    expect(byKey(items, "t")).toMatchObject({
      estimateMinutes: 20,
      spentMinutes: 35,
      remainingMinutes: 0,
      hasEstimate: true,
    });
    expect(byKey(items, "u")).toMatchObject({
      estimateMinutes: null,
      spentMinutes: 0,
      remainingMinutes: 0,
      hasEstimate: false,
    });
  });

  it("uses title order as a tie-breaker for equal planned start times", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p",
        title: "Timed",
        subTasks: [
          { id: "a", title: "Beta", done: false, plannedDate: date, plannedStartTime: "09:00" },
          { id: "b", title: "Alpha", done: false, plannedDate: date, plannedStartTime: "09:00" },
          { id: "c", title: "Zulu", done: false, plannedDate: date },
          { id: "d", title: "Charlie", done: false, plannedDate: date },
        ],
      },
    ];
    const items = selectPlannedWorkForDate(todos, aggregateSpent([]), date, date);
    expect(items.map((i) => i.title)).toEqual(["Alpha", "Beta", "Charlie", "Zulu"]);
  });

  it("respects autoFillPlanned and dismissedDate for sub-task inMyDay", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p",
        title: "Active project",
        subTasks: [
          {
            id: "a",
            title: "Explicit and planned",
            done: false,
            plannedDate: date,
            focusDate: date,
            estimateMinutes: 10,
          },
          {
            id: "b",
            title: "Planned only",
            done: false,
            plannedDate: date,
            estimateMinutes: 10,
          },
          {
            id: "c",
            title: "Dismissed today",
            done: false,
            plannedDate: date,
            dismissedDate: date,
            estimateMinutes: 10,
          },
          {
            id: "d",
            title: "Dismissed another day",
            done: false,
            plannedDate: date,
            dismissedDate: "2026-10-09",
            estimateMinutes: 10,
          },
          {
            id: "e",
            title: "Done planned",
            done: true,
            plannedDate: date,
            estimateMinutes: 10,
          },
        ],
      },
    ];

    const auto = selectPlannedWorkForDate(todos, aggregateSpent([]), date, date, true);
    expect(byKey(auto, "p::a")?.inMyDay).toBe(true);
    expect(byKey(auto, "p::b")?.inMyDay).toBe(true);
    expect(byKey(auto, "p::c")?.inMyDay).toBe(false);
    expect(byKey(auto, "p::d")?.inMyDay).toBe(true);
    expect(byKey(auto, "p::e")?.inMyDay).toBe(false);

    const noAuto = selectPlannedWorkForDate(todos, aggregateSpent([]), date, date, false);
    expect(byKey(noAuto, "p::a")?.inMyDay).toBe(true);
    expect(byKey(noAuto, "p::b")?.inMyDay).toBe(false);
    expect(byKey(noAuto, "p::c")?.inMyDay).toBe(false);
    expect(byKey(noAuto, "p::d")?.inMyDay).toBe(false);
    expect(byKey(noAuto, "p::e")?.inMyDay).toBe(false);
  });

  it("applies snooze relative to the selected date, not just today", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p",
        title: "Snoozed project",
        snoozedUntil: "2026-10-12",
        subTasks: [
          { id: "s1", title: "Step 1", done: false, plannedDate: "2026-10-11", estimateMinutes: 10 },
          { id: "s2", title: "Step 2", done: false, plannedDate: "2026-10-12", estimateMinutes: 10 },
          { id: "s3", title: "Step 3", done: false, plannedDate: "2026-10-13", estimateMinutes: 10 },
        ],
      },
    ];
    const today = "2026-10-10";
    const spent = aggregateSpent([]);

    expect(selectPlannedWorkForDate(todos, spent, "2026-10-11", today).map((i) => i.key)).toEqual([]);
    expect(selectPlannedWorkForDate(todos, spent, "2026-10-12", today).map((i) => i.key)).toEqual([
      "p::s2",
    ]);
    expect(selectPlannedWorkForDate(todos, spent, "2026-10-13", today).map((i) => i.key)).toEqual([
      "p::s3",
    ]);
  });
});

describe("selectUnscheduledSubTasks", () => {
  const today = "2026-10-10";
  const exams: ExamLike[] = [
    { _id: "e1", moduleId: "m1", title: "Algorithms Final", date: "2026-10-15" },
    { _id: "e2", moduleId: "m2", title: "History Exam", date: "2026-10-20" },
  ];
  const todos: TodoPlanningLike[] = [
    {
      _id: "p1",
      title: "Explicit E1",
      examId: "e1",
      moduleId: "m9",
      moduleName: "Misc Module",
      subTasks: [
        {
          id: "u1",
          title: "U1 unscheduled",
          done: false,
          estimateMinutes: 60,
          notes: "n1",
          links: [{ label: "Ref", url: "https://example.com/ref" }],
        },
        {
          id: "u2",
          title: "U2 scheduled",
          done: false,
          plannedDate: "2026-10-11",
          estimateMinutes: 20,
        },
        { id: "u3", title: "U3 done", done: true, estimateMinutes: 20 },
        {
          id: "u4",
          title: "U4 focus today",
          done: false,
          focusDate: today,
          estimateMinutes: 25,
        },
      ],
    },
    {
      _id: "p2",
      title: "Module fallback M1",
      moduleId: "m1",
      subTasks: [{ id: "u5", title: "U5 unestimated", done: false }],
    },
    {
      _id: "p3",
      title: "Explicit other exam same module",
      moduleId: "m1",
      examId: "e2",
      subTasks: [{ id: "u6", title: "U6 explicit e2", done: false, estimateMinutes: 15 }],
    },
    {
      _id: "p4",
      title: "Module M2 no exam",
      moduleId: "m2",
      subTasks: [{ id: "u7", title: "U7 module m2", done: false, estimateMinutes: 10 }],
    },
    {
      _id: "p5",
      title: "Completed todo",
      completed: true,
      examId: "e1",
      subTasks: [{ id: "u8", title: "U8 on completed", done: false, estimateMinutes: 10 }],
    },
    {
      _id: "p6",
      title: "Snoozed todo",
      examId: "e1",
      snoozedUntil: "2026-10-12",
      subTasks: [{ id: "u9", title: "U9 on snoozed", done: false, estimateMinutes: 10 }],
    },
    {
      _id: "p7",
      title: "Snooze boundary todo",
      examId: "e1",
      snoozedUntil: today,
      subTasks: [{ id: "u10", title: "U10 snooze boundary", done: false, estimateMinutes: 10 }],
    },
    {
      _id: "p8",
      title: "Standalone task",
      examId: "e1",
      estimateMinutes: 30,
    },
    {
      _id: "p9",
      title: "Unlinked task",
      subTasks: [{ id: "u11", title: "U11 unlinked", done: false, estimateMinutes: 5 }],
    },
  ];
  const spent = aggregateSpent([
    { taskId: "p1", subTaskId: "u1", minutes: 15, topic: "Algo" },
    { taskId: "p2", subTaskId: "u5", minutes: 5, topic: "Algo" },
  ]);

  it("returns only incomplete unscheduled sub-tasks on active non-snoozed todos", () => {
    const items = selectUnscheduledSubTasks(todos, spent, today);
    expect(items.map((i) => i.key)).toEqual([
      "p1::u1",
      "p1::u4",
      "p2::u5",
      "p3::u6",
      "p4::u7",
      "p7::u10",
      "p9::u11",
    ]);

    expect(byKey(items, "p1::u1")).toMatchObject({
      kind: "subtask",
      key: "p1::u1",
      taskId: "p1",
      subTaskId: "u1",
      title: "U1 unscheduled",
      parentTitle: "Explicit E1",
      moduleId: "m9",
      moduleName: "Misc Module",
      examId: "e1",
      date: "",
      done: false,
      estimateMinutes: 60,
      spentMinutes: 15,
      remainingMinutes: 45,
      hasEstimate: true,
      inMyDay: false,
      notes: "n1",
      links: [{ label: "Ref", url: "https://example.com/ref" }],
    });
    expect(byKey(items, "p1::u4")).toMatchObject({
      estimateMinutes: 25,
      spentMinutes: 0,
      remainingMinutes: 25,
      hasEstimate: true,
      inMyDay: true,
    });
    expect(byKey(items, "p2::u5")).toMatchObject({
      estimateMinutes: null,
      spentMinutes: 5,
      remainingMinutes: 0,
      hasEstimate: false,
    });
  });

  it("filters by examId using explicit links and module fallback without matching other exams", () => {
    const e1Items = selectUnscheduledSubTasks(todos, spent, today, { examId: "e1", exams });
    expect(e1Items.map((i) => i.key)).toEqual([
      "p1::u1",
      "p1::u4",
      "p2::u5",
      "p7::u10",
    ]);

    const e2Items = selectUnscheduledSubTasks(todos, spent, today, { examId: "e2", exams });
    expect(e2Items.map((i) => i.key)).toEqual(["p3::u6", "p4::u7"]);

    // Without the exam lookup, only explicit exam links match.
    const e1WithoutLookup = selectUnscheduledSubTasks(todos, spent, today, { examId: "e1" });
    expect(e1WithoutLookup.map((i) => i.key)).toEqual(["p1::u1", "p1::u4", "p7::u10"]);
  });

  it("filters by moduleId and combines exam and module filters", () => {
    const m1Items = selectUnscheduledSubTasks(todos, spent, today, { moduleId: "m1" });
    expect(m1Items.map((i) => i.key)).toEqual(["p2::u5", "p3::u6"]);

    const combined = selectUnscheduledSubTasks(todos, spent, today, {
      examId: "e1",
      moduleId: "m1",
      exams,
    });
    expect(combined.map((i) => i.key)).toEqual(["p2::u5"]);

    const noMatch = selectUnscheduledSubTasks(todos, spent, today, {
      examId: "missing",
      exams,
    });
    expect(noMatch).toEqual([]);
  });
});

describe("computeDefaultPlanHorizon", () => {
  const today = "2026-10-10";

  it("defaults to a two-week window from today when nothing extends it", () => {
    expect(computeDefaultPlanHorizon([], [], today)).toEqual({
      startDate: today,
      endDate: "2026-10-23",
    });
  });

  it("ignores past exams and nearby exams, extends to far exams", () => {
    expect(
      computeDefaultPlanHorizon(
        [{ _id: "past", title: "Past", date: "2026-10-01" }],
        [],
        today,
      ),
    ).toEqual({ startDate: today, endDate: "2026-10-23" });

    expect(
      computeDefaultPlanHorizon(
        [{ _id: "near", title: "Near", date: "2026-10-15" }],
        [],
        today,
      ),
    ).toEqual({ startDate: today, endDate: "2026-10-23" });

    expect(
      computeDefaultPlanHorizon(
        [
          { _id: "past", title: "Past", date: "2026-10-01" },
          { _id: "far", title: "Far", date: "2026-11-20" },
        ],
        [],
        today,
      ),
    ).toEqual({ startDate: today, endDate: "2026-11-20" });
  });

  it("extends to the latest incomplete sub-task plannedDate and ignores completed work or past dates", () => {
    const exams: ExamLike[] = [{ _id: "e1", title: "Exam", date: "2026-11-20" }];
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Active project",
        subTasks: [
          { id: "s1", title: "Furthest", done: false, plannedDate: "2026-11-25" },
          { id: "s2", title: "Earlier", done: false, plannedDate: "2026-10-30" },
          { id: "s3", title: "Past", done: false, plannedDate: "2026-10-01" },
          { id: "s4", title: "Completed step", done: true, plannedDate: "2026-12-05" },
        ],
      },
      {
        _id: "p2",
        title: "Completed project",
        completed: true,
        subTasks: [
          { id: "s5", title: "Ignored future step", done: false, plannedDate: "2026-12-10" },
        ],
      },
    ];

    expect(computeDefaultPlanHorizon(exams, todos, today)).toEqual({
      startDate: today,
      endDate: "2026-11-25",
    });
  });

  it("clamps both exams and planned dates to today + 90 days", () => {
    const maxEnd = "2027-01-08";
    expect(
      computeDefaultPlanHorizon(
        [{ _id: "far", title: "Far Exam", date: "2027-06-01" }],
        [],
        today,
      ),
    ).toEqual({ startDate: today, endDate: maxEnd });

    expect(
      computeDefaultPlanHorizon(
        [],
        [
          {
            _id: "p",
            title: "Very Far Project",
            subTasks: [
              { id: "s1", title: "Very far step", done: false, plannedDate: "2027-03-01" },
            ],
          },
        ],
        today,
      ),
    ).toEqual({ startDate: today, endDate: maxEnd });

    // Exactly 90 days is preserved; one day beyond clamps back.
    expect(
      computeDefaultPlanHorizon(
        [{ _id: "edge", title: "Edge Exam", date: maxEnd }],
        [],
        today,
      ),
    ).toEqual({ startDate: today, endDate: maxEnd });
    expect(
      computeDefaultPlanHorizon(
        [{ _id: "over", title: "Over Exam", date: addDaysYmd(maxEnd, 1) }],
        [],
        today,
      ),
    ).toEqual({ startDate: today, endDate: maxEnd });
  });

  it("handles year rollover for the default horizon", () => {
    expect(computeDefaultPlanHorizon([], [], "2026-12-25")).toEqual({
      startDate: "2026-12-25",
      endDate: "2027-01-07",
    });
  });
});

describe("buildStudyPlanDays", () => {
  const today = "2026-10-11";
  const exams: ExamLike[] = [
    { _id: "e1", moduleId: "m1", title: "Algorithms Final", date: "2026-10-13" },
    { _id: "e2", moduleId: "m2", title: "History Exam", date: "2026-10-11" },
    { _id: "e3", title: "Extra Exam", date: "2026-10-11" },
    { _id: "e4", title: "Later Exam", date: "2026-10-20" },
  ];
  const planning: PlanningConfigLike = {
    defaultDailyBudgetMinutes: 120,
    dailyBudgets: [
      { date: "2026-10-11", minutes: 60 },
      { date: "2026-10-14", minutes: 100 },
    ],
    blockedRanges: [
      { id: "b1", startDate: "2026-10-12", endDate: "2026-10-13", label: "Field trip" },
    ],
    autoFillPlannedToMyDay: true,
  };
  const todos: TodoPlanningLike[] = [
    {
      _id: "p1",
      title: "Algo",
      examId: "e1",
      moduleId: "m1",
      moduleName: "Algorithms",
      subTasks: [
        { id: "s1", title: "Trees", done: false, plannedDate: "2026-10-11", estimateMinutes: 40 },
        { id: "s2", title: "Notes", done: false, plannedDate: "2026-10-11" },
        { id: "s3", title: "Graphs", done: true, plannedDate: "2026-10-11", estimateMinutes: 30 },
        { id: "s4", title: "Readings", done: true, plannedDate: "2026-10-11" },
        { id: "s5", title: "Past prep", done: false, plannedDate: "2026-10-10", estimateMinutes: 50 },
      ],
    },
    {
      _id: "p2",
      title: "History",
      examId: "e2",
      moduleId: "m2",
      moduleName: "History",
      subTasks: [
        { id: "h1", title: "Read", done: false, plannedDate: "2026-10-11", estimateMinutes: 50 },
        { id: "h2", title: "Outline", done: true, plannedDate: "2026-10-11", estimateMinutes: 40 },
        { id: "h3", title: "Essay", done: false, plannedDate: "2026-10-14", estimateMinutes: 200 },
      ],
    },
  ];
  const spent = aggregateSpent([
    { taskId: "p1", subTaskId: "s1", minutes: 10, topic: "Algo" },
    { taskId: "p1", subTaskId: "s4", minutes: 20, topic: "Algo" },
  ]);

  it("builds contiguous days with flags, blocked labels, budgets, exams, and totals", () => {
    const days = buildStudyPlanDays({
      startDate: "2026-10-10",
      endDate: "2026-10-14",
      todos,
      exams,
      spent,
      planning,
      today,
    });

    expect(days.map((d) => d.date)).toEqual([
      "2026-10-10",
      "2026-10-11",
      "2026-10-12",
      "2026-10-13",
      "2026-10-14",
    ]);

    expect(days[0]).toMatchObject({
      date: "2026-10-10",
      isToday: false,
      isPast: true,
      isBlocked: false,
      budgetMinutes: 120,
      plannedMinutes: 50,
      allProjectsPlannedMinutes: 50,
      otherProjectsPlannedMinutes: 0,
      completedMinutes: 0,
      unestimatedCount: 0,
      overBudgetMinutes: 0,
      exams: [],
    });
    expect(days[0].blockedLabel).toBeUndefined();
    expect(days[0].items.map((i) => i.key)).toEqual(["p1::s5"]);

    expect(days[1]).toMatchObject({
      date: "2026-10-11",
      isToday: true,
      isPast: false,
      isBlocked: false,
      budgetMinutes: 60,
      plannedMinutes: 80,
      allProjectsPlannedMinutes: 80,
      otherProjectsPlannedMinutes: 0,
      completedMinutes: 90,
      unestimatedCount: 1,
      overBudgetMinutes: 20,
    });
    expect(days[1].exams.map((e) => e._id)).toEqual(["e2", "e3"]);
    expect(days[1].items).toHaveLength(6);

    expect(days[2]).toMatchObject({
      date: "2026-10-12",
      isToday: false,
      isPast: false,
      isBlocked: true,
      blockedLabel: "Field trip",
      budgetMinutes: 120,
      plannedMinutes: 0,
      allProjectsPlannedMinutes: 0,
      completedMinutes: 0,
      unestimatedCount: 0,
      overBudgetMinutes: 0,
      exams: [],
    });

    expect(days[3]).toMatchObject({
      date: "2026-10-13",
      isBlocked: true,
      blockedLabel: "Field trip",
      budgetMinutes: 120,
      plannedMinutes: 0,
      allProjectsPlannedMinutes: 0,
    });
    expect(days[3].exams.map((e) => e._id)).toEqual(["e1"]);

    expect(days[4]).toMatchObject({
      date: "2026-10-14",
      isBlocked: false,
      budgetMinutes: 100,
      plannedMinutes: 200,
      allProjectsPlannedMinutes: 200,
      otherProjectsPlannedMinutes: 0,
      completedMinutes: 0,
      unestimatedCount: 0,
      overBudgetMinutes: 100,
      exams: [],
    });
    expect(days[4].items.map((i) => i.key)).toEqual(["p2::h3"]);
  });

  it("filters items by examId while keeping all-projects totals and over-budget accurate", () => {
    const days = buildStudyPlanDays({
      startDate: "2026-10-10",
      endDate: "2026-10-14",
      todos,
      exams,
      spent,
      planning,
      today,
      filterExamId: "e1",
    });

    const oct11 = days.find((d) => d.date === "2026-10-11");
    expect(oct11).toMatchObject({
      budgetMinutes: 60,
      plannedMinutes: 30,
      allProjectsPlannedMinutes: 80,
      otherProjectsPlannedMinutes: 50,
      completedMinutes: 50,
      unestimatedCount: 1,
      overBudgetMinutes: 20,
    });
    expect(oct11?.items.map((i) => i.key)).toEqual([
      "p1::s2",
      "p1::s1",
      "p1::s3",
      "p1::s4",
    ]);

    const oct14 = days.find((d) => d.date === "2026-10-14");
    expect(oct14).toMatchObject({
      budgetMinutes: 100,
      plannedMinutes: 0,
      allProjectsPlannedMinutes: 200,
      otherProjectsPlannedMinutes: 200,
      completedMinutes: 0,
      unestimatedCount: 0,
      overBudgetMinutes: 100,
    });
    expect(oct14?.items).toEqual([]);
  });

  it("filters by moduleId and combined filters while still tracking over-budget globally", () => {
    const byModule = buildStudyPlanDays({
      startDate: "2026-10-10",
      endDate: "2026-10-14",
      todos,
      exams,
      spent,
      planning,
      today,
      filterModuleId: "m2",
    });
    const oct11Module = byModule.find((d) => d.date === "2026-10-11");
    expect(oct11Module).toMatchObject({
      plannedMinutes: 50,
      allProjectsPlannedMinutes: 80,
      otherProjectsPlannedMinutes: 30,
      completedMinutes: 40,
      unestimatedCount: 0,
      overBudgetMinutes: 20,
    });
    expect(oct11Module?.items.map((i) => i.key)).toEqual(["p2::h1", "p2::h2"]);

    const oct10Module = byModule.find((d) => d.date === "2026-10-10");
    expect(oct10Module).toMatchObject({
      plannedMinutes: 0,
      allProjectsPlannedMinutes: 50,
      otherProjectsPlannedMinutes: 50,
      overBudgetMinutes: 0,
    });
    expect(oct10Module?.items).toEqual([]);

    const combined = buildStudyPlanDays({
      startDate: "2026-10-11",
      endDate: "2026-10-11",
      todos,
      exams,
      spent,
      planning,
      today,
      filterExamId: "e1",
      filterModuleId: "m2",
    });
    expect(combined).toHaveLength(1);
    expect(combined[0]).toMatchObject({
      plannedMinutes: 0,
      allProjectsPlannedMinutes: 80,
      otherProjectsPlannedMinutes: 80,
      completedMinutes: 0,
      unestimatedCount: 0,
      overBudgetMinutes: 20,
    });
    expect(combined[0].items).toEqual([]);
  });

  it("matches exam module fallback only when the exam is supplied", () => {
    const modTodos: TodoPlanningLike[] = [
      {
        _id: "p",
        title: "Module project",
        moduleId: "m9",
        subTasks: [
          { id: "s", title: "Step", done: false, plannedDate: "2026-10-11", estimateMinutes: 10 },
        ],
      },
    ];
    const base = {
      startDate: "2026-10-11",
      endDate: "2026-10-11",
      todos: modTodos,
      spent: aggregateSpent([]),
      today: "2026-10-11",
      filterExamId: "e9",
    };

    const withoutExam = buildStudyPlanDays({ ...base, exams: [] });
    expect(withoutExam[0]).toMatchObject({
      plannedMinutes: 0,
      allProjectsPlannedMinutes: 10,
      otherProjectsPlannedMinutes: 10,
    });
    expect(withoutExam[0].items).toEqual([]);

    const withExam = buildStudyPlanDays({
      ...base,
      exams: [{ _id: "e9", moduleId: "m9", title: "Exam", date: "2026-10-20" }],
    });
    expect(withExam[0]).toMatchObject({
      plannedMinutes: 10,
      allProjectsPlannedMinutes: 10,
      otherProjectsPlannedMinutes: 0,
    });
    expect(withExam[0].items.map((i) => i.key)).toEqual(["p::s"]);
  });

  it("propagates autoFillPlannedToMyDay into item inMyDay flags", () => {
    const autoTodos: TodoPlanningLike[] = [
      {
        _id: "p",
        title: "Auto",
        subTasks: [
          {
            id: "a",
            title: "Planned only",
            done: false,
            plannedDate: "2026-10-11",
            estimateMinutes: 10,
          },
          {
            id: "b",
            title: "Dismissed",
            done: false,
            plannedDate: "2026-10-11",
            dismissedDate: "2026-10-11",
            estimateMinutes: 10,
          },
          {
            id: "c",
            title: "Explicit my day",
            done: false,
            plannedDate: "2026-10-11",
            focusDate: "2026-10-11",
            estimateMinutes: 10,
          },
        ],
      },
    ];
    const base = {
      startDate: "2026-10-11",
      endDate: "2026-10-11",
      todos: autoTodos,
      exams: [],
      spent: aggregateSpent([]),
      today: "2026-10-11",
    };

    const enabled = buildStudyPlanDays({
      ...base,
      planning: { autoFillPlannedToMyDay: true },
    });
    expect(byKey(enabled[0].items, "p::a")?.inMyDay).toBe(true);
    expect(byKey(enabled[0].items, "p::b")?.inMyDay).toBe(false);
    expect(byKey(enabled[0].items, "p::c")?.inMyDay).toBe(true);

    const disabled = buildStudyPlanDays({
      ...base,
      planning: { autoFillPlannedToMyDay: false },
    });
    expect(byKey(disabled[0].items, "p::a")?.inMyDay).toBe(false);
    expect(byKey(disabled[0].items, "p::b")?.inMyDay).toBe(false);
    expect(byKey(disabled[0].items, "p::c")?.inMyDay).toBe(true);
  });

  it("resolves budgets per-date overrides, zero budgets, and missing planning config", () => {
    const singleTodo: TodoPlanningLike[] = [
      {
        _id: "p",
        title: "Budget test",
        subTasks: [
          { id: "s", title: "Work", done: false, plannedDate: "2026-10-11", estimateMinutes: 60 },
        ],
      },
    ];
    const base = {
      startDate: "2026-10-11",
      endDate: "2026-10-11",
      todos: singleTodo,
      exams: [],
      spent: aggregateSpent([]),
      today: "2026-10-11",
    };

    const missing = buildStudyPlanDays(base);
    expect(missing[0]).toMatchObject({
      budgetMinutes: 0,
      plannedMinutes: 60,
      allProjectsPlannedMinutes: 60,
      overBudgetMinutes: 0,
    });

    const nullPlanning = buildStudyPlanDays({ ...base, planning: null });
    expect(nullPlanning[0]).toMatchObject({
      budgetMinutes: 0,
      allProjectsPlannedMinutes: 60,
      overBudgetMinutes: 0,
    });

    const zeroOverride = buildStudyPlanDays({
      ...base,
      planning: {
        defaultDailyBudgetMinutes: 120,
        dailyBudgets: [{ date: "2026-10-11", minutes: 0 }],
      },
    });
    expect(zeroOverride[0]).toMatchObject({
      budgetMinutes: 0,
      allProjectsPlannedMinutes: 60,
      overBudgetMinutes: 0,
    });

    const overrideOnly = buildStudyPlanDays({
      ...base,
      planning: {
        defaultDailyBudgetMinutes: 0,
        dailyBudgets: [{ date: "2026-10-11", minutes: 45 }],
      },
    });
    expect(overrideOnly[0]).toMatchObject({
      budgetMinutes: 45,
      allProjectsPlannedMinutes: 60,
      overBudgetMinutes: 15,
    });
  });

  it("returns empty for reversed ranges and supports a single-day range", () => {
    const empty = buildStudyPlanDays({
      startDate: "2026-10-12",
      endDate: "2026-10-11",
      todos: [],
      exams: [],
      spent: aggregateSpent([]),
      today: "2026-10-11",
    });
    expect(empty).toEqual([]);

    const single = buildStudyPlanDays({
      startDate: "2026-10-11",
      endDate: "2026-10-11",
      todos: [],
      exams: [],
      spent: aggregateSpent([]),
      today: "2026-10-11",
    });
    expect(single).toHaveLength(1);
    expect(single[0]).toMatchObject({
      date: "2026-10-11",
      isToday: true,
      isPast: false,
      isBlocked: false,
      items: [],
      exams: [],
    });
  });

  it("caps overly wide ranges at 95 days", () => {
    const wide = buildStudyPlanDays({
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      todos: [],
      exams: [],
      spent: aggregateSpent([]),
      today: "2026-01-01",
    });
    expect(wide).toHaveLength(95);
    expect(wide[0].date).toBe("2026-01-01");
    expect(wide[94].date).toBe(addDaysYmd("2026-01-01", 94));
    for (let i = 1; i < wide.length; i++) {
      expect(wide[i].date).toBe(addDaysYmd(wide[i - 1].date, 1));
      expect(wide[i].isPast).toBe(false);
      expect(wide[i].isToday).toBe(false);
    }

    const exactly95 = buildStudyPlanDays({
      startDate: "2026-01-01",
      endDate: addDaysYmd("2026-01-01", 94),
      todos: [],
      exams: [],
      spent: aggregateSpent([]),
      today: "2026-01-01",
    });
    expect(exactly95).toHaveLength(95);
    expect(exactly95[94].date).toBe(addDaysYmd("2026-01-01", 94));
  });
});

describe("getBlockedRangeForDate", () => {
  const ranges = [
    { id: "b1", startDate: "2026-10-12", endDate: "2026-10-14", label: "Trip" },
    { id: "b2", startDate: "2026-10-14", endDate: "2026-10-16", label: "Overlap" },
    { id: "b3", startDate: "2026-10-20", endDate: "2026-10-20", label: "Single day" },
  ];

  it("checks inclusive start/end boundaries for each range", () => {
    expect(getBlockedRangeForDate("2026-10-11", ranges)).toBeNull();
    expect(getBlockedRangeForDate("2026-10-12", ranges)?.id).toBe("b1");
    expect(getBlockedRangeForDate("2026-10-13", ranges)?.id).toBe("b1");
    expect(getBlockedRangeForDate("2026-10-14", ranges)?.id).toBe("b1");
    expect(getBlockedRangeForDate("2026-10-15", ranges)?.id).toBe("b2");
    expect(getBlockedRangeForDate("2026-10-16", ranges)?.id).toBe("b2");
    expect(getBlockedRangeForDate("2026-10-17", ranges)).toBeNull();
  });

  it("returns the first matching range on overlap and supports single-day ranges", () => {
    expect(getBlockedRangeForDate("2026-10-14", ranges)).toEqual(ranges[0]);
    expect(getBlockedRangeForDate("2026-10-20", ranges)?.label).toBe("Single day");
    expect(getBlockedRangeForDate("2026-10-19", ranges)).toBeNull();
    expect(getBlockedRangeForDate("2026-10-21", ranges)).toBeNull();
  });

  it("returns null when no ranges are supplied", () => {
    expect(getBlockedRangeForDate("2026-10-12")).toBeNull();
    expect(getBlockedRangeForDate("2026-10-12", [])).toBeNull();
  });
});
