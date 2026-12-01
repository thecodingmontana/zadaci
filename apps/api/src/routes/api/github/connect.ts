import type { Handlers } from "../../handler";
import { githubConnect } from "../../../lib/github-connect.server";

// "Connect with GitHub" (see github-connect.server.ts).
/** /api/github/connect */
export const handlers = {
	GET: ({ request }) => githubConnect(request),
} satisfies Handlers;
