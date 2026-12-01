import { defineEvlog } from "evlog";
import { createFsDrain } from "evlog/fs";

/**
 * evlog settings for the web app's server (nitro.config.ts loads them), read by the app and by the evlog CLI.
 * https://evlog.dev/cli/config
 */
export default defineEvlog({
	service: "zadaci-web",
	// Local NDJSON under .evlog/logs, in development only.
	drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain(),
	// constant responses: their request events (path, status, duration) say all there is
	map: {
		ignore: [
			"src/routes/robots*.ts",
			"src/routes/sitemap*.ts",
			"src/routes/version*.ts",
		],
	},
});
