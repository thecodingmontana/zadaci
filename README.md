# Zadaci

[![CI](https://github.com/thecodingmontana/zadaci/actions/workflows/ci.yml/badge.svg)](https://github.com/thecodingmontana/zadaci/actions/workflows/ci.yml)
[![Android](https://github.com/thecodingmontana/zadaci/actions/workflows/android.yml/badge.svg)](https://github.com/thecodingmontana/zadaci/actions/workflows/android.yml)
[![Latest APK](https://img.shields.io/github/v/release/thecodingmontana/zadaci?label=android)](https://github.com/thecodingmontana/zadaci/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Plan the work. Keep the chat with the task.**

A collaborative project and task manager for teams: plan tasks in the view that fits them, keep notes and chat next to them, and share safely, showing exactly what each person should see.

**[Website](https://zadaci.vercel.app)** · **[Android app](https://github.com/thecodingmontana/zadaci/releases/latest/download/zadaci.apk)** · **[Changelog](https://zadaci.vercel.app/changelog)** · **[Sponsor](https://github.com/sponsors/thecodingmontana)**

![Zadaci task board with Chat and Share controls](apps/web/public/landing/board-light.webp)

## Try Zadaci

- **Web (ready now):** Open [zadaci.vercel.app](https://zadaci.vercel.app) in your browser.
- **Android (ready now):** Download the [latest APK](https://github.com/thecodingmontana/zadaci/releases/latest/download/zadaci.apk) and install it.
- **iOS (not yet):** There is no iOS app yet, so use Zadaci on the web for now.

## Features

- **Workspaces:** roles (Owner, Admin, Member, Guest), invites, invite links, teams, and a page for each member and team.
- **Projects:** board, list, table, calendar, timeline, files and activity views; saved views, milestones, leads, private or workspace-wide sharing; your own project templates; workload by week (estimated hours per person against their capacity).
- **Tasks:** subtasks, assignees, priorities, labels, dates, estimates, dependencies, repeats, comments with @mentions and reactions, attachments, time tracking and bulk edits. Quick add fills the fields from what you type (dates, `#project`, `@person`, `!priority`).
- **Focus and stopwatch:** a floating widget on every page: Pomodoro sessions (25/5/15, adjustable) or a stopwatch on any of your tasks, logged as time on the task, with today's focus total; the app has the same as a Focus screen with a mini clock above the tabs, and counts it in the notification bar.
- **Across the workspace:** My Tasks, all tasks, calendar and timeline, overview, activity feed, Favorites, and an Archive to restore deleted work.
- **Notes:** Notion-style pages with a Tiptap editor, blocks, embeds, covers, comments and live task cards.
- **Chat:** channels, DMs, threads, project and task chats, pins, files, voice notes, live presence; a per-channel switch to be notified about every message.
- **Getting work in:** intake forms (a public link per project whose answers become tasks), email to task (a private address per person and project), and a private calendar feed (`.ics`) of your open tasks.
- **Motivation (switched on in workspace settings):** streaks with a weekly freeze, badges, XP and levels, coins for extra accent colours, team quests with a weekly goal, and a Monday recap.
- **Bookmarks:** links with previews, filed in shared or private collections.
- **Command menu** (`Ctrl/⌘ K`): every page and setting, quick create, Zad, and integrations.
- **Zad assistant:** acts with your permissions; free models or your own Claude, OpenAI, Gemini or OpenRouter key.
- **AI agents (MCP):** connect Claude, Claude Code, Cursor, Codex or VS Code at `https://zadaci.vercel.app/api/mcp`, and they can plan and track work in Zadaci with your permissions.
- **GitHub:** two-way task ↔ issue sync, comments, pull requests linked by task key, and a GitHub Projects board.
- **Live and offline:** changes appear for everyone without reloading (Supabase Realtime); offline edits wait and send when you're back.
- **Notifications:** inbox, due reminders, a morning email digest at your hour, and push on web and Android.
- **Sharing:** public read-only links for projects and notes.
- **Account security:** Google, email links and passkeys; optional two-step verification; CSRF-safe API.
- **Settings:** light and dark themes, accent colours, density, motion, language, date and time formats.
- **Your data:** import a workspace, export everything as JSON, or delete your account.
- **Installable:** the website installs as an app and tells you when a new version is out.

### Android app

A native app (Expo) with the website's look and features: home, My Tasks, projects, task pages, chat, notes, bookmarks, favorites, search, Focus, Zad and settings. Data is cached on the phone, so screens open at once and work offline. Notification actions let you reply, mark a task done or mark a notification read. It also has a home-screen widget with today's tasks and the running timer, takes links and text shared from other apps (a link becomes a bookmark, text a task), and its icon follows your accent colour.

<p>
  <img src="apps/web/public/app/home-light.webp" width="180" alt="Home" />
  <img src="apps/web/public/app/my-tasks-light.webp" width="180" alt="My Tasks" />
  <img src="apps/web/public/app/chat-light.webp" width="180" alt="Chat" />
  <img src="apps/web/public/app/task-light.webp" width="180" alt="A task" />
</p>

Every push to `main` that touches the app builds a signed APK and publishes it as a [GitHub release](https://github.com/thecodingmontana/zadaci/releases). The [latest APK link](https://github.com/thecodingmontana/zadaci/releases/latest/download/zadaci.apk) always points to the newest build.

## Tech stack

| Area | Tools |
|---|---|
| Monorepo | pnpm workspaces, Turborepo |
| Web | TanStack Start (React 19, TanStack Router), Vite, Tailwind CSS 4, Radix UI, Motion |
| Mobile | Expo SDK 58, expo-router, HeroUI Native, Uniwind, TanStack DB and Query (SQLite cache) |
| API | Hono on Node, GraphQL Yoga, MCP server |
| Data | PostgreSQL (Supabase), Drizzle ORM, Supabase Realtime |
| Auth | Better Auth (Google, email links, passkeys, TOTP) |
| Services | Cloudinary, Resend, Web Push, Firebase Cloud Messaging, Sentry, OpenRouter |
| Quality | TypeScript, oxlint, oxfmt, knip, Node test runner, lefthook, commitlint, evlog (structured logs) |

## Getting started

Requires Node 22+, pnpm 12 and a Postgres database.

```bash
pnpm install
cp .env.example .env.local   # fill it in; one file for every app
pnpm db:migrate
pnpm dev                     # API on :3001, website on :3000
```

The website forwards `/api/*` and `/.well-known/*` to the API, so the browser talks to one address.

Mobile app: `cd apps/mobile && pnpm start` (Expo), or `pnpm preview` for a web build used in screenshots.

### Environment variables

Every app validates its settings on start ([t3-env](https://env.t3.gg)); schemas are in `apps/api/src/env.ts`, `apps/web/src/env.ts` and `packages/db/src/env.ts`.

| Name | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection (Supabase pooler, port 6543) |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | yes | Public site address and session signing secret |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | yes | Google sign-in |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | yes | Uploads |
| `API_URL` | no | Where the website reaches the API (default `http://localhost:3001`) |
| `VITE_SITE_URL` | no | Canonical address (default `https://zadaci.vercel.app`) |
| `RESEND_API_KEY` | no | Email; without it, sign-in links print to the terminal |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | no | Live updates, chat and presence |
| `REALTIME_PRIVATE`, `SUPABASE_SECRET_KEY`, `AUTH_JWT_ISSUER` | no | Private Realtime channels |
| `OPENROUTER_API_KEY`, `AI_KEYS_SECRET` | no | The assistant, and encryption for people's own AI keys |
| `AI_MODEL`, `AI_MODEL_PREFERRED`, `AI_ROTATION_PROBE`, `AI_DAILY_LIMIT`, `APP_URL` | no | Assistant model choice and limits |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_APP_SLUG`, `GITHUB_APP_WEBHOOK_SECRET` | no | GitHub connection and the Zadaci GitHub App |
| `GITHUB_SYNC_BUDGET_MS`, `GITHUB_SYNC_PAUSE_MS` | no | How long the hourly GitHub repair may run, and its pause between calls |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | no | Web push (`pnpm dlx web-push generate-vapid-keys`) |
| `FIREBASE_SERVICE_ACCOUNT` | no | Push to the Android app (Firebase service account JSON) |
| `INBOUND_EMAIL_DOMAIN`, `RESEND_WEBHOOK_SECRET` | no | Email to task (Resend receiving domain and its webhook signing secret) |
| `UNSPLASH_ACCESS_KEY` | no | Unsplash in image pickers |
| `CRON_SECRET` | no | Protects `/api/cron/daily` |
| `API_PORT` | no | Local API port (default `3001`) |

The Android workflow uses the repository secrets `GOOGLE_SERVICES_JSON`, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` and, optionally, `SENTRY_AUTH_TOKEN`.

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` / `pnpm build` | Run or build every app |
| `pnpm typecheck` / `pnpm check` | Types; lint and formatting |
| `pnpm test` | All tests (the API needs a database whose name contains `test`) |
| `pnpm knip` / `pnpm boundaries` / `pnpm audit` | Unused code, import boundaries, vulnerable dependencies |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:studio` | Migrations and Drizzle Studio |
| `pnpm db:reset` | Empty the database and apply every migration again (local only) |
| `pnpm logs:map` | Check that API and website entry points log with evlog |
| `pnpm changelog` | Rebuild the changelog from `feat`, `fix` and `perf` commits |
| `pnpm images` | Make the AVIF and half-width copies of the landing screenshots |
| `pnpm email` | Preview email templates on :3002 |

## Project structure

```text
apps/
  api/      Hono API: GraphQL, auth, MCP, chat, cron, GitHub; the only app that touches the database
  web/      TanStack Start website; talks to the API over HTTP
  mobile/   Expo Android app
packages/
  db/       Drizzle schema, migrations and client
  shared/   GraphQL operations, permissions, task and note logic, credits, changelog
```

## Deployment

- **API** (Vercel, `apps/api`, region `fra1` next to the Supabase database): production builds apply pending migrations before going live.
- **Website** (Vercel, `apps/web`): rewrites `/api/*` to the API.
- **Android:** GitHub Actions builds and releases the APK.
- **Hourly job:** GitHub Actions calls `/api/cron/daily` for reminders, digests and GitHub repair.
- **Keep-alive:** a daily GitHub Action pings the database so the free Supabase project isn't paused.

## Performance

The landing page is measured cold on a throttled phone (1.6 Mbps, 150 ms, 4× CPU) and on desktop (10 Mbps):

| | Phone | Desktop |
|---|---|---|
| Largest Contentful Paint | 2.2 s | 0.45 s |
| Images on first load | 14 KB | 35 KB |
| Images after scrolling the page | 110 KB | 112 KB |
| Fonts | 86 KB | 86 KB |

- Screenshots are AVIF with a WebP fallback, in full and half width (`srcset`), and lazy-loaded, so a visitor fetches only their theme's copy in their size.
- The hero screenshot is preloaded for the theme being shown.
- Fonts are self-hosted, Latin-only subsets; the main font is preloaded.


## Changelog

What shipped and when lives at [/changelog](https://zadaci.vercel.app/changelog) and on the app's **What's new** page. Both read `packages/shared/src/lib/changelog.generated.ts`; run `pnpm changelog` after shipping to update it.

## Known gaps

- **iOS:** not yet built; Android only.
- **Distribution:** the APK is sideloaded from GitHub releases; there is no Play Store listing yet.
- **Cold starts:** the API's first request after idle takes about 0.7 s (large server bundle).
- **GitHub boards:** GitHub only lets apps create Projects boards for organizations; moving a card on the board doesn't change the task.
- **Hourly job:** reminders and digests loop per user, and old rows (rate limits, notifications) have no retention policy yet.
- **Email to task:** built, but off on zadaci.vercel.app until a receiving domain (`INBOUND_EMAIL_DOMAIN`) and its webhook are set up.
- **Free assistant:** limited to 2 messages a day per person unless they add their own key.
- **Icon CSS:** Iconify icons are inlined into the stylesheet (about 90 KB of its 123 KB, compressed), which every page waits on.
- **UI tests:** the API has integration tests; the website and app have no end-to-end tests yet.

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Working with an AI coding agent? Connect it to Zadaci's MCP server and let it track its work as tasks in your own workspace; [CLAUDE.md](CLAUDE.md) holds the rules agents follow in this repo. Report security issues privately as described in [SECURITY.md](SECURITY.md).

## Support

Questions or problems: [thecodingmontana@gmail.com](mailto:thecodingmontana@gmail.com). Designed and built by [@codewithmontana](https://x.com/codewithmontana). If Zadaci helps you, consider [sponsoring](https://github.com/sponsors/thecodingmontana). See the [privacy policy](https://zadaci.vercel.app/privacy) and [terms](https://zadaci.vercel.app/terms).

## License

[MIT](LICENSE)
