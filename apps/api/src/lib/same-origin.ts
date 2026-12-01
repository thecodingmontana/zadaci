import { env } from "../env";
/**
 * A browser request sent by another site (CSRF): the session cookie would ride along, so routes
 * that change things refuse it. Same-origin requests, typed-in navigations and non-browser callers
 * (no Origin, no Sec-Fetch-Site, like tests and webhooks) pass.
 */
export function crossSite(request: Request) {
	const site = request.headers.get("sec-fetch-site");
	if (site && site !== "same-origin" && site !== "none") return true;
	const origin = request.headers.get("origin");
	// the web app proxies /api to this server, so its pages' origin is the public site's
	return (
		!!origin &&
		origin !== new URL(request.url).origin &&
		origin !== publicOrigin()
	);
}

const publicOrigin = () => {
	try {
		return new URL(env.BETTER_AUTH_URL ?? "").origin;
	} catch {
		return null;
	}
};

export const forbidden = () =>
	new Response("Cross-site requests aren't allowed", { status: 403 });
