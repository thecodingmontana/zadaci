import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { RunningTimer } from "@zadaci/shared/graphql/operations";

// Your running timer in the phone's notification bar: the task, a clock Android counts by itself
// (patches/expo-notifications: `timerFrom`, or down to `timerTo` for a focus session), and Stop; once stopped, Start again. The server sends
// the same notification (apps/api pushTimer, same id) after every start and stop from any
// device; the app also posts it itself, so it shows at once and without Firebase.

export const TIMER_ID = "zadaci-timer";
const CHANNEL = "timer";

let channelReady: Promise<unknown> | null = null;
/** A quiet channel: the timer sits in the bar without sound or a banner. */
export const timerChannel = () =>
	(channelReady ??= Notifications.setNotificationChannelAsync(CHANNEL, {
		name: "Running timer",
		importance: Notifications.AndroidImportance.LOW,
		showBadge: false,
	}).catch(() => {}));

/** Whether a notification is the timer's (its buttons and quiet handling). */
export const isTimer = (n: Notifications.Notification) =>
	n.request.content.categoryIdentifier?.startsWith("timer") ?? false;

const taskUrl = (slug: string, t: { projectId: string; taskId: string }) =>
	`/w/${slug}/p/${t.projectId}?task=${t.taskId}`;

/** Shows the running timer, or takes a running one down (a "stopped" notice from the server stays). */
export async function showTimer(
	slug: string,
	timer:
		| (Omit<RunningTimer, "focusUntil"> & { focusUntil?: string | null })
		| null,
) {
	if (Platform.OS !== "android") return;
	if (!timer) {
		const shown = await Notifications.getPresentedNotificationsAsync().catch(
			() => [],
		);
		const running = shown.find(
			(n) =>
				n.request.identifier === TIMER_ID &&
				n.request.content.categoryIdentifier === "timer",
		);
		if (running) await Notifications.dismissNotificationAsync(TIMER_ID);
		return;
	}
	const until = timer.focusUntil ? Date.parse(timer.focusUntil) : 0;
	// a focus session that's already over isn't running
	if (timer.focusUntil && until <= Date.now()) return showTimer(slug, null);
	await timerChannel();
	await Notifications.scheduleNotificationAsync({
		identifier: TIMER_ID,
		content: {
			title: timer.taskName,
			body: until ? "Focusing" : "Timer running",
			sticky: true,
			autoDismiss: false,
			categoryIdentifier: "timer",
			data: {
				slug,
				taskId: timer.taskId,
				projectId: timer.projectId,
				url: taskUrl(slug, timer),
				// a focus session counts down to its end and goes away then
				...(until
					? { timerTo: until }
					: { timerFrom: Date.parse(timer.startedAt) }),
			},
		},
		trigger: { channelId: CHANNEL },
	});
}
