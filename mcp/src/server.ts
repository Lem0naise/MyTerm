import { McpServer } from "@modelcontextprotocol/server";
import type { ConvexBridge } from "./convexBridge";
import { registerBriefingTools } from "./tools/briefing";
import { registerTimetableTools } from "./tools/timetable";
import { registerTaskTools } from "./tools/tasks";
import { registerModuleTools } from "./tools/modules";
import { registerFocusTools } from "./tools/focus";
import { registerPlanningTools } from "./tools/planning";
import { registerResources } from "./resources";
import { registerPrompts } from "./prompts";

export function createMyTermMcpServer(bridge: ConvexBridge): McpServer {
  const server = new McpServer({
    name: "myterm",
    version: "1.0.0",
  });

  registerBriefingTools(server, bridge);
  registerTimetableTools(server, bridge);
  registerTaskTools(server, bridge);
  registerModuleTools(server, bridge);
  registerFocusTools(server, bridge);
  registerPlanningTools(server, bridge);
  registerResources(server, bridge);
  registerPrompts(server);

  return server;
}
