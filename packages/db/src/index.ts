import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "./env";
import { relations } from "./relations";
import * as schema from "./schema";

// One instance serves many requests at once (Fluid compute): a page load sends ~8 GraphQL
// requests in parallel, each running several queries, so 3 connections made them queue. The
// transaction pooler (port 6543) multiplexes these onto few real connections; anything else
// (session pooler, direct) holds a real one per client, so stays small. Close idle ones before
// the pooler drops them, and fail fast instead of hanging on a dead connect.
const queryClient = postgres(env.DATABASE_URL, {
	prepare: false,
	max: new URL(env.DATABASE_URL).port === "6543" ? 10 : 3,
	idle_timeout: 20,
	connect_timeout: 10,
});
const db = drizzle({ client: queryClient, relations });

export { db, queryClient as driver, schema as tables };
