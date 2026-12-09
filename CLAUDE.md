# Zadaci

Instructions for agents working in this repo (see also AGENTS.md for TanStack skill routing).

- Commits: Conventional Commits (commitlint enforces them); the repo owner is the sole author, so no co-author trailers.
- Project tracking: track the work in Zadaci itself, through its MCP server (`https://zadaci.vercel.app/api/mcp`); find the workspace and project with `listWorkspaces` and `listProjects` rather than assuming them. Every piece of work, even a small fix, gets a task: create it when the work starts, mark it done when it ships, and note follow-ups (things waiting on a deploy, on the owner, or on a real device) as open tasks.
- Changelog: after shipping a `feat`, `fix` or `perf` change, run `pnpm changelog` and commit the result, so the website's /changelog and the app's What's new stay current.
- Mobile app (apps/mobile): use the Expo MCP tools (Expo docs, builds, cloud simulators) whenever they help, and follow the website: change the app's look or behaviour only where the owner asks.
- Data (apps/mobile): everything goes through the data layer, never fetched into a component's state. Lists the app keeps live are TanStack DB collections (`lib/db.ts`); any other query is `useQuery` (`lib/query.ts`), whose answers are saved on the phone so screens open at once and offline. Edits show at once (a collection's update/insert/delete, `useQuery(...).change`, or `useEdit` for a part of a screen) and are put back, with a toast, if the server refuses.
- Loading (apps/mobile, and any new screen): render the page at once; only what comes from the server shows a skeleton shaped like it (`SkeletonRows`, `SkeletonCards`, `Skeleton` in place of a number), never a whole-page placeholder. Titles, labels, buttons and anything static never wait.
- Colours follow the theme everywhere: never leave text or an icon without a theme colour (no `color: undefined`, which falls back to black). On accent buttons, text and icons are white in both themes, as on the website.
