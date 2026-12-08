import { useMutation, useQuery } from "@apollo/client/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "#/lib/toast";
import { MY_TIMER, STOP_TIMER } from "@zadaci/shared/graphql/operations";
import { fmtClock } from "@zadaci/shared/lib/time";

// The viewer's running timer, wherever they are in the workspace: a pill in the top bar (the
// task, a clock, Stop) and the clock in the tab's title. The phone shows the same timer in its
// notification bar (apps/api pushTimer).

const PREFIX = /^⏱ [\d:]+ · /;

export function RunningTimer({ slug }: { slug: string }) {
	const { data, refetch } = useQuery(MY_TIMER, { variables: { slug } });
	const timer = data?.workspace?.myTimer ?? null;
	const [stop, { loading }] = useMutation(STOP_TIMER, {
		refetchQueries: ["MyTimer", "TaskDetail"],
	});
	const [now, setNow] = useState(() => Date.now());

	// a timer started on the phone or in another tab shows when this tab is looked at again
	useEffect(() => {
		const again = () => {
			if (document.visibilityState === "visible") void refetch();
		};
		document.addEventListener("visibilitychange", again);
		return () => document.removeEventListener("visibilitychange", again);
	}, [refetch]);

	const startedAt = timer ? Date.parse(timer.startedAt) : 0;
	const seconds = timer ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;

	useEffect(() => {
		if (!timer) return;
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [timer]);

	// the page sets the title; the clock goes in front of it, and comes off when the timer stops
	useEffect(() => {
		const base = document.title.replace(PREFIX, "");
		document.title = timer ? `⏱ ${fmtClock(seconds)} · ${base}` : base;
	}, [timer, seconds]);
	useEffect(
		() => () => {
			document.title = document.title.replace(PREFIX, "");
		},
		[],
	);

	if (!timer) return null;
	return (
		<div className="timer-pill" role="status" aria-label="Running timer">
			<Link
				to="/w/$slug"
				params={{ slug }}
				search={{ task: timer.taskId }}
				className="timer-pill-task"
				data-tip="Open the task"
			>
				<span className="timer-pill-dot" aria-hidden="true" />
				<span className="trunc">{timer.taskName}</span>
				<span className="timer-pill-clock">{fmtClock(seconds)}</span>
			</Link>
			<button
				type="button"
				className="ibtn"
				aria-label="Stop the timer"
				data-tip="Stop"
				disabled={loading}
				onClick={() =>
					stop({ variables: { slug } }).catch((error: Error) =>
						toast.error("Couldn't stop the timer", { desc: error.message }),
					)
				}
			>
				<span
					className="icon-[solar--stop-circle-linear] size-4"
					aria-hidden="true"
				/>
			</button>
		</div>
	);
}
