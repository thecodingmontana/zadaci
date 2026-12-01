import { initLogger, log, toLoggerConfig, toMiddlewareOptions } from "evlog";
import { evlog, useLogger } from "evlog/hono";
import config from "../evlog.config";

// One wide event per request: src/api.ts registers the middleware before every route.
const listeners = new Set<(event: Record<string, unknown>) => void>();
const settings = toLoggerConfig(config);
initLogger({
	...settings,
	drain: async (ctx) => {
		for (const listen of listeners) listen(ctx.event);
		await settings.drain?.(ctx);
	},
});

/** Register once, before the routes: `app.use(evlogMiddleware)`. */
export const evlogMiddleware = evlog(toMiddlewareOptions(config));

export { log };

/** This request's event, or undefined outside one (tests calling Yoga directly, scripts). */
export function requestLog() {
	try {
		return useLogger();
	} catch {
		return undefined;
	}
}

/** Hears every event as it's logged (tests check what was logged); returns how to stop. */
export function onLog(listen: (event: Record<string, unknown>) => void) {
	listeners.add(listen);
	return () => listeners.delete(listen);
}
