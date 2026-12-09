import { persistedCollectionOptions } from "@tanstack/expo-db-sqlite-persistence";
import { createExpoSQLitePersistence } from "@tanstack/expo-db-sqlite-persistence";
import {
	deleteDatabaseAsync,
	openDatabaseSync,
	type SQLiteDatabase,
} from "expo-sqlite";

const stores = new Map<
	string,
	ReturnType<typeof createExpoSQLitePersistence>
>();
const files = new Map<string, SQLiteDatabase>();

/**
 * Keeps a collection's rows on the phone, one database per account, so the app opens with the
 * last data it had (offline too) while the server answers.
 */
function store(owner: string) {
	let persistence = stores.get(owner);
	if (!persistence) {
		const database = openDatabaseSync(`data-${owner}.db`);
		files.set(owner, database);
		persistence = createExpoSQLitePersistence({ database });
		stores.set(owner, persistence);
	}
	return persistence;
}

export function persist<O extends object>(
	owner: string,
	id: string,
	options: O,
): O {
	return persistedCollectionOptions({
		...(options as Parameters<typeof persistedCollectionOptions>[0]),
		id,
		persistence: store(owner),
		// no initialRender: saved rows show at once while the server answers (network-first held
		// every screen on a skeleton for up to its timeout, even with the rows on the phone)
		schemaVersion: 1, // bump when a row's shape changes: the saved rows are dropped
	}) as unknown as O;
}

/** A collection only the phone has (no server sync), kept in the same database. */
export function persistLocal<O extends object>(
	owner: string,
	id: string,
	options: O,
): O {
	return persistedCollectionOptions({
		...(options as Parameters<typeof persistedCollectionOptions>[0]),
		id,
		persistence: store(owner),
		schemaVersion: 1,
	}) as unknown as O;
}

/** Signing out: the accounts' saved data leaves the phone (call once their collections stopped). */
export async function forgetSavedData() {
	for (const [owner, database] of files) {
		files.delete(owner);
		stores.delete(owner);
		await database.closeAsync().catch(() => {});
		await deleteDatabaseAsync(`data-${owner}.db`).catch(() => {});
	}
}
