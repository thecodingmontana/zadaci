import type { Handlers } from "../handler";
import { protectedResource } from "../../lib/mcp-metadata";

// Tells an AI agent that /api/mcp needs a Zadaci sign-in, and where to get one.
/** /.well-known/oauth-protected-resource/$ */
export const handlers = { GET: () => protectedResource() } satisfies Handlers;
