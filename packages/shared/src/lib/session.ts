/**
 * What the API's `viewer` GraphQL query returns: the signed-in user as JSON, or null when
 * signed out. The web app reads it; apps/api/src/graphql/session.server.ts checks at compile
 * time that Better Auth's user still has every field here.
 */
export type ViewerUser = {
	id: string;
	name: string;
	email: string;
	emailVerified: boolean;
	image?: string | null;
	twoFactorEnabled?: boolean | null;
	whatsNewLastSeenVersion?: string | null;
	createdAt: string;
	updatedAt: string;
};

export type Session = { user: ViewerUser } | null;

/** better-auth resolves with `{ error }` instead of rejecting; this rejects so toast.promise sees it. */
export async function unwrap<T>(
	call: Promise<{ data: T; error: { message?: string } | null }>,
): Promise<T> {
	const { data, error } = await call;
	if (error) throw new Error(error.message ?? "Something went wrong");
	return data;
}
