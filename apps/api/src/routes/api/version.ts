import type { Handlers } from "../handler";

// Which API build is running, for checks and monitoring (the web app's own build, which open
// tabs compare against, is at /version.json). Nothing private, never cached.
/** /api/version */
export const handlers = {
	GET: () =>
		Response.json(
			{ build: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
			{ headers: { "Cache-Control": "no-store" } },
		),
} satisfies Handlers;
