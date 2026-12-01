import type { UserConfig } from "@commitlint/types";

// Conventional Commits (https://www.conventionalcommits.org), checked on every commit by
// lefthook and on every pull request in CI. Scopes name the area changed (api, web, db,
// github, tasks, …) and stay free-form; `copy` is for wording-only changes in the UI.
export default {
	extends: ["@commitlint/config-conventional"],
	rules: {
		"scope-case": [2, "always", "lower-case"],
		// subjects may start with a capital or a name ("copy: Sign in instead of Log in")
		"subject-case": [0],
		"type-enum": [
			2,
			"always",
			[
				"build",
				"chore",
				"ci",
				"copy",
				"docs",
				"feat",
				"fix",
				"perf",
				"refactor",
				"revert",
				"style",
				"test",
			],
		],
	},
} satisfies UserConfig;
