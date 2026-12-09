import { useMutation, useQuery } from "@apollo/client/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "#/lib/toast";
import { useStored } from "#/lib/stored";
import {
	MY_FOCUS,
	MY_TIMER,
	START_TIMER,
	STOP_TIMER,
	TASKS,
} from "@zadaci/shared/graphql/operations";
import { fmtClock, fmtDuration } from "@zadaci/shared/lib/time";

// Focus (Pomodoro) and the stopwatch in one floating widget, bottom right of every workspace
// page: a round button, or the live clock while something runs; open, it picks a task, starts a
// focus session or the stopwatch, and shows today's focus. Both are the same time entries as the
// task drawer's timer (a focus session ends on its own on the server, at focusUntil); breaks only
// live in this browser. The clock also goes in the tab's title, and the phone shows the same timer
// in its notification bar (apps/api pushTimer).

const PREFIX = /^⏱ [\d:]+ · /;
const LENGTHS = { focus: 25, short: 5, long: 15, every: 4 };
type Break = { endsAt: number; long: boolean };

const midnight = () => {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d.toISOString();
};

/** A soft two-note chime, made on the spot (no sound file to load). */
function chime() {
	try {
		const ctx = new AudioContext();
		[660, 880].forEach((hz, i) => {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			const at = ctx.currentTime + i * 0.22;
			osc.frequency.value = hz;
			gain.gain.setValueAtTime(0.0001, at);
			gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
			osc.connect(gain).connect(ctx.destination);
			osc.start(at);
			osc.stop(at + 0.65);
		});
		setTimeout(() => void ctx.close(), 1200);
	} catch {
		// no sound (blocked or unsupported): the notification and the widget still say it
	}
}

function tell(title: string, body: string) {
	chime();
	if (
		typeof Notification !== "undefined" &&
		Notification.permission === "granted"
	)
		new Notification(title, {
			body,
			icon: "/favicon-32x32.png",
			tag: "zadaci-focus",
		});
}

export function FocusWidget({ slug }: { slug: string }) {
	const { data, refetch } = useQuery(MY_TIMER, { variables: { slug } });
	const timer = data?.workspace?.myTimer ?? null;
	const [since, setSince] = useState(midnight);
	const today = useQuery(MY_FOCUS, { variables: { slug, since } });
	const focus = today.data?.workspace?.myFocus ?? { seconds: 0, sessions: 0 };
	const [lengths, setLengths] = useStored("focus-lengths", LENGTHS);
	const [mode, setMode] = useStored<"focus" | "stopwatch">(
		"focus-mode",
		"focus",
	);
	const [rest, setRest] = useStored<Break | null>("focus-break", null);
	const [open, setOpen] = useState(false);
	const [settings, setSettings] = useState(false);
	const [now, setNow] = useState(() => Date.now());
	const refresh = ["MyTimer", "MyFocus", "TaskDetail"];
	const [start, starting] = useMutation(START_TIMER, {
		refetchQueries: refresh,
	});
	const [stop, stopping] = useMutation(STOP_TIMER, { refetchQueries: refresh });

	// started on the phone or in another tab: shows when this tab is looked at again
	useEffect(() => {
		const again = () => {
			if (document.visibilityState !== "visible") return;
			setSince(midnight());
			void refetch();
			void today.refetch();
		};
		document.addEventListener("visibilitychange", again);
		return () => document.removeEventListener("visibilitychange", again);
	}, [refetch, today]);

	const ticking = Boolean(timer || rest);
	useEffect(() => {
		if (!ticking) return;
		setNow(Date.now());
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [ticking]);

	const until = timer?.focusUntil ? Date.parse(timer.focusUntil) : 0;
	const left = (at: number) => Math.max(0, Math.ceil((at - now) / 1000));
	const seconds = !timer
		? rest
			? left(rest.endsAt)
			: 0
		: until
			? left(until)
			: Math.max(0, Math.floor((now - Date.parse(timer.startedAt)) / 1000));

	// a focus session that ran out here: chime, log it, and start the break
	const ended = useRef("");
	useEffect(() => {
		if (!timer?.focusUntil || now < until || ended.current === timer.focusUntil)
			return;
		ended.current = timer.focusUntil;
		const long = (focus.sessions + 1) % lengths.every === 0;
		const mins = long ? lengths.long : lengths.short;
		setRest({ endsAt: Date.now() + mins * 60_000, long });
		tell("Focus done", `Take a ${mins} min break`);
		void refetch();
		void today.refetch();
	}, [timer, now, until, focus.sessions, lengths, setRest, refetch, today]);
	useEffect(() => {
		if (!rest || timer || now < rest.endsAt) return;
		setRest(null);
		setOpen(true);
		tell("Break's over", "Ready for the next focus session?");
	}, [rest, timer, now, setRest]);

	// the page sets the title; the clock goes in front of it while something runs
	const live = Boolean(timer || rest);
	useEffect(() => {
		const base = document.title.replace(PREFIX, "");
		document.title = live ? `⏱ ${fmtClock(seconds)} · ${base}` : base;
	}, [live, seconds]);
	useEffect(
		() => () => {
			document.title = document.title.replace(PREFIX, "");
		},
		[],
	);

	const fail = (what: string) => (error: Error) =>
		toast.error(`Couldn't ${what}`, { desc: error.message });
	const begin = (taskId: string) => {
		if (
			mode === "focus" &&
			typeof Notification !== "undefined" &&
			Notification.permission === "default"
		)
			void Notification.requestPermission();
		setRest(null);
		start({
			variables: {
				slug,
				taskId,
				focusSeconds: mode === "focus" ? lengths.focus * 60 : null,
			},
		}).catch(fail("start"));
	};
	const end = () => stop({ variables: { slug } }).catch(fail("stop the timer"));

	const phase = timer
		? until
			? "Focus"
			: "Stopwatch"
		: rest
			? rest.long
				? "Long break"
				: "Short break"
			: null;
	const round = focus.sessions % lengths.every;

	if (!open)
		return (
			<button
				type="button"
				className={`focus-fab${phase ? " live" : ""}${rest && !timer ? " rest" : ""}`}
				onClick={() => setOpen(true)}
				aria-label={
					phase ? `${phase} ${fmtClock(seconds)}, open` : "Focus and stopwatch"
				}
				data-tip={phase ? undefined : "Focus"}
			>
				{phase ? (
					<>
						<span className="focus-dot" aria-hidden="true" />
						<span className="focus-fab-clock">{fmtClock(seconds)}</span>
					</>
				) : (
					<span
						className="icon-[solar--stopwatch-linear] size-5"
						aria-hidden="true"
					/>
				)}
			</button>
		);

	return (
		<section className="focus-card" aria-label="Focus">
			<header className="focus-head">
				{phase ? (
					<span className={`focus-phase${rest && !timer ? " rest" : ""}`}>
						<span className="focus-dot" aria-hidden="true" />
						{phase}
					</span>
				) : (
					<div className="seg" role="group" aria-label="Kind">
						{(["focus", "stopwatch"] as const).map((m) => (
							<button
								key={m}
								type="button"
								className={mode === m ? "on" : ""}
								aria-pressed={mode === m}
								onClick={() => setMode(m)}
							>
								{m === "focus" ? `Focus ${lengths.focus}m` : "Stopwatch"}
							</button>
						))}
					</div>
				)}
				<span className="sp" />
				<button
					type="button"
					className={`ibtn${settings ? " on" : ""}`}
					aria-label="Session lengths"
					aria-pressed={settings}
					data-tip="Lengths"
					onClick={() => setSettings((s) => !s)}
				>
					<span
						className="icon-[solar--tuning-2-linear] size-4"
						aria-hidden="true"
					/>
				</button>
				<button
					type="button"
					className="ibtn"
					aria-label="Minimise"
					data-tip="Minimise"
					onClick={() => setOpen(false)}
				>
					<span
						className="icon-[solar--alt-arrow-down-linear] size-4"
						aria-hidden="true"
					/>
				</button>
			</header>

			{settings ? (
				<div className="focus-lengths">
					{(
						[
							["focus", "Focus", 1, 180],
							["short", "Short break", 1, 60],
							["long", "Long break", 1, 60],
							["every", "Long break every", 2, 12],
						] as const
					).map(([key, label, min, max]) => (
						<label key={key} className="focus-length">
							<span>{label}</span>
							<input
								className="input"
								type="number"
								min={min}
								max={max}
								value={lengths[key]}
								onChange={(e) => {
									const n = Math.round(Number(e.target.value));
									if (n >= min && n <= max)
										setLengths({ ...lengths, [key]: n });
								}}
							/>
							<span className="hint">
								{key === "every" ? "sessions" : "min"}
							</span>
						</label>
					))}
				</div>
			) : phase ? (
				<div className="focus-body">
					{timer && (
						<Link
							to="/w/$slug"
							params={{ slug }}
							search={{ task: timer.taskId }}
							className="focus-task trunc"
						>
							{timer.taskName}
						</Link>
					)}
					<div className="focus-clock" role="timer" aria-live="off">
						{fmtClock(seconds)}
					</div>
					{(until || rest) && (
						<div
							className="focus-round"
							aria-label={`Session ${round + 1} of ${lengths.every}`}
						>
							{Array.from({ length: lengths.every }, (_, i) => (
								<span key={i} className={i < round ? "done" : ""} />
							))}
						</div>
					)}
					<div className="focus-acts">
						{timer ? (
							<button
								type="button"
								className="btn btn-secondary btn-sm"
								disabled={stopping.loading}
								onClick={end}
							>
								<span
									className="icon-[solar--stop-circle-linear] size-4"
									aria-hidden="true"
								/>
								Stop
							</button>
						) : (
							<button
								type="button"
								className="btn btn-secondary btn-sm"
								onClick={() => setRest(null)}
							>
								Skip break
							</button>
						)}
					</div>
				</div>
			) : (
				<TaskPicker
					slug={slug}
					busy={starting.loading}
					mode={mode}
					onStart={begin}
				/>
			)}

			<footer className="focus-foot">
				{focus.sessions
					? `Focused ${fmtDuration(focus.seconds)} today · ${focus.sessions} ${focus.sessions === 1 ? "session" : "sessions"}`
					: "No focus sessions yet today"}
			</footer>
		</section>
	);
}

/** Your open tasks, searchable; pick one and start. */
function TaskPicker({
	slug,
	busy,
	mode,
	onStart,
}: {
	slug: string;
	busy: boolean;
	mode: "focus" | "stopwatch";
	onStart: (taskId: string) => void;
}) {
	const { data, loading } = useQuery(TASKS, { variables: { slug } });
	const [q, setQ] = useState("");
	const [picked, setPicked] = useState<string | null>(null);
	const meId = data?.workspace?.members.find((m) => m.isMe)?.id ?? "";
	const term = q.trim().toLowerCase();
	const tasks = (data?.workspace?.tasks ?? [])
		.filter((t) => !t.completedAt && t.assigneeIds.includes(meId))
		.filter((t) => !term || t.name.toLowerCase().includes(term));
	const chosen = tasks.find((t) => t.id === picked) ?? tasks[0];

	return (
		<div className="focus-body">
			<input
				className="input"
				placeholder="Find one of your tasks"
				aria-label="Find one of your tasks"
				value={q}
				onChange={(e) => setQ(e.target.value)}
			/>
			<ul
				className="focus-tasks"
				aria-label="Your open tasks"
				aria-busy={loading}
			>
				{loading && !data
					? Array.from({ length: 4 }, (_, i) => (
							<li key={i}>
								<span
									className="sk"
									style={{ width: `${80 - i * 12}%`, height: 11 }}
								/>
							</li>
						))
					: tasks.map((t) => (
							<li key={t.id}>
								<button
									type="button"
									className={t.id === chosen?.id ? "on" : ""}
									aria-pressed={t.id === chosen?.id}
									onClick={() => setPicked(t.id)}
								>
									<span className="trunc">{t.name}</span>
								</button>
							</li>
						))}
				{data && !tasks.length && (
					<li className="focus-empty">
						{term ? "No task matches" : "No open tasks assigned to you"}
					</li>
				)}
			</ul>
			<button
				type="button"
				className="btn btn-primary"
				disabled={!chosen || busy}
				onClick={() => chosen && onStart(chosen.id)}
			>
				<span className="icon-[solar--play-linear] size-4" aria-hidden="true" />
				{mode === "focus" ? "Start focus" : "Start stopwatch"}
			</button>
		</div>
	);
}
