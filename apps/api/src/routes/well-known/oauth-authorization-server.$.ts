import type { Handlers } from "../handler";
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "../../lib/auth";

// The same document at the issuer-suffixed address (RFC 8414: /.well-known/…/api/auth).
const metadata = oauthProviderAuthServerMetadata(auth);

/** /.well-known/oauth-authorization-server/$ */
export const handlers = {
	GET: ({ request }) => metadata(request),
} satisfies Handlers;
