import { useEffect, useState } from "react";
import { readStored } from "@zadaci/shared/lib/stored";
import * as SecureStore from "./storage";

/**
 * A setting remembered on this phone under `key` (the website's useStored): a view's filters, a
 * folded column. Read when the key changes, written on every change; a store that refuses just
 * means it isn't remembered.
 */
export function useStored<T>(key: string, initial: T) {
	// the phone's store only takes letters, digits, ".", "-" and "_" in a key
	const safe = key.replace(/[^\w.-]/g, "_");
	const [value, setValue] = useState(initial);
	// another key starts from its default until its saved value is read
	const [readFor, setReadFor] = useState(safe);
	if (readFor !== safe) {
		setReadFor(safe);
		setValue(initial);
	}
	useEffect(() => {
		let live = true;
		SecureStore.getItemAsync(safe)
			.then((saved) => live && setValue(readStored(saved, initial)))
			.catch(() => {});
		return () => {
			live = false;
		};
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- reload only when the key changes
	}, [safe]);
	const set = (next: T | ((prev: T) => T)) =>
		setValue((prev) => {
			const value =
				typeof next === "function" ? (next as (prev: T) => T)(prev) : next;
			void SecureStore.setItemAsync(safe, JSON.stringify(value)).catch(
				() => {},
			);
			return value;
		});
	return [value, set] as const;
}
