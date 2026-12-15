import { type Collection, createCollection } from "@tanstack/react-db";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql, OFFLINE } from "./api";
import { persistLocal } from "./persist";

// Edits made with no connection: kept on the phone, in order, and sent once Zadaci answers again,
// before anything is fetched (lib/db.ts), so a reload can't undo them on screen meanwhile.

type Entry = { id: string; at: number; query: string; variables: unknown };

const boxes = new Map<string, Collection<Entry, string>>();
const noop = async () => {};

function boxOf(owner: string) {
	let c = boxes.get(owner);
	if (!c) {
		c = createCollection(
			persistLocal(owner, "outbox", {
				getKey: (e: Entry) => e.id,
				onInsert: noop,
				onDelete: noop,
			}) as unknown as Parameters<typeof createCollection>[0],
		) as unknown as Collection<Entry, string>;
		boxes.set(owner, c);
	}
	return c;
}

let seq = 0;

/**
 * Sends an edit, or keeps it for later when there's no connection: "queued" then, and the caller
 * shows the edit as done. The server refusing it still throws, so it's put back as before.
 */
export async function sendOrQueue<R, V>(
	owner: string,
	operation: Parameters<typeof graphql<R, V>>[0],
	variables: V,
): Promise<"sent" | "queued"> {
	const box = boxOf(owner);
	await box.preload();
	// behind edits still waiting, so the server gets them in the order they were made
	if (box.size === 0)
		try {
			await graphql(operation, variables);
			return "sent";
		} catch (error) {
			if ((error as Error).message !== OFFLINE) throw error;
		}
	const at = Date.now();
	await box
		.insert({
			id: `${at}-${seq++}`,
			at,
			query: operation.loc?.source.body ?? "",
			variables,
		})
		.when("settled");
	return "queued";
}

let flushing: Promise<number> | null = null;

/** Sends the waiting edits in order; stops at the first that can't get through. Returns how many went. */
export function flushOutbox(owner: string): Promise<number> {
	flushing ??= (async () => {
		const box = boxOf(owner);
		await box.preload();
		let sent = 0;
		for (const e of [...box.values()].sort((a, b) => a.at - b.at)) {
			try {
				await graphql({ loc: { source: { body: e.query } } }, e.variables);
			} catch (error) {
				const message = (error as Error).message;
				if (message === OFFLINE) break;
				// refused now (the task went, access changed): dropped, and the reload shows the truth
				toast.error("A change made offline wasn't saved", { desc: message });
			}
			await box
				.delete(e.id)
				.when("settled")
				.catch(() => {});
			sent++;
		}
		return sent;
	})().finally(() => {
		flushing = null;
	});
	return flushing;
}

/** How many edits are waiting for a connection. */
export const waiting = (owner: string) => boxes.get(owner)?.size ?? 0;
