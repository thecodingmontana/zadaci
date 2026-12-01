// tsyringe (under the passkey library) needs this polyfill loaded before anything imports it
import "reflect-metadata";
import { evlog } from "evlog/hono";
import { Hono } from "hono";
import "./lib/log";
import { auth } from "./lib/auth";
import type { Handlers } from "./routes/handler";
import { handlers as accountExport } from "./routes/api/account/export";
import { handlers as aiModels } from "./routes/api/ai/models";
import { handlers as chat } from "./routes/api/chat";
import { handlers as clientError } from "./routes/api/client-error";
import { handlers as cronDaily } from "./routes/api/cron/daily";
import { handlers as githubWebhook } from "./routes/api/github/$projectId";
import { handlers as githubApp } from "./routes/api/github/app";
import { handlers as githubCallback } from "./routes/api/github/callback";
import { handlers as githubConnect } from "./routes/api/github/connect";
import { handlers as githubRepo } from "./routes/api/github-repo";
import { handlers as graphql } from "./routes/api/graphql";
import { handlers as mcp } from "./routes/api/mcp";
import { handlers as uploadImage } from "./routes/api/upload/image";
import { handlers as version } from "./routes/api/version";
import { handlers as authServer } from "./routes/well-known/oauth-authorization-server";
import { handlers as authServerSuffixed } from "./routes/well-known/oauth-authorization-server.$";
import { handlers as protectedResource } from "./routes/well-known/oauth-protected-resource";
import { handlers as protectedResourceSuffixed } from "./routes/well-known/oauth-protected-resource.$";
import { handlers as openidConfiguration } from "./routes/well-known/openid-configuration";

const ROUTES: [string, Handlers][] = [
	["/api/graphql", graphql],
	["/api/mcp", mcp],
	["/api/chat", chat],
	["/api/upload/image", uploadImage],
	["/api/account/export", accountExport],
	["/api/ai/models", aiModels],
	["/api/client-error", clientError],
	["/api/cron/daily", cronDaily],
	["/api/github-repo", githubRepo],
	["/api/github/app", githubApp],
	["/api/github/callback", githubCallback],
	["/api/github/connect", githubConnect],
	["/api/github/:projectId", githubWebhook],
	["/api/version", version],
	["/.well-known/oauth-authorization-server", authServer],
	["/.well-known/oauth-authorization-server/*", authServerSuffixed],
	["/.well-known/oauth-protected-resource", protectedResource],
	["/.well-known/oauth-protected-resource/*", protectedResourceSuffixed],
	["/.well-known/openid-configuration", openidConfiguration],
];

/**
 * The Zadaci API: the one server every client (web, mobile, desktop, AI agents) talks to.
 * GraphQL Yoga answers /api/graphql, Better Auth /api/auth/*. Every handler reads the raw
 * request itself (Yoga, Better Auth, signed GitHub webhooks, uploads), which Hono leaves unread.
 */
export const app = new Hono()
	.use(evlog())
	.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

for (const [path, handlers] of ROUTES)
	for (const [method, handle] of Object.entries(handlers))
		app.on(method, path, (c) =>
			handle({ request: c.req.raw, params: c.req.param() }),
		);

export default app;
