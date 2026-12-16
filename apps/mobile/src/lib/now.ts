import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/** The time, read once on mount and again every `every` ms, so "today" and "online" move on. */
export function useNow(every = 60_000) {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), every);
		return () => clearInterval(id);
	}, [every]);
	return now;
}

const second = () => Math.floor(Date.now() / 1000) * 1000;

/** The time to the second, ticking while `on`: read as it renders, so a clock that starts is right at once. */
export function useClock(on: boolean) {
	const subscribe = useCallback(
		(changed: () => void) => {
			if (!on) return () => {};
			const id = setInterval(changed, 1000);
			return () => clearInterval(id);
		},
		[on],
	);
	return useSyncExternalStore(subscribe, second, second);
}
