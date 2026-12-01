import type { Handlers } from "../../handler";
import { githubAppWebhook } from "../../../lib/github.server";

// The Zadaci GitHub App's one webhook: pull requests from every repo it's installed on (signed
// with GITHUB_APP_WEBHOOK_SECRET), for the projects that linked them.
/** /api/github/app */
export const handlers = {
	POST: ({ request }) => githubAppWebhook(request),
} satisfies Handlers;
