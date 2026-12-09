import { createError } from "evlog";
import { createSign } from "node:crypto";
import { env } from "../env";
import { log } from "../evlog";

/**
 * Android app notifications through Firebase Cloud Messaging (HTTP v1). The
 * service account JSON (Firebase → Project settings → Service accounts) is in
 * FIREBASE_SERVICE_ACCOUNT; without it, app pushes are skipped.
 */

type Account = {
	project_id: string;
	client_email: string;
	private_key: string;
};

function account(): Account | null {
	const raw = env.FIREBASE_SERVICE_ACCOUNT;
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw) as Account;
		return parsed.project_id && parsed.client_email && parsed.private_key
			? parsed
			: null;
	} catch {
		return null;
	}
}

export const fcmReady = () => account() !== null;

let cached: { token: Promise<string>; until: number } | null = null;

/**
 * A Google OAuth token for FCM. The request itself is kept, so a burst of
 * pushes (a weekly summary on a cold start) shares one, not one each.
 */
function accessToken(sa: Account) {
	if (cached && cached.until > Date.now()) return cached.token;
	const asked = requestToken(sa);
	const entry = {
		token: asked.then((t) => t.token),
		// until Google says how long it lasts
		until: Number.POSITIVE_INFINITY,
	};
	cached = entry;
	asked.then(
		(t) => {
			entry.until = Date.now() + (t.expiresIn - 120) * 1000;
		},
		// a failed request isn't kept: the next push asks again
		() => {
			if (cached === entry) cached = null;
		},
	);
	return entry.token;
}

/** A JWT signed with the service account, exchanged for a token. */
async function requestToken(sa: Account) {
	const now = Math.floor(Date.now() / 1000);
	const part = (value: object) =>
		Buffer.from(JSON.stringify(value)).toString("base64url");
	const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({
		iss: sa.client_email,
		scope: "https://www.googleapis.com/auth/firebase.messaging",
		aud: "https://oauth2.googleapis.com/token",
		iat: now,
		exp: now + 3600,
	})}`;
	const signature = createSign("RSA-SHA256")
		.update(unsigned)
		.sign(sa.private_key, "base64url");
	const res = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
			assertion: `${unsigned}.${signature}`,
		}),
	});
	if (!res.ok)
		throw createError(`Google sign-in for FCM answered ${res.status}`);
	const body = (await res.json()) as {
		access_token: string;
		expires_in: number;
	};
	return { token: body.access_token, expiresIn: body.expires_in };
}

export type FcmMessage = {
	title: string;
	body?: string;
	url: string;
	tag?: string;
	/** the app's Android channel (mention, assign, comment, due); 'general' when not said */
	kind?: string;
	/** a line under the app's name, e.g. "mentioned you in #design" */
	subtitle?: string;
	/** notifications with the same group stack together (a chat's messages) */
	group?: string;
	/** the app's buttons on it: chat (Reply, Mark as read), comment (Reply…), task (Mark done…) */
	category?: "chat" | "comment" | "task" | "timer" | "timerStopped";
	/** stays in the bar until replaced (a running timer) */
	sticky?: boolean;
	/** what those buttons need (the workspace, the chat or task, the notification) */
	data?: Record<string, string>;
};

/** Sends to one app install; 'gone' when FCM no longer knows the token. */
export async function sendFcm(
	token: string,
	message: FcmMessage,
): Promise<"sent" | "gone" | "failed"> {
	const sa = account();
	if (!sa) return "failed";
	const res = await fetch(
		`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
		{
			method: "POST",
			headers: {
				authorization: `Bearer ${await accessToken(sa)}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				message: {
					token,
					// data only: the app draws it (expo-notifications), with its buttons; the keys
					// are the ones it reads, and `body` is the JSON the app gets as the data
					data: fcmData(message),
					android: { priority: "high", ttl: "86400s" },
				},
			}),
		},
	);
	if (res.ok) return "sent";
	const error = (await res.json().catch(() => null)) as FcmError;
	if (fcmGone(res.status, error)) return "gone";
	// anything else (a message FCM didn't like, a hiccup) keeps the device
	log.error({
		push: {
			host: "fcm.googleapis.com",
			status: res.status,
			body: String(error?.error?.message ?? "").slice(0, 200),
		},
	});
	return "failed";
}

/** The data-only message for the app (expo-notifications' Android payload keys). */
export function fcmData(message: FcmMessage) {
	const data: Record<string, string> = {
		title: message.title,
		message: message.body ?? "",
		channelId: message.kind ?? "general",
		body: JSON.stringify({ ...message.data, url: message.url }),
	};
	if (message.tag) data.tag = message.tag;
	if (message.subtitle) data.subtitle = message.subtitle;
	if (message.group) data.threadIdentifier = message.group;
	if (message.category) data.categoryId = message.category;
	if (message.sticky) data.sticky = "true";
	return data;
}

type FcmError = {
	error?: { message?: string; details?: Array<{ errorCode?: string }> };
} | null;

/**
 * Whether FCM says this install is gone for good: unregistered, or a token it
 * can't read. A 400 alone isn't enough: a message it rejects is a 400 too,
 * and forgetting the phone for that would silence every push after it.
 */
export function fcmGone(status: number, error: FcmError) {
	const codes = error?.error?.details?.map((d) => d.errorCode) ?? [];
	if (status === 404 || codes.includes("UNREGISTERED")) return true;
	return (
		status === 400 &&
		codes.includes("INVALID_ARGUMENT") &&
		/registration token/i.test(error?.error?.message ?? "")
	);
}

/** The phone app's devices are stored with the browsers', marked by this prefix. */
export const FCM_PREFIX = "fcm:";
