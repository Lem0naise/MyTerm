import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export const YMD = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD local calendar date");

export const TIME_HHMM = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected 24-hour HH:MM time");

export const CATEGORY = z.enum(["project", "other", "lecture_catchup"]);

export const STATS_RANGE = z.enum(["today", "7d", "30d", "6m", "all"]);

export const SUBTASK_LINK = z.object({
  label: z.string().optional(),
  url: z.string().min(1),
});

export const SUBTASK = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  done: z.boolean(),
  completedAt: z.number().optional(),
  estimateMinutes: z.number().int().positive().optional(),
  plannedDate: YMD.optional(),
  plannedStartTime: TIME_HHMM.optional(),
  focusDate: YMD.optional(),
  focusOrder: z.number().optional(),
  dismissedDate: YMD.optional(),
  notes: z.string().optional(),
  links: z.array(SUBTASK_LINK).optional(),
});

export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
};

export const WRITE_IDEMPOTENT: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
};

export const WRITE_CREATE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
};

export const DESTRUCTIVE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
};

export function jsonText(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text" as const, text: `Error: ${message}` }],
  };
}

/**
 * Registers a tool whose handler returns JSON-serializable data, catching
 * errors into MCP `isError` responses.
 */
export function registerJsonTool<T extends z.ZodRawShape>(
  server: McpServer,
  name: string,
  config: {
    description: string;
    inputSchema: z.ZodObject<T>;
    annotations?: ToolAnnotations;
  },
  handler: (args: z.infer<z.ZodObject<T>>) => Promise<unknown>,
) {
  server.registerTool(
    name,
    {
      description: config.description,
      inputSchema: config.inputSchema,
      annotations: config.annotations,
    },
    async (args) => {
      try {
        const result = await handler(args as z.infer<z.ZodObject<T>>);
        return jsonText(result);
      } catch (err) {
        return errorResult(err);
      }
    },
  );
}

/** Strips `undefined` keys so Convex validators never see unwanted undefineds. */
export function compact<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}
