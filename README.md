# LIFEOS

LIFEOS is a personal productivity system in one app: tasks, calendar, habits, notes, a
study planner, expenses, a focus timer, goals, search across everything, and an AI
assistant that can read and add to all of it. Each account's data lives in its own rows in
Postgres, protected by Row Level Security.

Setup takes about 15 minutes: see [docs/SETUP.md](docs/SETUP.md).

## Modules

| Module | What you can do |
| --- | --- |
| Dashboard | A clock-face dial of the current half day with your events, study sessions and focus time; today's tasks, habits, spending, deadlines, goals and recent notes |
| Tasks | Lists, subtasks, priorities, due dates and times, email reminders before a task or event (setup: docs/SETUP.md step 6b), Today / Upcoming / Inbox views, undo. Quick add understands `Essay friday !high #school` |
| Calendar | Month, week and day views, all-day events, repeating events (daily, weekdays, weekly, monthly, yearly), click a slot to add |
| Habits | Daily or chosen weekdays, counts per day (8 glasses), streaks, 26-week heatmap, past days fixable from the week grid |
| Notes | Rich text with headings, checklists and links, autosave, tags, pinning, full-text search, export as text or HTML |
| Study planner | Subjects, homework, exams and other deadlines, grades, a week plan of study sessions, time per subject |
| Expenses | Spending and income per month, categories with budgets, daily chart, CSV export, comma or dot decimals |
| Focus timer | Pomodoro cycles, configurable lengths, auto-start, sound and notifications, linked to a task or subject, streaks |
| Goals | Milestone goals or number goals (with a progress chart), deadlines, linked tasks and habits |
| Search | One search over all modules (`Ctrl K` anywhere), plus a full search page |
| AI assistant | Chat that lists, creates and updates your data through tools, keeps conversation history, has a daily limit |

Also: email and password accounts with confirmation and password reset, light and dark
themes with six accent colors, a mobile tab bar and bottom sheets on phones, keyboard
shortcuts, JSON export of everything, and account deletion.

## Stack

Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Supabase (Postgres, Auth, Data API),
TanStack Query, Zustand, Radix UI, Tiptap, AI SDK. Details and the reasons for each choice:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

```bash
npm install
cp .env.example .env.local      # then fill in your Supabase URL and publishable key
npm run dev                     # http://localhost:3000
```

The database schema is one file: `supabase/migrations/20261210141144_lifeos_schema.sql`.
Run it once in the Supabase SQL Editor before the first sign-up (step 2 of the setup guide).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint, including the React Compiler rules |
| `npm run test:db` | Database tests (pgTAP) through the Supabase CLI |

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl K` / `Cmd K` or `/` | Search and commands |
| `N` | New task |
| `G` | Dashboard |

## How it was tested

- 45 unit tests for the logic that is easy to get wrong: the quick-add parser, repeating
  events across daylight saving time, streaks, money parsing, calendar layout.
- 36 database tests: Row Level Security on every table, writes into another user's data
  blocked (also through foreign keys), triggers, search, quota and account deletion.
- A browser run through every module (28 steps: sign-up, every create, edit, undo and
  delete flow, theme, export, mobile navigation, sign-out, a second account that must see
  nothing of the first) against both the dev server and the production build.
- The assistant end to end with a stand-in model: streaming, a tool call that writes a task,
  saved history, the daily limit and input checks.

## Security notes

- Every table has Row Level Security with `(select auth.uid()) = user_id`; the `anon` role
  has no table access at all. Child rows use composite foreign keys, so a row cannot point
  at another user's list, goal or subject.
- AI keys stay on the server. The assistant runs its tools as the signed-in user (RLS
  applies), cannot delete anything, treats your data as data and never as instructions,
  and is limited per user per day (`AI_DAILY_LIMIT`).
- Only the publishable key is used in the browser. No service role key is needed anywhere.

## Known limits

- Changes made on another device show up when you return to the tab (refetch on focus),
  not instantly.
- Repeating events are edited and deleted as a whole series; single occurrences cannot be
  moved on their own.
- Tasks do not repeat. Use a habit for things you do on a schedule.
- No offline mode. The focus timer is the exception: finished sessions are queued and saved
  when the connection is back.
- The assistant needs an API key from an AI provider (Google offers a free tier).
