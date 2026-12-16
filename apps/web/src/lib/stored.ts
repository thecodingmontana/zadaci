import { useSyncExternalStore } from "react";
import { readStored } from "@zadaci/shared/lib/stored";

// what this tab saved, for when the browser won't keep it (private mode, full storage)
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
// each key's value parsed once per saved text, so renders get the same object until it changes
const parsed = new Map<string, { raw: string | null; value: unknown }>();

function subscribe(changed: () => void) {
	// another tab saved: its value wins over this tab's memory
	const onStorage = (e: StorageEvent) => {
		if (e.key) memory.delete(e.key);
		changed();
	};
	listeners.add(changed);
	addEventListener("storage", onStorage);
	return () => {
		listeners.delete(changed);
		removeEventListener("storage", onStorage);
	};
}

function readRaw(key: string) {
	const kept = memory.get(key);
	if (kept !== undefined) return kept;
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function valueOf<T>(key: string, raw: string | null, initial: T): T {
	let hit = parsed.get(key);
	if (!hit || hit.raw !== raw) {
		hit = { raw, value: readStored(raw, initial) };
		parsed.set(key, hit);
	}
	return hit.value as T;
}

/**
 * A setting remembered in this browser under `key` (a view's filters, a folded section). The
 * server and the first render use `initial`; then the saved value, kept in step across tabs and
 * written on every change. Private mode and full storage just mean it lasts until the tab closes.
 */
export function useStored<T>(key: string, initial: T) {
	const raw = useSyncExternalStore(
		subscribe,
		() => readRaw(key),
		() => null,
	);
	const value = valueOf(key, raw, initial);
	const set = (next: T | ((prev: T) => T)) => {
		const value =
			typeof next === "function"
				? (next as (prev: T) => T)(valueOf(key, readRaw(key), initial))
				: next;
		const text = JSON.stringify(value);
		memory.set(key, text);
		try {
			localStorage.setItem(key, text);
		} catch {}
		for (const changed of listeners) changed();
	};
	return [value, set] as const;
}
