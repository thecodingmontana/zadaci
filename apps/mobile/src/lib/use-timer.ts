import { useEffect } from "react";
import { AppState } from "react-native";
import { MY_TIMER } from "@zadaci/shared/graphql/operations";
import { useQuery } from "./query";
import { showTimer } from "./timer";

/**
 * Keeps the notification bar's timer (lib/timer.ts) in step with the server: a timer started on
 * the website shows here when the app opens or comes back, and one stopped elsewhere goes.
 */
export function useTimerNotification(slug: string | null) {
	const { data, reload } = useQuery(MY_TIMER, slug ? { slug } : null);
	const timer = data?.workspace?.myTimer ?? null;
	useEffect(() => {
		const sub = AppState.addEventListener("change", (s) => {
			if (s === "active") void reload();
		});
		return () => sub.remove();
	}, [reload]);
	useEffect(() => {
		if (slug && data) void showTimer(slug, timer);
		// the timer's identity and start say whether anything changed
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [slug, Boolean(data), timer?.taskId, timer?.startedAt]);
}
