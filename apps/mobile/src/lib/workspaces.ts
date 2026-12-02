import { useSyncExternalStore } from "react";

// Whether the signed-in account has a workspace yet (undefined: not known yet). The root layout
// asks the server; finishing onboarding says yes.
let has: boolean | undefined;
const listeners = new Set<() => void>();

export function setHasWorkspace(value: boolean | undefined) {
	has = value;
	for (const listener of listeners) listener();
}

export const useHasWorkspace = () =>
	useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => has,
	);
