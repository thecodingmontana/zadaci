import type { Handlers } from "../../handler";
import { invlooCallback } from "../../../lib/invloo.server";

// "Connect Invloo" (see invloo.server.ts).
/** /api/invloo/callback */
export const handlers = {
	GET: ({ request }) => invlooCallback(request),
} satisfies Handlers;
