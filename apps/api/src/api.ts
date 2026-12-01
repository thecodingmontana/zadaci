// tsyringe (under the passkey library) needs this polyfill loaded before anything imports it
import "reflect-metadata";
import { Elysia } from "elysia";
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

// Every handler reads the raw request itself (GraphQL Yoga, Better Auth, signed GitHub webhooks,
// uploads): Elysia must leave the body unread.
const RAW = { parse: "none" } as const;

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

/** The Zadaci API: the one server every client (web, mobile, desktop, AI agents) talks to. */
export const app = ROUTES.reduce(
	(server, [path, { GET, POST }]) => {
		if (GET) server.get(path, GET, RAW);
		if (POST) server.post(path, POST, RAW);
		return server;
	},
	new Elysia().all("/api/auth/*", ({ request }) => auth.handler(request), RAW),
);
