import { createError } from "evlog";
import { expo } from "@better-auth/expo";
import { oauthProvider } from "@better-auth/oauth-provider";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
} from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { emailOTP, jwt, magicLink, twoFactor } from "better-auth/plugins";
import { and, eq, isNull } from "drizzle-orm";
import { createElement } from "react";
import { db, tables } from "@zadaci/db";
import { generateNanoId } from "@zadaci/db/utils";
import { isDicebearUrl } from "@zadaci/shared/lib/dicebear";
import { sendEmail } from "./email.server";
import { takeAllowance } from "./rate-limit.server";
import { SITE_URL } from "@zadaci/shared/lib/seo";
import { env } from "../env";
import { log } from "../evlog";

const TWO_FACTOR_COOKIE_MAX_AGE = 600;

/** Picture addresses we serve or trust: our Cloudinary, generated avatars, Unsplash, Google's photos. */
export function isAllowedPicture(value: string) {
	if (isDicebearUrl(value)) return true;
	try {
		const url = new URL(value);
		if (url.protocol !== "https:") return false;
		return (
			(url.hostname === "res.cloudinary.com" &&
				url.pathname.startsWith(
					`/${env.CLOUDINARY_CLOUD_NAME}/image/upload/`,
				)) ||
			url.hostname === "images.unsplash.com" ||
			url.hostname.endsWith(".googleusercontent.com")
		);
	} catch {
		return false;
	}
}
const MAGIC_LINK_MINUTES = 10;
const MAGIC_LINKS_PER_HOUR = 5;

/** Second-step methods a user has set up: an authenticator app (TOTP) and/or passkeys. */
export async function secondFactors(user: {
	id: string;
	twoFactorEnabled?: boolean | null;
}) {
	const [key] = await db
		.select({ id: tables.passkey.id })
		.from(tables.passkey)
		.where(eq(tables.passkey.userId, user.id))
		.limit(1);
	return [
		...(user.twoFactorEnabled ? ["totp"] : []),
		...(key ? ["passkey"] : []),
	];
}

/**
 * Who signs the tokens Supabase Realtime trusts (its discovery document is at /.well-known).
 * AUTH_JWT_ISSUER lets a local server name the deployed site: Supabase trusts only that one, and
 * a local server sharing its database signs with the same keys.
 */
export const AUTH_ISSUER = (
	env.AUTH_JWT_ISSUER ||
	env.BETTER_AUTH_URL ||
	SITE_URL
).replace(/\/$/, "");

/** AI agents (MCP clients) get access tokens for this address, and use them only there. */
export const MCP_RESOURCE = `${(env.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, "")}/api/mcp`;
/** What an agent can ask for: to act as you (offline_access: it stays connected between sessions). */
export const MCP_SCOPES = ["profile", "email", "offline_access"];

/**
 * Disconnecting an agent (Settings → Connected apps) deletes its approval, and /api/mcp already
 * refuses its access tokens then. Its refresh tokens would still mint new ones, so the agent's app
 * would think it's connected and show no tools: end them too, and it asks you to sign in again.
 */
async function endAgentTokens(
	ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
) {
	const id = (ctx.body as { id?: unknown } | undefined)?.id;
	const session = await getSessionFromCtx(ctx);
	if (typeof id !== "string" || !session) return;
	const [consent] = await db
		.select({ clientId: tables.oauthConsent.clientId })
		.from(tables.oauthConsent)
		.where(
			and(
				eq(tables.oauthConsent.id, id),
				// only your own: nobody ends someone else's connection with a guessed id
				eq(tables.oauthConsent.userId, session.user.id),
			),
		);
	if (!consent) return;
	const mine = (
		table: typeof tables.oauthRefreshToken | typeof tables.oauthAccessToken,
	) =>
		and(
			eq(table.userId, session.user.id),
			eq(table.clientId, consent.clientId),
			isNull(table.revoked),
		);
	const now = new Date();
	await db
		.update(tables.oauthRefreshToken)
		.set({ revoked: now })
		.where(mine(tables.oauthRefreshToken));
	await db
		.update(tables.oauthAccessToken)
		.set({ revoked: now })
		.where(mine(tables.oauthAccessToken));
}

/**
 * Turning off two-factor sign-in, making new backup codes, showing the authenticator secret and
 * removing a passkey need a recent sign-in, not just a session: with no password to ask for, a
 * stolen cookie or an unlocked laptop could otherwise strip the second factor.
 */
// a stolen session cookie alone can't lock the owner out: turning two-step on (with the thief's
// authenticator) or adding a passkey needs a recent sign-in too
const FRESH_ONLY = new Set([
	"/two-factor/enable",
	"/two-factor/disable",
	"/two-factor/generate-backup-codes",
	"/two-factor/get-totp-uri",
	"/passkey/generate-register-options",
	"/passkey/verify-registration",
	"/passkey/register",
	"/passkey/delete-passkey",
]);
const FRESH_MINUTES = 10;

async function requireFreshSignIn(
	ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
) {
	const session = await getSessionFromCtx(ctx);
	if (!session) return; // the endpoint itself turns signed-out callers away
	const age = Date.now() - new Date(session.session.createdAt).getTime();
	if (age > FRESH_MINUTES * 60_000)
		throw new APIError("FORBIDDEN", {
			message: `For your security, sign out and back in, then try again within ${FRESH_MINUTES} minutes.`,
		});
}

/**
 * A sign-in link opened from an email app or another site goes to a page that says whose account
 * it signs into ("Sign in as ann@…?") before it does: otherwise someone could get you to open a
 * link for THEIR account and you'd work in it unawares. Continuing from that page (same-origin)
 * signs in; so do callers that send no browser headers (tests, old browsers).
 */
function confirmLinkFirst(
	ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
) {
	const site = (ctx.request?.headers ?? ctx.headers)?.get("sec-fetch-site");
	if (!site || site === "same-origin") return;
	const query = new URLSearchParams(
		Object.entries((ctx.query ?? {}) as Record<string, string>),
	);
	throw ctx.redirect(`/auth/confirm-sign-in?${query}`);
}

/**
 * The Android app, as a passkey ceremony reports its origin: the SHA-256 of the APK's release
 * signing certificate (also in /.well-known/assetlinks.json). Changes only if the signing key does.
 */
export const ANDROID_APP_ORIGIN =
	"android:apk-key-hash:51Tjhlq5i8ETa7xUfwZHgq7LaRQA-Yadb6kqnw9vtxA";

export const auth = betterAuth({
	appName: "Zadaci",
	// the mobile app (apps/mobile): its requests and Google's return trip come from its scheme;
	// its passkeys report the APK's key instead
	trustedOrigins: ["zadaci://", ANDROID_APP_ORIGIN],
	secret: env.BETTER_AUTH_SECRET,
	database: drizzleAdapter(db, { provider: "pg", schema: tables }),
	advanced: { database: { generateId: () => generateNanoId() } },
	// counted in Postgres, not each server's memory, so limits hold across Vercel instances
	rateLimit: { enabled: true, storage: "database" },
	user: {
		additionalFields: {
			whatsNewLastSeenVersion: {
				type: "string",
				required: false,
				input: false,
			},
		},
	},
	databaseHooks: {
		user: {
			update: {
				// a picture can only come from places we trust, so a member can't point their avatar at
				// a server that logs every teammate who sees it
				before: async (user) => {
					const image = (user as { image?: string | null }).image;
					if (image && !isAllowedPicture(image))
						throw new APIError("BAD_REQUEST", {
							message:
								"Choose a picture you uploaded, an avatar or an Unsplash photo",
						});
					return { data: user };
				},
			},
			create: {
				// email-link sign-ups come without a name: start from the email ("amina.k@…" → "Amina K")
				before: async (user) => ({
					data: {
						...user,
						name:
							user.name?.trim() ||
							user.email
								.split("@")[0]
								.split(/[._+-]+/)
								.filter(Boolean)
								.map((w) => w[0].toUpperCase() + w.slice(1))
								.join(" ") ||
							"New member",
					},
				}),
			},
		},
	},
	socialProviders: {
		google: {
			clientId: env.GOOGLE_CLIENT_ID,
			clientSecret: env.GOOGLE_CLIENT_SECRET,
		},
	},
	hooks: {
		// An AI agent on your computer (Claude Code, Cursor…) registers as a public client with a
		// local callback but rarely says it's a "native" app, and the plugin assumes "web", which
		// forbids local callbacks. RFC 8252: a client with no secret whose callbacks are all on
		// this machine is a native app, so say so for it (nothing else changes).
		before: createAuthMiddleware(async (ctx) => {
			if (ctx.path === "/oauth2/delete-consent") return endAgentTokens(ctx);
			if (FRESH_ONLY.has(ctx.path)) return requireFreshSignIn(ctx);
			if (ctx.path === "/magic-link/verify") return confirmLinkFirst(ctx);
			// checked before sending: better-auth swallows errors thrown while it sends the code
			if (ctx.path === "/email-otp/send-verification-otp") {
				const body = ctx.body as { email?: string; type?: string } | undefined;
				if (body?.type !== "sign-in")
					throw new APIError("NOT_FOUND", {
						message: "Codes are only for signing in from the Zadaci app.",
					});
				if (body.email) await limitSignInEmails(body.email);
				return;
			}
			if (ctx.path !== "/oauth2/register") return;
			const body = ctx.body as
				| {
						application_type?: string;
						token_endpoint_auth_method?: string;
						redirect_uris?: unknown;
				  }
				| undefined;
			if (
				!body ||
				body.application_type ||
				body.token_endpoint_auth_method !== "none"
			)
				return;
			const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
			const local = (u: unknown) => {
				try {
					const { protocol, hostname } = new URL(String(u));
					return (
						protocol === "http:" &&
						["localhost", "127.0.0.1", "[::1]"].includes(hostname)
					);
				} catch {
					return false;
				}
			};
			if (uris.length && uris.every(local))
				return { context: { body: { ...body, application_type: "native" } } };
		}),
		// better-auth only challenges 2FA after credential sign-in; mirror its hook for the Google
		// callback, the app's Google ID token, signing in from an emailed link and the app's emailed
		// code, so none skips the second step.
		after: createAuthMiddleware(async (ctx) => {
			const fromApp =
				ctx.path === "/sign-in/email-otp" || ctx.path === "/sign-in/social";
			if (
				!fromApp &&
				!ctx.path.startsWith("/callback/") &&
				ctx.path !== "/magic-link/verify"
			)
				return;
			const data = ctx.context.newSession;
			if (!data) return;
			const methods = await secondFactors(data.user);
			if (!methods.length) return;

			deleteSessionCookie(ctx, true);
			await ctx.context.internalAdapter.deleteSession(data.session.token);
			ctx.context.setNewSession(null);

			const twoFactorCookie = ctx.context.createAuthCookie("two_factor", {
				maxAge: TWO_FACTOR_COOKIE_MAX_AGE,
			});
			const identifier = `2fa-${generateRandomString(20)}`;
			const expiresAt = new Date(Date.now() + TWO_FACTOR_COOKIE_MAX_AGE * 1000);
			await ctx.context.internalAdapter.createVerificationValue({
				value: data.user.id,
				identifier,
				expiresAt,
			});
			// verify-totp counts failed attempts against this record
			await ctx.context.internalAdapter.createVerificationValue({
				value: "0",
				identifier: `2fa-attempts-${identifier}`,
				expiresAt,
			});
			await ctx.setSignedCookie(
				twoFactorCookie.name,
				identifier,
				ctx.context.secret,
				twoFactorCookie.attributes,
			);
			// the app asked over the API (not a browser redirect): tell it, as better-auth's own does
			if (fromApp)
				return ctx.json({ twoFactorRedirect: true, twoFactorMethods: methods });
			throw ctx.redirect(`/auth/two-factor?methods=${methods.join(",")}`);
		}),
	},
	plugins: [
		// short-lived tokens for Supabase Realtime's private channels: only who you are and the
		// role Supabase needs, signed with a key pair (Supabase reads the public half at /jwks)
		jwt({
			jwks: { keyPairConfig: { alg: "RS256", modulusLength: 2048 } },
			jwt: {
				issuer: AUTH_ISSUER,
				audience: "authenticated",
				expirationTime: "10m",
				definePayload: () => ({ role: "authenticated" }),
			},
			disableSettingJwtHeader: true,
		}),
		twoFactor({
			issuer: "Zadaci",
			allowPasswordless: true, // Google-only accounts have no password
			twoFactorCookieMaxAge: TWO_FACTOR_COOKIE_MAX_AGE,
		}),
		passkey({ rpName: "Zadaci" }),
		// AI agents (Claude Code, Cursor, Codex…) sign in as you over OAuth and then use Zadaci
		// through /api/mcp with your role in each workspace. MCP clients register themselves, so
		// registration is open; nothing is granted until you approve it on the consent page.
		oauthProvider({
			loginPage: "/oauth/signin",
			consentPage: "/oauth/consent",
			scopes: MCP_SCOPES,
			allowDynamicClientRegistration: true,
			allowUnauthenticatedClientRegistration: true,
			clientRegistrationDefaultScopes: MCP_SCOPES,
			// short-lived: /api/mcp also checks the approval is still there, so Revoke is instant
			resources: [
				{ identifier: MCP_RESOURCE, name: "Zadaci", accessTokenTtl: 600 },
			],
			clientRegistrationDefaultResources: [MCP_RESOURCE],
		}),
		// "Email me a sign-in link": a single-use link, stored hashed, valid for 10 minutes
		magicLink({
			expiresIn: MAGIC_LINK_MINUTES * 60,
			storeToken: "hashed",
			sendMagicLink: async ({ email, url }) => {
				await limitSignInEmails(email);
				const sent = await sendEmail(
					email,
					"Your Zadaci sign-in link",
					createElement((await import("../emails/magic-link")).default, {
						link: url,
						baseUrl: SITE_URL,
						minutes: MAGIC_LINK_MINUTES,
					}),
				);
				if (sent) return;
				// local development without Resend: the link goes to the terminal instead
				if (!env.RESEND_API_KEY && env.NODE_ENV !== "production")
					return void log.info({ auth: { signInLink: url } });
				throw createError(
					"Couldn't send the sign-in email. Try again in a moment.",
				);
			},
		}),
		// The mobile app signs in with a 6-digit code instead of a link (a link would open the
		// browser, not the app). Same limits, stored hashed, 5 tries.
		emailOTP({
			otpLength: 6,
			expiresIn: MAGIC_LINK_MINUTES * 60,
			allowedAttempts: 5,
			storeOTP: "hashed",
			// type and per-address limit are checked in hooks.before
			sendVerificationOTP: async ({ email, otp }) => {
				const sent = await sendEmail(
					email,
					`${otp} is your Zadaci sign-in code`,
					createElement((await import("../emails/sign-in-code")).default, {
						code: otp,
						baseUrl: SITE_URL,
						minutes: MAGIC_LINK_MINUTES,
					}),
				);
				if (sent) return;
				if (!env.RESEND_API_KEY && env.NODE_ENV !== "production")
					return void log.info({ auth: { signInCode: otp } });
				throw createError(
					"Couldn't send the sign-in email. Try again in a moment.",
				);
			},
		}),
		// the mobile app keeps its session in the phone's secure storage and comes back from Google
		// through its zadaci:// scheme
		expo(),
	],
});

/** Per address too, not only per IP: nobody can flood one inbox (or our sending quota). Links
 * and app codes share the count. */
async function limitSignInEmails(email: string) {
	if (
		!(await takeAllowance(
			`magic-link:${email.toLowerCase()}`,
			1,
			MAGIC_LINKS_PER_HOUR,
			60 * 60 * 1000,
		))
	)
		throw new APIError("TOO_MANY_REQUESTS", {
			message:
				"Too many sign-in emails for this address. Use the last one sent, or try again in an hour.",
		});
}
