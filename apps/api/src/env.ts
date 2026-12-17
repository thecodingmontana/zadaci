import { createEnv } from "@t3-oss/env-core";
import { env as dbEnv } from "@zadaci/db/env";
import { z } from "zod";

const optional = z.string().optional();

/**
 * Every setting the API reads, checked when it starts (and on deploy, by src/predeploy.ts): a
 * missing or malformed value stops it with a message naming the variable. `.env.example`
 * explains each one. Empty values count as unset.
 */
export const env = createEnv({
	extends: [dbEnv],
	server: {
		NODE_ENV: z.enum(["development", "test", "production"]).optional(),
		// the site's public address (the web app forwards /api here), for auth, links and emails
		BETTER_AUTH_URL: z.url().optional(),
		BETTER_AUTH_SECRET: z.string().min(32),
		// local only, with REALTIME_PRIVATE on: the deployed site's address
		AUTH_JWT_ISSUER: z.url().optional(),
		VITE_SITE_URL: z.url().optional(),
		APP_URL: z.url().optional(),
		API_PORT: optional,

		GOOGLE_CLIENT_ID: z.string().min(1),
		GOOGLE_CLIENT_SECRET: z.string().min(1),
		CLOUDINARY_CLOUD_NAME: z.string().min(1),
		CLOUDINARY_API_KEY: z.string().min(1),
		CLOUDINARY_API_SECRET: z.string().min(1),

		GITHUB_CLIENT_ID: optional,
		GITHUB_CLIENT_SECRET: optional,
		GITHUB_APP_SLUG: optional,
		GITHUB_APP_WEBHOOK_SECRET: optional,
		GITHUB_SYNC_BUDGET_MS: optional,
		GITHUB_SYNC_PAUSE_MS: optional,
		// Invloo, the invoicing app (lib/invloo.server): its site. Unset, the connection stays off
		INVLOO_URL: z.url().optional(),

		RESEND_API_KEY: optional,
		// email to task (lib/task-email.server): the receiving domain, e.g. <id>.resend.app, and the
		// signing secret of the Resend webhook that posts email.received to /api/inbound-email
		INBOUND_EMAIL_DOMAIN: optional,
		RESEND_WEBHOOK_SECRET: optional,
		VAPID_PUBLIC_KEY: optional,
		VAPID_PRIVATE_KEY: optional,
		// the phone app's pushes (Firebase → Project settings → Service accounts → the JSON)
		FIREBASE_SERVICE_ACCOUNT: optional,
		CRON_SECRET: optional,
		UNSPLASH_ACCESS_KEY: optional,

		SUPABASE_URL: z.url().optional(),
		SUPABASE_ANON_KEY: optional,
		SUPABASE_SECRET_KEY: optional,
		REALTIME_PRIVATE: optional,

		OPENROUTER_API_KEY: optional,
		AI_KEYS_SECRET: z.string().min(32).optional(),
		AI_MODEL: optional,
		AI_MODEL_PREFERRED: optional,
		AI_ROTATION_PROBE: optional,
		AI_DAILY_LIMIT: optional,

		// set by Vercel
		VERCEL_ENV: optional,
		VERCEL_GIT_COMMIT_REF: optional,
		VERCEL_GIT_COMMIT_SHA: optional,
	},
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
});
