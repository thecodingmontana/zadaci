import { TAB_ID } from "@zadaci/shared/lib/tab";
import { authClient } from "./auth";
import { SITE_URL } from "./config";

export const OFFLINE =
	"You're offline, or Zadaci can't be reached. Check your connection and pull to refresh.";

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
	const query = operation.loc?.source.body ?? "";
	const res = await fetch(`${SITE_URL}/api/graphql`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			cookie: await authClient.getCookie(),
			// so a live update this phone caused itself doesn't make it reload (lib/live.ts)
			"x-tab": TAB_ID,
		},
		credentials: "omit",
		body: JSON.stringify({ query, variables }),
	}).catch(() => {
		// no connection (or DNS down): a sentence, not "java.net.UnknownHostException…"; an edit
		// carries what it sent, so lib/outbox.ts can keep it for later
		throw Object.assign(new Error(OFFLINE), {
			op: /^\s*mutation\b/m.test(query) ? { query, variables } : undefined,
		});
	});
	const json = (await res.json().catch(() => ({}))) as {
		data?: Result;
		errors?: { message: string; extensions?: { code?: string } }[];
	};
	// the code rides along for callers that tell refusals apart (CONFLICT, FORBIDDEN…)
	if (json.errors?.length)
		throw Object.assign(new Error(json.errors[0].message), {
			code: json.errors[0].extensions?.code,
		});
	if (!json.data) throw new Error("Couldn't reach Zadaci. Try again.");
	return json.data;
}
