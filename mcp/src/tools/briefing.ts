import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ConvexBridge } from "../convexBridge";
import { READ_ONLY, registerJsonTool, YMD } from "../toolHelper";

export function registerBriefingTools(server: McpServer, bridge: ConvexBridge) {
  registerJsonTool(
    server,
    "get_profile",
    {
      description:
        "Get the signed-in MyTerm user's profile (id, name, email, createdAt, auth providers).",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => bridge.call("getProfile"),
  );

  registerJsonTool(
    server,
    "get_daily_briefing",
    {
      description:
        "Get a complete daily briefing for a local date (YYYY-MM-DD): today's timetable with attendance/catch-up statuses, My Day entries (including auto-filled planned sub-tasks), carry-over items, behind-schedule summary, upcoming exam countdowns, daily budget/blocked-day status, overdue & due-today tasks, active projects with effort-weighted progress %, and today's focus minutes & streak.",
      inputSchema: z.object({
        date: YMD.describe("User's local calendar date (YYYY-MM-DD)"),
      }),
      annotations: READ_ONLY,
    },
    ({ date }) => bridge.call("getDailyBriefing", { date }),
  );
}
