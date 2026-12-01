import type { Handlers } from "../../handler";
import { auth } from "../../../lib/auth";

/** /api/auth/$ */
export const handlers = {
	GET: ({ request }) => auth.handler(request),
	POST: ({ request }) => auth.handler(request),
} satisfies Handlers;
