// tsyringe (under the passkey library) needs this polyfill loaded before anything imports it
import "reflect-metadata";
import type { EvlogVariables } from "evlog/hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { evlogMiddleware } from "./evlog";
import { auth } from "./lib/auth";
import { reportCrash } from "./lib/sentry.server";
import type { Handlers } from "./routes/handler";
import { handlers as accountExport } from "./routes/api/account/export";
import { handlers as aiModels } from "./routes/api/ai/models";
import { handlers as clientError } from "./routes/api/client-error";
import { handlers as cronDaily } from "./routes/api/cron/daily";
import { handlers as githubWebhook } from "./routes/api/github/$projectId";
import { handlers as githubApp } from "./routes/api/github/app";
import { handlers as githubCallback } from "./routes/api/github/callback";
import { handlers as githubConnect } from "./routes/api/github/connect";
import { handlers as invlooCallback } from "./routes/api/invloo/callback";
import { handlers as invlooConnect } from "./routes/api/invloo/connect";
import { handlers as githubRepo } from "./routes/api/github-repo";
import { handlers as graphql } from "./routes/api/graphql";
import { handlers as mcp } from "./routes/api/mcp";
import { handlers as uploadImage } from "./routes/api/upload/image";
import { handlers as releases } from "./routes/api/releases";
import { handlers as version } from "./routes/api/version";
import { handlers as inboundEmailRoute } from "./routes/api/inbound-email";
import { handlers as calendarFeed } from "./routes/api/calendar";
import { handlers as intake } from "./routes/api/intake";
import { handlers as authServer } from "./routes/well-known/oauth-authorization-server";
import { handlers as authServerSuffixed } from "./routes/well-known/oauth-authorization-server.$";
import { handlers as protectedResource } from "./routes/well-known/oauth-protected-resource";
import { handlers as protectedResourceSuffixed } from "./routes/well-known/oauth-protected-resource.$";
import { handlers as openidConfiguration } from "./routes/well-known/openid-configuration";
import { handlers as assetLinks } from "./routes/well-known/assetlinks";

/** The assistant's chat pulls in every AI provider's SDK: load it on its first request, not at cold start. */
const chat: Handlers = {
	GET: async (ctx) =>
		(await import("./routes/api/chat")).handlers.GET?.(ctx) ??
		new Response(null, { status: 405 }),
	POST: async (ctx) =>
		(await import("./routes/api/chat")).handlers.POST?.(ctx) ??
		new Response(null, { status: 405 }),
};

const ROUTES: [string, Handlers][] = [
	["/api/graphql", graphql],
	["/api/mcp", mcp],
	["/api/chat", chat],
	["/api/upload/image", uploadImage],
	["/api/account/export", accountExport],
	["/api/ai/models", aiModels],
	["/api/calendar/:token", calendarFeed],
	["/api/client-error", clientError],
	["/api/cron/daily", cronDaily],
	["/api/github-repo", githubRepo],
	["/api/github/app", githubApp],
	["/api/github/callback", githubCallback],
	["/api/github/connect", githubConnect],
	["/api/github/:projectId", githubWebhook],
	["/api/inbound-email", inboundEmailRoute],
	["/api/intake/:token", intake],
	["/api/invloo/callback", invlooCallback],
	["/api/invloo/connect", invlooConnect],
	["/api/releases", releases],
	["/api/version", version],
	["/.well-known/oauth-authorization-server", authServer],
	["/.well-known/oauth-authorization-server/*", authServerSuffixed],
	["/.well-known/oauth-protected-resource", protectedResource],
	["/.well-known/oauth-protected-resource/*", protectedResourceSuffixed],
	["/.well-known/openid-configuration", openidConfiguration],
	["/.well-known/assetlinks.json", assetLinks],
];

/**
 * The Zadaci API: the one server every client (web, mobile, desktop, AI agents) talks to.
 * GraphQL Yoga answers /api/graphql, Better Auth /api/auth/*. Every handler reads the raw
 * request itself (Yoga, Better Auth, signed GitHub webhooks, uploads), which Hono leaves unread.
 */
export const app = new Hono<EvlogVariables>()
	.use(evlogMiddleware)
	.onError((error, c) => {
		if (error instanceof HTTPException) return error.getResponse();
		reportCrash(error, { path: c.req.path });
		return c.text("Internal Server Error", 500);
	})
	.on(["GET", "POST"], "/api/auth/*", async (c) => {
		const log = c.get("log");
		// which Better Auth endpoint this was (sign-in, passkey, two-factor, OAuth for agents…)
		const endpoint = c.req.path.slice("/api/auth".length);
		log.set({ auth: { endpoint } });
		// changes to who can sign in get an audit entry; plain reads (session, keys) don't
		const changes =
			c.req.method === "POST" ||
			/^\/(callback\/|magic-link\/verify)/.test(endpoint);
		const before = changes
			? await auth.api.getSession({ headers: c.req.raw.headers })
			: null;
		const response = await auth.handler(c.req.raw);
		if (changes)
			log.audit({
				action: `auth${endpoint.replaceAll("/", ".")}`,
				actor: { type: "user", id: before?.user.id ?? "anonymous" },
				outcome: response.status < 400 ? "success" : "failure",
			});
		return response;
	});

for (const [path, handlers] of ROUTES)
	for (const [method, handle] of Object.entries(handlers))
		app.on(method, path, (c) =>
			handle({ request: c.req.raw, params: c.req.param() }),
		);

export default app;
