import type { McpServer } from "@modelcontextprotocol/server";
import { YMD } from "./toolHelper";

export function registerPrompts(server: McpServer) {
  server.registerPrompt(
    "plan_my_day",
    {
      description:
        "Review today's timetable, overdue/due tasks, and My Day list to build a realistic study plan.",
      argsSchema: {
        date: YMD.describe("User's local calendar date (YYYY-MM-DD)"),
      },
    },
    ({ date }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Help me plan my study day for ${date}.`,
              `1. Call get_daily_briefing(date="${date}") to inspect my lectures, My Day entries (including auto-filled planned sub-tasks), carry-over items, behind-schedule backlog, exam countdowns, daily budget, overdue/due-today tasks, active projects, and focus streak.`,
              `2. Identify free study blocks between lectures and check whether today's planned minutes exceed my daily budget (or if today is blocked).`,
              `3. Recommend whether to move/dismiss carry-over items (carry_over_my_day), reschedule behind steps (reschedule_subtasks with dryRun=true first), or add urgent tasks/sub-tasks to My Day (set_my_day), and suggest Pomodoro blocks matched to estimates.`,
            ].join("\n"),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "weekly_study_review",
    {
      description:
        "Summarize the past 7 days of focus sessions, project progress, and the upcoming week's timetable.",
      argsSchema: {
        today: YMD.describe("User's local today date (YYYY-MM-DD)"),
      },
    },
    ({ today }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Run a weekly study review anchored on ${today}.`,
              `1. Call get_focus_stats(range="7d", today="${today}") and get_task_focus_summary(includeCompleted=true).`,
              `2. Call list_tasks(includeCompleted=false, category="project") to check active project progress.`,
              `3. Call get_timetable_range for the next 7 days starting from ${today}.`,
              `4. Summarize my total focus time, top topics, streak, stalled projects, and busiest upcoming days with concrete next steps.`,
            ].join("\n"),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "triage_missed_lectures",
    {
      description:
        "Process missed lectures and triage open lecture catch-up tasks.",
      argsSchema: {
        today: YMD.describe("User's local today date (YYYY-MM-DD)"),
      },
    },
    ({ today }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Help me triage missed lectures as of ${today}.`,
              `1. Call process_missed_lectures(today="${today}") to ensure any past unresolved lectures have catch-up tasks.`,
              `2. Call list_tasks(includeCompleted=false, category="lecture_catchup") to inspect all open catch-ups.`,
              `3. Group them by module and suggest which to schedule into My Day, snooze, or mark skipped.`,
            ].join("\n"),
          },
        },
      ],
    }),
  );
}
