// The focus timer's rules, web and app: lengths, what's paused, and what the clock shows.

export const LENGTHS = { focus: 25, short: 5, long: 15, every: 4 };
export type Lengths = typeof LENGTHS;
export type Break = { endsAt: number; long: boolean };
export type Paused =
	| { kind: "focus"; taskId: string; taskName: string; left: number }
	| { kind: "stopwatch"; taskId: string; taskName: string; elapsed: number }
	| { kind: "break"; left: number; long: boolean };

/** Today's start on this device, for "focused today". */
export const midnight = () => {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d.toISOString();
};

/**
 * What the clock shows: a running entry (focus counts down, stopwatch up, plus what it had when
 * paused), a break, or something paused; `total` is the full length (0 for a stopwatch).
 */
export function focusClock({
	timer,
	rest,
	paused,
	carry,
	lengths,
	now,
}: {
	timer:
		| { taskId: string; startedAt: string; focusUntil?: string | null }
		| null
		| undefined;
	rest: Break | null;
	paused: Paused | null;
	carry: { taskId: string; seconds: number } | null;
	lengths: Lengths;
	now: number;
}) {
	const until = timer?.focusUntil ? Date.parse(timer.focusUntil) : 0;
	const left = (at: number) => Math.max(0, Math.ceil((at - now) / 1000));
	const phase: "focus" | "stopwatch" | "break" | null = timer
		? until
			? "focus"
			: "stopwatch"
		: rest
			? "break"
			: (paused?.kind ?? null);
	const long = rest?.long ?? (paused?.kind === "break" && paused.long);
	const seconds = timer
		? until
			? left(until)
			: Math.max(0, Math.floor((now - Date.parse(timer.startedAt)) / 1000)) +
				(carry?.taskId === timer.taskId ? carry.seconds : 0)
		: rest
			? left(rest.endsAt)
			: paused
				? paused.kind === "stopwatch"
					? paused.elapsed
					: paused.left
				: lengths.focus * 60;
	const total =
		phase === "focus"
			? lengths.focus * 60
			: phase === "break"
				? (long ? lengths.long : lengths.short) * 60
				: 0;
	return { phase, long, seconds, total };
}
