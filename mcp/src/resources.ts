import type { McpServer } from "@modelcontextprotocol/server";
import type { ConvexBridge } from "./convexBridge";

function registerJsonResource(
  server: McpServer,
  name: string,
  uri: string,
  description: string,
  load: () => Promise<unknown>,
) {
  server.registerResource(
    name,
    uri,
    { description, mimeType: "application/json" },
    async (resourceUri) => ({
      contents: [
        {
          uri: resourceUri.href,
          mimeType: "application/json",
          text: JSON.stringify(await load(), null, 2),
        },
      ],
    }),
  );
}

export function registerResources(server: McpServer, bridge: ConvexBridge) {
  registerJsonResource(
    server,
    "profile",
    "myterm://profile",
    "Signed-in MyTerm account profile",
    () => bridge.call("getProfile"),
  );

  registerJsonResource(
    server,
    "modules",
    "myterm://modules",
    "All study modules and auto-matching patterns",
    () => bridge.call("listModules"),
  );

  registerJsonResource(
    server,
    "active-tasks",
    "myterm://tasks/active",
    "All incomplete tasks, projects, and lecture catch-ups",
    () => bridge.call("listTasks", { includeCompleted: false }),
  );

  registerJsonResource(
    server,
    "ical-feeds",
    "myterm://feeds",
    "Imported university iCal timetable feeds",
    () => bridge.call("listIcalFeeds"),
  );

  registerJsonResource(
    server,
    "exams",
    "myterm://exams",
    "Upcoming and past exams linked to modules and projects",
    () => bridge.call("listExams"),
  );

  registerJsonResource(
    server,
    "planning",
    "myterm://planning",
    "Study planning daily budgets, blocked ranges, and My Day auto-fill settings",
    () => bridge.call("getPlanningSettings"),
  );
}
