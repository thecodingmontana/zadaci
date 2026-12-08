import { eq, inArray } from "drizzle-orm";
import * as webpush from "web-push";
import { db, tables } from "@zadaci/db";
import { env } from "../env";
import { log } from "../evlog";
import { FCM_PREFIX, type FcmMessage, fcmReady, sendFcm } from "./fcm.server";

// Push to the browsers people turned on in Settings → Push (web push; the service worker,
// public/sw.js, shows each message and opens its link when tapped) and to the phone app
// (Firebase Cloud Messaging; stored with the browsers, the endpoint marked "fcm:").

const publicKey = env.VAPID_PUBLIC_KEY;
const privateKey = env.VAPID_PRIVATE_KEY;
// No keys (local setups, tests): pushes are skipped, like emails without a Resend key.
const ready = !!(publicKey && privateKey);
// push services want a contact; an http://localhost site URL would be refused, so use the mail sender
if (ready)
	webpush.setVapidDetails(
		"mailto:noreply@thegoodslab.tech",
		publicKey,
		privateKey,
	);

export const pushPublicKey = () => (ready ? (publicKey ?? null) : null);

export type PushMessage = {
	userId: string;
	title: string;
	body?: string;
	url: string;
	/** a repeat with the same tag replaces the earlier notification instead of stacking */
	tag?: string;
	/** the phone app's Android channel (mention, assign, comment, due), so each can be muted */
	kind?: string;
	/** the phone app only, never browsers (the timer in the notification bar) */
	appOnly?: boolean;
} & Pick<FcmMessage, "subtitle" | "group" | "category" | "data" | "sticky">;

/** Sends each message to every device of its person; forgets devices the browser dropped. */
export async function sendPushes(messages: PushMessage[]) {
	if (!(ready || fcmReady()) || !messages.length) return 0;
	const subs = await db
		.select()
		.from(tables.push_subscription)
		.where(
			inArray(tables.push_subscription.user_id, [
				...new Set(messages.map((m) => m.userId)),
			]),
		);
	let sent = 0;
	await Promise.allSettled(
		messages.flatMap(({ userId, appOnly, ...message }) =>
			subs
				.filter(
					(s) =>
						s.user_id === userId &&
						(!appOnly || s.endpoint.startsWith(FCM_PREFIX)),
				)
				.map(async (s) => {
					if (s.endpoint.startsWith(FCM_PREFIX)) {
						const result = await sendFcm(
							s.endpoint.slice(FCM_PREFIX.length),
							message,
						);
						if (result === "sent") sent++;
						// uninstalled, or the token was replaced: forget this phone
						if (result === "gone")
							await db
								.delete(tables.push_subscription)
								.where(eq(tables.push_subscription.id, s.id));
						return;
					}
					if (!ready) return;
					// the browser's service worker shows title, body, url and tag
					const webMessage = {
						title: message.title,
						body: message.body,
						url: message.url,
						tag: message.tag,
					};
					try {
						await webpush.sendNotification(
							{
								endpoint: s.endpoint,
								keys: { p256dh: s.p256dh, auth: s.auth },
							},
							JSON.stringify(webMessage),
							{ TTL: 86_400 },
						);
						sent++;
					} catch (error) {
						const { statusCode, body } = error as {
							statusCode?: number;
							body?: string;
						};
						log.error({
							push: {
								host: new URL(s.endpoint).host,
								status: statusCode ?? (error as Error).message,
								body: String(body ?? "").slice(0, 200),
							},
						});
						// 404/410: the person unsubscribed or reinstalled; the endpoint is gone for good
						if (statusCode === 404 || statusCode === 410)
							await db
								.delete(tables.push_subscription)
								.where(eq(tables.push_subscription.id, s.id));
					}
				}),
		),
	);
	return sent;
}
