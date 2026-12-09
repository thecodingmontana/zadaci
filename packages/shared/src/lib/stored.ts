// Settings remembered on the device (the website's localStorage, the app's secure store).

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
