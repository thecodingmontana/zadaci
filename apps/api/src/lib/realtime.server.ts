import { createError } from "evlog";
import { waitUntil } from "@vercel/functions";
import { eq } from "drizzle-orm";
import { type DocumentNode, getOperationAST, Kind } from "graphql";
import { db, tables } from "@zadaci/db";
import { env } from "../env";
import { log } from "../evlog";

// Live updates: after anything changes in a workspace, everyone who has it open is told "something
// changed" over Supabase Realtime, and their browser refreshes what's on screen through the app's
// own signed-in API. The message carries no data, only which workspace changed.

// only a real project address counts (a pulled "Sensitive" Vercel variable comes back as a placeholder)
const url = () => {
	const value = env.SUPABASE_URL?.trim().replace(/\/$/, "");
	return value?.startsWith("https://") ? value : undefined;
};
const key = () => env.SUPABASE_ANON_KEY;
/**
 * Private channels: browsers join with a signed-in token and Supabase checks membership
 * (migration realtime_private_channels). Turned on with REALTIME_PRIVATE=1 once Supabase trusts
 * Zadaci's tokens; the server then sends with the secret key, which never leaves the server.
 */
const secretKey = () =>
	env.REALTIME_PRIVATE === "1"
		? env.SUPABASE_SECRET_KEY?.trim() || undefined
		: undefined;

/** The settings the browser needs to listen (null when Supabase isn't set up). */
export const realtimeConfig = () => {
	const u = url();
	const k = key();
	return u && k ? { url: u, anonKey: k, private: !!secretKey() } : null;
};

/**
 * Tells everyone viewing this workspace to refresh. Never slows down or fails the change itself.
 * `from` is the tab that made the change: it already shows it, so it skips the refresh.
 */
export function announceChange(slug: string, from?: string | null) {
	if (!url() || !key() || !slug) return;
	const send = (async () => {
		const [ws] = await db
			.select({ id: tables.workspace.id })
			.from(tables.workspace)
			.where(eq(tables.workspace.slug, slug));
		if (!ws) return;
		const res = await fetch(`${url()}/realtime/v1/api/broadcast`, {
			method: "POST",
			headers: {
				apikey: secretKey() ?? (key() as string),
				authorization: `Bearer ${secretKey() ?? key()}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				messages: [
					{
						topic: `ws:${ws.id}`,
						event: "changed",
						payload: from ? { from } : {},
						private: !!secretKey(),
					},
				],
			}),
			signal: AbortSignal.timeout(4000),
		});
		// a refused send (a wrong or missing key) would otherwise fail without a trace
		if (!res.ok) throw createError(`Supabase answered ${res.status}`);
	})().catch((error) =>
		log.warn({ realtime: "couldn't announce a change", error: String(error) }),
	);
	waitUntil(send);
}

/**
 * A chat change: the conversation's open pages reload it, and everyone in the workspace gets a
 * nudge to refresh their unread counts. Only ids travel, never what was written.
 */
export function announceChat(
	workspaceId: string,
	channelId: string,
	payload: { type: string; id: string },
	from?: string | null,
) {
	if (!url() || !key()) return;
	const send = fetch(`${url()}/realtime/v1/api/broadcast`, {
		method: "POST",
		headers: {
			apikey: secretKey() ?? (key() as string),
			authorization: `Bearer ${secretKey() ?? key()}`,
			"content-type": "application/json",
		},
		body: JSON.stringify({
			messages: [
				{
					topic: `chat:${channelId}`,
					event: "message",
					payload: { ...payload, from },
					private: !!secretKey(),
				},
				{
					topic: `ws:${workspaceId}`,
					event: "chat",
					payload: { channelId, from },
					private: !!secretKey(),
				},
			],
		}),
		signal: AbortSignal.timeout(4000),
	})
		.then((res) => {
			if (!res.ok) throw createError(`Supabase answered ${res.status}`);
		})
		.catch((error) =>
			log.warn({
				realtime: "couldn't announce a chat change",
				error: String(error),
			}),
		);
	waitUntil(send);
}

/** The workspace a mutation changed: its fields' `slug` argument, as written or as a variable. */
// changes nobody else sees (your favourites, a running timer) or that save nothing (signing an
// upload): announcing them would make every teammate's page reload for nothing
const UNSEEN = new Set([
	"attachmentUpload",
	"noteCoverUpload",
	"chatUpload",
	"toggleFavorite",
	"toggleTaskFavorite",
	"toggleNoteFavorite",
	"toggleBookmarkFavorite",
	"startTimer",
]);

export function mutationSlugs(
	document: DocumentNode,
	variables: Record<string, unknown> | null | undefined,
	operationName?: string | null,
) {
	const op = getOperationAST(document, operationName);
	if (op?.operation !== "mutation") return [];
	const slugs = new Set<string>();
	for (const field of op.selectionSet.selections) {
		if (field.kind !== Kind.FIELD) continue;
		// chat sends its own, narrower updates (announceChat): a message mustn't reload every page
		if (field.name.value.includes("Chat")) continue;
		if (UNSEEN.has(field.name.value)) continue;
		const arg = field.arguments?.find((a) => a.name.value === "slug")?.value;
		const value =
			arg?.kind === Kind.STRING
				? arg.value
				: arg?.kind === Kind.VARIABLE
					? variables?.[arg.name.value]
					: undefined;
		if (typeof value === "string") slugs.add(value);
	}
	return [...slugs];
}
