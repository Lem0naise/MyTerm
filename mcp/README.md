# MyTerm Remote MCP Server

A stateless Cloudflare Workers remote [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for **MyTerm**, authenticated with OAuth 2.1 (`@cloudflare/workers-oauth-provider`) and backed by the existing Convex deployment.

## Capabilities (41 tools, 4 resources, 3 prompts)

- **Daily overview & account:** `get_profile`, `get_daily_briefing`
- **Timetable & occurrences:** `get_timetable_day`, `get_timetable_range`, `list_timetable_events`, `create_timetable_event`, `delete_timetable_event`, `set_lecture_status`, `create_catchup_task`, `unlink_catchup_task`, `process_missed_lectures`
- **iCal feeds & ignored titles:** `list_ical_feeds`, `import_ical_feed`, `delete_ical_feed`, `list_ignored_event_titles`, `manage_ignored_event_title`
- **Tasks, projects, sub-tasks, My Day & snooze:** `list_tasks`, `get_task`, `create_task`, `update_task`, `complete_task`, `delete_task`, `update_subtasks`, `set_task_progress`, `set_task_estimate`, `set_my_day`, `reorder_my_day`, `reorder_tasks`, `snooze_task`, `bulk_triage_tasks`
- **Modules:** `list_modules`, `create_module`, `update_module`, `delete_module`, `assign_module`
- **Focus / Pomodoro sessions & analytics:** `list_focus_sessions`, `log_focus_session`, `delete_focus_session`, `clear_all_focus_sessions`, `get_focus_stats`, `get_task_focus_summary`
- **Resources:** `myterm://profile`, `myterm://modules`, `myterm://tasks/active`, `myterm://feeds`
- **Prompts:** `plan_my_day`, `weekly_study_review`, `triage_missed_lectures`

> Note: The live browser Pomodoro countdown timer and device-local daily focus goals live in browser `localStorage` and are not yet server-backed.

## Setup & Deployment

### 1. Generate and set the Convex bridge secret

Generate a strong random secret (e.g. `openssl rand -hex 32`) and set it in **both** Convex and Cloudflare:

```bash
# In repository root (sets env var on your Convex deployment)
npx convex env set MCP_BRIDGE_SECRET "<your-secret>"

# For production Convex deployment
npx convex env set --prod MCP_BRIDGE_SECRET "<your-secret>"
```

### 2. Local development

Create `mcp/.dev.vars` (git-ignored):

```dotenv
PUBLIC_URL=http://localhost:8788
CONVEX_URL=https://<your-deployment>.convex.cloud
CONVEX_SITE_URL=https://<your-deployment>.convex.site
MCP_BRIDGE_SECRET=<your-secret>
```

Run the Worker locally:

```bash
cd mcp
npm install
npm run dev
```

Test with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector@latest
# Connect to http://localhost:8788/mcp
```

### 3. Deploy to Cloudflare Workers

```bash
cd mcp
npx wrangler kv namespace create OAUTH_KV
```

Update `mcp/wrangler.jsonc` with:
- The returned `OAUTH_KV` namespace `id`
- `PUBLIC_URL` (e.g. `https://myterm-mcp.<your-subdomain>.workers.dev` or `https://mcp.myterm.work`)
- `CONVEX_URL` and `CONVEX_SITE_URL`
- Optional `ALLOWED_HOSTNAMES` (comma-separated, required if serving on a custom domain)

Then set the Worker secret and deploy:

```bash
npx wrangler secret put MCP_BRIDGE_SECRET
npm run deploy
```

### 4. Connect from an MCP client

Point any Streamable HTTP MCP client at `<PUBLIC_URL>/mcp`. The client will automatically discover OAuth 2.1 metadata, open `/authorize` in your browser to sign in with your MyTerm email and password, and begin calling tools.
