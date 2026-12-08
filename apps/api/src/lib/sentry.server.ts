import * as Sentry from "@sentry/node";
import { waitUntil } from "@vercel/functions";

// Crashes go to Sentry (project zadaci-api) from Vercel only: tests and local runs send nothing.
// The DSN only lets a client send events, so it isn't a secret.
Sentry.init({
	dsn: "https://62e0d25fcaae79b84b67cf05df737b46@o4512565982461952.ingest.de.sentry.io/4512566047473744",
	enabled: Boolean(process.env.VERCEL_ENV),
	environment: process.env.VERCEL_ENV ?? "development",
	release: process.env.VERCEL_GIT_COMMIT_SHA,
	// what failed and where, nothing more: no cookies, bodies, note text, AI chats or local variables
	dataCollection: {
		userInfo: false,
		cookies: false,
		httpHeaders: false,
		httpBodies: [],
		urlQueryParams: false,
		graphQL: { document: true, variables: false },
		genAI: { inputs: false, outputs: false },
		mcp: { inputs: false, outputs: false },
		databaseQueryData: false,
		stackFrameVariables: false,
	},
});

/** Send a crash to Sentry; the function stays alive until it's sent. */
export function reportCrash(error: unknown, context?: Record<string, unknown>) {
	Sentry.captureException(error, context && { extra: context });
	waitUntil(Sentry.flush(2000));
}

/** Send a problem that has no error object (a failed job, a GitHub sync) to Sentry. */
export function reportProblem(message: string) {
	Sentry.captureMessage(message, "error");
	waitUntil(Sentry.flush(2000));
}
