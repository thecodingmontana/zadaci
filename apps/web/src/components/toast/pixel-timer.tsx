import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	jitter,
	LOOK,
	PX_COLS,
	PX_ROWS,
	ramp,
	type ToastType,
} from "#/lib/toast";

const ROWS = Array.from({ length: PX_ROWS }, (_, r) => r);
const COLS = Array.from({ length: PX_COLS }, (_, c) => c);

export function PixelTimer({
	type,
	duration,
	paused,
	reduce,
	onDone,
}: {
	type: ToastType;
	duration: number;
	paused: boolean;
	reduce: boolean;
	onDone: () => void;
}) {
	const [spent, setSpent] = useState(0);
	// Refs so the rAF loop reads live values without restarting.
	const pausedRef = useRef(paused);
	const doneRef = useRef(onDone);
	useLayoutEffect(() => {
		pausedRef.current = paused;
		doneRef.current = onDone;
	});

	useEffect(() => {
		if (reduce) return;
		let raf = 0;
		let prev = performance.now();
		let elapsed = 0;
		const loop = (now: number) => {
			const dt = now - prev;
			prev = now;
			if (!pausedRef.current) elapsed += dt;
			const p = Math.min(1, elapsed / duration);
			setSpent(Math.floor(p * PX_COLS));
			if (p >= 1) {
				doneRef.current();
				return;
			}
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	}, [reduce, duration]);

	const l = LOOK[type];

	return (
		<div
			aria-hidden="true"
			className="grid gap-0.5 px-3 pt-0.5 pb-2.5"
			style={{
				gridTemplateColumns: `repeat(${PX_COLS}, minmax(0, 1fr))`,
				gridAutoRows: "3.5px",
			}}
		>
			{ROWS.map((r) =>
				COLS.map((c) => {
					const j = jitter(r, c);
					const style =
						c >= spent
							? {
									background: ramp(
										l.deep,
										l.tint,
										c / (PX_COLS - 1),
										0.68 + 0.52 * j,
									),
									opacity: 0.6 + 0.4 * j,
								}
							: { background: "var(--tst-px-off)", opacity: 0.5 + 0.5 * j };
					return (
						<span
							key={`${r}-${c}`}
							className="h-[3.5px] rounded-[1px]"
							style={style}
						/>
					);
				}),
			)}
		</div>
	);
}
