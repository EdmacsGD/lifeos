# LIFEOS architecture

This document explains how LIFEOS is put together and why each choice was made.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Next.js 16 (App Router, Cache Components) | Server-side auth gate, route handlers for the AI assistant, one deployable app |
| Language | TypeScript (strict) | Catches wrong column names and wrong props before they reach the browser |
| Styling | Tailwind CSS 4 + CSS variables | One token set drives light, dark and six accent colors |
| Database and auth | Supabase (Postgres 15+, Auth, Data API) | Row Level Security keeps every user's rows private without a custom API |
| Server state | TanStack Query | Caching, background refetch, optimistic updates with rollback |
| Client state | Zustand | Focus timer and UI state that must survive page changes |
| UI primitives | Radix UI, cmdk, sonner, motion | Accessible dialogs/menus, command palette, toasts, animations |
| Editor | Tiptap 3 | Rich-text notes with checklists, stored as sanitized HTML |
| AI | AI SDK 7 | One tool-calling loop that works with Anthropic, OpenAI, Google or any OpenAI-compatible API |

## Request flow

```
Browser ──► proxy.ts (refresh Supabase session cookie, redirect signed-out users)
        ──► (app)/layout.tsx (server: verify user, load settings, render shell)
        ──► module page (client: TanStack Query reads/writes Supabase directly)
                                   │
                                   └──► Postgres with RLS: (select auth.uid()) = user_id
AI chat ──► /api/assistant (server: same cookie session, tools run as the user, RLS applies)
```

The browser talks to Supabase directly. That is safe because every table has Row Level
Security, and every policy checks `(select auth.uid()) = user_id`. The publishable key in
the browser grants nothing on its own: without a signed-in user, the `anon` role has no
table privileges at all.

## Data model

Every user-owned table has `user_id uuid not null default auth.uid()` with
`on delete cascade` to `auth.users`, so deleting an account removes all of its data.

Child rows reference their parent with a composite key `(parent_id, user_id)`. Example:
`tasks (list_id, user_id) references task_lists (id, user_id)`. This makes it impossible,
at the database level, to attach your row to another user's list, even with a hand-made
API request. Policies stay simple and fast because they never need a subquery.

| Module | Tables |
| --- | --- |
| Settings | `user_settings` |
| Tasks | `task_lists`, `tasks` (subtasks via `parent_id`) |
| Calendar | `events` (simple recurrence: daily, weekdays, weekly, monthly, yearly) |
| Habits | `habits`, `habit_logs` (one row per habit per day, with a count) |
| Notes | `notes` (HTML from the editor plus a plain-text copy for search) |
| Study planner | `subjects`, `study_items` (homework, exams...), `study_sessions` |
| Focus timer | `focus_sessions` (client-generated ids make logging idempotent) |
| Expenses | `expense_categories` (with optional monthly budget), `transactions` |
| Goals | `goals`, `goal_milestones`, `goal_entries` (a trigger keeps `current_value` in sync) |
| AI assistant | `ai_conversations`, `ai_messages` |

Functions:

- `search_everything(q)`: one round trip searches nine entity types. `security invoker`,
  so RLS still applies.
- `ensure_user_setup()`: creates settings and default categories for accounts that existed
  before the migration ran.
- `delete_my_account()`: deletes the caller from `auth.users`; cascades remove everything.

## Front-end structure

```
src/
  app/                 routes (auth pages, (app) group, API routes)
  components/ui/       design-system primitives (button, dialog, sheet, select...)
  components/layout/   sidebar, mobile tab bar, top bar, command palette, quick add
  components/<module>/ module screens and dialogs
  lib/supabase/        browser, server and proxy clients
  lib/queries/         one file per module: query keys, fetchers, mutations
  lib/                 pure logic (dates, recurrence, streaks, money, task parser)
  stores/              focus timer and UI stores
```

Pure logic (recurrence expansion, streaks, quick-add parsing, calendar layout) lives in
`src/lib` without React imports, so it is covered by fast unit tests.

## Rendering model

Cache Components is on. Anything that reads cookies is inside `<Suspense>`, so the static
shell (skeleton) ships instantly and the signed-in part streams in. Module screens render
only in the browser (`use(browser())`), because they depend on the user's local time zone
and on data fetched by TanStack Query. This avoids hydration mismatches between server
time (UTC) and the user's clock.

Two details that matter with Partial Prefetching (`partialPrefetching: true`):

- `(app)/layout.tsx` calls `await io()` before it creates the Supabase server client. The
  client reads the clock (token expiry) as soon as it exists, and during a runtime prefetch
  `cookies()` resolves too, so without `io()` the prerender would hit `Date.now()`.
- `proxy.ts` skips prefetch requests (matcher `missing` on `next-router-prefetch`). If the
  proxy answered a segment prefetch with a redirect (for example `/login` to `/dashboard`
  right after signing in), the router would ask the target page for a segment it does not
  have and get a 404. Real navigations still pass through the proxy.

## Accessibility building blocks

- `Field` (in `components/ui/input.tsx`) links its label, hint and error to the control
  inside it through context, so every `Input`, `Textarea` and `Select` gets a real label and
  `aria-describedby` without wiring ids by hand.
- Clickable list rows never wrap other controls. The row's title is a real `<button>` whose
  `::after` covers the row (`stretchedButton` in `components/ui/row.ts`); the checkbox and
  the menu sit above it with `relative z-10`.

## Testing

| Level | What | Command |
| --- | --- | --- |
| Unit | Pure logic in `src/lib` (parser, recurrence incl. DST, streaks, money, layout) | `npm test` |
| Database | 36 pgTAP tests: RLS on every table, cross-user writes blocked, triggers, functions | `npm run test:db` (Supabase CLI) |
| Types and lint | `tsc --noEmit`, ESLint with the React Compiler rules | `npm run typecheck`, `npm run lint` |
