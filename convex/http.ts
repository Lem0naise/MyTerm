import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { auth } from "./auth";

const http = httpRouter();
auth.addHttpRoutes(http);

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

const QUERY_OPS = {
  getProfile: internal.mcpBridge.getProfile,
  getDailyBriefing: internal.mcpBridge.getDailyBriefing,
  getTimetableDay: internal.mcpBridge.getTimetableDay,
  getTimetableRange: internal.mcpBridge.getTimetableRange,
  listTimetableEvents: internal.mcpBridge.listTimetableEvents,
  listIcalFeeds: internal.mcpBridge.listIcalFeeds,
  listIgnoredTitles: internal.mcpBridge.listIgnoredTitles,
  listTasks: internal.mcpBridge.listTasks,
  getTask: internal.mcpBridge.getTask,
  listModules: internal.mcpBridge.listModules,
  listFocusSessions: internal.mcpBridge.listFocusSessions,
  getFocusStats: internal.mcpBridge.getFocusStats,
  getTaskFocusSummary: internal.mcpBridge.getTaskFocusSummary,
  listExams: internal.mcpBridge.listExams,
  getPlanningSettings: internal.mcpBridge.getPlanningSettings,
  getStudyPlan: internal.mcpBridge.getStudyPlan,
} as const;

const MUTATION_OPS = {
  createTimetableEvent: internal.mcpBridge.createTimetableEvent,
  deleteTimetableEvent: internal.mcpBridge.deleteTimetableEvent,
  deleteIcalFeed: internal.mcpBridge.deleteIcalFeed,
  setLectureStatus: internal.mcpBridge.setLectureStatus,
  createCatchupTask: internal.mcpBridge.createCatchupTask,
  unlinkCatchupTask: internal.mcpBridge.unlinkCatchupTask,
  processMissedLectures: internal.mcpBridge.processMissedLectures,
  addIgnoredTitle: internal.mcpBridge.addIgnoredTitle,
  removeIgnoredTitle: internal.mcpBridge.removeIgnoredTitle,
  createTask: internal.mcpBridge.createTask,
  updateTask: internal.mcpBridge.updateTask,
  completeTask: internal.mcpBridge.completeTask,
  deleteTask: internal.mcpBridge.deleteTask,
  updateSubTasks: internal.mcpBridge.updateSubTasks,
  setTaskProgress: internal.mcpBridge.setTaskProgress,
  setTaskEstimate: internal.mcpBridge.setTaskEstimate,
  setMyDay: internal.mcpBridge.setMyDay,
  reorderMyDay: internal.mcpBridge.reorderMyDay,
  carryOverMyDay: internal.mcpBridge.carryOverMyDay,
  reorderTasks: internal.mcpBridge.reorderTasks,
  snoozeTask: internal.mcpBridge.snoozeTask,
  bulkUpdateTasks: internal.mcpBridge.bulkUpdateTasks,
  bulkDeleteTasks: internal.mcpBridge.bulkDeleteTasks,
  createModule: internal.mcpBridge.createModule,
  updateModule: internal.mcpBridge.updateModule,
  deleteModule: internal.mcpBridge.deleteModule,
  assignEventModule: internal.mcpBridge.assignEventModule,
  autoAssignModules: internal.mcpBridge.autoAssignModules,
  logFocusSession: internal.mcpBridge.logFocusSession,
  updateFocusSession: internal.mcpBridge.updateFocusSession,
  deleteFocusSession: internal.mcpBridge.deleteFocusSession,
  clearAllFocusSessions: internal.mcpBridge.clearAllFocusSessions,
  createExam: internal.mcpBridge.createExam,
  updateExam: internal.mcpBridge.updateExam,
  deleteExam: internal.mcpBridge.deleteExam,
  updatePlanningSettings: internal.mcpBridge.updatePlanningSettings,
  rescheduleSubtasks: internal.mcpBridge.rescheduleSubtasks,
} as const;

const ACTION_OPS = {
  importIcalFeed: internal.icsImport.importIcsUrlInternal,
} as const;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

http.route({
  path: "/mcp-bridge",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const env = (
      globalThis as unknown as {
        process?: { env?: Record<string, string | undefined> };
      }
    ).process?.env;
    const secret = env?.MCP_BRIDGE_SECRET;
    if (!secret) {
      return jsonResponse({ error: "MCP bridge not configured" }, 503);
    }

    const authHeader = request.headers.get("Authorization") ?? "";
    const prefix = "Bearer ";
    if (
      !authHeader.startsWith(prefix) ||
      !timingSafeEqual(authHeader.slice(prefix.length), secret)
    ) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    let body: { userId?: string; op?: string; args?: Record<string, unknown> };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const { userId, op, args = {} } = body;
    if (!userId || typeof userId !== "string" || !op || typeof op !== "string") {
      return jsonResponse({ error: "Missing userId or op" }, 400);
    }

    const payload = { ...args, userId: userId as Id<"users"> };

    try {
      if (Object.prototype.hasOwnProperty.call(QUERY_OPS, op)) {
        const ref = QUERY_OPS[op as keyof typeof QUERY_OPS];
        // Payload is validated at runtime by Convex's internalQuery arg validators.
        const result = await ctx.runQuery(ref, payload as never);
        return jsonResponse({ ok: true, result });
      }
      if (Object.prototype.hasOwnProperty.call(MUTATION_OPS, op)) {
        const ref = MUTATION_OPS[op as keyof typeof MUTATION_OPS];
        const result = await ctx.runMutation(ref, payload as never);
        return jsonResponse({ ok: true, result });
      }
      if (Object.prototype.hasOwnProperty.call(ACTION_OPS, op)) {
        const ref = ACTION_OPS[op as keyof typeof ACTION_OPS];
        const result = await ctx.runAction(ref, payload as never);
        return jsonResponse({ ok: true, result });
      }
      return jsonResponse({ error: `Unknown operation: ${op}` }, 400);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return jsonResponse({ error: message }, 400);
    }
  }),
});

export default http;
