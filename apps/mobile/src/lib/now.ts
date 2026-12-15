import { useEffect, useState } from "react";

/** The time, read once on mount and again every `every` ms, so "today" and "online" move on. */
export function useNow(every = 60_000) {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), every);
		return () => clearInterval(id);
	}, [every]);
	return now;
}
