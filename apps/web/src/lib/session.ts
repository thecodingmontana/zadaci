import { createServerFn } from "@tanstack/react-start";
import { createError } from "evlog";
import {
	getCookie,
	getRequestHeaders,
	setResponseHeader,
} from "@tanstack/react-start/server";
import type { Session } from "@zadaci/shared/lib/session";
import { env } from "#/env";

/** Where the server reaches the API (the browser uses /api, proxied to the same place). Read at
 * call time: this file is also bundled for the browser, where server settings can't be read. */
export const apiUrl = () => env.API_URL.replace(/\/$/, "");

/** Asks the GraphQL API as the visitor (their cookies go along); refreshed cookies come back. */
async function gql<T>(query: string, variables?: object): Promise<T> {
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	const cookie = getRequestHeaders().get("cookie");
	if (cookie) headers.cookie = cookie;
	const res = await fetch(`${apiUrl()}/api/graphql`, {
		method: "POST",
		headers,
		body: JSON.stringify({ query, variables }),
	});
	const cookies = res.headers.getSetCookie();
	if (cookies.length) setResponseHeader("set-cookie", cookies);
	setResponseHeader("cache-control", "no-store");
	const { data, errors } = (await res.json()) as {
		data?: Record<string, unknown>;
		errors?: { message: string; extensions?: { code?: string } }[];
	};
	if (!data)
		throw createError({
			message: errors?.[0]?.message ?? "The API didn't answer",
			status: res.status >= 400 ? res.status : 502,
			why: `A GraphQL request got no data from the API (status ${res.status})`,
			fix: "Check that the API is up and API_URL points at it",
		});
	return Object.values(data)[0] as T;
}

// Only the user goes to the client; the session token must stay in the HttpOnly cookie.
export const getSession = createServerFn({ method: "GET" }).handler(() =>
	gql<Session>("{ viewer }"),
);

// Read during SSR so a collapsed sidebar doesn't flash open on reload.
export const getSidebarOpen = createServerFn({ method: "GET" }).handler(
	() => getCookie("sidebar_state") !== "false",
);

/** Which email a sign-in link signs into, for the confirm page (null when it's used up or expired). */
export const getSignInLinkEmail = createServerFn({ method: "GET" })
	.validator((token: unknown) =>
		typeof token === "string" ? token.slice(0, 200) : "",
	)
	.handler(({ data: token }) =>
		token
			? gql<string | null>(
					"query($token: String!) { signInLinkEmail(token: $token) }",
					{ token },
				)
			: null,
	);
