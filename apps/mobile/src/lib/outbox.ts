import { type Collection, createCollection } from "@tanstack/react-db";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql, OFFLINE } from "./api";
import { mergeSave, swapId } from "./outbox-rules";
import { persistLocal } from "./persist";

// Edits made with no connection: kept on the phone, in order, and sent once Zadaci answers again,
// before anything is fetched (lib/db.ts), so a reload can't undo them on screen meanwhile.

type Op = { query: string; variables: unknown };
/**
 * `creates`: the stand-in id a task made offline shows under, until the server gives its own.
 * `merge`: saves of one thing (a page) made offline become one, its patches combined.
 */
type Entry = Op & {
	id: string;
	at: number;
	creates?: string;
	merge?: string;
	prepare?: string;
};
/** `prepare`: work done just before sending (uploading a file kept on the phone), by name */
type Extra = { creates?: string; merge?: string; prepare?: string };

/**
 * The `prepare` steps, by name: `before` gets the waiting variables and returns the ones to send;
 * `after` tidies up once the server has it (the kept file copies).
 */
export const preparers = new Map<
	string,
	{
		before: (variables: unknown) => Promise<unknown>;
		after?: (variables: unknown) => void;
	}
>();

/** Told when a merged save went through, with the server's answer (a page's new version). */
export const afterSent = new Map<string, (data: unknown) => void>();

const boxes = new Map<string, Collection<Entry, string>>();
const noop = async () => {};

function boxOf(owner: string) {
	let c = boxes.get(owner);
	if (!c) {
		c = createCollection(
			persistLocal(owner, "outbox", {
				getKey: (e: Entry) => e.id,
				onInsert: noop,
				onUpdate: noop,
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
	await queueOp(owner, {
		query: operation.loc?.source.body ?? "",
		variables,
	});
	return "queued";
}

/** Keeps an edit to send later. */
export async function queueOp(owner: string, op: Op, extra: Extra = {}) {
	const box = boxOf(owner);
	await box.preload();
	const same =
		extra.merge && [...box.values()].find((e) => e.merge === extra.merge);
	if (same) {
		type Patched = { patch?: object };
		await box
			.update(same.id, (d) => {
				d.variables = mergeSave(
					d.variables as Patched,
					op.variables as Patched,
				);
			})
			.when("settled");
		return;
	}
	const at = Date.now();
	await box
		.insert({ id: `${at}-${seq++}`, at, ...op, ...extra })
		.when("settled");
}

/** Whether a save for `merge` is still waiting (later saves then join it). */
export const isWaiting = (owner: string, merge: string) =>
	[...(boxes.get(owner)?.values() ?? [])].some((e) => e.merge === merge);

/**
 * The connection dropped while sending an edit: kept for later instead (true), and the caller
 * keeps it on screen. Anything else (the server refusing) is false: put back as before.
 */
export async function queueIfOffline(
	owner: string | null,
	error: unknown,
	extra?: Extra,
) {
	const op = (error as { op?: Op }).op;
	if (!owner || (error as Error).message !== OFFLINE || !op) return false;
	await queueOp(owner, op, extra);
	return true;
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
				const prepare = e.prepare && preparers.get(e.prepare);
				const variables = prepare
					? await prepare.before(e.variables)
					: e.variables;
				const data = await graphql(
					{ loc: { source: { body: e.query } } },
					variables,
				);
				if (prepare) prepare.after?.(e.variables);
				if (e.merge) afterSent.get(e.merge)?.(data);
				const made = (Object.values(data as object)[0] as { id?: string })?.id;
				// a task made offline has its id now: edits queued for it use that one
				if (e.creates && made)
					for (const later of Array.from(box.values()))
						if (
							later.id !== e.id &&
							JSON.stringify(later.variables).includes(e.creates)
						)
							await box
								.update(later.id, (d) => {
									d.variables = swapId(d.variables, e.creates as string, made);
								})
								.when("settled");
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

/** A toast's second line for a change kept offline. */
export const OFFLINE_NOTE =
	"Saved on this phone; it goes up once you're online.";
