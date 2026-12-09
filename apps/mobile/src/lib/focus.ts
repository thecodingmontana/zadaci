import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import {
	MY_FOCUS,
	MY_TIMER,
	START_TIMER,
	STOP_TIMER,
} from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "./api";
import { useQuery } from "./query";
import * as SecureStore from "./storage";

// Focus (Pomodoro) and the stopwatch, as on the website's focus widget
// (apps/web components/shell/focus-widget.tsx): a session is a time entry on a task (a focus session
// ends on its own on the server, at focusUntil); pausing stops it and resuming starts one for
// what's left. Breaks, pauses and the lengths live on this phone. The end of a focus session and
// of a break is a scheduled notification, so it rings with the app closed too.

export const LENGTHS = { focus: 25, short: 5, long: 15, every: 4 };
export type Lengths = typeof LENGTHS;
type Break = { endsAt: number; long: boolean };
type Paused =
	| { kind: "focus"; taskId: string; taskName: string; left: number }
	| { kind: "stopwatch"; taskId: string; taskName: string; elapsed: number }
	| { kind: "break"; left: number; long: boolean };
type State = {
	lengths: Lengths;
	mode: "focus" | "stopwatch";
	rest: Break | null;
	paused: Paused | null;
	/** a resumed stopwatch keeps counting from where it was paused */
	carry: { taskId: string; seconds: number } | null;
};

const KEY = "focus-state";
const DONE_ID = "zadaci-focus-done";
let state: State = {
	lengths: LENGTHS,
	mode: "focus",
	rest: null,
	paused: null,
	carry: null,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
	state = { ...state, ...patch };
	for (const l of listeners) l();
	SecureStore.setItemAsync(KEY, JSON.stringify(state)).catch(() => {});
};
SecureStore.getItemAsync(KEY)
	.then((saved) => {
		if (saved) set({ ...state, ...JSON.parse(saved) });
	})
	.catch(() => {});
const useStore = () =>
	useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => state,
	);

const midnight = () => {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d.toISOString();
};

/** The ring of the end of a focus session or a break, at `at` (or now). */
async function ring(title: string, body: string, at?: number) {
	await Notifications.cancelScheduledNotificationAsync(DONE_ID).catch(() => {});
	if (at && at <= Date.now()) return;
	await Notifications.scheduleNotificationAsync({
		identifier: DONE_ID,
		content: { title, body, sound: "default" },
		trigger: at
			? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at }
			: null,
	}).catch(() => {});
}
const unring = () =>
	Notifications.cancelScheduledNotificationAsync(DONE_ID).catch(() => {});

// one focus session's end is handled once, by whichever screen sees it first
let ended = "";

/** The focus timer: what's on the clock, and its buttons. */
export function useFocus(slug: string | null) {
	const vars = slug ? { slug } : null;
	const timerQ = useQuery(MY_TIMER, vars);
	const [since, setSince] = useState(midnight);
	const focusQ = useQuery(MY_FOCUS, slug ? { slug, since } : null);
	const timer = timerQ.data?.workspace?.myTimer ?? null;
	const focus = focusQ.data?.workspace?.myFocus ?? { seconds: 0, sessions: 0 };
	const { lengths, mode, rest, paused, carry } = useStore();
	const [now, setNow] = useState(() => Date.now());
	const [busy, setBusy] = useState(false);
	const { reload: reloadTimer } = timerQ;
	const { reload: reloadFocus } = focusQ;

	useEffect(() => {
		const sub = AppState.addEventListener("change", (s) => {
			if (s !== "active") return;
			setSince(midnight());
			void reloadTimer();
			void reloadFocus();
		});
		return () => sub.remove();
	}, [reloadTimer, reloadFocus]);

	const ticking = Boolean(timer || rest);
	useEffect(() => {
		if (!ticking) return;
		setNow(Date.now());
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [ticking]);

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
	const done = phase === "stopwatch" ? 1 : total ? 1 - seconds / total : 0;
	const isPaused = Boolean(paused) && !timer && !rest;
	const label =
		phase === "focus"
			? "Focus"
			: phase === "stopwatch"
				? "Stopwatch"
				: phase === "break"
					? long
						? "Long break"
						: "Short break"
					: "Ready";
	const task = timer
		? { id: timer.taskId, name: timer.taskName }
		: paused && "taskId" in paused
			? { id: paused.taskId, name: paused.taskName }
			: null;
	const nextLong = (focus.sessions + 1) % lengths.every === 0;
	const breakMins = nextLong ? lengths.long : lengths.short;

	// a focus session that ran out: start the break (the scheduled notification already rang)
	useEffect(() => {
		if (!timer?.focusUntil || now < until || ended === timer.focusUntil) return;
		ended = timer.focusUntil;
		const endsAt = Date.now() + breakMins * 60_000;
		set({ rest: { endsAt, long: nextLong } });
		void ring("Break's over", "Ready for the next focus session?", endsAt);
		void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
		void reloadTimer();
		void reloadFocus();
	}, [timer, now, until, breakMins, nextLong, reloadTimer, reloadFocus]);
	useEffect(() => {
		if (!rest || timer || now < rest.endsAt) return;
		set({ rest: null });
		void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
	}, [rest, timer, now]);

	const fail = (what: string) => (e: Error) =>
		toast.error(`Couldn't ${what}`, { desc: e.message });
	const after = async () => {
		await Promise.all([reloadTimer(), reloadFocus()]);
		setBusy(false);
	};
	const startEntry = async (
		taskId: string,
		taskName: string,
		secs: number | null,
	) => {
		if (!slug) return;
		setBusy(true);
		const startedAt = new Date().toISOString();
		const focusUntil = secs
			? new Date(Date.now() + secs * 1000).toISOString()
			: null;
		if (focusUntil)
			void ring(
				"Focus done",
				`Take a ${breakMins} min break`,
				Date.parse(focusUntil),
			);
		await timerQ
			.change(
				() => graphql(START_TIMER, { slug, taskId, focusSeconds: secs }),
				(d) => {
					if (d.workspace)
						d.workspace.myTimer = {
							taskId,
							taskName,
							projectId: d.workspace.myTimer?.projectId ?? "",
							startedAt,
							focusUntil,
						};
				},
			)
			.catch((e: Error) => {
				void unring();
				fail("start")(e);
			});
		await after();
	};
	const stopEntry = async (what: string) => {
		if (!slug || !timer) return;
		setBusy(true);
		await timerQ
			.change(
				() => graphql(STOP_TIMER, { slug }),
				(d) => {
					if (d.workspace) d.workspace.myTimer = null;
				},
			)
			.catch(fail(what));
		await after();
	};

	/** Play: resume what's paused, or start a task in the chosen kind. */
	const play = (pick?: { id: string; name: string }) => {
		if (!pick && paused) {
			set({ paused: null });
			if (paused.kind === "break") {
				const endsAt = Date.now() + paused.left * 1000;
				set({ rest: { endsAt, long: paused.long } });
				return void ring(
					"Break's over",
					"Ready for the next focus session?",
					endsAt,
				);
			}
			if (paused.kind === "stopwatch") {
				set({ carry: { taskId: paused.taskId, seconds: paused.elapsed } });
				return void startEntry(paused.taskId, paused.taskName, null);
			}
			return void startEntry(paused.taskId, paused.taskName, paused.left);
		}
		if (!pick) return;
		set({ paused: null, rest: null, carry: null });
		void startEntry(
			pick.id,
			pick.name,
			mode === "focus" ? lengths.focus * 60 : null,
		);
	};
	const pause = () => {
		void unring();
		if (rest)
			return set({
				paused: { kind: "break", left: seconds, long: rest.long },
				rest: null,
			});
		if (!timer) return;
		set({
			paused: until
				? {
						kind: "focus",
						taskId: timer.taskId,
						taskName: timer.taskName,
						left: seconds,
					}
				: {
						kind: "stopwatch",
						taskId: timer.taskId,
						taskName: timer.taskName,
						elapsed: seconds,
					},
		});
		void stopEntry("pause");
	};
	/** Stop: end everything (the time so far stays logged on the task). */
	const end = () => {
		void unring();
		set({ paused: null, rest: null, carry: null });
		void stopEntry("stop the timer");
	};
	const skip = () => {
		void unring();
		if (rest || paused?.kind === "break")
			return set({ rest: null, paused: null });
		const endsAt = Date.now() + breakMins * 60_000;
		set({ paused: null, rest: { endsAt, long: nextLong } });
		void ring("Break's over", "Ready for the next focus session?", endsAt);
		void stopEntry("skip");
	};

	return {
		phase,
		label,
		seconds,
		done,
		isPaused,
		task,
		round: focus.sessions % lengths.every,
		today: focus,
		lengths,
		mode,
		busy,
		setMode: (m: State["mode"]) => set({ mode: m }),
		setLengths: (l: Lengths) => set({ lengths: l }),
		play,
		pause,
		end,
		skip,
	};
}
