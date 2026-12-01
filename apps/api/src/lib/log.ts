import { initLogger, log } from "evlog";
import { useLogger } from "evlog/hono";
import { env } from "../env";

// evlog: one structured event per request (src/api.ts adds the middleware), readable in
// development and one JSON line each in production, which Vercel's logs can search.
const listeners = new Set<(event: Record<string, unknown>) => void>();

initLogger({
	env: {
		service: "zadaci-api",
		environment: env.VERCEL_ENV ?? env.NODE_ENV ?? "development",
	},
	drain: ({ event }) => {
		for (const listen of listeners) listen(event);
	},
});

/** Hears every event as it's logged (tests check what was logged); returns how to stop. */
export function onLog(listen: (event: Record<string, unknown>) => void) {
	listeners.add(listen);
	return () => listeners.delete(listen);
}

export { log };

/** This request's event, or undefined outside one (tests calling Yoga directly, scripts). */
export function requestLog() {
	try {
		return useLogger();
	} catch {
		return undefined;
	}
}
