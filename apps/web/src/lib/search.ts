// URL search params checked by hand (zod was ~87KB of every page's first load for these): a value
// of the wrong shape is dropped, so a bad link opens the page with its defaults
export type Search = Record<string, unknown>;

/** Every key optional, as the URL may leave any of them out. Declare it as a const above the
 * route: written inline in the route's options, TypeScript types the search as {}. */
export const search =
	<T>(read: (s: Search) => T) =>
	(s: Search): Partial<T> =>
		read(s) as Partial<T>;

export const str = (v: unknown, max = 2000) =>
	typeof v === "string" && v.length <= max ? v : undefined;

export const oneOf = <const T extends readonly string[]>(v: unknown, list: T) =>
	(list as readonly unknown[]).includes(v) ? (v as T[number]) : undefined;

export const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);

export const strs = (v: unknown) =>
	Array.isArray(v) && v.every((x) => typeof x === "string")
		? (v as string[])
		: undefined;
