import { describe, expect, it } from "vitest";
import { diffDaysYmd } from "../convex/lib/dates";
import {
  aggregateSpent,
  buildStudyPlanDays,
  computeBehindSchedule,
  computeDefaultPlanHorizon,
  computeExamCountdowns,
  computeProjectProgress,
  computeSubTaskProgress,
  countAvailableStudyDays,
  effectiveTodoEstimate,
  getBlockedRangeForDate,
  getEffectiveDailyBudget,
  isDateBlocked,
  planReschedule,
  selectCarryOverEntries,
  selectMyDayEntries,
  selectPlannedWorkForDate,
  selectUnscheduledSubTasks,
  subTaskSpentKey,
  type ExamLike,
  type PlanningConfigLike,
  type SessionLike,
  type TodoPlanningLike,
} from "../convex/lib/planning";

describe("convex/lib/dates diffDaysYmd", () => {
  it("computes signed whole calendar day differences", () => {
    expect(diffDaysYmd("2026-10-10", "2026-10-10")).toBe(0);
    expect(diffDaysYmd("2026-10-10", "2026-10-15")).toBe(5);
    expect(diffDaysYmd("2026-10-15", "2026-10-10")).toBe(-5);
    expect(diffDaysYmd("2024-02-28", "2024-03-01")).toBe(2);
    expect(diffDaysYmd("2026-02-28", "2026-03-01")).toBe(1);
  });
});

describe("convex/lib/planning progress & spent", () => {
  it("aggregates spent minutes by task and subtask while ignoring breaks", () => {
    const sessions: SessionLike[] = [
      { taskId: "p1", subTaskId: "s1", minutes: 30, topic: "CS" },
      { taskId: "p1", subTaskId: "s1", minutes: 20, topic: "CS" },
      { taskId: "p1", minutes: 15, topic: "CS" },
      { taskId: "p1", subTaskId: "s1", minutes: 10, topic: "Break" },
      { taskId: "t2", minutes: 40, topic: "Math" },
    ];
    const spent = aggregateSpent(sessions);
    expect(spent.byTask.get("p1")).toEqual({ minutes: 65, sessionCount: 3 });
    expect(spent.byTask.get("t2")).toEqual({ minutes: 40, sessionCount: 1 });
    expect(spent.bySubTask.get(subTaskSpentKey("p1", "s1"))).toEqual({
      minutes: 50,
      sessionCount: 2,
    });
  });

  it("uses subtask estimate sum for effectiveTodoEstimate when present", () => {
    expect(
      effectiveTodoEstimate({
        _id: "p1",
        title: "Coursework",
        estimateMinutes: 500,
        subTasks: [
          { id: "s1", title: "Part 1", done: false, estimateMinutes: 60 },
          { id: "s2", title: "Part 2", done: false, estimateMinutes: 90 },
        ],
      }),
    ).toBe(150);

    expect(
      effectiveTodoEstimate({
        _id: "p2",
        title: "Plain",
        estimateMinutes: 120,
        subTasks: [{ id: "s1", title: "No est", done: false }],
      }),
    ).toBe(120);
  });

  it("caps incomplete subtask and effort progress at 95%", () => {
    expect(computeSubTaskProgress({ done: true, estimateMinutes: 60 }, 10)).toBe(100);
    expect(computeSubTaskProgress({ done: false, estimateMinutes: 60 }, 30)).toBe(50);
    expect(computeSubTaskProgress({ done: false, estimateMinutes: 60 }, 90)).toBe(95);
    expect(computeSubTaskProgress({ done: false }, 30)).toBe(0);
  });

  it("computes effort-weighted project progress including unattributed parent sessions", () => {
    const todo: TodoPlanningLike = {
      _id: "p1",
      title: "Dissertation",
      category: "project",
      subTasks: [
        { id: "s1", title: "Literature review", done: true, estimateMinutes: 100 },
        { id: "s2", title: "Implementation", done: false, estimateMinutes: 100 },
      ],
    };
    const spent = aggregateSpent([
      { taskId: "p1", subTaskId: "s2", minutes: 50, topic: "Diss" },
      { taskId: "p1", minutes: 20, topic: "Diss" }, // unattributed
    ]);
    const progress = computeProjectProgress(todo, spent);
    expect(progress.stepPercent).toBe(50);
    // Credited = 100 (done s1) + 50 (s2 spent) + 20 (unattributed) = 170 / 200 = 85%
    expect(progress.effortPercent).toBe(85);
    expect(progress.progressPercent).toBe(85);
    expect(progress.remainingMinutes).toBe(30);
    expect(progress.allStepsDone).toBe(false);
  });

  it("returns 100% when all subtasks are done and null progress for plain tasks", () => {
    const doneProject: TodoPlanningLike = {
      _id: "p1",
      title: "Project",
      category: "project",
      subTasks: [
        { id: "s1", title: "A", done: true, estimateMinutes: 60 },
        { id: "s2", title: "B", done: true, estimateMinutes: 60 },
      ],
    };
    const p = computeProjectProgress(doneProject);
    expect(p.allStepsDone).toBe(true);
    expect(p.progressPercent).toBe(100);
    expect(p.effortPercent).toBe(100);
    expect(p.remainingMinutes).toBe(0);

    const plain: TodoPlanningLike = {
      _id: "t1",
      title: "Read chapter",
      category: "other",
      estimateMinutes: 60,
    };
    const tProgress = computeProjectProgress(plain, aggregateSpent([{ taskId: "t1", minutes: 25, topic: "Read" }]));
    expect(tProgress.progressPercent).toBeNull();
    expect(tProgress.spentMinutes).toBe(25);
    expect(tProgress.remainingMinutes).toBe(35);
  });
});

describe("convex/lib/planning My Day, carry-over, and behind schedule", () => {
  const todos: TodoPlanningLike[] = [
    {
      _id: "p1",
      title: "Algorithms Exam Prep",
      category: "project",
      focusDate: "2026-10-10",
      focusOrder: 0,
      moduleName: "Algorithms",
      subTasks: [
        {
          id: "s1",
          title: "Graphs",
          done: false,
          plannedDate: "2026-10-08",
          estimateMinutes: 60,
        },
        {
          id: "s2",
          title: "Dynamic Programming",
          done: false,
          plannedDate: "2026-10-10",
          estimateMinutes: 90,
        },
        {
          id: "s3",
          title: "Greedy (dismissed)",
          done: false,
          plannedDate: "2026-10-10",
          dismissedDate: "2026-10-10",
          estimateMinutes: 45,
        },
        {
          id: "s4",
          title: "Carry-over step",
          done: false,
          focusDate: "2026-10-09",
          estimateMinutes: 30,
        },
      ],
    },
    {
      _id: "t1",
      title: "Submit form",
      category: "other",
      focusDate: "2026-10-10",
      focusOrder: 1,
    },
    {
      _id: "t2",
      title: "Yesterday task",
      category: "other",
      focusDate: "2026-10-09",
    },
    {
      _id: "t3",
      title: "Snoozed task",
      category: "other",
      focusDate: "2026-10-10",
      snoozedUntil: "2026-10-12",
    },
  ];

  it("auto-fills planned subtasks into My Day and hides parent when subtasks show", () => {
    const entries = selectMyDayEntries(todos, "2026-10-10", true);
    expect(entries.map((e) => e.key)).toEqual(["t1", "p1::s2"]);
    expect(entries[1].kind === "subtask" && entries[1].autoFilled).toBe(true);

    const noAuto = selectMyDayEntries(todos, "2026-10-10", false);
    expect(noAuto.map((e) => e.key)).toEqual(["p1", "t1"]);
  });

  it("selects carry-over tasks and subtasks from past dates", () => {
    const carry = selectCarryOverEntries(todos, "2026-10-10");
    expect(carry.map((e) => e.key)).toEqual(["p1::s4", "t2"]);
  });

  it("computes behind-schedule summary grouped by project", () => {
    const behind = computeBehindSchedule(todos, "2026-10-10");
    expect(behind.totalCount).toBe(1);
    expect(behind.totalMinutes).toBe(60);
    expect(behind.groups[0]).toMatchObject({
      taskId: "p1",
      title: "Algorithms Exam Prep",
      earliestPlannedDate: "2026-10-08",
      daysBehind: 2,
      backlogMinutes: 60,
    });
  });
});

describe("convex/lib/planning budgets, exams, and rescheduler", () => {
  const planning: PlanningConfigLike = {
    defaultDailyBudgetMinutes: 120,
    dailyBudgets: [{ date: "2026-10-11", minutes: 60 }],
    blockedRanges: [
      { id: "b1", startDate: "2026-10-12", endDate: "2026-10-13", label: "Trip" },
    ],
  };

  it("resolves blocked ranges, study days, and daily budgets", () => {
    expect(isDateBlocked("2026-10-11", planning.blockedRanges)).toBe(false);
    expect(isDateBlocked("2026-10-12", planning.blockedRanges)).toBe(true);
    expect(isDateBlocked("2026-10-13", planning.blockedRanges)).toBe(true);
    expect(countAvailableStudyDays("2026-10-10", "2026-10-15", planning.blockedRanges)).toBe(3); // 10, 11, 14
    expect(getEffectiveDailyBudget(planning, "2026-10-10")).toBe(120);
    expect(getEffectiveDailyBudget(planning, "2026-10-11")).toBe(60);
  });

  it("computes exam countdowns across direct examId and fallback moduleId", () => {
    const exams: ExamLike[] = [
      {
        _id: "ex1",
        title: "Algorithms Final",
        date: "2026-10-15",
        time: "09:30",
        endTime: "11:30",
        moduleId: "m1",
      },
    ];
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Exam Revision",
        category: "project",
        examId: "ex1",
        subTasks: [
          { id: "s1", title: "Ch1", done: false, estimateMinutes: 120, plannedDate: "2026-10-08" },
          { id: "s2", title: "Ch2", done: false, estimateMinutes: 120 },
        ],
      },
      {
        _id: "t2",
        title: "Module notes",
        moduleId: "m1",
        estimateMinutes: 60,
      },
      {
        _id: "t3",
        title: "Other exam task",
        moduleId: "m1",
        examId: "ex2",
        estimateMinutes: 100,
      },
    ];
    const countdowns = computeExamCountdowns(exams, todos, aggregateSpent([]), planning, "2026-10-10");
    expect(countdowns).toHaveLength(1);
    expect(countdowns[0]).toMatchObject({
      examId: "ex1",
      time: "09:30",
      endTime: "11:30",
      daysLeft: 5,
      studyDaysLeft: 3, // 10, 11, 14 (12-13 blocked)
      linkedTaskCount: 2,
      remainingMinutes: 300,
      behindCount: 1,
      maxDaysBehind: 2,
      requiredMinutesPerDay: 100,
    });
  });

  it("handles exam-day, blocked-out, past, and standalone exam countdown edge cases", () => {
    const exams: ExamLike[] = [
      { _id: "past", title: "Old Exam", date: "2026-10-09", moduleId: "m1" },
      { _id: "today", title: "Today Exam", date: "2026-10-10" },
      { _id: "blocked", title: "Blocked Exam", date: "2026-10-13" },
      { _id: "done", title: "Finished Exam", date: "2026-10-20", moduleId: "m2" },
    ];
    const todos: TodoPlanningLike[] = [
      {
        _id: "t1",
        title: "Final review",
        examId: "today",
        estimateMinutes: 90,
      },
      {
        _id: "t2",
        title: "Blocked prep",
        examId: "blocked",
        estimateMinutes: 45,
      },
      {
        _id: "t3",
        title: "Done module task",
        moduleId: "m2",
        completed: true,
        estimateMinutes: 60,
      },
      {
        _id: "t4",
        title: "Open finished task",
        moduleId: "m2",
        estimateMinutes: 30,
      },
    ];
    const spent = aggregateSpent([{ taskId: "t4", minutes: 40, topic: "Rev" }]);
    const countdowns = computeExamCountdowns(
      exams,
      todos,
      spent,
      {
        blockedRanges: [
          { id: "all", startDate: "2026-10-10", endDate: "2026-10-12", label: "Blackout" },
        ],
      },
      "2026-10-10",
    );

    expect(countdowns.map((c) => c.examId)).toEqual(["today", "blocked", "done"]);
    expect(countdowns[0]).toMatchObject({
      daysLeft: 0,
      studyDaysLeft: 0,
      remainingMinutes: 90,
      requiredMinutesPerDay: 90,
    });
    expect(countdowns[1]).toMatchObject({
      daysLeft: 3,
      studyDaysLeft: 0,
      remainingMinutes: 45,
      requiredMinutesPerDay: 45,
    });
    expect(countdowns[2]).toMatchObject({
      daysLeft: 10,
      studyDaysLeft: 7,
      linkedTaskCount: 1,
      remainingMinutes: 0,
      requiredMinutesPerDay: 0,
    });
  });

  it("reschedules behind-schedule subtasks skipping blocked days and respecting existing load", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Algorithms",
        category: "project",
        subTasks: [
          { id: "s1", title: "Behind A", done: false, plannedDate: "2026-10-08", estimateMinutes: 60 },
          { id: "s2", title: "Behind B", done: false, plannedDate: "2026-10-09", estimateMinutes: 60 },
          { id: "s3", title: "Already booked", done: false, plannedDate: "2026-10-10", estimateMinutes: 90 },
        ],
      },
    ];
    const plan = planReschedule({
      todos,
      spent: aggregateSpent([]),
      today: "2026-10-10",
      scope: "behind_only",
      planning,
    });
    // 2026-10-10 has 90 booked (30 left), 2026-10-11 budget is 60, 12-13 blocked, 14 budget 120
    expect(plan.moves.map((m) => ({ id: m.subTaskId, to: m.toDate }))).toEqual([
      { id: "s1", to: "2026-10-11" },
      { id: "s2", to: "2026-10-14" },
    ]);
    expect(plan.overCapacity).toBe(false);
  });

  it("warns overCapacity while keeping steps before deadline when over budget", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Crunch",
        category: "project",
        subTasks: [
          { id: "s1", title: "A", done: false, estimateMinutes: 120 },
          { id: "s2", title: "B", done: false, estimateMinutes: 120 },
          { id: "s3", title: "C", done: false, estimateMinutes: 120 },
        ],
      },
    ];
    const plan = planReschedule({
      todos,
      spent: aggregateSpent([]),
      today: "2026-10-10",
      taskId: "p1",
      scope: "all_incomplete",
      deadlineDate: "2026-10-12", // only 2 study days: 10 (120m) and 11 (60m) = 180m cap
      planning,
    });
    expect(plan.overCapacity).toBe(true);
    expect(plan.deficitMinutes).toBe(180);
    expect(plan.availableStudyDays).toBe(2);
    expect(plan.requiredMinutesPerDay).toBe(180);
    expect(plan.moves.every((m) => m.toDate < "2026-10-12")).toBe(true);
  });
});

describe("study plan engine", () => {
  const exams: ExamLike[] = [
    { _id: "e1", moduleId: "m1", title: "Algorithms Final", date: "2026-10-15" },
    { _id: "e2", moduleId: "m2", title: "History Essay Exam", date: "2026-10-20" },
  ];

  const planning: PlanningConfigLike = {
    defaultDailyBudgetMinutes: 120,
    dailyBudgets: [{ date: "2026-10-11", minutes: 60 }],
    blockedRanges: [
      { id: "b1", startDate: "2026-10-12", endDate: "2026-10-13", label: "Field trip" },
    ],
    autoFillPlannedToMyDay: true,
  };

  it("finds blocked range for a date", () => {
    expect(getBlockedRangeForDate("2026-10-12", planning.blockedRanges)?.label).toBe("Field trip");
    expect(getBlockedRangeForDate("2026-10-14", planning.blockedRanges)).toBeNull();
  });

  it("selects planned subtasks (including done & completed parent) and deduplicated standalone tasks, sorted properly", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Algo Revision",
        moduleId: "m1",
        completed: true,
        subTasks: [
          { id: "s1", title: "Done step", done: true, plannedDate: "2026-10-10", estimateMinutes: 45 },
          { id: "s2", title: "Timed late", done: false, plannedDate: "2026-10-10", plannedStartTime: "14:00", estimateMinutes: 60 },
          { id: "s3", title: "Untimed A", done: false, plannedDate: "2026-10-10" },
          { id: "s4", title: "Timed early", done: false, plannedDate: "2026-10-10", plannedStartTime: "09:30", estimateMinutes: 30 },
        ],
      },
      {
        _id: "t1",
        title: "Standalone Task",
        moduleId: "m2",
        dueDate: "2026-10-10",
        focusDate: "2026-10-10",
        estimateMinutes: 50,
      },
      {
        _id: "t2",
        title: "Snoozed Task",
        dueDate: "2026-10-10",
        snoozedUntil: "2026-10-12",
      },
    ];
    const spent = aggregateSpent([
      { minutes: 10, topic: "Algo", taskId: "p1", subTaskId: "s4" },
    ]);

    const items = selectPlannedWorkForDate(todos, spent, "2026-10-10", "2026-10-10");
    expect(items.map((i) => i.title)).toEqual([
      "Timed early",
      "Timed late",
      "Standalone Task",
      "Untimed A",
      "Done step",
    ]);
    expect(items[0]).toMatchObject({
      kind: "subtask",
      plannedStartTime: "09:30",
      estimateMinutes: 30,
      spentMinutes: 10,
      remainingMinutes: 20,
      hasEstimate: true,
    });
    expect(items[3]).toMatchObject({
      kind: "subtask",
      hasEstimate: false,
      remainingMinutes: 0,
    });
    expect(items[4]).toMatchObject({
      done: true,
      remainingMinutes: 0,
    });
    expect(items.filter((i) => i.taskId === "t1")).toHaveLength(1);
  });

  it("selects unscheduled subtasks matching exam/module linking rules", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Explicit Exam",
        examId: "e1",
        subTasks: [
          { id: "a", title: "Unscheduled 1", done: false },
          { id: "b", title: "Scheduled", done: false, plannedDate: "2026-10-11" },
          { id: "c", title: "Done", done: true },
        ],
      },
      {
        _id: "p2",
        title: "Module Linked Exam",
        moduleId: "m1",
        subTasks: [{ id: "d", title: "Unscheduled 2", done: false }],
      },
      {
        _id: "p3",
        title: "Explicit Other Exam Same Module",
        moduleId: "m1",
        examId: "e2",
        subTasks: [{ id: "e", title: "Should not match e1", done: false }],
      },
    ];

    const filtered = selectUnscheduledSubTasks(todos, aggregateSpent([]), "2026-10-10", {
      examId: "e1",
      exams,
    });
    expect(filtered.map((i) => i.title)).toEqual(["Unscheduled 1", "Unscheduled 2"]);
  });

  it("computes default plan horizon clamped to 90 days", () => {
    const h1 = computeDefaultPlanHorizon([], [], "2026-10-10");
    expect(h1).toEqual({ startDate: "2026-10-10", endDate: "2026-10-23" });

    const h2 = computeDefaultPlanHorizon(
      exams,
      [
        {
          _id: "p1",
          title: "Far",
          subTasks: [{ id: "s1", title: "Step", done: false, plannedDate: "2026-11-05" }],
        },
      ],
      "2026-10-10",
    );
    expect(h2).toEqual({ startDate: "2026-10-10", endDate: "2026-11-05" });

    const h3 = computeDefaultPlanHorizon(
      [{ _id: "far", title: "Far Exam", date: "2027-06-01" }],
      [],
      "2026-10-10",
    );
    expect(h3).toEqual({ startDate: "2026-10-10", endDate: "2027-01-08" });
  });

  it("builds study plan days with accurate filtered vs total load and over-budget tracking", () => {
    const todos: TodoPlanningLike[] = [
      {
        _id: "p1",
        title: "Algo",
        examId: "e1",
        moduleId: "m1",
        subTasks: [
          { id: "s1", title: "Trees", done: false, plannedDate: "2026-10-11", estimateMinutes: 40 },
          { id: "s2", title: "Notes", done: false, plannedDate: "2026-10-11" },
          { id: "s3", title: "Graphs", done: true, plannedDate: "2026-10-11", estimateMinutes: 30 },
        ],
      },
      {
        _id: "p2",
        title: "History",
        examId: "e2",
        moduleId: "m2",
        subTasks: [
          { id: "h1", title: "Read", done: false, plannedDate: "2026-10-11", estimateMinutes: 50 },
        ],
      },
    ];

    const days = buildStudyPlanDays({
      startDate: "2026-10-10",
      endDate: "2026-10-12",
      todos,
      exams,
      spent: aggregateSpent([]),
      planning,
      today: "2026-10-10",
      filterExamId: "e1",
    });

    expect(days).toHaveLength(3);
    expect(days[0]).toMatchObject({ date: "2026-10-10", isToday: true, isBlocked: false, budgetMinutes: 120 });
    expect(days[1]).toMatchObject({
      date: "2026-10-11",
      isToday: false,
      isPast: false,
      isBlocked: false,
      budgetMinutes: 60,
      plannedMinutes: 40,
      allProjectsPlannedMinutes: 90,
      otherProjectsPlannedMinutes: 50,
      completedMinutes: 30,
      unestimatedCount: 1,
      overBudgetMinutes: 30,
    });
    expect(days[2]).toMatchObject({
      date: "2026-10-12",
      isBlocked: true,
      blockedLabel: "Field trip",
    });
  });
});
