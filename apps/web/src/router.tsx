import type { ApolloClientIntegration } from "@apollo/client-integration-tanstack-start";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { PageFailed, PageNotFound } from "#/components/states";
import { isStaticPage } from "#/lib/static-pages";
import { routeTree } from "./routeTree.gen";

// the page this router is made for: the request's on the server, the address bar's in the browser
const firstPath = createIsomorphicFn()
	.server(async () => {
		const { getRequestUrl } = await import("@tanstack/react-start/server");
		return getRequestUrl().pathname;
	})
	.client(async () => window.location.pathname);

export async function getRouter() {
	// the landing, legal and changelog pages don't use Apollo, so they don't load it (ZAD-31)
	const staticPage = isStaticPage(await firstPath().catch(() => ""));
	const router = createTanStackRouter({
		routeTree,
		// the app's pages get apolloClient and preloadQuery from withApollo
		context: {} as ApolloClientIntegration.RouterContext,
		scrollRestoration: true,
		// a static page leaves for the app with a full load (see __root), so it preloads nothing
		defaultPreload: staticPage ? false : "intent",
		defaultPreloadStaleTime: 0,
		defaultNotFoundComponent: PageNotFound,
		// a page that throws shows the "Something went wrong" state in its place
		defaultErrorComponent: PageFailed,
		// pages with a loading skeleton show it once loading passes 150ms, for at least 200ms
		defaultPendingMs: 150,
		defaultPendingMinMs: 200,
	});

	if (staticPage) return router;
	const { withApollo } = await import("#/lib/apollo-client");
	return withApollo(router);
}

declare module "@tanstack/react-router" {
	interface Register {
		router: Awaited<ReturnType<typeof getRouter>>;
	}
}
