import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import {
	MARK_CHAT_READ,
	SEND_CHAT_MESSAGE,
} from "@zadaci/shared/graphql/chat-operations";
import {
	ADD_COMMENT,
	SET_NOTIFICATION_READ,
	START_TIMER,
	STOP_TIMER,
	UPDATE_TASK,
} from "@zadaci/shared/graphql/operations";
import { graphql } from "./api";
import { showTimer } from "./timer";

// The buttons on a push, used without opening the app, as chat apps do: Reply (a chat message, or
// a comment on the task), Mark as read, Mark done. The server says which set a push gets
// (lib/fcm.server.ts `category`) and what they need (its data: slug, channelId, taskId…).
//
// Android runs this file's task when a button is pressed while the app is in the background or
// closed (it starts the app's JavaScript without showing it); while the app is open, the
// listener in `handlePushActions` does the same. Imported first, from index.js, so the task
// exists before Android asks for it.

const TASK = "zadaci-push-actions";

type PushData = {
	url?: string;
	slug?: string;
	notificationId?: string;
	channelId?: string;
	parentId?: string;
	taskId?: string;
	projectId?: string;
};

const reply = {
	identifier: "reply",
	buttonTitle: "Reply",
	textInput: { submitButtonTitle: "Send", placeholder: "Reply…" },
	options: { opensAppToForeground: false },
};
const read = {
	identifier: "read",
	buttonTitle: "Mark as read",
	options: { opensAppToForeground: false },
};
const done = {
	identifier: "done",
	buttonTitle: "Mark done",
	options: { opensAppToForeground: false },
};

// the running timer's (lib/timer.ts): Stop, and once stopped, Start again
const stop = {
	identifier: "stop",
	buttonTitle: "Stop",
	options: { opensAppToForeground: false },
};
const startAgain = {
	identifier: "start",
	buttonTitle: "Start again",
	options: { opensAppToForeground: false },
};

/** The button sets, named as the server's `category`. */
export async function setPushButtons() {
	await Notifications.setNotificationCategoryAsync("timer", [stop]);
	await Notifications.setNotificationCategoryAsync("timerStopped", [
		startAgain,
	]);
	await Notifications.setNotificationCategoryAsync("chat", [reply, read]);
	await Notifications.setNotificationCategoryAsync("comment", [reply, read]);
	await Notifications.setNotificationCategoryAsync("task", [done, read]);
}

// a press is answered once, by whichever of the task and the listener sees it first
const handled = new Set<string>();

/** Does what the pressed button says; the notification goes away once it's done. */
export async function runPushAction(r: Notifications.NotificationResponse) {
	const action = r.actionIdentifier;
	if (action === Notifications.DEFAULT_ACTION_IDENTIFIER) return;
	const id = r.notification.request.identifier;
	const key = `${id}:${action}`;
	if (handled.has(key)) return;
	handled.add(key);
	const d = (r.notification.request.content.data ?? {}) as PushData;
	const category = r.notification.request.content.categoryIdentifier;
	const text = (r.userText ?? "").trim();
	const { slug } = d;
	if (!slug) return;
	if (action === "stop" || action === "start") {
		try {
			if (action === "stop") {
				await graphql(STOP_TIMER, { slug });
				// the server's "Stopped · 1h 2m logged" takes its place
				await showTimer(slug, null);
			} else if (d.taskId) {
				await graphql(START_TIMER, { slug, taskId: d.taskId });
				await showTimer(slug, {
					taskId: d.taskId,
					taskName: r.notification.request.content.title ?? "Timer",
					projectId: d.projectId ?? "",
					startedAt: new Date().toISOString(),
				});
			}
		} catch (e) {
			handled.delete(key);
			await Notifications.scheduleNotificationAsync({
				content: {
					title:
						action === "stop"
							? "Couldn't stop the timer"
							: "Couldn't start the timer",
					body: (e as Error).message,
					data: { url: d.url },
				},
				trigger: null,
			}).catch(() => {});
		}
		return;
	}
	try {
		if (action === "reply" && text) {
			if (category === "chat" && d.channelId)
				await graphql(SEND_CHAT_MESSAGE, {
					slug,
					channelId: d.channelId,
					body: text,
					parentId: d.parentId,
					// the server keeps one message per clientId, so a second press can't post it twice
					clientId: `push-${id}`,
				});
			else if (d.taskId)
				await graphql(ADD_COMMENT, { slug, taskId: d.taskId, text });
		}
		if (action === "done" && d.taskId)
			await graphql(UPDATE_TASK, {
				slug,
				id: d.taskId,
				patch: { status: "completed" },
			});
		// replying or finishing also reads it, as in chat apps
		if (d.notificationId)
			await graphql(SET_NOTIFICATION_READ, {
				slug,
				id: d.notificationId,
				read: true,
			});
		if (d.channelId && action !== "done")
			await graphql(MARK_CHAT_READ, { slug, channelId: d.channelId });
		await Notifications.dismissNotificationAsync(id);
	} catch (e) {
		handled.delete(key);
		// the reply isn't lost: it's in the notice, which opens the conversation
		await Notifications.dismissNotificationAsync(id).catch(() => {});
		await Notifications.scheduleNotificationAsync({
			content: {
				title:
					action === "reply"
						? "Couldn't send your reply"
						: action === "done"
							? "Couldn't mark it done"
							: "Couldn't mark it as read",
				body: text || (e as Error).message,
				data: { url: d.url },
			},
			trigger: null,
		}).catch(() => {});
	}
}

if (Platform.OS === "android") {
	TaskManager.defineTask<Notifications.NotificationTaskPayload>(
		TASK,
		async ({ data }) => {
			// the task also hears every push arriving; only button presses matter here
			if (data && "actionIdentifier" in data) await runPushAction(data);
		},
	);
	void Notifications.registerTaskAsync(TASK).catch(() => {});
}

/** While the app is open, the buttons are answered here (Android runs the task only when it isn't). */
export function handlePushActions() {
	if (Platform.OS !== "android") return () => {};
	const sub = Notifications.addNotificationResponseReceivedListener((r) => {
		if (AppState.currentState === "active") void runPushAction(r);
	});
	return () => sub.remove();
}
