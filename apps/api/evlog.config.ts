import { defineEvlog } from "evlog";
import { createFsDrain } from "evlog/fs";

/**
 * evlog settings for the API, read by the app (src/evlog.ts) and by the evlog CLI.
 * https://evlog.dev/cli/config
 */
export default defineEvlog({
	service: "zadaci-api",
	// local NDJSON under .evlog/logs, in development only; Vercel keeps production's
	drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain(),
	// the bundle Vercel runs (src/api.ts and every package): not an entry point of ours
	map: { ignore: ["index.js"] },
});
