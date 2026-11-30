# MyHire – Job Application Tracker

**Next.js + Supabase** app to track applications, automate URL imports, and visualize pipeline performance.

## Features
- ✅ Supabase Auth (email/password + magic link)
- ✅ Protected routes with middleware (`/dashboard`, `/jobs`, `/settings`)
- ✅ Dashboard KPIs from `v_user_kpis`
- ✅ Pipeline charts (funnel, weekly applications, top platforms)
- ✅ My Jobs table with filtering/sorting (TanStack Table)
- ✅ Add job manually or import from URL
- ✅ Best-effort URL extraction (`@mozilla/readability` + JSDOM)
- ✅ Optional AI insights from OpenAI (if key provided)
- ✅ Read-only overdue reminders after 21 days; status changes are explicit
- ✅ File uploads (CV + Cover Letter) to Supabase Storage (`job-files` private bucket)
- ✅ Settings page for profile/defaults
- ✅ Tailwind UI + subtle Three.js + GSAP login animation with reduce-motion toggle

---

## 1) Create Supabase project (click-by-click)
1. Go to [supabase.com](https://supabase.com) and click **Start your project**.
2. Click **New project**.
3. Choose your organization.
4. Enter:
   - Project name: `myhire`
   - Database password: choose a strong one and save it safely
   - Region: closest to you
5. Click **Create new project** and wait until setup is complete.

## 2) Database setup
Your SQL schema/views are already prepared according to your note.
If needed, open **Supabase Dashboard → SQL Editor** and run your SQL script there.

Required database objects used by this app:
- `public.job_applications`
- `public.job_events`
- `public.job_imports`
- `public.v_job_applications_enriched`
- `public.v_user_kpis`
- `public.user_profiles` (for Settings)

## 3) Create Storage bucket (private)
1. In Supabase, click **Storage**.
2. Click **Create bucket**.
3. Bucket name: `job-files`
4. Turn **Public bucket** OFF (must be private).
5. Click **Create bucket**.

App file paths:
- CV: `{user_id}/cv/{job_application_id}/{filename}`
- Cover letter: `{user_id}/cover-letter/{job_application_id}/{filename}`

**Storage policy recommendations (Phase 1 hardening):**
- Keep `job-files` bucket private.
- Restrict object paths to `auth.uid()` prefixes (`{user_id}/...`).
- Enforce max file size of 5MB for CV/cover-letter uploads.
- Allow only approved MIME/extensions:
  - CV: PDF (`application/pdf`, `.pdf`)
  - Cover letter: PDF/DOC/DOCX/TXT

## 4) Environment Variables
Set these in `.env.local` for local development and in **Vercel → Project Settings → Environment Variables** for production.

```bash
# Browser + server Supabase config (safe to expose client-side)
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...

# Server-only OpenAI key (NEVER use NEXT_PUBLIC_ prefix)
OPENAI_API_KEY=...

# Server-side rate limiting for /api/import
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...

# Job Finder provider (server-side only)
RAPIDAPI_KEY=...
RAPIDAPI_HOST=jsearch.p.rapidapi.com
```

Where to find each value:
1. **Supabase** → Project Settings → API:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon public key
2. **OpenAI** → API Keys:
   - `OPENAI_API_KEY`
3. **Upstash Redis** → Database → REST API:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`

## 5) Install and run locally
```bash
npm install
npm run dev
```
Then open `http://localhost:3000`.

## 6) Verify auth and RLS
1. Open `/login`.
2. Sign in with email/password or request magic link.
3. After login, verify you can open `/dashboard`, `/jobs`, `/settings`.
4. Create a job and check it appears only for your account.
5. Confirm RLS policies are enforced with `user_id = auth.uid()`.

## 7) Deploy to Vercel (click-by-click)
1. Push this repo to GitHub.
2. Go to [vercel.com](https://vercel.com) and click **Add New → Project**.
3. Import your GitHub repository.
4. In **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `OPENAI_API_KEY` (server-side only)
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `SUPABASE_SERVICE_ROLE_KEY` (optional)
5. Click **Deploy**.
6. After deploy, open your Vercel URL and test login + jobs flow.

---

## How URL import works
`POST /api/import` with `{ url }`:
1. Inserts `job_imports` row with `status=processing`
2. Downloads the page HTML
3. Extracts readable text using Readability
4. Heuristically infers job title/company/location/salary/work mode/platform
5. Creates `job_applications` row
6. Optionally generates AI insights if `OPENAI_API_KEY` exists
7. Updates `job_imports` as `done` (or `failed` with friendly error)

> Some websites block automated scraping. If import fails, users can still add jobs manually.

## CV persistence and overdue reminders
CV profiles are stored in `public.user_cvs`; PDFs remain in the private `job-files` bucket.
All CV selectors load account data from `/api/cvs`. Summary and skills are entered by the user; uploading a PDF alone does not parse its contents.
Existing browser profiles can be recovered from **My Files → Import browser CV profiles** on the original browser. Confirm they belong to your account. Foreign-account file paths are excluded; local data is removed only after successful imports. Deleting a CV profile also deletes its saved searches, but retains files referenced by existing applications.

Applications older than 21 days are flagged for follow-up without changing their status. `rejected` must be selected explicitly. The legacy `/api/overdue` endpoint returns HTTP 410, and its old database RPC is disabled.

## Database update and regression checks
Apply `supabase/migrations/20261020133653_secure_cvs_and_job_search.sql` to an existing MyHire database before deploying this code. It secures views and RPC permissions, supports text-only CV profiles, and adds atomic default-CV selection and parent-ownership constraints. The cleanup of the previous search is intentionally **not** part of the migration.

Run `npm test`, `npm run typecheck`, and `npm run build`. `tests/database-regression.sql` exercises RLS, KPI values, CV defaults, search persistence and overdue behavior against the migrated database, with all fixtures rolled back. Provider API calls in automated tests are mocked; production OpenAI/JSearch credentials must be configured independently.

## MyHire v2 (Vue workspace at `/v2`)

The redesigned interface is a Vue 3 + Vite single-page app in `web/`, built into `public/v2` and served by the same Next.js deployment. All existing API routes are unchanged and still serve the classic UI.

- **Run locally:** `npm run dev` (Next on :3000) and `npm run dev:web` (Vite on :5173, proxies `/api` and `/auth` to Next). Open `http://localhost:5173/v2/`.
- **Build:** `npm run build` builds the Vue app first, then Next. `public/v2` is generated and git-ignored.
- **Checks:** `npm run typecheck:web`, `npx tsc --noEmit`, `npx vitest run`.
- **Auth:** the Vue app uses the same cookie session as Next (`@supabase/ssr`), so the middleware protects `/v2/*` and API routes see the same user.
- **Data:** reads go through Supabase under RLS; job mutations go through the existing `/api/*` routes; networking records (`net_*` tables) are written under owner-only RLS.

### Executive Networking

- Schema: `supabase/migrations/20261127190000_executive_networking.sql` (additive: new `net_*` tables only).
- Strategic Fit (`lib/networking/fit.ts`): six weighted criteria; unknown data is excluded rather than scored as zero, with a confidence level.
- Follow-up engine (`lib/networking/followups.ts`, `/api/networking/recalculate`): plans the next step per contact and never sends anything. Imported contacts below fit 70 wait in "To review" until you review them.
- AI routes: `/api/networking/ai/message` (three drafts, LinkedIn invitations ≤ 300 chars), `/api/networking/ai/meeting-prep`, `/api/ai/insights`. All are rate-limited and wrap user data as untrusted input.

## Tech stack
- Next.js App Router + TypeScript
- TailwindCSS
- Supabase (`@supabase/ssr`, `@supabase/supabase-js`)
- TanStack Table
- Recharts
- Three.js + GSAP
- OpenAI SDK (optional)

## Scripts
```bash
npm run dev
npm run build
npm run start
npm run lint
npm run typecheck
```

.
