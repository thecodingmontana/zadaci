import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import type { GraphQLContext } from "./schema.server";

// Who's signed in (as JSON: its shape is Session in apps/api/src/types.ts) and the sign-in
// confirm page's email.
export const sessionTypeDefs = /* GraphQL */ `
	type Query {
		"the signed-in user (as JSON); null when signed out"
		viewer: JSON
		"which email a sign-in link signs into; null when it's used up or expired"
		signInLinkEmail(token: String!): String
	}
`;

export const sessionResolvers = {
	Query: {
		// the session token stays in the HttpOnly cookie: only the user goes out
		viewer: (_: unknown, __: unknown, ctx: GraphQLContext) =>
			ctx.user && { user: ctx.user },
		// links are stored as `magic-link:` + base64url(sha256(token)), so the token is never kept
		signInLinkEmail: async (_: unknown, { token }: { token: string }) => {
			const hashed = createHash("sha256")
				.update(token.slice(0, 200))
				.digest("base64url");
			const [row] = await db
				.select({ value: tables.verification.value })
				.from(tables.verification)
				.where(
					and(
						eq(tables.verification.identifier, `magic-link:${hashed}`),
						gt(tables.verification.expiresAt, new Date()),
					),
				);
			try {
				return (
					(JSON.parse(row?.value ?? "") as { email?: string }).email ?? null
				);
			} catch {
				return null;
			}
		},
	},
};
