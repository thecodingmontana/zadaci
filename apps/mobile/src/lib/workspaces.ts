import { useSyncExternalStore } from "react";
import * as SecureStore from "./storage";

// Whether the signed-in account has a workspace yet (undefined: not known yet), and which one the
// app shows. The root layout asks the server; finishing onboarding or joining says yes.
let has: boolean | undefined;
let slug: string | null = null;
const listeners = new Set<() => void>();
const KEY = "zadaci.workspace";
const notify = () => {
	for (const listener of listeners) listener();
};

export function setHasWorkspace(value: boolean | undefined) {
	has = value;
	notify();
}

/** Opens a workspace, and remembers it for the next start. */
export function setWorkspace(next: string) {
	slug = next;
	has = true;
	SecureStore.setItemAsync(KEY, next).catch(() => {});
	notify();
}

/** Signed out: the next account on this phone doesn't open this one's workspace. */
export function forgetWorkspace() {
	slug = null;
	has = undefined;
	SecureStore.deleteItemAsync(KEY).catch(() => {});
	notify();
}

/**
 * At start: the workspace opened last time shows at once, before the server answers (which then
 * confirms it, or picks another).
 */
export async function openSaved() {
	const saved = await SecureStore.getItemAsync(KEY).catch(() => null);
	// skipped only if the server already chose one (or said there are none): offline, its failed
	// request usually comes back before this read, and must not leave the app without a workspace
	if (!saved || slug !== null || has === false) return;
	slug = saved;
	has = true;
	notify();
}

/** The workspaces the account belongs to arrived: keep the remembered one, else the first. */
export async function chooseWorkspace(slugs: string[]) {
	const saved = await SecureStore.getItemAsync(KEY).catch(() => null);
	slug = saved && slugs.includes(saved) ? saved : (slugs[0] ?? null);
	has = slugs.length > 0;
	notify();
}

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};
export const useHasWorkspace = () => useSyncExternalStore(subscribe, () => has);
/** The workspace on screen; null before one is known. */
export const currentWorkspace = () => slug;
export const useWorkspace = () =>
	useSyncExternalStore(subscribe, currentWorkspace);
