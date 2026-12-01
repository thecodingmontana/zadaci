import type { Handlers } from "../handler";
import { mcpResponse } from "../../lib/mcp.server";

// Zadaci for AI agents (MCP, Streamable HTTP, stateless). Sign-in: /.well-known/oauth-protected-resource.
/** /api/mcp */
export const handlers = {
	POST: ({ request }) => mcpResponse(request),
	// no server-sent stream or sessions to resume: stateless
	GET: () => new Response(null, { status: 405, headers: { allow: "POST" } }),
} satisfies Handlers;
