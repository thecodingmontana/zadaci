# Contributing to Zadaci

Thanks for wanting to help. Bug reports, ideas, docs fixes and code are all welcome.

## Before you start

- **Bugs and ideas:** open an [issue](https://github.com/thecodingmontana/zadaci/issues) first, using the bug or feature template. For a big change, wait for a reply before writing code, so nobody's work goes to waste.
- **Security problems:** don't open a public issue. See [SECURITY.md](SECURITY.md).
- **Code of conduct:** by taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up the project

1. Fork the repository and clone your fork.
2. Follow **Getting started** in the [README](README.md): Node 22+, pnpm 12, a Postgres database and a `.env.local` (at the repository root) copied from `.env.example`.
3. Run `pnpm db:migrate`, then `pnpm dev`.

## Making a change

1. Create a branch from `main`, for example `fix/board-drag` or `feat/note-templates`.
2. Keep the change focused: one fix or feature per pull request.
3. Follow the code around you. Small components, plain names, and a short comment only when the reason isn't obvious.
4. **Dependencies:** one used by more than one package goes in the `catalog` in `pnpm-workspace.yaml` and is added as `catalog:`, so every package gets the same version.
5. **Database changes:** edit the schema in `packages/db/src`, run `pnpm db:generate`, and commit the generated migration.
6. **New GraphQL fields:** check the user's workspace and permissions in the resolver (see `packages/shared/src/lib/permissions.ts`), and validate input with Zod.
7. Add or update a test in `tests/` when you change behaviour, especially permissions, data writes or anything security-related.

## Working with an AI agent

AI coding agents (Claude Code, Cursor, Codex and others) are welcome. A few things help:

- **Track the work in Zadaci.** Connect the agent to Zadaci's MCP server at `https://zadaci.vercel.app/api/mcp` and have it plan in your own workspace: a task when the work starts, done when it ships, and open tasks for anything left over. It acts with your permissions, nothing more.
- **Let it read the repo's rules.** [CLAUDE.md](CLAUDE.md) has the conventions agents follow here (commits, changelog, the mobile app's data and loading rules, theme colours), and [AGENTS.md](AGENTS.md) points them to the TanStack guidance for each library.
- **You own the pull request.** Read the diff, run the checks below, and test anything visible yourself before opening it.

## Checks to run

```bash
pnpm check             # oxlint and oxfmt
pnpm typecheck         # types
pnpm knip              # unused files, exports and dependencies
pnpm boundaries        # packages import only what they declare
DATABASE_URL=postgres://…/zadaci_test pnpm db:migrate
DATABASE_URL=postgres://…/zadaci_test pnpm test
```

Use a separate test database: the tests create and delete their own users and workspaces.

## Commits and pull requests

- Write commits in the [Conventional Commits](https://www.conventionalcommits.org) style: `type(scope): summary`, for example `feat(api): add the viewer query` or `fix(web): keep the sidebar closed on reload`.
  - Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `style`, `revert`, and `copy` for wording-only changes in the UI. Add `!` after the scope for a breaking change.
  - Scopes are lowercase and name the area: an app or package (`api`, `web`, `db`, `shared`) or a feature (`github`, `tasks`, `notes`, …).
  - `commitlint.config.ts` holds the rules.
- Git hooks ([lefthook](https://lefthook.dev), `lefthook.yml`) install with `pnpm install`:
  - **pre-commit**: formats (oxfmt) and lints (oxlint) the staged files, and re-stages what the formatter fixed.
  - **commit-msg**: checks the message with commitlint.
  - **pre-push**: type-checks every package.
  - CI checks the same things on every pull request, so skipping a hook with `--no-verify` only delays the failure.
- Open the pull request against `main` and fill in the template.
- Explain what changed and why, and add a screenshot or clip for anything visible.
- Make sure the checks above pass. A maintainer will review it, and may ask for changes before merging.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
