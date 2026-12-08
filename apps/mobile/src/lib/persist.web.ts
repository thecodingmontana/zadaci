// The web preview keeps nothing: Expo SQLite on the web needs headers the preview doesn't send.
export const persist = <O extends object>(
	_owner: string,
	id: string,
	options: O,
): O => ({
	...options,
	id,
});
