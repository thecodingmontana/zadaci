// Task vocabulary (reference constants.js), mapped onto our task status enum.

/** Board columns in order: our stored status, its label, and the reference colour token. */
export const TASK_STATUSES = [
	{ id: "idea", name: "Backlog", st: "backlog" },
	{ id: "todo", name: "To Do", st: "todo" },
	{ id: "in_progress", name: "In Progress", st: "progress" },
	{ id: "in_review", name: "Review", st: "review" },
	{ id: "completed", name: "Done", st: "done" },
] as const;

export const taskStatus = (id: string) =>
	TASK_STATUSES.find((s) => s.id === id) ?? TASK_STATUSES[0];

/** Done or dropped tasks don't count as open work. */
export const isClosed = (status: string) =>
	status === "completed" || status === "abandoned";

/** Priorities, highest first, with the weight used for sorting (reference PRIOS). */
export const PRIORITIES = [
	{ id: "urgent", name: "Urgent", w: 4 },
	{ id: "high", name: "High", w: 3 },
	{ id: "medium", name: "Medium", w: 2 },
	{ id: "low", name: "Low", w: 1 },
	{ id: "none", name: "No priority", w: 0 },
] as const;
export type Priority = (typeof PRIORITIES)[number]["id"];
export const priority = (id: string) =>
	PRIORITIES.find((p) => p.id === id) ?? PRIORITIES[4];

/** The workspace label set (reference LABELS). */
export const LABELS = [
	{ id: "design", name: "Design", c: "var(--q-violet)" },
	{ id: "frontend", name: "Frontend", c: "var(--q-blue)" },
	{ id: "backend", name: "Backend", c: "var(--q-teal)" },
	{ id: "research", name: "Research", c: "var(--q-amber)" },
	{ id: "content", name: "Content", c: "var(--q-rose)" },
	{ id: "bug", name: "Bug", c: "var(--q-red)" },
	{ id: "qa", name: "QA", c: "var(--q-green)" },
	{ id: "growth", name: "Growth", c: "var(--q-orange)" },
] as const;
export const LABEL_IDS = LABELS.map((l) => l.id) as string[];
export const label = (id: string) => LABELS.find((l) => l.id === id);

/** A label as the app shows it: a built-in one above, or the workspace's own. */
export type Label = { id: string; name: string; c: string };
/** The colours a workspace's own labels take (the built-ins' palette), by name. */
export const LABEL_COLORS = [
	"violet",
	"blue",
	"teal",
	"amber",
	"rose",
	"red",
	"green",
	"orange",
] as const;
export const labelColor = (name: string | null) =>
	`var(--q-${(LABEL_COLORS as readonly string[]).includes(name ?? "") ? name : "blue"})`;

/** Repeat options and how many days each moves the next due date (reference RECUR_DAYS). */
export const RECUR_DAYS: Record<string, number> = {
	Daily: 1,
	Weekly: 7,
	"Every 2 weeks": 14,
	Monthly: 30,
};
export const RECURS = Object.keys(RECUR_DAYS);

/**
 * When a repeating task's next copy is due. Monthly keeps the day of the month (the 31st comes back
 * on the last day of shorter months, and the 31st again after them); a copy is never due before
 * `today`, so a repeat completed late catches up instead of coming back overdue. Dates are UTC
 * midnights, as due dates are stored.
 */
export function nextDue(due: Date, recur: string, today = new Date()): Date {
	const step = (k: number) => {
		const d = new Date(due);
		if (recur === "Monthly") {
			const day = d.getUTCDate();
			d.setUTCDate(1);
			d.setUTCMonth(d.getUTCMonth() + k);
			const last = new Date(
				Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
			).getUTCDate();
			d.setUTCDate(Math.min(day, last));
		} else d.setUTCDate(d.getUTCDate() + k * (RECUR_DAYS[recur] ?? 7));
		return d;
	};
	const day = Date.UTC(
		today.getUTCFullYear(),
		today.getUTCMonth(),
		today.getUTCDate(),
	);
	let k = 1;
	while (step(k).getTime() < day) k++;
	return step(k);
}

export const ESTIMATES = [
	"30m",
	"1h",
	"2h",
	"4h",
	"1d",
	"2d",
	"3d",
	"5d",
	"8d",
];

/** A task's short code, e.g. WEB-12. */
export const taskKey = (projectKey: string, number: number) =>
	`${projectKey}-${number}`;

/**
 * Markdown-style marks typed into a description: **bold**, *italic* or _italic_. Works on
 * HTML text; the marked text can't hold tags, so markup is never split or invented.
 */
export const inlineMarks = (html: string) => {
	// the marked text starts and ends with a non-space, like markdown: "2 * 3 * 4" stays
	const body = (mark: string) =>
		`([^\\s${mark}<>](?:[^${mark}<>\\n]*?[^\\s${mark}<>])?)`;
	return html
		.replace(new RegExp(`\\*\\*${body("*")}\\*\\*`, "g"), "<b>$1</b>")
		.replace(
			new RegExp(`(^|[^\\w*])\\*${body("*")}\\*(?![\\w*])`, "g"),
			"$1<i>$2</i>",
		)
		.replace(new RegExp(`(^|[^\\w])_${body("_")}_(?!\\w)`, "g"), "$1<i>$2</i>");
};

const escapeHtml = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain description text as the drawer's simple HTML: one paragraph per blank-line block. */
export function descriptionHtml(text: string) {
	return text
		.split(/\n{2,}/)
		.map(
			(block) =>
				`<p>${inlineMarks(escapeHtml(block)).replace(/\n/g, "<br>")}</p>`,
		)
		.join("");
}

/** A web link as a description paragraph. Only http(s), so a link can't run a script. */
export function linkHtml(url: string) {
	const u = new URL(url);
	if (u.protocol !== "https:" && u.protocol !== "http:")
		throw new Error("Only http(s) links");
	const href = escapeHtml(u.href).replace(/"/g, "&quot;");
	return `<p><a href="${href}">${href}</a></p>`;
}

/** How far along a task is: done, its subtasks, else its status (reference taskProg). */
export const taskProgress = (t: {
	status: string;
	subtaskCount: number;
	subtaskDone: number;
}) => {
	if (t.status === "completed") return 100;
	if (t.subtaskCount) return Math.round((t.subtaskDone / t.subtaskCount) * 100);
	return (
		(
			{ idea: 0, todo: 5, in_progress: 45, in_review: 80 } as Record<
				string,
				number
			>
		)[t.status] ?? 0
	);
};

/** "Amina", "Amina, Brian" or "Amina +2". */
export const assigneeLabel = (people: { name: string }[]) =>
	!people.length
		? "Unassigned"
		: people.length === 1
			? (people[0]?.name ?? "")
			: people.length === 2
				? `${people[0]?.name}, ${people[1]?.name}`
				: `${people[0]?.name} +${people.length - 1}`;
