/** Log an error from a background job, GitHub or the browser (Vercel keeps the logs). */
export function recordError(
	source: "client" | "github" | "cron",
	message: string,
) {
	console.error(`[${source}] ${message}`);
}
