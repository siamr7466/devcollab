# DevCollab upgrade checklist

Work in order. Check each box only after its check passes. See `PRODUCTION_PLAN.md` for details.

## Phase 0: Safety net
- [x] Turn on strict TypeScript and limit it to `src/`
- [x] Add `@types/react` and `@types/react-dom`
- [x] Fix strict type errors (0 left)
- [x] Add ESLint with React and TypeScript rules (0 errors; 2 React compiler rules kept as warnings until Phase 2/3)
- [x] Add Vitest test setup (6 tests for notification rules pass)
- [ ] Add Playwright end-to-end setup
- [ ] List the key user flows to test

## Phase 1: Secure the backend
- [ ] Rotate Supabase anon key and Cloudinary preset (needs you)
- [ ] Remove hard-coded keys from code and `.env.example` (after rotation)
- [ ] Replace unsigned uploads with a signed upload function (needs you)
- [ ] Remove or lock the upload route in `server.ts`
- [ ] Move SQL into `supabase/migrations/` in order
- [ ] Fix database rules (messages, updates, members, profiles, projects)
- [ ] Add rate limits for search and posting
- [ ] Set OAuth redirect allow-list and leaked-password protection (needs you)

## Phase 2: Fix the broken flows
- [x] Exclude own help requests from notifications; unread count matches list
- [ ] Notification click opens the right chat, not always World Chat
- [x] Replaced fake "General" tab with real project invites (Accept / Decline) in the notification panel
- [x] Removed the dead settings button in the notification panel
- [ ] Split `Chat.tsx` into smaller components (this also clears the `react-hooks/immutability` and `set-state-in-effect` warnings)
- [x] Chat empty state, send error toast (retry = message is put back in the input)
- [x] Stop the microphone stream on stop and unmount; block double start
- [x] Block duplicate and self invites
- [x] Project invites need accept: pending status, accept/decline, cancel invite, remove member
- [x] Members can leave a project (Projects card and workspace sidebar)
- [x] Project read rule: owner + accepted members only; members table and project chat scoped too (migration 20261229000002)
- [x] Projects page shows only my projects and joined projects
- [x] Pending invitees can read the project in their invite; votes work on other people's messages (migration 20261229000003)
- [x] Pending invitations show in a right-side Invitations section on the Projects page (title, description, inviter, Accept / Decline). Invited projects do not show as project cards until accepted
- [x] Invite field accepts a username with or without a leading @
- [x] Removed the Pending Invites card from the Projects dashboard. Pending invites now show only inside the project workspace sidebar, under Team Members (owner only), with Cancel invite
- [x] When a user accepts an invite, they post "👋 Joined the project" in the project chat, and other members get a popup notification
- [x] Run migration 20261229000004 (adds project_members to Realtime) for live invitation and team list updates
- [x] Declined invite notifies the project owner: popup + item in the notification panel (verified: migration 20261229000005 applied; toast and panel item seen live)
- [ ] Add the project owner as a member on create (not done yet; invite self is blocked instead)
- [x] Save member role on blur, not on each keystroke
- [x] Allow voice-only project updates (Post button stays enabled while recording)
- [x] Replace `alert()` and `confirm()` with toasts and inline delete confirm
- [x] Search: escape query, fix ID format, remove fake "412 Points", show all matches (up to 20)
- [ ] Profile: avatar upload, bio, username edit

## UI restyle (black + blue, rounded cards, left rail)
- [x] Theme tokens: dark blue-black background, blue accent (#3b82f6), soft light fallback
- [x] Left icon rail on desktop (logo, round tab pills, avatar, theme, logout)
- [x] Top bar with section title, search pill, round notification and theme buttons, avatar
- [x] Chat: rounded panel, header card, rounded bubbles, pill input bar with round icon buttons
- [x] Projects: rounded cards, pill search, pill action buttons
- [x] Profile, Search, ProjectWorkspace: same card style
- [x] Mobile bottom tab bar (icons + labels, blue active pill), brand top bar, fixed chat window size on mobile
- [x] Mobile chat overflow, mobile workspace narrow column, mobile Create button wrap, light-mode disabled button contrast, chat empty state

## Phase 3: Structure and quality
- [ ] Move Supabase calls into `src/services/`
- [ ] Typed database schema; remove `any`
- [ ] Shared UI: Button, Modal, Toast, EmptyState, Spinner, ErrorBanner
- [ ] ErrorBoundary around the app and per screen
- [ ] Caching and loading/error hook (React Query or small custom hook)
- [ ] Code splitting for Chat, Profile, Search
- [ ] Use one animation library (`motion/react`)

## Phase 4: Tests and CI
- [ ] Vitest unit tests for services and helpers
- [ ] Playwright end-to-end tests for main flows
- [ ] GitHub Actions: typecheck, lint, unit tests, build on every push
- [ ] Branch protection on `main`

## Phase 5: Operations and trust
- [ ] Error reporting and basic usage analytics
- [ ] Health check and uptime monitoring
- [ ] README: setup, env vars, migrations, tests
- [ ] Accessibility pass
- [ ] Load test and indexes

## Phase 6: Database reset before publish
- [ ] Back up current data
- [ ] Write one clean `reset.sql` matching the migrations
- [ ] Clear test data and test `auth.users`
- [ ] Clear old test media in Cloudinary
- [ ] Fresh-account check with one, then two accounts
- [ ] Remove loose `supabase_*.sql` files from the repo root
