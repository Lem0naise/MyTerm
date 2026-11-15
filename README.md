# MyTerm

A study companion for tasks, timetable and focus sessions, built with React 19,
Vite, TypeScript, Convex and Convex Auth.

## Features

- **Tasks** — projects with steps, modules, due dates, My Day, snooze, bulk
  triage and drag reordering.
- **Timetable** — import or manually add weekly/timetable events, track each
  day's lectures, and turn missed lectures into catch-up tasks (or skip them).
- **Focus** — Pomodoro timer and stopwatch with a per-day goal, a one-tap
  cycle builder for My Day tasks/breaks, editable defaults, session history,
  and range-scoped statistics (today / 7 / 30 days / 6 months / all time)
  including best day, weekday, subject and streaks.
- **Anywhere** — guest mode works entirely in the browser; signing in syncs to
  the cloud and can import existing guest data.

Hosted as static content on GitHub Pages.

## Development

```bash
npm install
npm run dev:all      # convex dev + vite
npm test             # unit tests
npm run build        # typecheck + production build
npm run lint
```

After changing `convex/`, push the deployment with `npx convex dev --once` (or
keep `npm run dev:all` running).

See `AGENTS.md` for the architecture, conventions and verification checklist.
