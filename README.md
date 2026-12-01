# Zadaci

Zadaci is a collaborative project and task manager for teams. Plan projects in the view that suits the work, keep docs and meeting notes next to them, and share exactly what each person should see.

Live at [zadaci.vercel.app](https://zadaci.vercel.app).

## Features

- **Workspaces** with roles (Owner, Admin, Member, Guest), email invites, invite links and teams. Only the owner can make, change or remove admins. Setting one up takes a few short steps (pick as many use cases as fit), and leaving halfway picks up where you stopped.
- **Projects** with board, list, table, calendar, timeline, files and activity views, saved views, statuses, leads and private or workspace-wide sharing.
- **Tasks** with subtasks, assignees, priorities, labels, due and start dates, estimates, dependencies, repeating tasks, comments with @mentions and reactions, attachments, favorites and bulk edits.
- **My Tasks, Inbox and Notifications**, plus a workspace activity feed and a command menu (`Ctrl/⌘ K`) that reaches every page and settings section (searchable by what's in it: "github", "export", "2fa"), creates tasks, projects and pages, opens Zad, and connects GitHub or an AI agent. Pages and settings sections come from `src/components/shell/nav.ts`, so a new one shows up in the menu too. **Send feedback** (in the sidebar, under Help & resources, and in the command menu) emails a bug report, idea or anything else to the support inbox, with the sender as the reply-to; nothing is stored, and it's limited to 5 an hour per person.
- **Assistant** (`Ctrl/⌘ J` or the sparkle in the top bar): a side drawer with one saved chat per workspace that you can clear. Ask it what's due, or tell it to create, update, assign, move, tag, comment, plan projects, edit notes or save bookmarks. It works only through your own permissions, shows each step it takes ("Thinking… Worked for 7s") with the items it found, lists the tasks, projects and notes it touched so you can open them, and asks before deleting, archiving or changing more than 3 tasks. Type `@` to point it at a project, task or note. It sticks to work in the workspace and politely declines anything else. Runs on shared free OpenRouter models (2 messages a day per person), rotating between them when one is busy. In **Settings → AI assistant** people connect their own Claude, ChatGPT, Gemini or OpenRouter key, pick a model, and use it as much as they like; keys are checked with the provider, encrypted and tied to their account, and never shown again.
- **GitHub:** connect your GitHub account once in **Settings → Sessions → Connected apps** (or from a project). Then, in a project's **⋯ → Connect with GitHub** (needs full access), pick a repo from the list and it's linked. With the **Zadaci GitHub App** set up, the list is every repo the app is installed on, private ones too (with an *Install it on more repos* link), and the app's one webhook brings their pull requests; the app reads pull requests and repo names, and keeps tasks and issues in step: linking imports the repo's open issues as tasks and opens an issue for every open task (title, description, subtasks as a checklist, priority, due date and a link back); after that, creating, editing, completing, deleting or restoring a task updates its issue, and opening, editing, closing, reopening or deleting an issue on GitHub updates its task. Writes run as whoever linked the repo, and each side recognizes its own changes coming back, so nothing loops. Completed tasks get issues too, closed. Writes are paced about a second apart (GitHub's limit on creating content), a write GitHub refuses is logged with its reason and doesn't stop the rest, and the hourly job (`/api/cron/daily`) brings every linked project's tasks and issues back in step on its own (one sync of a project at a time; a sync stops at 4 minutes and the next run carries on); **Sync now** in the project's GitHub window does it at once. Linking also makes the repo a **GitHub Projects board** (owned by the repo's owner, linked to the repo, named after the project) with every task's issue on it, in the column for its status (Todo, In Progress, Done), moved as the task's status changes and taken off when the task is deleted; the project's GitHub window links to it. Only Zadaci → board: moving a card on GitHub doesn't change the task (closing its issue does). GitHub lets apps make boards only for organizations, so for a repo on a personal account the window says so and issues still sync; the hourly job tries again. Comments follow too: a task comment is posted on its issue (naming who wrote it, as whoever linked the repo), one written on GitHub becomes a task comment, and edits and deletions follow; each side skips its own coming back. The app needs **Issues: Read & write** and the **Issues** and **Issue comment** events for this, and **Projects: Read & write** (an organization permission) for the board. Without it, the list is public repos you admin and Zadaci adds a webhook to the one you pick (unlinking removes it). Pull requests whose title, description or branch name mention a task's key (like `WEB-12`, or a branch `web-12-login`) show on that task with their state, and merging one marks the task done, as the person who linked the repo (the project's GitHub window names them, and warns when they've left the workspace, since merges then can't complete tasks). Every delivery is checked against the signature GitHub sends, and the webhook secret isn't stored: it's derived from the server secret. Zadaci asks GitHub only for webhook access, keeps the token encrypted like AI keys, and revokes it on GitHub when you disconnect. Disconnecting (GitHub or an AI agent) asks first and says what changes; for GitHub it lists the projects you linked, which get unlinked and their webhooks removed. A linked project's menu shows **GitHub** with the repo's name. Without `GITHUB_CLIENT_ID` set, the project window shows a Payload URL and Secret to paste into the repo's **Settings → Webhooks** instead. A task's **⋯ → Copy branch name** gives a branch that links itself.
- **AI agents (MCP):** connect Claude (web, desktop or mobile), Claude Code, Cursor, Codex, VS Code or any MCP client to Zadaci and it works as you. In Claude: **Settings → Connectors → Add custom connector** and paste `https://zadaci.vercel.app/api/mcp`. In Claude Code: `claude mcp add --transport http zadaci https://zadaci.vercel.app/api/mcp`. **Settings → Sessions → Connected apps** has a tab for each (Claude, Claude Code, Codex, Cursor, VS Code, Gemini CLI, other) with its setup and a Copy button. The first time, your browser opens, you sign in and approve it ("Claude Code wants to use Zadaci as you"). The agent then uses Zad's tools (find, list, create, update, assign, move, comment, plan projects, notes, bookmarks, time tracking) with exactly your role in each workspace, and what it does is yours, shown live to your team. It learns what Zadaci is when it connects. Tokens last 10 minutes and only work for `/api/mcp`; disconnect an agent in **Settings → Sessions → Connected apps** and it stops at once.
- **Chat:** Slack-style team chat on its own page, with a slide-out list on phones.
  - **Conversations:** open and private channels, a #general everyone joins, one channel per team, direct messages (and notes to yourself), and a chat for any project or task, opened in a side panel from the project or the task. A project's and its tasks' chats include exactly whoever can see the project: people added to it are in at once, people taken off it are out (their messages stay).
  - **Messages:** threads, reactions, edits, @mentions (they land in the Inbox with "Open in chat"), one pinned message per conversation shown under the header, files and images (uploaded only when you press send), voice notes, and live cards for shared tasks, projects, notes and bookmarks, each shown only as far as the reader can see it.
  - **Sidebar:** Pinned, Favourites, Channels, Teams and Direct messages, each foldable, with unread counts and a ⋯ menu to pin, favourite, mark read, copy a link or delete.
  - **Live:** messages and the typing line arrive without reloading, and green dots and "N online" show who's around. Messages you send while offline wait in order and go out when you're back, with Retry and Discard if one fails.
- **Live updates:** when anyone changes something (you in another tab, a teammate, or Zad), everyone with that workspace open sees it right away, without reloading. The server sends a tiny "this workspace changed" ping through Supabase Realtime (no data), and each browser refreshes what's on screen through the normal signed-in API. Browsers connect to Supabase directly, so it works on Vercel's serverless functions.
- **Reminders and digests:** due-soon and overdue reminders, a morning email digest at the hour you choose in your own time zone, and web push notifications on desktop and phone.
- **Time tracking** on tasks, **public read-only share links** for projects and notes, and **import and export** of workspace data.
- **Your data** (Settings → Your data): download everything that's yours as one JSON file, or delete your account. Deleting removes your name, email, photo, sign-ins, private notes and bookmarks, and AI keys and chats; work you shared stays with your team as "Deleted user". Workspaces where you're the only member go with you; one you own with other people has to be handed over first.
- **Notes**, Notion-style:
  - **Pages:** nest pages inside pages to group them, drag to reorder, star them, and make them private.
  - **Editor:** a Tiptap editor with a `/` block menu and a block handle (`+` and drag).
  - **Blocks:** headings, lists, to-dos, quotes, callouts, toggles, tables, images, YouTube and embeds (Vimeo, Loom, Figma, CodePen, Spotify, Google Maps), and code blocks highlighted by Shiki.
  - **Covers:** from a colour gallery, an upload, a link or Unsplash.
  - **Saving:** autosave that never overwrites someone else's newer edit.
- **Bookmarks:** paste a link and its title, description and image fill in. File it in collections (shared with the workspace, private, or linked to a project), tag it, star or archive it, and filter by type (article, document, video), tag or search in a grid or list.
- **Sign-in** with Google, an emailed sign-in link (single use, expires in 10 minutes) or a passkey. A sign-in link opened from an email app or another site first shows whose account it signs into, with **Continue** and **Not me**, so nobody can slip you a link to their account. Optional two-step verification with an authenticator app, which every sign-in method respects. Turning it on or off, making new backup codes, adding or removing a passkey, or deleting your account needs a sign-in from the last 10 minutes, not just a session, so a stolen session cookie can't lock you out. Requests that change things only come from Zadaci's own pages: the API refuses other sites (CSRF) and answers no cross-site CORS, and GraphQL takes JSON only.
- **Settings** for appearance (light, dark, accent, density, motion), language, date and time, notifications, profile, sessions and security.
- **Pictures** for your profile and workspace: upload one (the server squares and compresses it to WebP with sharp before it goes to Cloudinary), or **Choose avatar** from generated avatars or Unsplash photos. Attachments: images up to 5 MB, videos 20 MB, other files 25 MB.
- Light and dark themes, responsive layout with a mobile bottom nav.
- **Offline and updates:** a bar across the top says when you're offline (changes won't save until the connection is back, with *Try again*), and when a new version has been deployed since the page (or the installed app) opened: *Reload* gets it. Pages compare their build with `/version.json` when you come back to them and every 15 minutes.
- **Landing page** (`/`, for signed-out visitors): a hero with a real board screenshot, principles that draw themselves, chapters whose demos are the app's own UI (board, notes, chat, bookmarks, notifications, Zad, GitHub) playing on a loop while in view (loaded as they near the screen), feature rows that open in turn, and a grid of everything else (command menu, timer, roles, share links, activity, files, offline and updates, sign-in, your data). Reveals are CSS, started by a small inline script, so text never waits on the app's JavaScript. A phone menu grows out of the burger. Real light and dark screenshots live in `apps/web/public/landing/`; components in `apps/web/src/components/home/`. The **Star on GitHub** buttons show the repo's stars and forks from `/api/github-repo` (GitHub's public API, cached an hour at the edge; nothing shows if GitHub can't be reached).

## Tech stack

| Area | Tools |
|---|---|
| Monorepo | [pnpm](https://pnpm.io) workspaces, [Turborepo](https://turborepo.com) |
| Web | [TanStack Start](https://tanstack.com/start) (React 19, TanStack Router), Vite, Nitro |
| API | [Hono](https://hono.dev) on Node; GraphQL 17 with GraphQL Yoga, Apollo Client 4; request limits (aliases, depth, cost) in `apps/api/src/graphql/limits.ts` |
| Data | PostgreSQL (Supabase), Drizzle ORM and drizzle-kit migrations |
| Auth | Better Auth (Google, email sign-in links, passkeys, TOTP two-step) |
| Editor | Tiptap 3, Shiki, Novel-style global drag handle |
| UI | Tailwind CSS 4, Radix UI, Motion, Iconify icons (Solar, Hugeicons, Logos) |
| Files and email | Cloudinary (signed uploads), Resend with React Email, Web Push |
| AI | TanStack AI with OpenRouter free models, or people's own Claude, OpenAI, Gemini or OpenRouter keys; AI persistence in Postgres |
| Quality | oxlint, oxfmt, TypeScript, Node's test runner, lefthook and commitlint |

## Getting started

You need Node 22 or newer, [pnpm](https://pnpm.io) 12 and a Postgres database.

```bash
pnpm install
cp .env.example .env.local   # then fill it in (one file at the root, for every app)
pnpm db:migrate           # create the tables
pnpm dev                  # API on http://localhost:3001, site on http://localhost:3000
```

Open the site on port 3000: it forwards `/api/*` and `/.well-known/*` to the API, so the browser only ever talks to one address.

### Environment variables

Each app checks its settings with [t3-env](https://env.t3.gg) when it starts, and the API again on every deploy: a missing or malformed value stops it with a message naming the variable. The schemas are `apps/api/src/env.ts`, `apps/web/src/env.ts` and `packages/db/src/env.ts`.

| Name | Required | What it is |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string. On Supabase, use the pooler (port 6543). |
| `BETTER_AUTH_URL` | yes | The site's public address, e.g. `http://localhost:3000` (not the API's: the site forwards `/api` to it). |
| `API_URL` | no | Where the web app reaches the API. Defaults to `http://localhost:3001`; in production, the API's Vercel address. |
| `BETTER_AUTH_SECRET` | yes | A long random string for signing sessions. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | yes | Google OAuth app for sign-in. |
| `GITHUB_APP_SLUG`, `GITHUB_APP_WEBHOOK_SECRET` | no | The Zadaci **GitHub App** (private repos): its name in `github.com/apps/<slug>` and its webhook secret. Its webhook URL is `<BETTER_AUTH_URL>/api/github/app`, with **Pull requests: Read**, **Issues: Read & write** and **Contents: Read** repository permissions and **Projects: Read & write** organization permission (for the board) and the **Pull request**, **Issues** and **Issue comment** events; set `GITHUB_CLIENT_ID`/`SECRET` to the app's client id and secret. If the app's sign-ins expire (GitHub's default, 8 hours), Zadaci renews them with the refresh token GitHub sends. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | no | GitHub OAuth app (or the GitHub App's own client) for **Connect with GitHub** (callback URL `<BETTER_AUTH_URL>/api/github/callback`). Without it, people add the repo's webhook by hand. Leave it out locally: GitHub can't send webhooks to `localhost` (use a tunnel and a second OAuth app if you need it). |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | yes | For attachments, logos, covers and note images. |
| `RESEND_API_KEY` | no | Sends invite, notification and sign-in-link emails. Leave empty to skip sending; in development the sign-in link is printed in the terminal instead. |
| `VITE_SITE_URL` | no | Public address for canonical links, the sitemap and emails. Defaults to `https://zadaci.vercel.app`. |
| `UNSPLASH_ACCESS_KEY` | no | Turns on the Unsplash tab in image pickers. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | no | Web push notifications. Generate with `pnpm dlx web-push generate-vapid-keys`. |
| `CRON_SECRET` | no | Protects `/api/cron/daily` (hourly reminders and digests) and `/api/ai/models`. Any long random string. |
| `OPENROUTER_API_KEY` | no | Turns on the assistant. Server only; get one at [openrouter.ai/keys](https://openrouter.ai/keys). Without it the rest of the app works and the assistant says it isn't set up. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | no | Live updates, live chat and who's online, through Supabase Realtime (Project Settings → API). Without them, pages still refresh when you open them. |
| `REALTIME_PRIVATE`, `SUPABASE_SECRET_KEY` | no | `REALTIME_PRIVATE=1` makes Realtime channels private, so only people with access can listen. Turn it on once Supabase trusts Zadaci's sign-in tokens (Authentication → Third-Party Auth → Custom OIDC, issuer = `BETTER_AUTH_URL`) and Realtime's "Allow public access" is off. The secret key stays on the server. |
| `AUTH_JWT_ISSUER` | no | Local only, with `REALTIME_PRIVATE` on: the deployed site's address, so live chat and who's online work from localhost. Leave empty in production. |
| `AI_MODEL` | no | Pin one model id and turn rotation off. |
| `AI_MODEL_PREFERRED` | no | Comma-separated model name fragments to try first, e.g. `nemotron,gemma`. |
| `AI_ROTATION_PROBE` | no | `true` sends a tiny test request to the top models when the ranking refreshes (uses free quota). |
| `AI_DAILY_LIMIT` | no | Free messages a day for people without their own AI key (default 2). |
| `AI_KEYS_SECRET` | with the assistant | Encrypts people's own AI keys (AES-256-GCM). Keep it out of the database and don't change it once keys are saved. Make one with `openssl rand -base64 48`. |
| `APP_URL` | no | Address sent to OpenRouter as the referrer. Defaults to the site address. |

## Scripts

Run from the repository root:

| Command | What it does |
|---|---|
| `pnpm dev` | Run the API (port 3001) and the site (port 3000) |
| `pnpm build` | Build every app |
| `pnpm check` | Lint (oxlint) and check formatting (oxfmt) |
| `pnpm lint` / `pnpm format` | Lint, or format everything |
| `pnpm typecheck` | Type-check every package |
| `pnpm knip` | Find unused files, exports and dependencies |
| `pnpm boundaries` | Check that packages import only what they declare |
| `pnpm audit` | Check production dependencies for known vulnerabilities |
| `pnpm test` | Run every package's tests (see below) |
| `pnpm db:generate` | Create a migration from schema changes in `packages/db/src` |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL` |
| `pnpm db:studio` | Browse the database with Drizzle Studio |
| `pnpm email` | Preview the email templates on port 3002 |

## Tests

The API tests call the GraphQL API against a real database, so point them at a separate one (its name must contain "test"):

```bash
DATABASE_URL=postgres://…/zadaci_test pnpm db:migrate
DATABASE_URL=postgres://…/zadaci_test pnpm test
```

They cover permissions and sharing, tasks, projects, members and invites, notes, bookmarks and safe link previews, the note document sanitizer, embeds and covers, reminders and digests, push, time tracking, share links, import, team chat (access, mentions, shares, pins, project and task chats), workspace setup, AI agent sign-in and the MCP server (roles, forged and revoked tokens), GitHub links (signed deliveries, task keys, merges, connecting your GitHub account, adding and removing webhooks, with GitHub faked), the assistant's tools, chat storage, limits and model rotation, and a check that every query the app sends fits the API's request limits.

`apps/api/tests/ai-eval.manual.ts` sends real prompts to the free models and prints which model answered and which tools it picked. It's not part of `pnpm test` because each prompt uses the account's free daily requests:

```bash
cd apps/api && DATABASE_URL=postgres://…/zadaci_test pnpm exec tsx --env-file=../../.env.local tests/ai-eval.manual.ts
```

## Project structure

```text
apps/
  api/           Hono on Node: the one server every client talks to (only it touches the database)
    src/api.ts   every route: /api/graphql, /api/auth/*, /api/mcp, /api/chat, /api/cron, uploads, GitHub, /.well-known/*
    src/graphql/ schema and resolvers (*.server.ts)
    src/lib/     auth, the note sanitizer, email, push, realtime, GitHub, the MCP server
      ai/        the assistant: tools, model rotation, limits, chat storage (the MCP server reuses its tools)
    src/emails/  React Email templates
    tests/       API tests
  web/           TanStack Start: pages and components only; asks the API over HTTP for all data
                 (turbo boundaries fail the build if it imports the database package)
    src/routes/  pages (file-based); _authed/ is everything behind sign-in
packages/
  db/            Drizzle schema, migrations and client (@zadaci/db)
  shared/        code both sides use (@zadaci/shared): GraphQL operations, permissions, tasks, notes, SEO
```

## Deployment

Two Vercel projects deploy from this repository:

- **API** (root directory `apps/api`): Hono on Node in `fra1` (the build bundles it into `index.js`), next to the Supabase database (`eu-central-1`). Its build stops if they don't match (`apps/api/src/lib/deploy-region.ts`), and a production build applies any new database migrations before the new API goes live (`apps/api/src/predeploy.ts`; previews share the database, so they don't). It gets every server environment variable above.
- **Web** (root directory `apps/web`): needs `API_URL` set to the API's address, and `VITE_SITE_URL`. It rewrites `/api/*` and `/.well-known/*` to the API, so cookies, OAuth and the MCP address stay on the site's own address.

A GitHub Actions workflow calls the API's `/api/cron/daily` every hour with the `CRON_SECRET` (set the `API_URL` repository variable) for reminders, digests and GitHub repair.

## Support and credits

- Questions or problems: [thecodingmontana@gmail.com](mailto:thecodingmontana@gmail.com)
- Designed and built by [@codewithmontana](https://x.com/codewithmontana)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get set up, and follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
