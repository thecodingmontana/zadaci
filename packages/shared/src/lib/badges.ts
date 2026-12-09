import { fmtDuration } from "./time";

// Badges (playful Zadaci, ZAD-147): earned from real work and kept once earned.

export const BADGES = [
	{
		id: "streak7",
		icon: "icon-[solar--flame-bold]",
		name: "7-day streak",
		note: "Seven days in a row with a finished task or focus session.",
	},
	{
		id: "focus100",
		icon: "icon-[solar--stopwatch-bold]",
		name: "100 pomodoros",
		note: "A hundred focus sessions run to the end.",
	},
	{
		id: "inbox0",
		icon: "icon-[solar--inbox-bold]",
		name: "Inbox zero",
		note: "Read every notification, with at least ten of them.",
	},
	{
		id: "bug",
		icon: "icon-[solar--bug-bold]",
		name: "Bug squasher",
		note: "Finished a Bug task, or one a merged pull request closed.",
	},
	{
		id: "early",
		icon: "icon-[solar--sun-bold]",
		name: "Early bird",
		note: "Finished a task before 7 in the morning.",
	},
	{
		id: "owl",
		icon: "icon-[solar--moon-bold]",
		name: "Night owl",
		note: "Finished a task between 11 at night and 4.",
	},
	{
		id: "shipped",
		icon: "icon-[solar--rocket-bold]",
		name: "Shipped",
		note: "Led a project to Complete.",
	},
	{
		id: "helper",
		icon: "icon-[solar--hand-heart-bold]",
		name: "Helper",
		note: "Finished a task that someone else's task was waiting on.",
	},
] as const;
export type BadgeId = (typeof BADGES)[number]["id"];
export const badge = (id: string) => BADGES.find((b) => b.id === id);

const DAY = 86_400_000;
/** The longest run of consecutive days (YYYY-MM-DD) in a list. */
export function longestRun(days: Iterable<string>) {
	const ms = [...new Set(days)]
		.map((d) => Date.parse(`${d}T00:00:00Z`))
		.sort((a, b) => a - b);
	let best = 0;
	let run = 0;
	ms.forEach((d, i) => {
		run = i > 0 && d - ms[i - 1]! === DAY ? run + 1 : 1;
		best = Math.max(best, run);
	});
	return best;
}

/** The toast for badges earned since the person last looked; null when there are none. */
export function newBadgesToast(earned: string[], seen: string[]) {
	const fresh = earned.map(badge).filter((b) => b && !seen.includes(b.id));
	if (!fresh.length) return null;
	return fresh.length === 1
		? { title: `Badge earned: ${fresh[0]!.name}`, desc: fresh[0]!.note }
		: {
				title: `${fresh.length} badges earned`,
				desc: fresh.map((b) => b!.name).join(", "),
			};
}

/** "Your week" in lines (the Home card and the Monday email); empty when nothing happened. */
export function weekLines(w: {
	tasksDone: number;
	focusSeconds: number;
	focusSessions: number;
	streakDays: number | null;
	badges: string[] | null;
}) {
	const lines: string[] = [];
	if (w.tasksDone)
		lines.push(
			`${w.tasksDone} ${w.tasksDone === 1 ? "task" : "tasks"} finished`,
		);
	if (w.focusSeconds >= 60)
		lines.push(
			`${fmtDuration(w.focusSeconds)} of focus${w.focusSessions ? ` in ${w.focusSessions} ${w.focusSessions === 1 ? "session" : "sessions"}` : ""}`,
		);
	if (!lines.length) return lines;
	if (w.streakDays) lines.push(`A ${w.streakDays}-day streak`);
	const names = (w.badges ?? []).map((id) => badge(id)?.name).filter(Boolean);
	if (names.length)
		lines.push(
			`${names.length === 1 ? "New badge" : "New badges"}: ${names.join(", ")}`,
		);
	return lines;
}
