import { yoga } from "../../graphql/yoga.server";
import { withEmails } from "../../lib/email.server";
import { crossSite, forbidden } from "../../lib/same-origin";
import type { Handlers } from "../handler";

/** /api/graphql */
export const handlers = {
	GET: ({ request }) => yoga.fetch(request),
	// notification emails queued during the request go out before it answers
	POST: ({ request }) => {
		// CSRF: only this site's own pages, and only JSON (a plain HTML form can't send it)
		if (crossSite(request)) return forbidden();
		if (!request.headers.get("content-type")?.includes("application/json"))
			return new Response("Send JSON", { status: 415 });
		return withEmails(async () => yoga.fetch(request));
	},
} satisfies Handlers;
