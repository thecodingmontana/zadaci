// Quick add (New task on the website and the app): "Ship it tomorrow #web @grace !high" fills in
// the due date, project, assignee and priority. Due dates have no time of day, so a time stays
// in the title. A token counts once a space follows it, so typing
// "#we" doesn't grab a project before you've finished; the form passes text + " " on save.

export type QuickSet = {
	dueDate?: string;
	projectId?: string;
	assigneeId?: string;
	priority?: string;
};

const DAY = 86_400_000;
const WEEKDAYS = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
];
const MONTHS = [
	"jan",
	"feb",
	"mar",
	"apr",
	"may",
	"jun",
	"jul",
	"aug",
	"sep",
	"oct",
	"nov",
	"dec",
];
const PRIORITY: Record<string, string> = {
	urgent: "urgent",
	high: "high",
	medium: "medium",
	low: "low",
	"1": "urgent",
	"2": "high",
	"3": "medium",
	"4": "low",
};

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** The date a phrase names, from today (YYYY-MM-DD); null when it isn't one. */
function dateOf(phrase: string, today: string): string | null {
	const p = phrase.toLowerCase().replace(/\s+/g, " ");
	const t = at(today);
	if (p === "today" || p === "tod") return today;
	if (p === "tomorrow" || p === "tmrw" || p === "tmr") return iso(t + DAY);
	if (p === "next week")
		return iso(t + ((8 - new Date(t).getUTCDay()) % 7 || 7) * DAY);
	const inN = p.match(/^in (\d{1,3}) (day|days|week|weeks)$/);
	if (inN)
		return iso(t + Number(inN[1]) * (inN[2]!.startsWith("week") ? 7 : 1) * DAY);
	const wd = p.replace(/^next /, "");
	const w = WEEKDAYS.findIndex((d) => wd.length >= 3 && d.startsWith(wd));
	if (w >= 0)
		return iso(t + ((w - new Date(t).getUTCDay() + 7) % 7 || 7) * DAY);
	const md =
		p.match(/^([a-z]{3,9}) (\d{1,2})$/) ?? p.match(/^(\d{1,2}) ([a-z]{3,9})$/);
	if (md) {
		const [mon, d] = /\d/.test(md[1]!)
			? [md[2]!, Number(md[1])]
			: [md[1]!, Number(md[2])];
		const m = MONTHS.indexOf(mon.slice(0, 3));
		if (m < 0 || d < 1 || d > 31) return null;
		const year = Number(today.slice(0, 4));
		const make = (y: number) => {
			const day = new Date(Date.UTC(y, m, d));
			return day.getUTCMonth() === m ? iso(day.getTime()) : null;
		};
		const thisYear = make(year);
		// a date already past this year means next year's
		return thisYear && thisYear >= today ? thisYear : make(year + 1);
	}
	return null;
}

const DATE_PHRASE =
	/(?<=^|\s)(today|tod|tomorrow|tmrw|tmr|next week|in \d{1,3} (?:days?|weeks?)|(?:next )?(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|[a-z]{3,9} \d{1,2}|\d{1,2} [a-z]{3,9})(?=\s)/gi;

/** What the text sets, and the title left once the recognised tokens are taken out. */
export function parseQuick(
	text: string,
	ctx: {
		today: string;
		projects: { id: string; title: string; key?: string | null }[];
		members: { id: string; name: string }[];
	},
): { title: string; set: QuickSet } {
	const set: QuickSet = {};
	let title = text.replace(
		/(?<=^|\s)([#@!])(\S+)(?=\s)/g,
		(all, sign: string, word: string) => {
			const w = word.toLowerCase();
			if (sign === "!") {
				const p = PRIORITY[w];
				if (!p || set.priority) return all;
				set.priority = p;
				return "";
			}
			if (sign === "#") {
				const p =
					ctx.projects.find((x) => x.key?.toLowerCase() === w) ??
					ctx.projects.find((x) => squash(x.title).startsWith(w));
				if (!p || set.projectId) return all;
				set.projectId = p.id;
				return "";
			}
			const m =
				ctx.members.find((x) => x.name.toLowerCase().split(/\s+/)[0] === w) ??
				ctx.members.find((x) => squash(x.name).startsWith(w));
			if (!m || set.assigneeId) return all;
			set.assigneeId = m.id;
			return "";
		},
	);
	title = title.replace(DATE_PHRASE, (all, phrase: string) => {
		if (set.dueDate) return all;
		const d = dateOf(phrase, ctx.today);
		if (!d) return all;
		set.dueDate = d;
		return "";
	});
	return { title: title.replace(/ {2,}/g, " ").replace(/^ /, ""), set };
}

/** A New task form with what the typed tokens set (a person is added to the assignees). */
export function applyQuick<
	F extends {
		projectId: string;
		assigneeIds: string[];
		priority: string;
		dueDate: string | null;
	},
>(f: F, s: QuickSet): F {
	return {
		...f,
		...(s.projectId && { projectId: s.projectId }),
		...(s.assigneeId &&
			!f.assigneeIds.includes(s.assigneeId) && {
				assigneeIds: [...f.assigneeIds, s.assigneeId],
			}),
		...(s.priority && { priority: s.priority }),
		...(s.dueDate && { dueDate: s.dueDate }),
	};
}
