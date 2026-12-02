import { authClient } from "./auth";
import { SITE_URL } from "./config";

/** A query or mutation from @zadaci/shared/graphql: its text, and what it takes and returns. */
type Operation<Result, Variables> = {
	loc?: { source: { body: string } };
	__apiType?: (variables: Variables) => Result;
};

/**
 * Runs one of the website's GraphQL operations as the signed-in person: the session cookie the
 * Expo plugin keeps rides along. Throws the server's own sentence when it refuses.
 */
export async function graphql<Result, Variables>(
	operation: Operation<Result, Variables>,
	variables?: Variables,
): Promise<Result> {
	const res = await fetch(`${SITE_URL}/api/graphql`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			cookie: await authClient.getCookie(),
		},
		credentials: "omit",
		body: JSON.stringify({ query: operation.loc?.source.body, variables }),
	});
	const json = (await res.json().catch(() => ({}))) as {
		data?: Result;
		errors?: { message: string }[];
	};
	if (json.errors?.length) throw new Error(json.errors[0].message);
	if (!json.data) throw new Error("Couldn't reach Zadaci. Try again.");
	return json.data;
}
