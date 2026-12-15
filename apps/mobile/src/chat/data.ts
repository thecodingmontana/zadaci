import type {
	DeleteMutationFnParams,
	InsertMutationFnParams,
	UpdateMutationFnParams,
} from "@tanstack/react-db";
import {
	CHAT_CHANNELS,
	CHAT_MESSAGES,
	type ChatChannel,
	type ChatMessage,
	DELETE_CHAT_MESSAGE,
	EDIT_CHAT_MESSAGE,
	FAVORITE_CHAT_CHANNEL,
	NOTIFY_CHAT_CHANNEL,
	MARK_CHAT_READ,
	PIN_CHAT_CHANNEL,
	PIN_CHAT_MESSAGE,
	REACT_TO_CHAT_MESSAGE,
	SEND_CHAT_MESSAGE,
	CHAT_UPLOAD,
	type ChatAttachment,
} from "@zadaci/shared/graphql/chat-operations";
import { graphql } from "@/lib/api";
import { sendOrQueue } from "@/lib/outbox";
import { sendToSlot } from "@/lib/upload";
import { build, byId, memo, source } from "@/lib/db";

// Chat as local collections (lib/db.ts): the workspace's conversations, and each conversation's
// messages (or a thread's replies). Sending, editing, deleting, reacting, starring, pinning and
// reading show at once and are put back by themselves if the server refuses.

/** Files picked for a message still being sent, by their address on the phone: the web preview's
 * picker hands over a Blob that the upload needs. */
export const pickedFiles = new Map<string, { uri: string; file?: Blob }>();

/** A message's files, each one still on the phone uploaded first (as the website's outbox). */
async function uploaded(
	slug: string,
	channelId: string,
	files: ChatAttachment[],
) {
	return Promise.all(
		files.map(async (a) => {
			if (/^https?:/.test(a.url)) return a;
			const { chatUpload: slot } = await graphql(CHAT_UPLOAD, {
				slug,
				channelId,
				file: !a.type.startsWith("image/"),
			});
			const res = await sendToSlot(
				slot,
				pickedFiles.get(a.url) ?? { uri: a.url },
			);
			return { ...a, url: res.secure_url, size: res.bytes ?? a.size };
		}),
	);
}

/** How many messages the server sends at a time (graphql/chat.server.ts). */
export const PAGE = 50;

function channelsSet(owner: string, slug: string) {
	const { table, stale } = source(owner, `${slug}:chat`, () =>
		graphql(CHAT_CHANNELS, { slug }),
	);
	const set = build(
		{
			channels: table(
				"channels",
				(d) => d.workspace?.chatChannels ?? [],
				byId,
				{
					onUpdate: async ({
						transaction,
					}: UpdateMutationFnParams<ChatChannel, string>) => {
						await Promise.all(
							transaction.mutations.map(({ key, changes }) => {
								const channelId = String(key);
								if (changes.favorite !== undefined)
									return graphql(FAVORITE_CHAT_CHANNEL, {
										slug,
										channelId,
										favorite: changes.favorite,
									});
								if (changes.notifyAll !== undefined)
									return graphql(NOTIFY_CHAT_CHANNEL, {
										slug,
										channelId,
										on: changes.notifyAll,
									});
								if (changes.pinnedAt !== undefined)
									return graphql(PIN_CHAT_CHANNEL, {
										slug,
										channelId,
										pinned: !!changes.pinnedAt,
									});
								if (changes.unread === 0)
									return graphql(MARK_CHAT_READ, { slug, channelId });
							}),
						);
						await set.reload();
					},
				},
			),
		},
		stale,
	);
	return set;
}

/** The workspace's conversations. */
export const chatData = (owner: string, slug: string) =>
	memo(owner, `${slug}:chat`, () => channelsSet(owner, slug));

function messagesSet(
	owner: string,
	slug: string,
	channelId: string,
	parentId?: string,
) {
	// older pages, loaded by scrolling up: kept beside the newest page the server sends each time
	const older = new Map<string, ChatMessage>();
	let noMore = false;
	const name = `${slug}:chat:${channelId}:${parentId ?? "main"}`;
	const { table, stale } = source(owner, name, async () => {
		const { chatMessages } = await graphql(CHAT_MESSAGES, {
			slug,
			channelId,
			parentId,
		});
		const latest = new Map(chatMessages.map((m) => [m.id, m]));
		return [
			...[...older.values()].filter((m) => !latest.has(m.id)),
			...chatMessages,
		];
	});
	// after a change: this conversation, its channel's list (order, unread) and, for a reply, the
	// message it answers (its reply count) all catch up
	const settle = async () => {
		await set.reload();
		void chatData(owner, slug)
			.reload()
			.catch(() => {});
		if (parentId)
			void messageData(owner, slug, channelId)
				.reload()
				.catch(() => {});
	};
	// no connection: the change is kept for later (lib/outbox.ts) and stays on screen as made
	const keep = (rows: { modified: ChatMessage }[], gone?: string[]) => {
		if (gone) messages.utils.writeDelete(gone);
		else messages.utils.writeUpsert(rows.map((r) => r.modified));
		return { refetch: false };
	};
	const messages = table("messages", (d) => d, byId, {
		onInsert: async ({
			transaction,
		}: InsertMutationFnParams<ChatMessage, string>) => {
			let queued = false;
			for (const { modified: m } of transaction.mutations)
				queued =
					(await sendOrQueue(owner, SEND_CHAT_MESSAGE, {
						slug,
						channelId,
						parentId,
						body: m.body,
						attachments: (await uploaded(slug, channelId, m.attachments)).map(
							({ seconds, ...a }) => (seconds == null ? a : { ...a, seconds }),
						),
						mentionIds: m.mentions,
						shares: m.shares,
						// the server keeps it, so a retried send doesn't post twice
						clientId: m.id,
					})) === "queued" || queued;
			if (queued) return keep(transaction.mutations);
			await settle();
		},
		onUpdate: async ({
			transaction,
		}: UpdateMutationFnParams<ChatMessage, string>) => {
			let queued = false;
			for (const {
				key,
				changes,
				modified,
				metadata,
			} of transaction.mutations) {
				const id = String(key);
				const emoji = (metadata as { emoji?: string } | undefined)?.emoji;
				const sent = emoji
					? await sendOrQueue(owner, REACT_TO_CHAT_MESSAGE, { slug, id, emoji })
					: changes.pinned !== undefined
						? await sendOrQueue(owner, PIN_CHAT_MESSAGE, {
								slug,
								id,
								pinned: !!changes.pinned,
							})
						: changes.body !== undefined
							? await sendOrQueue(owner, EDIT_CHAT_MESSAGE, {
									slug,
									id,
									body: modified.body,
									mentionIds: modified.mentions,
									shares: modified.shares,
								})
							: "sent";
				queued = sent === "queued" || queued;
			}
			if (queued) return keep(transaction.mutations);
			await settle();
		},
		onDelete: async ({
			transaction,
		}: DeleteMutationFnParams<ChatMessage, string>) => {
			let queued = false;
			for (const { key } of transaction.mutations) {
				older.delete(String(key));
				queued =
					(await sendOrQueue(owner, DELETE_CHAT_MESSAGE, {
						slug,
						id: String(key),
					})) === "queued" || queued;
			}
			if (queued)
				return keep(
					[],
					transaction.mutations.map((m) => String(m.key)),
				);
			await settle();
		},
	});
	const set = build({ messages }, stale);
	return {
		...set,
		get noMore() {
			return noMore;
		},
		/** Scrolling up: the page before the oldest message shown. */
		loadEarlier: async () => {
			if (noMore) return;
			const oldest = messages.toArray
				.map((m) => m.createdAt)
				.sort()
				.at(0);
			const { chatMessages } = await graphql(CHAT_MESSAGES, {
				slug,
				channelId,
				parentId,
				before: oldest,
			});
			if (chatMessages.length < PAGE) noMore = true;
			for (const m of chatMessages) older.set(m.id, m);
			await set.reload();
		},
	};
}

/** A conversation's messages, or (with parentId) a thread's replies. */
export const messageData = (
	owner: string,
	slug: string,
	channelId: string,
	parentId?: string,
) =>
	memo(owner, `${slug}:chat:${channelId}:${parentId ?? "main"}`, () =>
		messagesSet(owner, slug, channelId, parentId),
	);

/** Toggles your reaction on a message: shown at once. */
export function react(
	c: ReturnType<typeof messageData>,
	m: ChatMessage,
	emoji: string,
	myName: string,
) {
	return c.messages.update(m.id, { metadata: { emoji } }, (d) => {
		const r = d.reactions.find((x) => x.emoji === emoji);
		if (r?.mine) {
			r.count -= 1;
			r.mine = false;
			r.names = r.names.filter((n) => n !== myName);
			if (!r.count) d.reactions = d.reactions.filter((x) => x.emoji !== emoji);
		} else if (r) {
			r.count += 1;
			r.mine = true;
			r.names.push(myName);
		} else d.reactions.push({ emoji, count: 1, mine: true, names: [myName] });
	});
}
