import { log } from "../evlog";
import { reportProblem } from "./sentry.server";

/** Log an error from a background job, GitHub or the browser (Vercel keeps the logs). */
export function recordError(
	source: "client" | "github" | "cron" | "inbound-email",
	message: string,
) {
	log.error({ source, message });
	// the browser's own crashes reach Sentry from the website directly
	if (source !== "client") reportProblem(`${source}: ${message}`);
}
