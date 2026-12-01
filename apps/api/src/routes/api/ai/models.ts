import type { Handlers } from "../../handler";
import { modelStatus } from "../../../lib/ai/rotation.server";
import { authorized } from "../cron/daily";

// Internal: the assistant's model ranking, failures and cooldowns. Needs the CRON_SECRET.
/** /api/ai/models */
export const handlers = {
	GET: async ({ request }) => {
		if (!authorized(request.headers.get("authorization")))
			return new Response("Unauthorized", { status: 401 });
		return Response.json(await modelStatus());
	},
} satisfies Handlers;
