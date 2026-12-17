import { createError } from "evlog";
import { GraphQLError } from "graphql";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { db, tables } from "@zadaci/db";
import { safePath } from "@zadaci/shared/lib/next-path";
import { openKey, sealKey } from "./ai/keys.server";
import { auth, MCP_RESOURCE } from "./auth";
import { env } from "../env";
import { requestLog } from "../evlog";

// "Connect Invloo" (the invoicing app): someone signs in to Invloo once (Settings → Connected
// apps), and Zadaci keeps the tokens sealed like the GitHub connection's. With them it calls
// Invloo's MCP tools as that person, so Invloo checks their Invloo role. Zadaci only makes draft
// invoices: Invloo sends them, and no money ever moves through Zadaci.
// Off until INVLOO_URL is set (Invloo's site, e.g. https://invloo.thegoodslab.tech).

export const ORIGIN = new URL(MCP_RESOURCE).origin;
const CALLBACK = `${ORIGIN}/api/invloo/callback`;
const SCOPES = "profile email offline_access";
const STATE_TTL = 10 * 60 * 1000;

/** Swappable in tests, so they can stand in for Invloo. */
export const io = {
	fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init),
};

export const invlooUrl = () => env.INVLOO_URL?.replace(/\/$/, "") || null;

/** Codes and tokens go to Invloo only over https (plain http only to this machine, for tests). */
function secure(url: string) {
	const u = new URL(url);
	if (
		u.protocol !== "https:" &&
		!(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))
	)
		throw createError({
			message: "Invloo must be reached over https",
			status: 502,
			why: `${u.origin} isn't https`,
			fix: "Set INVLOO_URL to Invloo's https address",
		});
	return url;
}
export const invlooReady = () => !!invlooUrl();

function base() {
	const url = invlooUrl();
	if (!url)
		throw createError({
			message: "Invloo isn't set up",
			status: 404,
			why: "INVLOO_URL is missing",
			fix: "Set INVLOO_URL to Invloo's site to turn the Invloo connection on",
		});
	return secure(url);
}
const mcpUrl = () => `${base()}/api/mcp`;

type Meta = {
	issuer: string;
	authorization_endpoint: string;
	token_endpoint: string;
	registration_endpoint?: string;
	revocation_endpoint?: string;
	userinfo_endpoint?: string;
};

/** Invloo's OAuth settings, from its discovery document. */
async function discover(): Promise<Meta> {
	const res = await io.fetch(
		`${base()}/.well-known/oauth-authorization-server`,
	);
	if (!res.ok)
		throw createError({
			message: "Couldn't reach Invloo",
			status: 502,
			why: `Invloo's discovery document answered ${res.status}`,
		});
	const meta = (await res.json()) as Meta;
	// every address Invloo names gets a code, a secret or a token
	for (const url of [
		meta.authorization_endpoint,
		meta.token_endpoint,
		meta.registration_endpoint,
		meta.revocation_endpoint,
		meta.userinfo_endpoint,
	])
		if (url) secure(url);
	return meta;
}

/** Zadaci's registration with this Invloo (made once, with open registration). */
async function oauthClient(meta: Meta) {
	const row = async () =>
		(
			await db
				.select()
				.from(tables.invloo_client)
				.where(eq(tables.invloo_client.issuer, meta.issuer))
		)[0];
	let saved = await row();
	if (!saved) {
		if (!meta.registration_endpoint)
			throw createError({
				message: "Invloo doesn't take new apps",
				status: 502,
				why: "Its discovery document has no registration_endpoint",
			});
		const res = await io.fetch(meta.registration_endpoint, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				client_name: "Zadaci",
				client_uri: ORIGIN,
				logo_uri: `${ORIGIN}/android-chrome-512x512.png`,
				redirect_uris: [CALLBACK],
				grant_types: ["authorization_code", "refresh_token"],
				response_types: ["code"],
				token_endpoint_auth_method: "client_secret_post",
				scope: SCOPES,
			}),
		});
		const made = (await res.json().catch(() => ({}))) as {
			client_id?: string;
			client_secret?: string;
		};
		if (!res.ok || !made.client_id)
			throw createError({
				message: "Invloo wouldn't register Zadaci",
				status: 502,
				why: `Registration answered ${res.status}`,
			});
		// two first connects at once: the first registration kept wins
		await db
			.insert(tables.invloo_client)
			.values({
				issuer: meta.issuer,
				client_id: made.client_id,
				client_secret: made.client_secret
					? sealKey(made.client_secret, "server", "invloo-client")
					: null,
			})
			.onConflictDoNothing();
		saved = await row();
	}
	if (!saved) throw createError("Invloo registration wasn't saved");
	return {
		id: saved.client_id,
		secret: saved.client_secret
			? openKey(saved.client_secret, "server", "invloo-client")
			: null,
	};
}

const b64url = (b: Buffer) => b.toString("base64url");

const APP = "app."; // a state for the mobile app: the callback hands the code back to it

/** Invloo's approval page for this person. The app's flow comes back through zadaci://invloo. */
export async function invlooAuthorizeUrl(
	userId: string,
	back: string,
	app = false,
) {
	const meta = await discover();
	const client = await oauthClient(meta);
	const verifier = b64url(randomBytes(32));
	// sealed, so the PKCE verifier never shows in the browser or Invloo's logs
	const sealed = sealKey(
		JSON.stringify({ b: back, v: verifier, e: Date.now() + STATE_TTL }),
		userId,
		"invloo-state",
	);
	const url = new URL(meta.authorization_endpoint);
	url.search = new URLSearchParams({
		response_type: "code",
		client_id: client.id,
		redirect_uri: CALLBACK,
		scope: SCOPES,
		state: app ? APP + sealed : sealed,
		code_challenge: b64url(createHash("sha256").update(verifier).digest()),
		code_challenge_method: "S256",
		resource: mcpUrl(),
	}).toString();
	return url.toString();
}

/** GET /api/invloo/connect?back=/…: off to Invloo to approve. */
export async function invlooConnect(request: Request) {
	if (!invlooReady()) return new Response("Not set up", { status: 404 });
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) return new Response("Sign in first", { status: 401 });
	const b = safePath(new URL(request.url).searchParams.get("back")) ?? "/";
	try {
		return Response.redirect(await invlooAuthorizeUrl(session.user.id, b), 302);
	} catch (err) {
		// back to where they were, with "couldn't connect", not a bare 500 page
		requestLog()?.error?.(err as Error);
		return back(b, "failed");
	}
}

function back(path: string, result: string) {
	const url = new URL(path, ORIGIN);
	url.searchParams.set("invloo", result);
	return Response.redirect(url.toString(), 302);
}

/** GET /api/invloo/callback?code&state: keep their (sealed) tokens. */
export async function invlooCallback(request: Request) {
	const q = new URL(request.url).searchParams;
	const state = q.get("state") ?? "";
	// the app's browser isn't signed in: hand the code to the app, which finishes as the person.
	// The code is useless without the verifier, sealed to that person.
	if (state.startsWith(APP)) {
		const to = new URL("zadaci://invloo");
		for (const k of ["code", "state", "error"]) {
			const v = q.get(k);
			if (v) to.searchParams.set(k, v);
		}
		return Response.redirect(to.toString(), 302);
	}
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) return new Response("Sign in first", { status: 401 });
	const done = await finishInvloo(session.user.id, q.get("code"), state);
	if (done.result === "expired")
		return new Response("This link expired. Try again.", { status: 400 });
	return back(done.back, done.result);
}

/** Swap Invloo's code for their tokens, as the person the state was made for. */
export async function finishInvloo(
	userId: string,
	code: string | null,
	sealed: string,
): Promise<{
	back: string;
	result: "account" | "cancelled" | "failed" | "expired";
}> {
	// opens only for the person it was made for
	const opened = openKey(
		sealed.startsWith(APP) ? sealed.slice(APP.length) : sealed,
		userId,
		"invloo-state",
	);
	const state = opened
		? (JSON.parse(opened) as { b: string; v: string; e: number })
		: null;
	if (!state || state.e < Date.now()) return { back: "/", result: "expired" };
	if (!code) return { back: state.b, result: "cancelled" };
	const meta = await discover();
	const grant = await exchange(meta, {
		grant_type: "authorization_code",
		code,
		redirect_uri: CALLBACK,
		code_verifier: state.v,
	});
	if (!grant.access_token) return { back: state.b, result: "failed" };
	const email = await whoAmI(meta, grant.access_token);
	const saved = sealGrant(userId, grant);
	await db
		.insert(tables.invloo_account)
		.values({ user_id: userId, email, ...saved })
		.onConflictDoUpdate({
			target: tables.invloo_account.user_id,
			set: { email, ...saved, created_at: new Date() },
		});
	audit("invloo.connect", userId, "success");
	return { back: state.b, result: "account" };
}

type Grant = {
	access_token?: string;
	refresh_token?: string;
	expires_in?: number;
};

async function exchange(
	meta: Meta,
	params: Record<string, string>,
): Promise<Grant> {
	const client = await oauthClient(meta);
	const res = await io
		.fetch(meta.token_endpoint, {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
				accept: "application/json",
			},
			body: new URLSearchParams({
				client_id: client.id,
				...(client.secret && { client_secret: client.secret }),
				resource: mcpUrl(),
				...params,
			}),
		})
		.catch(() => null);
	return ((await res?.json().catch(() => ({}))) ?? {}) as Grant;
}

/** Their Invloo email, for Settings; null when Invloo doesn't say. */
async function whoAmI(meta: Meta, token: string) {
	if (!meta.userinfo_endpoint) return null;
	const res = await io
		.fetch(meta.userinfo_endpoint, {
			headers: { authorization: `Bearer ${token}` },
		})
		.catch(() => null);
	if (!res?.ok) return null;
	const me = (await res.json().catch(() => ({}))) as { email?: unknown };
	return typeof me.email === "string" ? me.email : null;
}

const sealGrant = (userId: string, grant: Grant) => ({
	token: sealKey(grant.access_token ?? "", userId, "invloo"),
	refresh_token: grant.refresh_token
		? sealKey(grant.refresh_token, userId, "invloo-refresh")
		: null,
	expires_at: grant.expires_in
		? new Date(Date.now() + grant.expires_in * 1000)
		: null,
});

/** Their connected Invloo account with a live token (renewed a minute before it runs out), or null. */
export async function invlooAccount(userId: string) {
	const [row] = await db
		.select()
		.from(tables.invloo_account)
		.where(eq(tables.invloo_account.user_id, userId));
	const token = row && openKey(row.token, userId, "invloo");
	if (!row || !token) return null;
	const refresh =
		row.refresh_token && openKey(row.refresh_token, userId, "invloo-refresh");
	if (row.expires_at && row.expires_at.getTime() < Date.now() + 60_000) {
		if (!refresh) return { email: row.email, token: null };
		// shortcut: two renewals at once race (the refresh token rotates) and the loser is asked
		// to reconnect; lock the row if that shows up
		const grant = await exchange(await discover(), {
			grant_type: "refresh_token",
			refresh_token: refresh,
		});
		if (!grant.access_token) return { email: row.email, token: null };
		await db
			.update(tables.invloo_account)
			// Invloo may keep the refresh token instead of sending a new one (RFC 6749 §6)
			.set(
				sealGrant(userId, {
					...grant,
					refresh_token: grant.refresh_token ?? refresh,
				}),
			)
			.where(eq(tables.invloo_account.user_id, userId));
		return { email: row.email, token: grant.access_token };
	}
	return { email: row.email, token };
}

/** An audit entry for a change to someone's Invloo connection or a project's billing. */
export function audit(
	action: string,
	userId: string,
	outcome: "success" | "failure",
	target: { type: string; id: string; [k: string]: unknown } = {
		type: "invloo_account",
		id: userId,
	},
) {
	requestLog()?.audit?.({
		action,
		actor: { type: "user", id: userId },
		target,
		outcome,
	});
}

/** Forget their Invloo account here, and revoke both tokens at Invloo (best effort). */
export async function disconnectInvloo(userId: string) {
	const [row] = await db
		.delete(tables.invloo_account)
		.where(eq(tables.invloo_account.user_id, userId))
		.returning();
	if (row) audit("invloo.disconnect", userId, "success");
	if (!row || !invlooReady()) return;
	const meta = await discover().catch(() => null);
	if (!meta?.revocation_endpoint) return;
	const client = await oauthClient(meta);
	const tokens: [string | null | undefined, string][] = [
		[
			row.refresh_token && openKey(row.refresh_token, userId, "invloo-refresh"),
			"refresh_token",
		],
		[openKey(row.token, userId, "invloo"), "access_token"],
	];
	for (const [token, hint] of tokens)
		if (token)
			await io
				.fetch(meta.revocation_endpoint, {
					method: "POST",
					headers: { "content-type": "application/x-www-form-urlencoded" },
					body: new URLSearchParams({
						token,
						token_type_hint: hint,
						client_id: client.id,
						...(client.secret && { client_secret: client.secret }),
					}),
				})
				.catch(() => {});
}

/** One of Invloo's MCP tools, as the person whose token this is. Its answer as JSON. */
export async function invlooTool<T>(
	token: string,
	name: string,
	args: Record<string, unknown>,
): Promise<T> {
	const client = new Client({ name: "zadaci", version: "1.0.0" });
	const transport = new StreamableHTTPClientTransport(new URL(mcpUrl()), {
		requestInit: { headers: { authorization: `Bearer ${token}` } },
		fetch: io.fetch,
	});
	try {
		await client.connect(transport);
		const res = await client.callTool({ name, arguments: args });
		const text = (res.content as { type: string; text?: string }[])?.find(
			(c) => c.type === "text",
		)?.text;
		// Invloo's own words reach the person as they are, e.g. "Your Invloo role can't create
		// invoices. Ask an owner or admin."
		if (res.isError)
			throw new GraphQLError(text?.slice(0, 500) || `Invloo couldn't ${name}`, {
				extensions: { code: "INVLOO_REFUSED" },
			});
		return (res.structuredContent ?? JSON.parse(text ?? "null")) as T;
	} finally {
		await client.close().catch(() => {});
	}
}

/** Hours to 2 decimals, at a whole number of minor units an hour; empty lines dropped. */
export function invoiceLines<R extends { label: string; seconds: number }>(
	rows: R[],
	rateMinor: number,
) {
	return rows
		.map((r) => ({
			row: r,
			description: r.label,
			quantity: Math.round(r.seconds / 36) / 100,
			unitPriceMinor: rateMinor,
		}))
		.filter((l) => l.quantity > 0);
}

/** A line's total, the rule Invloo uses too: quantity × rate, rounded to a whole minor unit.
 *  Worked in hundredths of an hour so 0.15 × 10 is 1.5 exactly, not 1.4999… */
export const lineTotal = (l: { quantity: number; unitPriceMinor: number }) =>
	Math.round((Math.round(l.quantity * 100) * l.unitPriceMinor) / 100);

/** A project's finished tracked time not yet in an Invloo draft, per task (never per person,
 *  which would put staff names on the client's invoice), longest first, with the entries it's
 *  made of (to record them on the draft). */
export async function projectTime(
	projectId: string,
	run: Pick<typeof db, "select"> = db,
) {
	const e = tables.time_entry;
	const billed = tables.project_invoice_entry;
	const entries = await run
		.select({
			id: e.id,
			key: tables.task.id,
			label: tables.task.name,
			seconds: sql<number>`extract(epoch from ${e.ended_at} - ${e.started_at})::float`,
		})
		.from(e)
		.innerJoin(tables.task, eq(tables.task.id, e.task_id))
		.leftJoin(billed, eq(billed.time_entry_id, e.id))
		.where(
			and(
				eq(tables.task.project_id, projectId),
				isNull(tables.task.deleted_at),
				isNotNull(e.ended_at),
				isNull(billed.time_entry_id),
			),
		);
	const groups = new Map<
		string,
		{ key: string; label: string; seconds: number }
	>();
	for (const r of entries) {
		const g = groups.get(r.key) ?? { key: r.key, label: r.label, seconds: 0 };
		g.seconds += Number(r.seconds);
		groups.set(r.key, g);
	}
	return {
		rows: [...groups.values()].sort((x, y) => y.seconds - x.seconds),
		entries: entries.map((r) => ({
			id: r.id,
			key: r.key,
			seconds: Math.round(Number(r.seconds)),
		})),
	};
}
