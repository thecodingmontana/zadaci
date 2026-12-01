import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

/**
 * The web app's settings, checked when they're first read. API_URL is server-only (reading it
 * in the browser throws); VITE_* values are public and Vite builds them into the page.
 */
export const env = createEnv({
	server: {
		// where server rendering reaches the API (the browser uses /api, proxied to the same place)
		API_URL: z.url().default("http://localhost:3001"),
	},
	clientPrefix: "VITE_",
	client: {
		VITE_SITE_URL: z.url().optional(),
	},
	runtimeEnv: {
		API_URL: typeof process === "undefined" ? undefined : process.env.API_URL,
		VITE_SITE_URL: import.meta.env.VITE_SITE_URL,
	},
	emptyStringAsUndefined: true,
});
