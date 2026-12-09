// Workload (ZAD-159): each person's open work for the next few weeks against a weekly capacity.
// A task counts in the week of its due date (overdue ones in this week); its estimate in hours
// (a day is 8 hours); tasks with no estimate still count toward the task total.
// shortcut: no drag to reassign yet; add it if the team asks.

/** Weekly capacity choices in hours (workspace setting `capacity`). */
export const CAPACITIES = [10, 20, 30, 35, 40, 45, 50] as const;
export const DEFAULT_CAPACITY = 40;

/** An estimate like "30m", "2h" or "1d" in hours; 0 for none or anything else. */
export function estimateHours(estimate: string | null | undefined) {
	const m = estimate?.match(/^(\d+(?:\.\d+)?)([mhd])$/);
	if (!m) return 0;
	const n = Number(m[1]);
	return m[2] === "m" ? n / 60 : m[2] === "d" ? n * 8 : n;
}

/** Monday 00:00 (local) of the week holding `d`. */
export function weekStart(d: Date) {
	const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
	s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
	return s;
}

type LoadTask = {
	assigneeId: string | null;
	status: string;
	dueDate: string | null;
	estimate: string | null;
};
export type WeekLoad = { start: Date; hours: number; tasks: number };

/** Per person: `weeks` weeks from this one, plus open tasks with no due date. */
export function weeklyLoad(
	tasks: LoadTask[],
	memberIds: string[],
	weeks = 4,
	now = new Date(),
) {
	const first = weekStart(now);
	const starts = Array.from({ length: weeks }, (_, i) => {
		const s = new Date(first);
		s.setDate(s.getDate() + 7 * i);
		return s;
	});
	const rows = new Map(
		memberIds.map((id) => [
			id,
			{
				weeks: starts.map((start): WeekLoad => ({ start, hours: 0, tasks: 0 })),
				undated: 0,
			},
		]),
	);
	for (const t of tasks) {
		const row = t.assigneeId ? rows.get(t.assigneeId) : undefined;
		if (!row || t.status === "completed" || t.status === "abandoned") continue;
		if (!t.dueDate) {
			row.undated++;
			continue;
		}
		// "YYYY-MM-DD" (or an ISO time): the day it's due, in local time
		const [y, mo, d] = t.dueDate.slice(0, 10).split("-").map(Number);
		const due = new Date(y ?? 0, (mo ?? 1) - 1, d ?? 1);
		const i = Math.max(
			0,
			Math.floor((due.getTime() - first.getTime()) / (7 * 86_400_000)),
		);
		const w = row.weeks[i];
		if (!w) continue; // further out than the view
		w.hours += estimateHours(t.estimate);
		w.tasks++;
	}
	return rows;
}
