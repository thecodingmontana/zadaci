import { ApolloLink, HttpLink } from "@apollo/client";
import { RetryLink } from "@apollo/client/link/retry";
import { getMainDefinition } from "@apollo/client/utilities";
import {
	ApolloClient,
	InMemoryCache,
	routerWithApolloClient,
} from "@apollo/client-integration-tanstack-start";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { PageFailed, PageNotFound } from "#/components/states";
import { shouldRetry } from "#/lib/retry";
import { TAB_ID } from "@zadaci/shared/lib/tab";
import { routeTree } from "./routeTree.gen";

// During SSR, ask the API directly with the visitor's cookies (the browser goes through /api).
const graphqlFetch = createIsomorphicFn()
	.server(
		(): typeof fetch =>
			(async (_input: RequestInfo | URL, init?: RequestInit) => {
				const [{ apiUrl }, { getRequestHeaders }] = await Promise.all([
					import("#/lib/api-url"),
					import("@tanstack/react-start/server"),
				]);
				const headers = new Headers(init?.headers);
				const cookie = getRequestHeaders().get("cookie");
				if (cookie) headers.set("cookie", cookie);
				return fetch(`${apiUrl()}/api/graphql`, { ...init, headers });
			}) as typeof fetch,
	)
	// the tab's id goes along, so live updates it caused itself don't make it reload
	.client(
		(): typeof fetch =>
			((input: RequestInfo | URL, init?: RequestInit) => {
				const headers = new Headers(init?.headers);
				headers.set("x-tab", TAB_ID);
				return fetch(input, { ...init, headers });
			}) as typeof fetch,
	);

export function getRouter() {
	const apolloClient = new ApolloClient({
		cache: new InMemoryCache({
			// a reaction list is always sent whole: the new one replaces the old
			typePolicies: {
				ChatMessage: { fields: { reactions: { merge: false } } },
			},
		}),
		link: ApolloLink.from([
			// a dropped connection doesn't fail the page or the edit: tried again until it's back
			new RetryLink({
				delay: { initial: 1000, max: 15_000, jitter: true },
				attempts: {
					max: Number.POSITIVE_INFINITY,
					retryIf: (error, operation) => {
						// on the server a page must render or fail now, never wait
						if (typeof window === "undefined") return false;
						const main = getMainDefinition(operation.query);
						const isEdit =
							main.kind === "OperationDefinition" &&
							main.operation === "mutation";
						const online = typeof navigator === "undefined" || navigator.onLine;
						return shouldRetry(error, isEdit, online);
					},
				},
			}),
			new HttpLink({ uri: "/api/graphql", fetch: graphqlFetch() }),
		]),
		// opening a page shows what's cached at once, then asks the server too. Reading the cache
		// alone (cache-first) left phones waiting forever on data the server-rendered page was
		// still meant to hand over: skeletons that never filled and a page that never woke up
		defaultOptions: {
			watchQuery: {
				fetchPolicy: "cache-and-network",
				nextFetchPolicy: "cache-first",
			},
		},
	});

	const router = createTanStackRouter({
		routeTree,
		context: { ...routerWithApolloClient.defaultContext },
		scrollRestoration: true,
		defaultPreload: "intent",
		defaultPreloadStaleTime: 0,
		defaultNotFoundComponent: PageNotFound,
		// a page that throws shows the "Something went wrong" state in its place
		defaultErrorComponent: PageFailed,
		// pages with a loading skeleton show it once loading passes 150ms, for at least 200ms
		defaultPendingMs: 150,
		defaultPendingMinMs: 200,
	});

	return routerWithApolloClient(router, apolloClient);
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
