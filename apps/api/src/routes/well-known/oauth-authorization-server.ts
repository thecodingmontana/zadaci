import type { Handlers } from "../handler";
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "../../lib/auth";

// How AI agents (MCP clients) sign in as a person: where to register, authorize and get tokens.
const metadata = oauthProviderAuthServerMetadata(auth);

/** /.well-known/oauth-authorization-server */
export const handlers = {
	GET: ({ request }) => metadata(request),
} satisfies Handlers;
