import type { Handlers } from "../handler";
import { calendarIcs } from "../../lib/calendar-feed.server";

// A person's calendar feed (.ics): the token in the link is the only key, so a bad one is a 404.
/** /api/calendar/:token */
export const handlers = {
	GET: async ({ params }) => {
		const ics = await calendarIcs((params.token ?? "").replace(/\.ics$/, ""));
		return ics === null
			? new Response("Not found", { status: 404 })
			: new Response(ics, {
					headers: {
						"Content-Type": "text/calendar; charset=utf-8",
						"Cache-Control": "private, max-age=300",
					},
				});
	},
} satisfies Handlers;
