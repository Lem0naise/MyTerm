import { useState } from "react";
import { useToast } from "../../data/toastContext";
import { useGuest } from "../../hooks/useGuestMode";
import { APP_NAME, MCP_SERVER_URL } from "../../lib/brand";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";

const CAPABILITIES: { area: string; summary: string }[] = [
  {
    area: "Daily briefing",
    summary:
      "Full day overview combining lectures, My Day, overdue/due tasks, active projects and focus streak.",
  },
  {
    area: "Timetable & catch-ups",
    summary:
      "View daily or multi-day schedules, add/delete events, mark attendance, create/unlink catch-ups, sync iCal feeds and manage ignored titles.",
  },
  {
    area: "Tasks & projects",
    summary:
      "Search, create, update, complete, snooze, bulk-triage, manage sub-tasks, set progress/estimates and organize My Day.",
  },
  {
    area: "Modules",
    summary:
      "Create/edit modules, manage title-matching patterns and auto-assign events and tasks.",
  },
  {
    area: "Focus & stats",
    summary:
      "Log/list/delete Pomodoro sessions, view range-scoped analytics, streaks, topic shares and per-task time spent.",
  },
];

const RESOURCES_AND_PROMPTS: { label: string; items: string }[] = [
  {
    label: "Resources",
    items:
      "myterm://profile, myterm://modules, myterm://tasks/active, myterm://feeds",
  },
  {
    label: "Prompts",
    items: "plan_my_day, weekly_study_review, triage_missed_lectures",
  },
];

export function McpSettings() {
  const { isGuest } = useGuest();
  const { push } = useToast();
  const [copied, setCopied] = useState<"url" | "cli" | "json" | null>(null);

  const cliSnippet = `claude mcp add --transport http myterm ${MCP_SERVER_URL}`;
  const jsonSnippet = JSON.stringify(
    { mcpServers: { myterm: { url: MCP_SERVER_URL } } },
    null,
    2,
  );

  const copyText = async (text: string, kind: "url" | "cli" | "json") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      push("Copied to clipboard");
      setTimeout(() => setCopied((cur) => (cur === kind ? null : cur)), 2000);
    } catch {
      push("Could not copy automatically — please copy manually", "error");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Remote MCP server</SectionTitle>
        <p className="text-xs leading-relaxed text-stone-400">
          Connect AI assistants (Claude, Cursor, Poke, Codex, Antigravity, etc.)
          directly to your {APP_NAME} account over Streamable HTTP with OAuth 2.1.
        </p>

        {isGuest && (
          <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
            Guest data stays in this browser only. Sign in or create a{" "}
            {APP_NAME} account under the Account tab to use MCP.
          </p>
        )}

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <code className="flex-1 overflow-x-auto rounded-xl border border-cream-200 bg-cream-50 px-3 py-2 text-xs text-stone-700">
            {MCP_SERVER_URL}
          </code>
          <Button
            variant="primary"
            onClick={() => void copyText(MCP_SERVER_URL, "url")}
          >
            {copied === "url" ? "Copied" : "Copy URL"}
          </Button>
        </div>
      </Card>

      <Card>
        <SectionTitle>How to connect</SectionTitle>
        <ol className="space-y-1.5 text-xs leading-relaxed text-stone-500 list-decimal list-inside">
          <li>
            Add the URL above as a <strong>Remote / Streamable HTTP</strong> MCP
            server in your client.
          </li>
          <li>
            When prompted by OAuth in your browser, sign in with your{" "}
            {APP_NAME} email and password.
          </li>
          <li>
            Ask your assistant for today&apos;s briefing, upcoming lectures,
            tasks, or focus stats.
          </li>
        </ol>

        <div className="mt-4 space-y-3">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Claude Code / CLI
              </span>
              <button
                type="button"
                onClick={() => void copyText(cliSnippet, "cli")}
                className="text-[11px] font-bold text-rose-500 hover:text-rose-600"
              >
                {copied === "cli" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-cream-200 bg-cream-50 p-2.5 text-[11px] text-stone-600">
              {cliSnippet}
            </pre>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                MCP JSON config
              </span>
              <button
                type="button"
                onClick={() => void copyText(jsonSnippet, "json")}
                className="text-[11px] font-bold text-rose-500 hover:text-rose-600"
              >
                {copied === "json" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-cream-200 bg-cream-50 p-2.5 text-[11px] text-stone-600">
              {jsonSnippet}
            </pre>
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle>What it can access</SectionTitle>
        <div className="space-y-2.5">
          {CAPABILITIES.map(({ area, summary }) => (
            <div key={area} className="text-xs">
              <span className="font-bold text-stone-700">{area}: </span>
              <span className="text-stone-400">{summary}</span>
            </div>
          ))}
        </div>

        <div className="mt-3 border-t border-cream-200 pt-3 space-y-1.5">
          {RESOURCES_AND_PROMPTS.map(({ label, items }) => (
            <div key={label} className="text-[11px]">
              <span className="font-bold text-stone-500">{label}: </span>
              <code className="text-stone-400">{items}</code>
            </div>
          ))}
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-stone-400">
          Note: The live Pomodoro countdown timer and daily focus goals are
          stored locally in your browser and are not exposed over MCP.
        </p>
      </Card>
    </div>
  );
}
