import { createError } from "evlog";
import { AsyncLocalStorage } from "node:async_hooks";
import { waitUntil } from "@vercel/functions";
import { inArray } from "drizzle-orm";
import { createElement, type ReactElement } from "react";
import { Resend } from "resend";
import { SUPPORT_EMAIL } from "@zadaci/shared/lib/seo";
import { db, tables } from "@zadaci/db";
import { PREF_DEFAULTS } from "@zadaci/shared/lib/preferences";
import { type PushMessage, sendPushes } from "./push.server";
import { SITE_URL } from "@zadaci/shared/lib/seo";
import { env } from "../env";
import { log } from "../evlog";

const FROM = "Team Zadaci <noreply@thegoodslab.tech>";

// No key (local setups, tests): emails are logged and skipped instead of sent.
const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

/** Sends one email; returns false instead of throwing so a mail outage never fails the action. */
export async function sendEmail(
	to: string,
	subject: string,
	react: ReactElement,
	/** for notification and digest emails: where to turn them off (mail apps show an Unsubscribe link) */
	unsubscribeUrl?: string,
	/** who a reply goes to (feedback: the person who sent it); support by default */
	replyTo = SUPPORT_EMAIL,
) {
	if (!resend) {
		log.info({ email: { skipped: "RESEND_API_KEY not set", subject, to } });
		return false;
	}
	try {
		// loaded on the first email, not at cold start: @react-email is the slowest import we have
		const { render } = await import("@react-email/components");
		const [html, text] = await Promise.all([
			render(react),
			render(react, { plainText: true }),
		]);
		const { error } = await resend.emails.send({
			from: FROM,
			to,
			subject,
			html,
			text,
			// replies reach a person, and mail apps can offer Unsubscribe; both help keep us out of spam
			replyTo,
			...(unsubscribeUrl && {
				headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
			}),
		});
		if (error) throw createError(error.message);
		return true;
	} catch (error) {
		log.error({ email: { subject, to, error: (error as Error).message } });
		return false;
	}
}

export function sendInviteEmails(
	workspace: { name: string },
	sender: string,
	invites: { id: string; email: string; role: string }[],
) {
	// Each email links to its own invite, which only works for that address, never the
	// shared workspace code (anyone holding that joins as a member).
	const appUrl = (env.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, "");
	return Promise.all(
		invites.map(async (invite) =>
			sendEmail(
				invite.email,
				`${sender} invited you to ${workspace.name} on Zadaci`,
				createElement((await import("../emails/workspace-invite")).default, {
					sender,
					workspace: workspace.name,
					role: invite.role,
					link: `${appUrl}/join/${invite.id}`,
					baseUrl: SITE_URL,
				}),
			),
		),
	);
}

// ---- notification emails and pushes (mentions, assignments, comments) ----

/** The setting each notification type answers to, per channel; other types send nothing. */
const CHANNEL_KEY = {
	email: {
		mention: "email_mention",
		assign: "email_assign",
		comment: "email_comment",
	},
	push: {
		mention: "push_mention",
		assign: "push_assign",
		comment: "push_comment",
	},
} as const satisfies Record<
	string,
	Record<string, keyof typeof PREF_DEFAULTS.notif>
>;

/** Which setting decides this email or push, or null when it shouldn't be sent at all. */
export function notifKey(
	channel: keyof typeof CHANNEL_KEY,
	row: { type: string; user_id: string; actor_id?: string | null },
	prefs: unknown,
) {
	const key = (
		CHANNEL_KEY[channel] as Record<string, keyof typeof PREF_DEFAULTS.notif>
	)[row.type];
	if (!key || row.actor_id === row.user_id) return null;
	const chosen = (prefs as { notif?: Record<string, boolean> } | null)?.notif?.[
		key
	];
	return (chosen ?? PREF_DEFAULTS.notif[key]) ? key : null;
}

// Emails and pushes wait, not yet started, until the request's work is done, then go out
// together: each request its own queue, and only for notifications that were really saved.
type Send = { notificationIds: string[]; start: () => Promise<unknown> };
const requestQueue = new AsyncLocalStorage<Send[]>();

/** Runs `work` with its own queue, then sends what it queued. */
export async function withEmails<T>(work: () => Promise<T>): Promise<T> {
	const queue: Send[] = [];
	const result = await requestQueue.run(queue, work);
	await send(queue);
	return result;
}

/** Runs `start` once this request's changes are saved (with its emails), or right away outside one. */
export function afterRequest(start: () => Promise<unknown>) {
	const queue = requestQueue.getStore();
	if (queue) queue.push({ notificationIds: [], start });
	else waitUntil(start());
}

/** Capped so sends can't hang the request. */
async function send(queue: Send[], limitMs = 3000) {
	if (!queue.length) return;
	// a change that rolled back took its notifications with it: nothing goes out for those
	const ids = queue.flatMap((s) => s.notificationIds);
	const saved = new Set(
		ids.length
			? (
					await db
						.select({ id: tables.notification.id })
						.from(tables.notification)
						.where(inArray(tables.notification.id, ids))
				).map((r) => r.id)
			: [],
	);
	const all = Promise.allSettled(
		queue
			.filter((s) => s.notificationIds.every((id) => saved.has(id)))
			.map((s) => s.start()),
	);
	// on Vercel, sends still going after the cap finish after the response instead of being dropped
	waitUntil(all);
	await Promise.race([all, new Promise((r) => setTimeout(r, limitMs))]);
}

/**
 * A notification as a push: a chat message reads as a chat app's (the sender, then the message,
 * stacked by conversation), and each kind gets the buttons that make sense on it.
 */
export function phonePush(
	row: NotificationRow,
	p: {
		userId: string;
		slug: string;
		title: string;
		actor?: string | null;
		body: string;
		url: string;
		/** a chat message's thread (the message itself when it isn't a reply) */
		thread?: string;
		/** the notification row exists (so Mark as read can mark it) */
		saved: boolean;
	},
): PushMessage {
	const data: Record<string, string> = { slug: p.slug };
	if (p.saved) data.notificationId = row.id;
	const base = {
		userId: p.userId,
		body: p.body,
		url: p.url,
		kind: row.type,
		data,
	};
	if (row.chat_channel_id) {
		data.channelId = row.chat_channel_id;
		// a reply goes into the thread only when the message was in one
		if (p.thread && p.thread !== row.chat_message_id) data.parentId = p.thread;
		return {
			...base,
			title: p.actor ?? p.title,
			subtitle: row.text,
			group: row.chat_channel_id,
			category: "chat",
		};
	}
	if (row.task_id) data.taskId = row.task_id;
	return {
		...base,
		title: p.title,
		tag: row.task_id ?? undefined,
		category: !row.task_id
			? undefined
			: row.type === "assign"
				? "task"
				: "comment",
	};
}

type NotificationRow = {
	id: string;
	user_id: string;
	workspace_id: string;
	actor_id?: string | null;
	type: string;
	text: string;
	snippet?: string | null;
	project_id?: string | null;
	task_id?: string | null;
	chat_channel_id?: string | null;
	chat_message_id?: string | null;
};

/**
 * Queues an email and a push for each notification, as far as its recipient asked for them.
 * `pushOnly`: a phone push and nothing else, for rows that aren't saved (a chat's later messages).
 */
export async function queueNotifications(
	rows: NotificationRow[],
	{ pushOnly = false } = {},
) {
	const wanted = rows.filter(
		(r) => r.type in CHANNEL_KEY.email && r.actor_id !== r.user_id,
	);
	if (!wanted.length) return;
	const ids = (list: (string | null | undefined)[]) => [
		...new Set(list.filter((x): x is string => !!x)),
	];
	const chatIds = ids(wanted.map((r) => r.chat_message_id));
	const [people, workspaces, tasks, messages] = await Promise.all([
		db
			.select({
				id: tables.user.id,
				name: tables.user.name,
				email: tables.user.email,
				prefs: tables.user.preferences,
			})
			.from(tables.user)
			.where(
				inArray(
					tables.user.id,
					ids(wanted.flatMap((r) => [r.user_id, r.actor_id])),
				),
			),
		db
			.select({
				id: tables.workspace.id,
				slug: tables.workspace.slug,
				name: tables.workspace.name,
			})
			.from(tables.workspace)
			.where(
				inArray(tables.workspace.id, ids(wanted.map((r) => r.workspace_id))),
			),
		ids(wanted.map((r) => r.task_id)).length
			? db
					.select({ id: tables.task.id, name: tables.task.name })
					.from(tables.task)
					.where(inArray(tables.task.id, ids(wanted.map((r) => r.task_id))))
			: Promise.resolve([]),
		// a reply from the notification goes where the message is (its thread, if it's in one)
		chatIds.length
			? db
					.select({
						id: tables.chat_message.id,
						parentId: tables.chat_message.parent_id,
					})
					.from(tables.chat_message)
					.where(inArray(tables.chat_message.id, chatIds))
			: Promise.resolve([]),
	]);
	const threadOf = new Map(messages.map((m) => [m.id, m.parentId ?? m.id]));
	const person = new Map(people.map((p) => [p.id, p]));
	const space = new Map(workspaces.map((w) => [w.id, w]));
	const taskName = new Map(tasks.map((t) => [t.id, t.name]));
	const appUrl = (env.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, "");
	const queue = requestQueue.getStore();
	const pending = queue ?? [];
	const pushes: PushMessage[] = [];
	const pushed: string[] = [];
	for (const row of wanted) {
		const to = person.get(row.user_id);
		const ws = space.get(row.workspace_id);
		if (!to || !ws) continue;
		const actor = row.actor_id ? person.get(row.actor_id)?.name : null;
		const about = row.task_id ? taskName.get(row.task_id) : null;
		const headline = `${actor ?? "Someone"} ${row.text}${about ? ` “${about}”` : ""}`;
		const link =
			row.task_id && row.project_id
				? `${appUrl}/w/${ws.slug}/p/${row.project_id}?task=${row.task_id}`
				: row.chat_channel_id
					? `${appUrl}/w/${ws.slug}/chat?c=${row.chat_channel_id}${row.chat_message_id ? `&m=${row.chat_message_id}` : ""}`
					: `${appUrl}/w/${ws.slug}/notifications`;
		if (notifKey("push", row, to.prefs)) {
			if (!pushOnly) pushed.push(row.id);
			pushes.push(
				phonePush(row, {
					userId: to.id,
					slug: ws.slug,
					title: headline,
					actor,
					body: row.snippet ?? ws.name,
					url: link,
					thread: row.chat_message_id
						? threadOf.get(row.chat_message_id)
						: undefined,
					saved: !pushOnly,
				}),
			);
		}
		if (!pushOnly && notifKey("email", row, to.prefs))
			pending.push({
				notificationIds: [row.id],
				start: async () =>
					sendEmail(
						to.email,
						headline,
						createElement((await import("../emails/notification")).default, {
							headline,
							snippet: row.snippet,
							workspace: ws.name,
							link,
							settingsLink: `${appUrl}/w/${ws.slug}/settings?sec=notif-email`,
							baseUrl: SITE_URL,
						}),
						`${appUrl}/w/${ws.slug}/settings?sec=notif-email`,
					),
			});
	}
	if (pushes.length)
		pending.push({ notificationIds: pushed, start: () => sendPushes(pushes) });
	// not inside a request (a script): send now
	if (!queue) await send(pending);
}
