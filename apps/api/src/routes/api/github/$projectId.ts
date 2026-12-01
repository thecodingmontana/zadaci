import type { Handlers } from "../../handler";
import { githubWebhook } from "../../../lib/github.server";

// GitHub calls this for a linked repo's pull requests (signed with the project's secret).
/** /api/github/$projectId */
export const handlers = {
	POST: ({ request, params }) => githubWebhook(params.projectId, request),
} satisfies Handlers;
