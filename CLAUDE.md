# Zadaci

Instructions for agents working in this repo (see also AGENTS.md for TanStack skill routing).

- Commits: Conventional Commits (commitlint enforces them); the repo owner is the sole author, so no co-author trailers.
- Project tracking lives in Zadaci (workspace "the-goods-lab", project "Zadaci", key ZAD). Every piece of work, even a small fix, gets a task: create it when the work starts, mark it done when it ships, and note follow-ups (things waiting on a deploy, on the owner, or on a real device) as open tasks.
- Mobile app (apps/mobile): use the Expo MCP tools (Expo docs, builds, cloud simulators) whenever they help, and follow the website: change the app's look or behaviour only where the owner asks.
- Loading (apps/mobile, and any new screen): render the page at once; only what comes from the server shows a skeleton shaped like it (`SkeletonRows`, `SkeletonCards`, `Skeleton` in place of a number), never a whole-page placeholder. Titles, labels, buttons and anything static never wait.
- Colours follow the theme everywhere: never leave text or an icon without a theme colour (no `color: undefined`, which falls back to black). On accent buttons, text and icons are white in both themes, as on the website.
