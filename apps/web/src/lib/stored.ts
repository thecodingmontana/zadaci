import { useEffect, useEffectEvent, useState } from "react";
import { readStored } from "@zadaci/shared/lib/stored";

/**
 * A setting remembered in this browser under `key` (a view's filters, a folded section). Read
 * after mount so the server and the first render agree, again whenever the key changes, and
 * written on every change; private mode and full storage just mean it isn't remembered.
 */
export function useStored<T>(key: string, initial: T) {
	const [value, setValue] = useState(initial);
	// reload only when the key changes
	const load = useEffectEvent((key: string) => {
		try {
			setValue(readStored(localStorage.getItem(key), initial));
		} catch {
			setValue(initial);
		}
	});
	useEffect(() => load(key), [key]);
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
