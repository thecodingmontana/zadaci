import type { Handlers } from "../../handler";
import { createHash, timingSafeEqual } from "node:crypto";
import { pruneOld, runDaily } from "../../../lib/daily.server";
import {
	syncAllLinkedProjects,
	syncDeadline,
} from "../../../lib/github-sync.server";
import { recordError } from "../../../lib/ops.server";
import { env } from "../../../env";

// Called every hour by .github/workflows/daily-notifications.yml with the CRON_SECRET: reminders,
// digests, and a GitHub repair pass for linked projects.
const digest = (value: string) => createHash("sha256").update(value).digest();

export function authorized(header: string | null, secret = env.CRON_SECRET) {
	if (!secret || !header) return false;
	return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

/** /api/cron/daily */
export const handlers = {
	POST: async ({ request }) => {
		if (!authorized(request.headers.get("authorization")))
			return new Response("Unauthorized", { status: 401 });
		// one deadline for the whole run, set now: reminders and digests use part of the time
		// Vercel gives the function, and the GitHub pass gets only what's left of it
		const deadline = syncDeadline();
		try {
			const result = {
				...(await runDaily(new Date(), deadline)),
				github: await syncAllLinkedProjects(deadline),
				// housekeeping last: a failure here is logged, never fails the run
				pruned: await pruneOld().catch((error) =>
					recordError("cron", `pruning failed: ${String(error)}`),
				),
			};
			return Response.json(result);
		} catch (error) {
			const message = (error as Error).message;
			await recordError("cron", `hourly job failed: ${message}`);
			return new Response("The hourly job failed", { status: 500 });
		}
	},
} satisfies Handlers;
