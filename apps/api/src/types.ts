// Types other apps import (type-only) for the JSON the GraphQL API returns.
import type { auth } from "./lib/auth";

/** `viewer`: the signed-in user, or null when signed out. */
export type Session = { user: typeof auth.$Infer.Session.user } | null;
