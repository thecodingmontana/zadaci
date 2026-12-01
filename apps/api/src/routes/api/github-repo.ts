import type { Handlers } from "../handler";
import { REPO_URL } from "@zadaci/shared/lib/seo";
import { fetchRepoStats } from "@zadaci/shared/lib/github-repo";

// The repo's stars and forks for the landing page's "Star on GitHub" buttons, and nothing else.
// Cached at the edge for an hour; a failed lookup only for a minute.
/** /api/github-repo */
export const handlers = {
	GET: async () => {
		const stats = await fetchRepoStats(REPO_URL);
		return Response.json(stats, {
			headers: {
				"Cache-Control":
					stats.stars === null
						? "public, s-maxage=60"
						: "public, s-maxage=3600, stale-while-revalidate=86400",
			},
		});
	},
} satisfies Handlers;
