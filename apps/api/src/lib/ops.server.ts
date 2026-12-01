import { log } from "../evlog";

/** Log an error from a background job, GitHub or the browser (Vercel keeps the logs). */
export function recordError(
	source: "client" | "github" | "cron",
	message: string,
) {
	log.error({ source, message });
}
