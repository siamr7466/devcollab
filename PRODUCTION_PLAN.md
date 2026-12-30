# DevCollab: Production Upgrade Plan

This plan turns the current demo into a system that people can trust.
The code, the data, and the backend must all be checked.
Each phase ends with a test, so we know the phase is done.

## What is wrong today

### 1. Backend security (highest risk)
- The Supabase URL and anon key are hard-coded in `src/lib/supabase.ts`, and the Cloudinary cloud name and upload preset are hard-coded in `src/lib/cloudinary.ts`. They are also in `.env.example`. Any visitor can use them.
- Cloudinary uploads are unsigned. Anyone can upload any file of any size to the account.
- `server.ts` has an upload route with no login check and no file type check. It also listens on `0.0.0.0`.
- Database rules are weak. Messages can be inserted as any user, and any user can edit any message or vote. Updates have no DELETE rule. `project_members` has no UPDATE rule, so changing a role silently fails.
- Profiles have no INSERT rule in SQL, so new user creation depends on a trigger. If the trigger is missing, login creates no profile.
- `unique_id` is only 8 characters of the UUID and is easy to guess. The search box also says `DEV-XXXX`, but real IDs have no `DEV-` prefix.
- No rate limits on login, search, posting, or uploads.

### 2. Bugs that users will hit
- Notifications show the user's own help requests. The unread count excludes them, but the list does not.
- The notification "View Brief" button does nothing. The "General" tab is fake data. The settings gear button does nothing.
- Clicking a notification always opens World Chat, even when the message is in a project chat. Then it does not scroll to the message.
- Project chat has no empty state. It shows an empty area when there are no messages.
- Project updates only show to the owner or a member (`NULL` for a new project), so other users cannot see updates.
- Creating a project does not add the owner as a member. So the "Team Members" list is empty for the owner.
- Adding a member can add the same user twice. It does not check for duplicates or self.
- Updating a project member role sends a request on every keystroke. It also has no UPDATE rule in SQL.
- Search builds a raw filter string from user input, so commas or brackets break the query. A search for a full ID fails because `unique_id` stores only the first 8 characters (the box suggests `DEV-`).
- The hard-coded "412 Points" in search results is fake.
- Profile save has no bio, avatar, or username edit. The `bio` field exists but is never used.
- The Post Update button is disabled while recording voice, so a voice-only post can fail. In `ProjectWorkspace`, the voice `onstop` calls `uploadAndPost`, but the disabled state and UI do not match.
- Media recorder streams are never stopped, so the microphone stays on after recording.
- Recording can start twice on a double click. The audio recorder is not cleaned up on unmount.
- `Chat.tsx` is 1,286 lines with a component defined inside a render loop. This remounts bubbles on every render and loses focus and state.
- Some files use `framer-motion` and some use `motion/react`. Pick one.
- `alert()` and `confirm()` are used for all feedback. Use proper toast and modal components.
- TypeScript is not strict (`strict` is off), and `any` is used in many places.

### 3. Quality and operations gaps
- No error boundary. One render error blanks the whole app.
- No loading and error states for most requests. Errors only go to `console.error`.
- No tests: no unit tests, no component tests, no end-to-end tests.
- No CI (lint, typecheck, build, test on every push).
- No database migrations in one place. The SQL is spread over 9 loose files with no order.
- No realtime cleanup on some channels. Duplicate subscriptions are possible in React StrictMode.
- The build is one 662 kB chunk. No code splitting.
- No accessibility pass: buttons without labels, low contrast in dark mode, focus traps in modals.
- No analytics for errors in production.
- The `server.ts` upload path is dead code now that the client uploads directly, but it is still a risk.

## The plan

### Phase 0: Safety net (1 day)
Goal: see problems before we change code.
1. Add `npm run lint` as `tsc --noEmit` with `strict: true`. Fix errors step by step.
2. Add ESLint with the React and TypeScript rules.
3. Add a smoke test runner. Use Vitest for logic and Playwright for the main flows.
4. Write a short list of the key user flows to test: sign in, list projects, create project, open workspace, post update, chat, search profile, edit profile, sign out.
5. Do not break the app. Keep a working branch.

### Phase 1: Secure the backend (2 to 3 days)
Goal: no one can misuse the system, and data is safe.
1. Rotate the Supabase anon key and the Cloudinary cloud or preset. Remove all secrets from the repo and `.env.example`. Live values go only in Vercel environment settings.
2. Make `isSupabaseConfigured` fail loudly when env vars are missing. Remove the fallback keys from code.
3. Replace unsigned Cloudinary uploads with a small server endpoint (a Vercel serverless function) that:
   - checks the Supabase session token,
   - allows only images, audio, and documents under 10 MB,
   - signs the Cloudinary upload,
   - returns the secure URL.
   Delete the old `server.ts` upload route or lock it with the same checks.
4. Write one SQL migration file per change, in order, in `supabase/migrations/`. Combine the loose files into a clean baseline, then fix rules:
   - `messages`: insert only as yourself, update or delete only your own messages or your own vote entries.
   - `project_updates`: add DELETE for author and project owner, SELECT for project members only.
   - `project_members`: add UPDATE for the project owner, no duplicate rows, no self-invite.
   - `profiles`: INSERT only your own id; UPDATE only your own row.
   - `projects`: only owner updates or deletes.
5. Add rate limits for search and posting with a simple per-user limit. Add captcha if abuse appears.
6. Turn on Supabase "leaked password protection" and set a strict redirect allow-list. Confirm Google OAuth redirect URLs.
7. Check all tables have Row Level Security on, and test each rule with two test accounts.

### Phase 2: Fix the broken flows (2 to 3 days)
Goal: every button and screen works.
1. Notifications:
   - exclude own help requests from the list,
   - remove the fake General tab or build it for real,
   - make "View Brief" open the correct chat (world or project) and scroll to the message,
   - remove the dead settings button or make it work.
2. Chat:
   - split `Chat.tsx` into `MessageBubble`, `VoiceMessage`, `ChatInput`, `ChatSidebar`, and `HelpThread` components,
   - add an empty state,
   - add a message send error and retry,
   - stop the microphone stream in `onstop` and on unmount,
   - block double start,
   - fix the unread count with a ref, not a stale prop.
3. Projects and workspace:
   - add the project owner as a member on create (or treat the owner as a member in queries),
   - block duplicate and self invites,
   - save role on blur, not on each keystroke,
   - allow voice-only updates; fix the recording state,
   - show errors and success with toast messages.
4. Search:
   - escape the query before using it in a filter,
   - search both username and ID with the real format,
   - remove the fake points,
   - return a list of matches, not only the first one.
5. Profile:
   - allow avatar upload, bio, and username edit with a uniqueness check,
   - show real stats and real error states.
6. Replace all `alert()` and `confirm()` with UI components.

### Phase 3: Structure and code quality (1 to 2 days)
Goal: code is easy to change and test.
1. Move data access out of components. Put Supabase calls in `src/services/` (projects, messages, profiles, notifications).
2. Add a typed database schema file (generate types with the Supabase CLI) and remove most `any`.
3. Add a shared UI set: Button, Modal, Toast, EmptyState, Spinner, ErrorBanner.
4. Add an ErrorBoundary around the app and per screen.
5. Add React Query (or a small hook) for caching, loading, and error states. This also stops the duplicate fetches seen in the logs.
6. Code splitting with `React.lazy` for Chat, Profile, and Search. Target a first chunk under 300 kB.
7. Pick one animation library (`motion/react` or `framer-motion`).

### Phase 4: Tests and CI (2 days)
Goal: changes do not break the app.
1. Vitest unit tests for services and helpers (search escaping, date format, permission checks).
2. Playwright end-to-end tests for the main flows, run against a test Supabase project.
3. GitHub Actions: on every push, run typecheck, lint, unit tests, build. Run end-to-end tests on pull requests.
4. Add a `main` branch protection rule so nothing merges without a green check.

### Phase 5: Operations and trust (1 day)
Goal: we can see problems and handle growth.
1. Add error reporting (for example Sentry) and basic usage analytics.
2. Add a health check endpoint and uptime monitoring.
3. Write a short README: setup steps, env var names, how to run migrations, how to test.
4. Add accessibility checks: labels on icon buttons, focus ring, keyboard use, contrast in both themes.
5. Do a load test on the main API calls and add indexes if any query is slow.

### Phase 6: Database reset before publish (0.5 day)
Goal: start the live system with clean data and a known schema.
1. Keep a backup export of the current data first (Supabase Dashboard -> Database -> Backups, or `pg_dump`).
2. Do not run the reset on the live project until every phase above is done and checked.
3. Write one clean `reset.sql` that rebuilds all tables, indexes, triggers, and rules from zero. It must match the migrations from Phase 1.
4. Clear the test data: drop and recreate the tables, or truncate them in the right order (children first). Delete the test rows in `auth.users` so no old logins stay.
5. Clear the old test media in Cloudinary (the `devjournal` folder). Old URLs will stop working after this.
6. Re-run the setup check: sign in with a fresh Google account, confirm that a profile is created, and confirm that the first project, chat, and update work.
7. Test with two fresh accounts that the database rules still block other users.
8. The SQL scripts spread in the repo root (`schema.sql`, `supabase_*.sql`) get removed or moved into `supabase/migrations/` so no one runs them by mistake later.

## Order and checkpoints

Phase 0 -> Phase 1 -> Phase 2 -> Phase 3 -> Phase 4 -> Phase 5 -> Phase 6 (reset, then publish).

After each phase:
- typecheck and lint pass,
- build passes,
- the main user flows pass in the browser as the logged-in user,
- two test accounts confirm the database rules.

## What I need from you

Note: the database reset is approved and happens at the end (Phase 6).

1. Yes to rotate the Supabase anon key and the Cloudinary preset. After rotation, add the new values in Vercel and in a local `.env`, not in the repo.
2. Yes to add a Vercel serverless function for signed uploads (replaces direct uploads).
3. Access to a test Supabase project (or permission to create a second environment) so tests do not touch real users.
4. A decision on the fake General notifications tab: remove it, or build it for real.
5. A decision on keeping `server.ts`: remove it, or keep it for local dev only.

Start with Phase 0 and Phase 1. Those give the most trust for the least risk.
