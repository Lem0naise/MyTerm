import { describe, expect, it, vi } from "vitest";
import { createMcpHandler } from "agents/mcp/server";
import { createMyTermMcpServer } from "../src/server";
import { ConvexBridge } from "../src/convexBridge";
import { renderAuthorizePage } from "../src/authPage";

describe("MyTerm MCP server", () => {
  it("registers all expected tools, resources, and prompts", () => {
    const bridge = new ConvexBridge(
      "https://example.convex.site",
      "secret",
      "user_1",
    );
    const server = createMyTermMcpServer(bridge) as unknown as {
      _registeredTools: Record<string, unknown>;
      _registeredResources: Record<string, unknown>;
      _registeredPrompts: Record<string, unknown>;
    };

    const tools = Object.keys(server._registeredTools);
    expect(tools.length).toBe(51);
    expect(tools).toContain("get_daily_briefing");
    expect(tools).toContain("get_timetable_day");
    expect(tools).toContain("get_timetable_range");
    expect(tools).toContain("create_task");
    expect(tools).toContain("update_subtasks");
    expect(tools).toContain("set_task_progress");
    expect(tools).toContain("set_my_day");
    expect(tools).toContain("snooze_task");
    expect(tools).toContain("bulk_triage_tasks");
    expect(tools).toContain("get_focus_stats");
    expect(tools).toContain("get_task_focus_summary");
    expect(tools).toContain("update_focus_session");
    expect(tools).toContain("import_ical_feed");
    expect(tools).toContain("list_exams");
    expect(tools).toContain("create_exam");
    expect(tools).toContain("update_exam");
    expect(tools).toContain("delete_exam");
    expect(tools).toContain("get_planning_settings");
    expect(tools).toContain("get_study_plan");
    expect(tools).toContain("update_planning_settings");
    expect(tools).toContain("reschedule_subtasks");
    expect(tools).toContain("carry_over_my_day");

    const resources = Object.keys(server._registeredResources);
    expect(resources).toEqual([
      "myterm://profile",
      "myterm://modules",
      "myterm://tasks/active",
      "myterm://feeds",
      "myterm://exams",
      "myterm://planning",
    ]);

    const prompts = Object.keys(server._registeredPrompts);
    expect(prompts).toEqual([
      "plan_my_day",
      "weekly_study_review",
      "triage_missed_lectures",
    ]);
  });

  it("ConvexBridge sends bearer secret, userId, op, and args", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, result: { totalMatched: 0, tasks: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const bridge = new ConvexBridge(
        "https://demo.convex.site/",
        "top-secret",
        "user_abc",
      );
      const res = await bridge.call("listTasks", { includeCompleted: false });
      expect(res).toEqual({ totalMatched: 0, tasks: [] });
      expect(fetchMock).toHaveBeenCalledWith(
        "https://demo.convex.site/mcp-bridge",
        expect.objectContaining({
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer top-secret",
          },
          body: JSON.stringify({
            userId: "user_abc",
            op: "listTasks",
            args: { includeCompleted: false },
          }),
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renderAuthorizePage escapes HTML and sets security headers", async () => {
    const response = renderAuthorizePage({
      clientName: '<script>alert("xss")</script>',
      scopes: ["mcp:read", "mcp:write"],
      stateToken: "tok_123",
      error: "Bad <credentials>",
    });

    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const html = await response.text();
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html).toContain("Bad &lt;credentials&gt;");
  });

  it("handles Streamable HTTP MCP JSON-RPC requests end-to-end", async () => {
    const bridge = new ConvexBridge(
      "https://demo.convex.site",
      "secret",
      "user_1",
    );
    const callSpy = vi.spyOn(bridge, "call").mockResolvedValue({
      date: "2026-10-10",
      timetable: [],
      myDay: [],
    });

    const handler = createMcpHandler(() => createMyTermMcpServer(bridge), {
      route: "/mcp",
      responseMode: "json",
    });

    const rpc = async (method: string, params: Record<string, unknown> = {}) => {
      const req = new Request("http://localhost:8788/mcp", {
        method: "POST",
        headers: {
          Host: "localhost:8788",
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const res = await handler(req, {}, {} as ExecutionContext);
      expect(res.status).toBe(200);
      const raw = await res.text();
      const ct = res.headers.get("Content-Type") ?? "";
      if (ct.includes("text/event-stream")) {
        const dataLine = raw
          .split("\n")
          .find((line) => line.startsWith("data: "));
        if (!dataLine) throw new Error(`No SSE data line in: ${raw}`);
        return JSON.parse(dataLine.slice(6)) as {
          result?: Record<string, unknown>;
          error?: unknown;
        };
      }
      return JSON.parse(raw) as {
        result?: Record<string, unknown>;
        error?: unknown;
      };
    };

    const listed = await rpc("tools/list");
    const tools = listed.result?.tools as { name: string }[];
    expect(tools.length).toBe(51);

    const called = await rpc("tools/call", {
      name: "get_daily_briefing",
      arguments: { date: "2026-10-10" },
    });
    expect(callSpy).toHaveBeenCalledWith("getDailyBriefing", {
      date: "2026-10-10",
    });
    const content = called.result?.content as { type: string; text: string }[];
    expect(JSON.parse(content[0].text)).toEqual({
      date: "2026-10-10",
      timetable: [],
      myDay: [],
    });

    const resources = await rpc("resources/list");
    expect((resources.result?.resources as unknown[]).length).toBe(6);

    const prompts = await rpc("prompts/list");
    expect((prompts.result?.prompts as unknown[]).length).toBe(3);
  });
});
