import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

/** The database's settings, checked when the app starts (apps extend this with their own). */
export const env = createEnv({
	server: {
		// on Supabase, the transaction pooler (port 6543)
		DATABASE_URL: z.url(),
	},
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
});
