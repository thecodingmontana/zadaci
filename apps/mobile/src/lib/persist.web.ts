import { localOnlyCollectionOptions } from "@tanstack/react-db";

// The web preview keeps nothing: Expo SQLite on the web needs headers the preview doesn't send.
export const persist = <O extends object>(
	_owner: string,
	id: string,
	options: O,
): O => ({
	...options,
	id,
});

export const persistLocal = <O extends object>(
	_owner: string,
	id: string,
	options: O,
): O =>
	localOnlyCollectionOptions({
		...(options as Parameters<typeof localOnlyCollectionOptions>[0]),
		id,
	}) as unknown as O;

/** Nothing is saved in the web preview. */
export const forgetSavedData = async () => {};
