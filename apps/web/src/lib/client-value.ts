import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * A value only the browser knows (storage, the address bar, the time zone): `server` while the
 * page renders on the server and hydrates, the browser's own right after. `read` must return the
 * same value each time it's called until that value really changes (a string, a number, a cached
 * object).
 */
export function useClientValue<T>(read: () => T, server: T): T {
	return useSyncExternalStore(never, read, () => server);
}
