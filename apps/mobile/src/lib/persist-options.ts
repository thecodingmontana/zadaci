/**
 * How a synced collection opens: its saved rows show at once (timeout 0) while the server
 * answers. Without it, a first fetch that fails (opening offline) put the collection in error,
 * so every screen stayed on a skeleton and edits were refused.
 */
export const SYNCED_OPEN = {
	initialRender: { strategy: "network-first", networkTimeoutMs: 0 },
	schemaVersion: 1, // bump when a row's shape changes: the saved rows are dropped
} as const;
