// Streaks (playful Zadaci): a day counts when you finish a task or a whole focus session. One
// freeze a week covers a single day off between two counted days; today never breaks the streak
// before it's over.

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** The Monday that starts a day's week. */
const weekOf = (day: string) => {
	const ms = at(day);
	return iso(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY);
};

/** Whether a time zone name is a real one (Intl knows it). */
export function isZone(tz: string) {
	try {
		new Intl.DateTimeFormat("en", { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

/** Today's date (YYYY-MM-DD) in a time zone; an unknown zone counts as UTC. */
export function localDay(tz: string, now = new Date()) {
	try {
		return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
	} catch {
		return iso(now.getTime());
	}
}

export type Streak = {
	days: number;
	activeToday: boolean;
	/** days off the freeze covered, newest first */
	frozen: string[];
	/** this week's freeze is still there */
	freezeLeft: boolean;
};

/** The streak ending today (or yesterday, while today is still open) from the days that counted. */
export function streak(active: Iterable<string>, today: string): Streak {
	const on = new Set(active);
	const used = new Set<string>();
	const frozen: string[] = [];
	const activeToday = on.has(today);
	let day = activeToday ? at(today) : at(today) - DAY;
	let days = 0;
	for (let i = 0; i < 1000; i++, day -= DAY) {
		const d = iso(day);
		if (on.has(d)) {
			days++;
			continue;
		}
		const week = weekOf(d);
		// a single day off, inside a streak, once a week
		if (days > 0 && on.has(iso(day - DAY)) && !used.has(week)) {
			used.add(week);
			frozen.push(d);
			continue;
		}
		break;
	}
	return { days, activeToday, frozen, freezeLeft: !used.has(weekOf(today)) };
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The streak's one-line explanation (the chip's tooltip, the app's caption). */
export function streakNote(
	s: Pick<Streak, "days" | "activeToday" | "frozen" | "freezeLeft">,
) {
	const today = s.activeToday
		? "Kept today."
		: s.days
			? "Finish a task or a focus session today to keep it."
			: "Finish a task or a focus session to start one.";
	const ice = s.frozen[0]
		? ` A freeze covered ${WEEKDAY[new Date(`${s.frozen[0]}T00:00:00Z`).getUTCDay()]}.`
		: "";
	return `${today}${ice} ${s.freezeLeft ? "This week's freeze is ready." : "This week's freeze is used."}`;
}

/**
 * The progress page's calendar: `weeks` columns of Monday-to-Sunday days, the last one holding
 * today (and the rest of its week, still to come).
 */
export function calendarWeeks(today: string, weeks = 12) {
	const monday = at(weekOf(today));
	return Array.from({ length: weeks }, (_, w) =>
		Array.from({ length: 7 }, (_, d) =>
			iso(monday - (weeks - 1 - w) * 7 * DAY + d * DAY),
		),
	);
}
