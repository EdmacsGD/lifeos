# Setting up LIFEOS

You need a free Supabase account. To run the app on your own computer you also need
Node.js 20.9 or newer. To put it online (works from a Chromebook, no installs) you need a
GitHub account and a free Vercel account.

## 1. Create a Supabase project

1. Sign in at https://supabase.com and click **New project**.
2. Pick a name (for example `lifeos`), a strong database password and the region closest
   to you. Wait until the project is ready (about a minute).

## 2. Create the database

1. Open **SQL Editor** in the left menu and click **New query**.
2. Open `supabase/migrations/20261210141144_lifeos_schema.sql` from this project, copy the
   whole file, paste it into the editor and click **Run**. It should finish with
   "Success. No rows returned".
3. Check **Table Editor**: you should see `tasks`, `events`, `habits`, `notes` and the
   other tables, each marked as protected by RLS.

Run the file once. It creates tables, security policies, triggers and functions. A second
run stops with an "already exists" error before it changes anything.

## 3. Configure sign-in

Open **Authentication** in the left menu.

1. **URL Configuration**
   - **Site URL**: `http://localhost:3000` while you test on your computer. Change it to your
     real address (for example `https://lifeos-yourname.vercel.app`) once the app is online.
   - **Redirect URLs**: add `http://localhost:3000/**` and, later, your online address with
     `/**` at the end. Confirmation and password-reset links only work for addresses on
     this list.
2. **Email confirmation**. New accounts must confirm their email by default. Supabase's
   built-in email sender is meant for testing: it sends very few emails per hour and only
   to addresses that belong to your Supabase organization (your own email works). If
   friends will sign up too, pick one:
   - Turn off **Confirm email** (Authentication > Sign In / Providers > Email). Accounts work
     right away, but nobody checks that the email address is real.
   - Or connect your own email sender under **Authentication > Emails > SMTP Settings**
     (Resend, Brevo and similar services have free plans).

LIFEOS uses the default email templates, so you do not need to edit any.

## 4. Copy the API keys

Open **Project Settings > API Keys** (or the **Connect** button at the top).

- **Project URL**: looks like `https://abcdefgh.supabase.co`.
- **Publishable key**: starts with `sb_publishable_`. If your project has none yet, click
  **Create new API keys**. Older projects can use the legacy `anon` key instead.

Never put the secret key (`sb_secret_...`) or the `service_role` key into LIFEOS. It does
not need them.

## 5a. Run it on your computer (Windows, macOS or Linux)

1. Install Node.js LTS from https://nodejs.org.
2. Open a terminal in the project folder (in VS Code: **Terminal > New Terminal**) and run:

   ```bash
   npm install
   ```

3. Copy `.env.example` to a new file named `.env.local` and fill in:

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

4. Start the app:

   ```bash
   npm run dev
   ```

5. Open http://localhost:3000 and create an account.

## 5b. Put it online with Vercel (no installs, works on a Chromebook)

1. Create a new **private** repository on GitHub and upload the project files. Leave out
   `node_modules`, `.next` and `.env.local` (`.gitignore` already does this when you use git).
2. Sign in at https://vercel.com with GitHub, click **Add New > Project** and import the
   repository. Vercel detects Next.js by itself.
3. Before clicking **Deploy**, open **Environment Variables** and add
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. Deploy. When it is done, copy the address (for example `https://lifeos-yourname.vercel.app`).
5. Back in Supabase (step 3), set **Site URL** to that address and add `https://lifeos-yourname.vercel.app/**`
   to **Redirect URLs**. Without this, confirmation emails send people to localhost.

Changing an environment variable later needs a new deployment: **Deployments > ... > Redeploy**.

## 6. Turn on the AI assistant (optional)

The rest of the app works without it. The assistant needs one AI provider. Add the
variables to `.env.local` (local) or to Vercel's Environment Variables (online), then
restart or redeploy.

| Provider | Variables | Notes |
| --- | --- | --- |
| Google Gemini | `GOOGLE_GENERATIVE_AI_API_KEY`, `AI_MODEL` | Has a free tier. Create a key at https://aistudio.google.com. Use a model from https://ai.google.dev/gemini-api/docs/models, for example `gemini-3.1-flash-lite` |
| Anthropic | `ANTHROPIC_API_KEY` | Paid. Default model `claude-haiku-5-5`; set `AI_MODEL` to change it |
| OpenAI | `OPENAI_API_KEY`, `AI_MODEL` | Paid |
| OpenAI-compatible | `AI_BASE_URL`, `AI_MODEL`, optional `AI_API_KEY` | Groq, OpenRouter, a local Ollama and others |

Limits you can set:

- `AI_DAILY_LIMIT` (default 50): assistant requests per user per day.
- `AI_ALLOWED_EMAILS`: comma-separated list of emails that may use the assistant. Useful
  when friends have accounts but only you should spend your API quota.

The model must support tool calling, or it will answer without touching your data.

## 7. Optional: Supabase CLI and database tests

The database tests in `supabase/tests/database` check Row Level Security on every table.
They need the Supabase CLI and Docker Desktop:

```bash
npx supabase init          # once; keeps the existing migrations folder
npx supabase start         # local Supabase in Docker, applies the migration
npm run test:db            # runs the pgTAP tests
```

To apply future migrations to your online project from the CLI instead of the SQL Editor:

```bash
npx supabase login
npx supabase link --project-ref <your project ref>
npx supabase db push
```

## Troubleshooting

| You see | Cause and fix |
| --- | --- |
| "Almost there: connect Supabase" on the start page | `.env.local` is missing or the variable names are wrong. Restart `npm run dev` after editing it |
| "The database is not set up yet" after signing in | The SQL from step 2 has not run on this project. Run it, then reload |
| No confirmation email arrives | See step 3: the built-in sender only mails your organization's addresses and only a few per hour |
| The email link opens localhost or says it expired | Fix **Site URL** and **Redirect URLs** (step 3). Each link works once |
| The assistant says it is not connected | No AI variables on the server, or the app was not restarted or redeployed after adding them |
| "You have used today's 50 assistant messages" | The daily limit was reached. It resets at midnight UTC, or raise `AI_DAILY_LIMIT` |
| Dates are off by a few hours | Set your time zone in **Settings > Region**. New accounts take it from the browser |

## Sources

- Supabase redirect URLs: https://supabase.com/docs/guides/auth/redirect-urls
- Supabase custom SMTP: https://supabase.com/docs/guides/auth/auth-smtp
- Supabase API keys: https://supabase.com/docs/guides/api/api-keys
- Gemini models and free tier: https://ai.google.dev/gemini-api/docs/models and https://ai.google.dev/gemini-api/docs/pricing
