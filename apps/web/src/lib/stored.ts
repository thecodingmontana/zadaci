import { useEffect, useState } from "react";

/** A saved value: JSON, or the bare text older versions wrote for a single choice ("week"). */
export function readStored<T>(saved: string | null, initial: T): T {
	if (saved === null) return initial;
	let value: unknown;
	try {
		value = JSON.parse(saved);
	} catch {
		value = saved;
	}
	// an object saved before a new field existed keeps that field's default
	return initial &&
		typeof initial === "object" &&
		!Array.isArray(initial) &&
		value &&
		typeof value === "object" &&
		!Array.isArray(value)
		? { ...initial, ...value }
		: (value as T);
}

/**
 * A setting remembered in this browser under `key` (a view's filters, a folded section). Read
 * after mount so the server and the first render agree, again whenever the key changes, and
 * written on every change; private mode and full storage just mean it isn't remembered.
 */
export function useStored<T>(key: string, initial: T) {
	const [value, setValue] = useState(initial);
	// oxlint-disable-next-line react-hooks/exhaustive-deps -- reload only when the key changes
	useEffect(() => {
		try {
			setValue(readStored(localStorage.getItem(key), initial));
		} catch {
			setValue(initial);
		}
	}, [key]);
	const set = (next: T | ((prev: T) => T)) =>
		setValue((prev) => {
			const value =
				typeof next === "function" ? (next as (prev: T) => T)(prev) : next;
			try {
				localStorage.setItem(key, JSON.stringify(value));
			} catch {}
			return value;
		});
	return [value, set] as const;
}
