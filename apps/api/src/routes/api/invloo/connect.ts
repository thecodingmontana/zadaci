import type { Handlers } from "../../handler";
import { invlooConnect } from "../../../lib/invloo.server";

// "Connect Invloo" (see invloo.server.ts).
/** /api/invloo/connect */
export const handlers = {
	GET: ({ request }) => invlooConnect(request),
} satisfies Handlers;
