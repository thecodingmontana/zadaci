import { persistedCollectionOptions } from "@tanstack/expo-db-sqlite-persistence";
import { createExpoSQLitePersistence } from "@tanstack/expo-db-sqlite-persistence";
import { openDatabaseSync } from "expo-sqlite";

const stores = new Map<
	string,
	ReturnType<typeof createExpoSQLitePersistence>
>();

/**
 * Keeps a collection's rows on the phone, one database per account, so the app opens with the
 * last data it had (offline too) while the server answers.
 */
export function persist<O extends object>(
	owner: string,
	id: string,
	options: O,
): O {
	let persistence = stores.get(owner);
	if (!persistence) {
		persistence = createExpoSQLitePersistence({
			database: openDatabaseSync(`data-${owner}.db`),
		});
		stores.set(owner, persistence);
	}
	return persistedCollectionOptions({
		...(options as Parameters<typeof persistedCollectionOptions>[0]),
		id,
		persistence,
		schemaVersion: 1, // bump when a row's shape changes: the saved rows are dropped
		initialRender: { strategy: "network-first", networkTimeoutMs: 1500 },
	}) as unknown as O;
}
