// What shipped and when, for the website's /changelog and the app's What's new page.
export type Change = {
	/** YYYY-MM-DD */
	date: string;
	kind: "new" | "fixed" | "faster";
	area: "website" | "app" | "everywhere";
	title: string;
};

export { CHANGES } from "./changelog.generated";

export const KIND_LABEL: Record<Change["kind"], string> = {
	new: "New",
	fixed: "Fixed",
	faster: "Faster",
};
export const AREA_LABEL: Record<Change["area"], string> = {
	website: "Website",
	app: "App",
	everywhere: "Everywhere",
};

/** The changes grouped by day, newest first. */
export function changesByDay(changes: Change[]) {
	const days = new Map<string, Change[]>();
	for (const c of changes) days.set(c.date, [...(days.get(c.date) ?? []), c]);
	return [...days].map(([date, items]) => ({ date, items }));
}

/** "Dec 8, 2026" for a YYYY-MM-DD day, the same on every device. */
export const fmtChangeDay = (day: string) =>
	new Date(`${day}T00:00:00`).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});

/** Changes a day shows before "View more", and days the page shows before "View older". */
export const DAY_PREVIEW = 5;
export const DAYS_PAGE = 6;
