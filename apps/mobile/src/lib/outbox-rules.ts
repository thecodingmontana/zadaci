// The outbox's two rewrites, kept apart from the phone's storage so they can be tested.

/** A task made offline got its real id: every mention of the stand-in in an edit becomes it. */
export const swapId = (variables: unknown, from: string, to: string): unknown =>
	JSON.parse(JSON.stringify(variables).replaceAll(from, to));

/** Two waiting saves of one page become one: the later patch wins field by field. */
export function mergeSave<V extends { patch?: object }>(older: V, newer: V): V {
	return { ...older, patch: { ...older.patch, ...newer.patch } };
}
