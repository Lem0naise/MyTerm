import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ConvexBridge } from "../convexBridge";
import {
  compact,
  DESTRUCTIVE,
  READ_ONLY,
  registerJsonTool,
  TIME_HHMM,
  WRITE_CREATE,
  WRITE_IDEMPOTENT,
  YMD,
} from "../toolHelper";

export function registerTimetableTools(server: McpServer, bridge: ConvexBridge) {
  registerJsonTool(
    server,
    "get_timetable_day",
    {
      description:
        "Get all timetable events and scheduled exams occurring on a specific local date (YYYY-MM-DD), sorted by start time, including module metadata, occurrence status (pending/done/todo/skipped), and any linked catch-up task.",
      inputSchema: z.object({
        date: YMD.describe("Local calendar date (YYYY-MM-DD)"),
      }),
      annotations: READ_ONLY,
    },
    ({ date }) => bridge.call("getTimetableDay", { date }),
  );

  registerJsonTool(
    server,
    "get_timetable_range",
    {
      description:
        "Get daily timetable schedules (classes and scheduled exams) across an inclusive date range (up to 31 days), ideal for weekly or multi-day planning.",
      inputSchema: z.object({
        startDate: YMD.describe("Inclusive start date (YYYY-MM-DD)"),
        endDate: YMD.describe("Inclusive end date (YYYY-MM-DD)"),
      }),
      annotations: READ_ONLY,
    },
    ({ startDate, endDate }) =>
      bridge.call("getTimetableRange", { startDate, endDate }),
  );

  registerJsonTool(
    server,
    "list_timetable_events",
    {
      description:
        "List all raw timetable events (both recurring and one-off) with module metadata and iCal feed provenance.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => bridge.call("listTimetableEvents"),
  );

  registerJsonTool(
    server,
    "create_timetable_event",
    {
      description:
        "Create a manual timetable event. For recurring events set isRecurring=true, dayOfWeek (0=Sun..6=Sat), and recurrenceStart (YYYY-MM-DD). For one-off events set isRecurring=false and specificDate (YYYY-MM-DD).",
      inputSchema: z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        location: z.string().optional(),
        startTime: TIME_HHMM.describe("Start wall-clock time (HH:MM)"),
        endTime: TIME_HHMM.optional().describe("End wall-clock time (HH:MM)"),
        isRecurring: z.boolean(),
        dayOfWeek: z.number().int().min(0).max(6).optional(),
        recurrenceStart: YMD.optional(),
        recurrenceEnd: YMD.optional(),
        specificDate: YMD.optional(),
        color: z.string().optional(),
        moduleId: z.string().optional(),
      }),
      annotations: WRITE_CREATE,
    },
    (args) => bridge.call("createTimetableEvent", compact(args)),
  );

  registerJsonTool(
    server,
    "delete_timetable_event",
    {
      description:
        "Delete a timetable event and its occurrences. Linked tasks are preserved and simply unlinked.",
      inputSchema: z.object({
        id: z.string().min(1).describe("Timetable event ID"),
      }),
      annotations: DESTRUCTIVE,
    },
    ({ id }) => bridge.call("deleteTimetableEvent", { id }),
  );

  registerJsonTool(
    server,
    "set_lecture_status",
    {
      description:
        "Mark a lecture occurrence on a specific date as 'done' (attended), 'pending' (unresolved), or 'skipped' (not catching up). Automatically syncs any linked catch-up task.",
      inputSchema: z.object({
        eventId: z.string().min(1),
        date: YMD,
        status: z.enum(["pending", "done", "skipped"]),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("setLectureStatus", args),
  );

  registerJsonTool(
    server,
    "create_catchup_task",
    {
      description:
        "Create (or reopen) a lecture catch-up task for a timetable event occurrence on a specific date.",
      inputSchema: z.object({
        eventId: z.string().min(1),
        date: YMD.describe("Date of the lecture occurrence (YYYY-MM-DD)"),
        dueDate: YMD.optional().describe("Optional due date for the catch-up task"),
        highPriority: z.boolean().optional(),
        today: YMD.optional().describe("User's local today date (YYYY-MM-DD)"),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("createCatchupTask", compact(args)),
  );

  registerJsonTool(
    server,
    "unlink_catchup_task",
    {
      description:
        "Delete the catch-up task linked to a lecture occurrence and mark the lecture 'skipped' so auto-catchup will not recreate it.",
      inputSchema: z.object({
        eventId: z.string().min(1),
        date: YMD,
      }),
      annotations: DESTRUCTIVE,
    },
    (args) => bridge.call("unlinkCatchupTask", args),
  );

  registerJsonTool(
    server,
    "process_missed_lectures",
    {
      description:
        "Scan past unresolved lectures within lookbackDays (default 14) before today and auto-create catch-up tasks (idempotent).",
      inputSchema: z.object({
        today: YMD.describe("User's local today date (YYYY-MM-DD)"),
        lookbackDays: z.number().int().min(1).max(90).optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("processMissedLectures", compact(args)),
  );

  registerJsonTool(
    server,
    "list_ical_feeds",
    {
      description: "List all imported iCal timetable feeds.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => bridge.call("listIcalFeeds"),
  );

  registerJsonTool(
    server,
    "import_ical_feed",
    {
      description:
        "Fetch and idempotently import or re-sync an iCal (.ics) feed URL into the user's timetable, converting zoned timestamps to the given IANA timezone (e.g. 'Europe/London').",
      inputSchema: z.object({
        url: z.string().url(),
        name: z.string().min(1),
        timezone: z.string().optional().describe("IANA timezone, e.g. Europe/London"),
      }),
      annotations: { ...WRITE_IDEMPOTENT, openWorldHint: true },
    },
    (args) => bridge.call("importIcalFeed", compact(args)),
  );

  registerJsonTool(
    server,
    "delete_ical_feed",
    {
      description:
        "Delete an imported iCal feed and its timetable events while preserving any linked tasks.",
      inputSchema: z.object({
        id: z.string().min(1).describe("iCal feed ID"),
      }),
      annotations: DESTRUCTIVE,
    },
    ({ id }) => bridge.call("deleteIcalFeed", { id }),
  );

  registerJsonTool(
    server,
    "list_ignored_event_titles",
    {
      description:
        "List timetable event titles that are hidden from the timetable and excluded from catch-up task generation.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => bridge.call("listIgnoredTitles"),
  );

  registerJsonTool(
    server,
    "manage_ignored_event_title",
    {
      description:
        "Add an event title to the ignore list (action='add', pass title) or remove an ignored entry (action='remove', pass id).",
      inputSchema: z.object({
        action: z.enum(["add", "remove"]),
        title: z.string().min(1).optional(),
        id: z.string().min(1).optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    ({ action, title, id }) => {
      if (action === "add") {
        if (!title) throw new Error("title is required when action='add'");
        return bridge.call("addIgnoredTitle", { title });
      }
      if (!id) throw new Error("id is required when action='remove'");
      return bridge.call("removeIgnoredTitle", { id });
    },
  );
}
