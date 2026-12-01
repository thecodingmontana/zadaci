import { createFileRoute } from "@tanstack/react-router";
import { BUILD } from "@zadaci/shared/lib/build";

// Which web build is live: open tabs compare it with their own to offer a reload after a deploy
// (components/shell/app-status). Served by the web app, not the API: they deploy separately.
export const Route = createFileRoute("/version.json")({
	server: {
		handlers: {
			GET: () =>
				Response.json(
					{ build: BUILD },
					{ headers: { "Cache-Control": "no-store" } },
				),
		},
	},
});
