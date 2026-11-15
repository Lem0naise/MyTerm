# AGENTS.md

Guidance for AI agents (and humans) working on this repository. Verify with
`tsc`, `lint`, `test` and `build`, and follow the conventions below.

## 1. What this is

A single-page study companion (**MyTerm**) built with **React 19 + Vite +
TypeScript**, backed by **Convex** (serverless DB + functions) and
**Convex Auth** (password). Features:

- **Tasks** — tasks, projects with sub-tasks/progress, modules, due dates,
  My Day, snooze, bulk triage and drag reordering.
- **Timetable** — import university iCal feeds, per-day occurrence tracking,
  and catch-up tasks for missed lectures.
- **Focus** — Pomodoro timer + stopwatch, per-day goal, session history, and
  range-scoped statistics, with persisted/restored state and cross-tab
  synchronisation.

Hosted as static content on **GitHub Pages** at `todo.indigo.spot` (`CNAME`).
Guest mode stores tasks and focus sessions in `localStorage` with no auth; guest
data can be imported into an account after signing in.

## 2. Commands

```bash
npm run dev:all      # convex dev + vite (preferred during development)
npm run dev          # vite only (frontend)
npm run dev:backend  # convex dev only
npm run build        # tsc -b && vite build  → dist/
npm run lint         # eslint .
npm test             # vitest run (pure logic + theme-token guard)
npm run preview      # preview the production build
```

- Verification gate: `npx tsc -b`, `npx tsc -p convex/tsconfig.json --noEmit`,
  `npm run lint`, `npm test`, `npm run build`. The root `tsc -b` only covers
  `src/`; the Convex project has its own tsconfig.
- Lint is expected to be **clean** (only harmless generated-file warnings).
- Tests live in `tests/` and cover pure logic only (date helpers, task
  selectors/grouping, focus stats, guest store, backend catch-up helpers,
  theme tokens). There are no browser/E2E tests.

### Backend deployment (critical)

Convex function signatures/argument validators are compiled into the running
deployment. If you change `convex/` and only run the frontend, the client can
send args the server rejects (or call functions that do not exist yet). After
any `convex/` edit, push the functions:

```bash
npx convex dev --once   # one-shot push, then exits
# or keep `npm run dev:all` running so edits hot-push
```

The dev deployment is configured in `.env.local` (git-ignored via `*.local`):

```
CONVEX_DEPLOYMENT=dev:...
VITE_CONVEX_URL=https://<deployment>.convex.cloud
VITE_CONVEX_SITE_URL=https://<deployment>.convex.site
```

Never commit secrets. CI (`.github/workflows/deploy.yml`) runs tests, builds with
`VITE_CONVEX_URL` from a GitHub secret and deploys `dist/` to Pages.

## 3. Repository map

```
convex/                       Backend (deployed separately)
  schema.ts                   Data model — READ THIS FIRST
  todos.ts                    Task CRUD, complete, reorder, sub-tasks, focus, bulk
  lib/dates.ts                Timezone-independent calendar-date helpers
  lib/catchup.ts              Pure missed-lecture window/title helpers
  lib/cleanup.ts              Shared event/todo unlink + cascade helpers
  lib/ics.ts                  Pure ICS identity/pairing + schedule validation
  lib/patterns.ts             Module regex safety (length + ReDoS shapes)
  timetable.ts                Events, feeds, cascading deletes
  occurrences.ts              Occurrence state machine + catch-up tasks
  icsImport.ts                "use node" action: fetch + parse iCal (timezone-aware)
  icsImportInternal.ts        Upsert parsed events by (feed, UID)
  modules.ts / moduleMatcher.ts  Modules + title→module pattern matching
  ignored.ts                  Titles to hide and never generate tasks for
  pomo.ts                     Focus session CRUD + guest import
  users.ts                    `viewer` query (includes user id)
  auth.ts / auth.config.ts / http.ts  Convex Auth (Password provider)
  _generated/                 Codegen — never edit by hand

src/
  main.tsx / App.tsx          Entry, providers, hash tab routing, global tick
  data/                       The only task/session/timetable read-write path
    useTodos.ts               Unified guest/Convex task actions
    guestStore.ts             Persistent observable store + useSyncExternalStore
    guestTodos.ts             Guest task store + pure patch reducer
    guestPomo.ts              Guest session store
    usePomoSessions.ts        Session data + per-task spent aggregation
    useTimetableEvents.ts     Cached timetable query for one date
    useEventActions.ts        Shared lecture status/task actions + event flags
    useModules.ts, useGuestImport.ts, useDailyGoal.ts
    preferencesStore.ts / lib/preferences.ts  Device prefs
    toast.tsx / toastContext.tsx
  components/
    ui/                       Buttons, Modal, fields, chrome, Feedback, confirm
    tasks/TaskModals.tsx      One host for the editor + focus sheet
    home/                     CombinedView, SchedulePanel, TasksPanel, PanelCard
    todos/                    TodosView (toolbar/stores), TaskGroups, BulkActionBar,
                              TodoModal, TaskFocusModal, TodoItem, CompletedSection
    schedule/                 TodayView, DayColumn, WeekNav, EventCard
    pomo/                     PomoView, PomoTimer, timerState/Leader, sessionSave,
                              SplashScreen, FloatingPomo, MyDayPanel, CyclePalette,
                              TaskChip
    settings/                 Timetable/Modules/Focus/Data sections + guest import
    Auth.tsx, Nav.tsx, SettingsView.tsx, AccountPanel.tsx, Brand.tsx,
    ErrorBoundary.tsx, GlobalHotkeys.tsx, icons.tsx
  hooks/                      useGuestMode, useLocalCache, useGroupCollapse, useHashTab,
                              useTodayLocal, useTopmostDialog
  lib/                        types.ts, tasks.ts, pomo.ts, cycle.ts, preferences.ts,
                              timetableStatus.ts, moduleColors.ts, date.ts,
                              duration.ts, brand.ts, linkify.tsx, cx.ts
  index.css                   Tailwind v4 theme tokens
tests/                        Vitest suites
```

## 4. Data model (`convex/schema.ts`)

All tables are scoped by `userId`.

- `timetableEvents` — `startTime`/`endTime` are wall-clock `"HH:MM"` strings;
  `dayOfWeek` 0=Sun..6=Sat; recurring uses `recurrenceStart`/`recurrenceEnd`,
  one-off uses `specificDate`; dates are `"YYYY-MM-DD"` strings. `by_feed_uid`
  supports idempotent iCal re-imports.
- `occurrences` — per-day state: `pending` (unresolved), `todo` (catch-up task
  exists), `done`, `skipped` (explicitly not catching up; never auto-created).
- `todos` — `category` is `lecture_catchup` | `project` | `other` (undefined ⇒
  `other`); `sourceOccurrenceId` marks an auto-generated catch-up; `focusDate`
  + `focusOrder` drive My Day; `snoozedUntil` hides from urgency.
- `pomoSessions` — `date`, `time`, `minutes`, `topic`, optional task link.
- `icalFeeds`, `modules`, `ignoredEventTitles` — supporting tables.

## 5. Conventions

### Styling
- **Tailwind CSS v4**, configured in-code via `@theme` in `src/index.css`.
  Custom tokens: `cream`, `rose`, `lavender`, `mint`.
- **Gotcha:** a class naming a token that does not exist is silently dropped by
  Tailwind and renders unstyled. `tests/theme-tokens.test.ts` guards this; add a
  token to `src/index.css` rather than guessing.
- Prefer the shared UI kit (`components/ui`) over ad-hoc buttons/modals/fields,
  and the shared icons in `components/icons.tsx`.
- Design language is soft/warm (cream backgrounds, rounded-xl/2xl, `font-hand`
  Caveat headings, `font-pomo` DynaPuff). Match surrounding markup.

### Branding
- The app is called **MyTerm**. Use `APP_NAME` from `src/lib/brand.ts` rather
  than hard-coding the name in components.
- Reusable brand pieces live in `src/components/Brand.tsx`: `BrandMark`,
  `BrandWordmark` and `BrandLockup`.
- `public/favicon.svg` is the matching standalone mark; keep it in sync with
  `BrandMark` if the mark changes.
- Do not add a tagline or slogan. Copy should stay functional.
- **Legacy storage prefix:** localStorage keys still use `unitrack:*`
  (`unitrack:guest:todos`, `unitrack:pomo:timer`, `unitrack:filter`, etc.).
  Keep the prefix unless you implement a migration. `unitrack:prefs` is the
  unified device-preference store; it mirrors the legacy pomo settings keys.

### TypeScript
- `strict`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`.
  Use `import type { ... }` for type-only imports.
- Avoid `any` (lint error via `typescript-eslint`). Prefer precise types or
  `unknown` with narrowing.
- Client domain types live in `src/lib/types.ts`; ids are plain strings outside
  the data layer (cast to Convex Ids only when calling mutations).

### React
- Function components + hooks only. `react-hooks` recommended rules are on.
  Fast-refresh requires component-only files; keep contexts/hooks in separate
  `.ts` files (see `toastContext.ts`, `confirmContext.ts`,
  `taskModalsContext.ts`).
- Convex client hooks belong in `src/data/`; views should not branch on guest vs
  auth for data or mutations.

### Comments
Comments are used sparingly, only to explain non-obvious *why* (e.g. timezone
anchors, cross-tab sync). Do not add narration-only comments.

## 6. Cross-cutting concerns (read before touching)

### Dates & timezones — `src/lib/date.ts`, `convex/lib/dates.ts`
- Data uses local calendar dates (`YYYY-MM-DD`). **Never** derive "today" with
  `new Date().toISOString().split("T")[0]`. Use `getTodayLocal()`,
  `formatLocalYmd()`, `addDaysLocal()`, `startOfWeekLocal()`.
- Convex calendar maths must use `convex/lib/dates.ts` (UTC-based pure calendar
  arithmetic), not server-local Date formatting.
- When parsing a date string to a `Date` for weekday/month maths, anchor at
  noon: `new Date(dateStr + "T12:00:00")`.
- **ICS import (`convex/icsImport.ts`)** is timezone-aware: honours `Z`/`TZID`
  and converts instants into the importing user's browser IANA timezone (passed
  as the `timezone` arg from Settings). Floating/date-only values stay literal.
  If parsing changes, update the `importIcsUrl` validator **and** push.

### Todo ↔ lecture consistency
- A catch-up task's `sourceOccurrenceId` links it to an occurrence. Server
  mutations keep both sides in sync: `occurrences.setStatus` completes/reopens
  the task; `todos.remove`/`unlinkTodo` mark the lecture `skipped` so the
  auto-processor does not recreate it.
- Deleting a timetable event/feed or re-importing a feed **preserves task
  content** and only unlinks it (`convex/lib/cleanup.ts`). ICS re-import is an
  upsert by `(icalFeedId, icalUid)` so event ids and occurrence history survive.
  UIDs are disambiguated per file and existing rows are **consumed** while
  pairing (`convex/lib/ics.ts`), because a feed may repeat a UID (recurrence
  overrides). Schedule edits are reconciled: a moved one-off event's occurrence
  row moves with it.
- `timetable.create` requires `recurrenceStart` for recurring events and
  `specificDate` for one-offs; the timetable and catch-up logic must agree on
  which schedules exist, otherwise tasks are generated for invisible events.
- The catch-up processor (`occurrences.processMissedEvents`) is idempotent,
  handles recurring and one-off past events, and respects the device preference
  `autoCatchup` / `catchupLookbackDays` (App triggers it once per user per day).
- `timetable.getForDate` returns a `linkedTodo` with the fields the editor needs.
  Keep it aligned with `LinkedTodo` in `src/lib/types.ts`.

### Data layer & guest mode
- `useGuestMode` provides `GuestContext` (`isGuest`).
- All task/session/timetable reads and writes go through `src/data/` hooks.
  Guest actions use the shared persistent stores (cross-tab via `storage`
  events); authenticated actions use Convex. Never duplicate that branching in
  views.
- `useLocalCache(key, liveData)` shows cached Convex data while offline.
- Guest data import (`useGuestImport`) is one-time per account, sent in chunks
  and **idempotent on the server** (`todos.importMany` dedupes by
  title+createdAt, `pomo.importMany` by session content), and keeps the local
  copy. Sessions keep their task link via the guest→account id map.
- Device preferences (`src/data/preferencesStore.ts`) drive focus lengths,
  splash sound, catch-up settings and **per-date focus goals**; they sync across
  tabs. Goals live in `preferences.dailyGoals` keyed by local YMD, default to 0,
  are set from the Focus page and are device-local (not cloud-synced).

### Focus (Pomodoro) cross-tab model
- `timerState.ts` holds the single in-memory `PomoTimer` instance and persists
  it to `localStorage["unitrack:pomo:timer"]`. Persist happens **only on
  explicit transitions** (start, pause/resume, skip, break, phase edits,
  splash). Do **not** re-add a per-tick `persist()`.
- `timerLeader.ts` uses the **Web Locks API** for single-writer election: one
  tab owns `"unitrack:pomo-owner"` and is the only tab that auto-completes
  phases and saves sessions.
- `App.tsx` subscribes to `storage` events via `subscribeToTimerChanges()` and
  owns the global tick. Views must not add their own timer intervals.
- Session saving goes through `usePomoSessions().addSession` (which also toasts)
  and `components/pomo/sessionSave.ts`.
- Focus → Start a focus cycle uses a tap-to-build palette (`CyclePalette`) with
  today's My Day tasks plus Break/Long break buttons. Tapping a task fills the
  last blank work block or appends one; repetitive taps append repeated blocks.
  The pure builder lives in `src/lib/cycle.ts`. Dragging onto a block remains an
  optional way to replace that block's task.
- The Focus Summary is range-scoped (`today`, `7d`, `30d`, `6m`, `all`). Its
  stats/daily rows live in `src/lib/pomo.ts` (`getSessionsInRange`,
  `getRangeStats`, `getDailyTotals`); the chart scale is the best day **inside
  the selected range**, never all-time. `useTodayLocal()` keeps day/range state
  correct across midnight.

## 7. Verification checklist

Before declaring a task done:

1. `npx tsc -b` — frontend types.
2. `npx tsc -p convex/tsconfig.json --noEmit` — backend types.
3. `npm run lint` — no errors.
4. `npm test` — all Vitest suites pass.
5. `npm run build` — succeeds (tabs are lazy-loaded).
6. If `convex/` changed: `npx convex dev --once` to push the backend.
7. Reason through guest vs authenticated and single- vs multi-tab for focus
   changes, and lecture/task deletion paths.

## 8. Git workflow

- Only create commits when explicitly asked. Never commit secrets (`.env.local`).
- `convex/_generated/` is regenerated by the Convex CLI — do not edit by hand.
- Keep diffs focused; follow the existing component/styling patterns rather than
  introducing new libraries.
