import type { Handlers } from "../handler";
import { env } from "../../env";

// The app's "Check for updates" asks here, not GitHub: GitHub allows 60 unauthenticated
// requests an hour per address, and phones on one carrier share addresses (403 for everyone).
// Asking with the GitHub OAuth app's credentials raises it to 5,000; the CDN keeps the answer
// for 5 minutes on top.
const RELEASES =
	"https://api.github.com/repos/thecodingmontana/zadaci/releases?per_page=30";

// the last list GitHub gave, served if it refuses for a while
let lastGood: string | null = null;

/** /api/releases */
export const handlers = {
	GET: async () => {
		const headers: Record<string, string> = {
			accept: "application/vnd.github+json",
			"user-agent": "zadaci-api",
		};
		if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET)
			headers.authorization = `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`;
		const res = await fetch(RELEASES, { headers }).catch(() => null);
		if (res?.ok) lastGood = await res.text();
		if (!lastGood)
			return Response.json(
				{ error: `GitHub answered ${res?.status ?? "nothing"}` },
				{ status: 502, headers: { "Cache-Control": "no-store" } },
			);
		return new Response(lastGood, {
			headers: {
				"content-type": "application/json",
				"Cache-Control": res?.ok
					? "public, s-maxage=300, stale-while-revalidate=3600"
					: "no-store",
			},
		});
	},
} satisfies Handlers;
