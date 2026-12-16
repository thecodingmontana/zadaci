// Pages that work without Apollo: their router never loads it, and leaving one for an app page
// is a full page load, so the app always starts with its Apollo client in place.
const STATIC_PAGES = new Set(["/", "/terms", "/privacy", "/changelog"]);

export const isStaticPage = (path: string) =>
	STATIC_PAGES.has(path.replace(/(.)\/$/, "$1"));
