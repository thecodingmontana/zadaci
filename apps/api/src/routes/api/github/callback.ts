import type { Handlers } from "../../handler";
import { githubCallback } from "../../../lib/github-connect.server";

// "Connect with GitHub" (see github-connect.server.ts).
/** /api/github/callback */
export const handlers = {
	GET: ({ request }) => githubCallback(request),
} satisfies Handlers;
