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
	type TaskItem,
	UPDATE_TASK,
} from "@zadaci/shared/graphql/operations";
import { fmtClock, fmtDuration } from "@zadaci/shared/lib/time";
import { isClosed } from "@zadaci/shared/lib/tasks";

// Focus (Pomodoro) and the stopwatch in one floating widget, bottom right of every workspace
// page. Closed: a round button, or a mini clock with play/pause while something runs. Open: the
// task, the clock in a ring, Stop and Pause, and today's tasks (start one, tick one off).
// Sessions are the task drawer's time entries (a focus session ends on its own on the server, at
// focusUntil); pausing stops the entry and resuming starts one for what's left. Breaks and pauses
// only live in this browser. The clock also goes in the tab's title, and the phone counts the
// same timer in its notification bar (apps/api pushTimer).

const PREFIX = /^⏱ [\d:]+ · /;
const LENGTHS = { focus: 25, short: 5, long: 15, every: 4 };
type Lengths = typeof LENGTHS;
type Break = { endsAt: number; long: boolean };
type Paused =
	| { kind: "focus"; taskId: string; taskName: string; left: number }
	| { kind: "stopwatch"; taskId: string; taskName: string; elapsed: number }
	| { kind: "break"; left: number; long: boolean };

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

/** The clock in a ring that fills as the phase goes by (a stopwatch's ring stays full). */
function Ring({
	size,
	stroke,
	done,
	children,
}: {
	size: number;
	stroke: number;
	done: number;
	children?: React.ReactNode;
}) {
	const r = (size - stroke) / 2;
	const c = 2 * Math.PI * r;
	return (
		<div className="focus-ring" style={{ width: size, height: size }}>
			<svg width={size} height={size} aria-hidden="true">
				<circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
				<circle
					className="fill"
					cx={size / 2}
					cy={size / 2}
					r={r}
					strokeWidth={stroke}
					strokeDasharray={c}
					strokeDashoffset={c * (1 - Math.min(1, Math.max(0, done)))}
				/>
			</svg>
			{children}
		</div>
	);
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
	const [paused, setPaused] = useStored<Paused | null>("focus-paused", null);
	// a resumed stopwatch keeps counting from where it was paused
	const [carry, setCarry] = useStored<{
		taskId: string;
		seconds: number;
	} | null>("focus-carry", null);
	const [picked, setPicked] = useState<{ id: string; name: string } | null>(
		null,
	);
	const [open, setOpen] = useState(false);
	const [settings, setSettings] = useState(false);
	const [now, setNow] = useState(() => Date.now());
	const refresh = ["MyTimer", "MyFocus", "TaskDetail"];
	const [start, starting] = useMutation(START_TIMER, {
		refetchQueries: refresh,
	});
	const [stop, stopping] = useMutation(STOP_TIMER, { refetchQueries: refresh });
	const busy = starting.loading || stopping.loading;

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
	const elapsed = timer
		? Math.max(0, Math.floor((now - Date.parse(timer.startedAt)) / 1000)) +
			(!until && carry?.taskId === timer.taskId ? carry.seconds : 0)
		: 0;

	// what's showing: a running entry, a break, or something paused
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
			: elapsed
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
	const isPaused = Boolean(paused) && !timer && !rest;
	// the task on the clock: running, paused, or picked to start
	const taskName =
		timer?.taskName ??
		(paused && "taskName" in paused ? paused.taskName : null) ??
		(phase ? null : (picked?.name ?? null));
	const taskId =
		timer?.taskId ??
		(paused && "taskId" in paused ? paused.taskId : null) ??
		(phase ? null : (picked?.id ?? null));
	const round = focus.sessions % lengths.every;

	// a focus session that ran out here: chime, log it, and start the break
	const ended = useRef("");
	useEffect(() => {
		if (!timer?.focusUntil || now < until || ended.current === timer.focusUntil)
			return;
		ended.current = timer.focusUntil;
		const isLong = (focus.sessions + 1) % lengths.every === 0;
		const mins = isLong ? lengths.long : lengths.short;
		setRest({ endsAt: Date.now() + mins * 60_000, long: isLong });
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
	const run = (id: string, focusSeconds: number | null) => {
		if (
			focusSeconds &&
			typeof Notification !== "undefined" &&
			Notification.permission === "default"
		)
			void Notification.requestPermission();
		return start({ variables: { slug, taskId: id, focusSeconds } }).catch(
			fail("start"),
		);
	};

	/** Play: resume what's paused, or start the picked task in the chosen kind. */
	const play = (id?: string) => {
		if (!id && paused) {
			setPaused(null);
			if (paused.kind === "break")
				return setRest({
					endsAt: Date.now() + paused.left * 1000,
					long: paused.long,
				});
			if (paused.kind === "stopwatch") {
				setCarry({ taskId: paused.taskId, seconds: paused.elapsed });
				return void run(paused.taskId, null);
			}
			return void run(paused.taskId, paused.left);
		}
		const target = id ?? picked?.id;
		if (!target) return setOpen(true);
		setPaused(null);
		setRest(null);
		setCarry(null);
		void run(target, mode === "focus" ? lengths.focus * 60 : null);
	};
	const pause = () => {
		if (rest) {
			setPaused({ kind: "break", left: seconds, long: rest.long });
			return setRest(null);
		}
		if (!timer) return;
		setPaused(
			until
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
		);
		stop({ variables: { slug } }).catch(fail("pause"));
	};
	/** Stop: end everything (the time so far stays logged on the task). */
	const end = () => {
		setPaused(null);
		setRest(null);
		setCarry(null);
		if (timer) stop({ variables: { slug } }).catch(fail("stop the timer"));
	};
	const skip = () => {
		if (rest || paused?.kind === "break") {
			setRest(null);
			setPaused(null);
			return;
		}
		// end this focus session now and go to the break
		const isLong = (focus.sessions + 1) % lengths.every === 0;
		setPaused(null);
		setRest({
			endsAt: Date.now() + (isLong ? lengths.long : lengths.short) * 60_000,
			long: isLong,
		});
		if (timer) stop({ variables: { slug } }).catch(fail("skip"));
	};

	if (!open)
		return phase ? (
			<div
				className={`focus-mini${phase === "break" ? " rest" : ""}`}
				role="group"
				aria-label="Focus"
			>
				<button
					type="button"
					className="focus-mini-open"
					onClick={() => setOpen(true)}
					aria-label={`${label} ${fmtClock(seconds)}${isPaused ? ", paused" : ""}. Open`}
				>
					<Ring size={28} stroke={3} done={done} />
					<span className="focus-mini-text">
						<span className="focus-mini-clock">{fmtClock(seconds)}</span>
						<span className="focus-mini-label">
							{isPaused ? "Paused" : label}
						</span>
					</span>
				</button>
				<button
					type="button"
					className="focus-play sm"
					aria-label={isPaused ? "Resume" : "Pause"}
					disabled={busy}
					onClick={() => (isPaused ? play() : pause())}
				>
					<span
						className={`${isPaused ? "icon-[solar--play-bold]" : "icon-[solar--pause-bold]"} size-3.5`}
						aria-hidden="true"
					/>
				</button>
			</div>
		) : (
			<button
				type="button"
				className="focus-fab"
				onClick={() => setOpen(true)}
				aria-label="Focus and stopwatch"
				data-tip="Focus"
			>
				<span
					className="icon-[solar--stopwatch-linear] size-5"
					aria-hidden="true"
				/>
			</button>
		);

	return (
		<section
			className={`focus-card${phase === "break" ? " rest" : ""}`}
			aria-label="Focus"
		>
			<header className="focus-head">
				{phase ? (
					<span className="focus-phase">
						<span
							className={`focus-dot${isPaused ? " still" : ""}`}
							aria-hidden="true"
						/>
						{isPaused ? `${label} · paused` : label}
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
								{m === "focus" ? "Focus" : "Stopwatch"}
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
				<LengthsPanel lengths={lengths} onChange={setLengths} />
			) : (
				<>
					<div className="focus-now">
						{taskId && taskName ? (
							<Link
								to="/w/$slug"
								params={{ slug }}
								search={{ task: taskId }}
								className="focus-task trunc"
							>
								{taskName}
							</Link>
						) : (
							<span className="focus-task muted">
								{phase === "break" ? "Rest a little" : "Pick a task below"}
							</span>
						)}
						{phase !== "stopwatch" && mode === "focus" && (
							<span className="focus-count">
								{round + 1}/{lengths.every}
							</span>
						)}
					</div>
					<div className="focus-dial">
						<Ring size={176} stroke={6} done={done}>
							<div className="focus-clock" role="timer" aria-live="off">
								{fmtClock(seconds)}
							</div>
						</Ring>
					</div>
					<div className="focus-acts">
						<button
							type="button"
							className="btn btn-secondary"
							disabled={!phase || busy}
							onClick={end}
						>
							Stop
						</button>
						{phase && !isPaused ? (
							<button
								type="button"
								className="btn btn-primary"
								disabled={busy}
								onClick={pause}
							>
								Pause
							</button>
						) : (
							<button
								type="button"
								className="btn btn-primary"
								disabled={busy || (!phase && !picked)}
								onClick={() => play()}
							>
								{isPaused ? "Resume" : "Start"}
							</button>
						)}
						{(phase === "focus" || phase === "break") && (
							<button
								type="button"
								className="ibtn"
								aria-label={
									phase === "break" ? "Skip the break" : "Skip to the break"
								}
								data-tip={phase === "break" ? "Skip break" : "Skip to break"}
								disabled={busy}
								onClick={skip}
							>
								<span
									className="icon-[solar--skip-next-linear] size-4"
									aria-hidden="true"
								/>
							</button>
						)}
					</div>
					<TodayTasks
						slug={slug}
						current={taskId}
						picked={picked}
						onPick={setPicked}
						onStart={(id) => play(id)}
						busy={busy}
					/>
				</>
			)}

			<footer className="focus-foot">
				{focus.sessions
					? `Focused ${fmtDuration(focus.seconds)} today · ${focus.sessions} ${focus.sessions === 1 ? "session" : "sessions"}`
					: focus.seconds
						? `Focused ${fmtDuration(focus.seconds)} today`
						: "No focus sessions yet today"}
			</footer>
		</section>
	);
}

/** Session lengths, each a small stepper. */
function LengthsPanel({
	lengths,
	onChange,
}: {
	lengths: Lengths;
	onChange: (next: Lengths) => void;
}) {
	return (
		<div className="focus-lengths">
			{(
				[
					["focus", "Focus", 5, 120, 5, "min"],
					["short", "Short break", 1, 30, 1, "min"],
					["long", "Long break", 5, 60, 5, "min"],
					["every", "Long break after", 2, 8, 1, "sessions"],
				] as const
			).map(([key, label, min, max, step, unit]) => (
				<div key={key} className="focus-length">
					<span>{label}</span>
					<div className="focus-stepper" role="group" aria-label={label}>
						<button
							type="button"
							className="ibtn"
							aria-label={`Less ${label.toLowerCase()}`}
							disabled={lengths[key] <= min}
							onClick={() =>
								onChange({
									...lengths,
									[key]: Math.max(min, lengths[key] - step),
								})
							}
						>
							<span
								className="icon-[solar--minus-linear] size-3.5"
								aria-hidden="true"
							/>
						</button>
						<output>
							{lengths[key]}
							<small>{unit}</small>
						</output>
						<button
							type="button"
							className="ibtn"
							aria-label={`More ${label.toLowerCase()}`}
							disabled={lengths[key] >= max}
							onClick={() =>
								onChange({
									...lengths,
									[key]: Math.min(max, lengths[key] + step),
								})
							}
						>
							<span
								className="icon-[solar--add-linear] size-3.5"
								aria-hidden="true"
							/>
						</button>
					</div>
				</div>
			))}
		</div>
	);
}

/** Your open tasks (pick one, or start it with its play button) and what you finished today. */
function TodayTasks({
	slug,
	current,
	picked,
	onPick,
	onStart,
	busy,
}: {
	slug: string;
	current: string | null;
	picked: { id: string; name: string } | null;
	onPick: (task: { id: string; name: string }) => void;
	onStart: (id: string) => void;
	busy: boolean;
}) {
	const { data, loading } = useQuery(TASKS, { variables: { slug } });
	const [update] = useMutation(UPDATE_TASK);
	const [showDone, setShowDone] = useStored("focus-show-done", true);
	const meId = data?.workspace?.members.find((m) => m.isMe)?.id ?? "";
	const since = midnight();
	const mine = (data?.workspace?.tasks ?? []).filter(
		(t) => !t.parentId && t.assigneeIds.includes(meId),
	);
	const todo = mine.filter((t) => !isClosed(t.status));
	const finished = mine.filter(
		(t) => t.status === "completed" && (t.completedAt ?? "") >= since,
	);
	const all = todo.length + finished.length;

	// nothing picked yet: the first open task is ready to start
	useEffect(() => {
		if (!picked && todo[0]) onPick({ id: todo[0].id, name: todo[0].name });
	}, [picked, todo, onPick]);

	const tick = (t: TaskItem, done: boolean) => {
		const status = done ? "completed" : "todo";
		update({
			variables: { slug, id: t.id, patch: { status } },
			optimisticResponse: {
				updateTask: {
					...t,
					status,
					completedAt: done ? new Date().toISOString() : null,
				},
			},
		}).catch((error: Error) =>
			toast.error("Couldn't update the task", { desc: error.message }),
		);
	};

	const row = (t: TaskItem, done: boolean) => (
		<li
			key={t.id}
			className={`${t.id === (current ?? picked?.id) ? "on" : ""}${done ? " done" : ""}`}
		>
			<input
				type="checkbox"
				className="check round"
				checked={done}
				onChange={(e) => tick(t, e.target.checked)}
				aria-label={done ? `Reopen ${t.name}` : `Complete ${t.name}`}
			/>
			<button
				type="button"
				className="focus-task-name trunc"
				onClick={() => onPick({ id: t.id, name: t.name })}
				aria-pressed={t.id === picked?.id}
				disabled={done}
			>
				{t.name}
			</button>
			{!done && (
				<button
					type="button"
					className="focus-task-play"
					aria-label={`Start ${t.name}`}
					disabled={busy}
					onClick={() => onStart(t.id)}
				>
					<span className="icon-[solar--play-bold] size-3" aria-hidden="true" />
				</button>
			)}
		</li>
	);

	return (
		<div className="focus-today">
			<div className="focus-today-head">
				<span>Today</span>
				{all > 0 && (
					<span
						className="focus-progress"
						aria-label={`${finished.length} of ${all} done`}
					>
						<span style={{ width: `${(finished.length / all) * 100}%` }} />
					</span>
				)}
				<span className="focus-today-count">
					{data ? `${finished.length} of ${all}` : ""}
				</span>
			</div>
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
					: todo.map((t) => row(t, false))}
				{data && !todo.length && (
					<li className="focus-empty">No open tasks assigned to you</li>
				)}
			</ul>
			{finished.length > 0 && (
				<>
					<button
						type="button"
						className="focus-done-toggle"
						aria-expanded={showDone}
						onClick={() => setShowDone(!showDone)}
					>
						Completed · {finished.length}
						<span>{showDone ? "Hide" : "Show"}</span>
					</button>
					{showDone && (
						<ul className="focus-tasks" aria-label="Completed today">
							{finished.map((t) => row(t, true))}
						</ul>
					)}
				</>
			)}
		</div>
	);
}
