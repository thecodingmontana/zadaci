import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createCollection,
	createLiveQueryCollection,
} from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { QueryClient } from "@tanstack/query-core";
import {
	createExpoSQLitePersistence,
	persistedCollectionOptions,
} from "@tanstack/expo-db-sqlite-persistence";
import { SYNCED_OPEN } from "./persist-options.ts";

// expo-sqlite's calls, on Node's SQLite
function phoneDatabase(path: string) {
	const db = new DatabaseSync(path);
	const api = {
		execAsync: async (sql: string) => db.exec(sql),
		getAllAsync: async (sql: string, p: never[] = []) =>
			db.prepare(sql).all(...p),
		runAsync: async (sql: string, p: never[] = []) => {
			db.prepare(sql).run(...p);
		},
		withExclusiveTransactionAsync: async (
			fn: (t: unknown) => Promise<void>,
		) => {
			db.exec("BEGIN");
			try {
				await fn(api);
				db.exec("COMMIT");
			} catch (e) {
				db.exec("ROLLBACK");
				throw e;
			}
		},
		closeAsync: async () => db.close(),
	};
	return api;
}

/** A synced collection as lib/db.ts makes one; `online` false fails every fetch. */
function open(path: string, online: boolean | "hangs") {
	const c = createCollection(
		persistedCollectionOptions({
			...queryCollectionOptions({
				queryKey: ["tasks"],
				queryClient: new QueryClient(),
				getKey: (r: { id: string }) => r.id,
				queryFn: async () => {
					if (online === "hangs") return new Promise<never>(() => {});
					if (!online) throw new Error("Network request failed");
					return [{ id: "a" }, { id: "b" }];
				},
				retry: false,
			}),
			id: "w:tasks",
			persistence: createExpoSQLitePersistence({
				database: phoneDatabase(path) as never,
			}),
			...SYNCED_OPEN,
		} as never),
	);
	// what a screen reads (lib/use-data.ts useRows)
	const live = createLiveQueryCollection({ query: (q) => q.from({ r: c }) });
	return Object.assign(live, {
		under: c,
		close: () => live.cleanup().then(() => c.cleanup()),
	});
}

test("opening offline shows the rows saved on the phone", async () => {
	const path = join(mkdtempSync(join(tmpdir(), "zadaci-")), "data.db");
	const first = open(path, true);
	await first.preload();
	assert.equal(first.size, 2);

	const offline = open(path, false);
	await offline.preload();
	assert.equal(offline.status, "ready");
	assert.equal(offline.size, 2);
});

test("the saved rows outlast the app being closed for a while", async () => {
	const path = join(mkdtempSync(join(tmpdir(), "zadaci-")), "data.db");
	const first = open(path, true);
	await first.preload();
	await first.close(); // the screen closed, then the app
	const now = Date.now;
	Date.now = () => now() + 60 * 60_000; // an hour later
	try {
		const offline = open(path, false);
		await offline.preload();
		assert.equal(offline.size, 2);
	} finally {
		Date.now = now;
	}
});

test("opening offline while the fetch keeps retrying shows the saved rows", async () => {
	const path = join(mkdtempSync(join(tmpdir(), "zadaci-")), "data.db");
	const first = open(path, true);
	await first.preload();
	const offline = open(path, "hangs");
	void offline.preload(); // a screen subscribing; it never settles while the fetch hangs
	await new Promise((r) => setTimeout(r, 500));
	assert.equal(offline.size, 2);
});
