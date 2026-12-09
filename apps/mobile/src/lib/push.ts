import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { Platform } from "react-native";
import {
	REGISTER_APP_PUSH,
	UNREGISTER_APP_PUSH,
} from "@zadaci/shared/graphql/operations";
import { graphql } from "./api";
import { setPushButtons } from "./push-actions";
import { isTimer, timerChannel } from "./timer";
import * as SecureStore from "./storage";
import { openOnWebsite } from "./website";
import { setWorkspace } from "./workspaces";

// Push to the phone, as Misri does: the server sends through Firebase (FCM) to this phone's
// token. One Android channel per kind, so each can be muted in the phone's settings.

const CHANNELS = {
	mention: "Mentions",
	assign: "Assignments",
	comment: "Comments",
	due: "Due date reminders",
	general: "Other notifications",
} as const;

// turned off on this phone in Settings → Push: not turned back on by itself at the next start
const OFF_KEY = "zadaci.push-off";
let token: string | null = null;

// shown while the app is open too, as on the website (the phone only: the web preview has none)
if (Platform.OS === "android")
	Notifications.setNotificationHandler({
		// the running timer sits quietly in the bar: no banner, no sound
		handleNotification: async (n) => ({
			shouldShowBanner: !isTimer(n),
			shouldShowList: true,
			shouldPlaySound: !isTimer(n),
			shouldSetBadge: false,
		}),
	});

/**
 * Gives the server this phone's token so pushes reach it, asking for permission first (Android
 * asks once). `ask`: from the switch in Settings, which also undoes "turned off here". Resolves
 * whether the server has it.
 */
export async function registerForPush(ask = false): Promise<boolean> {
	if (Platform.OS !== "android") return false;
	if (ask) await SecureStore.deleteItemAsync(OFF_KEY).catch(() => {});
	else if (await SecureStore.getItemAsync(OFF_KEY).catch(() => null))
		return false;
	for (const [id, name] of Object.entries(CHANNELS))
		await Notifications.setNotificationChannelAsync(id, {
			name,
			importance: Notifications.AndroidImportance.HIGH,
		});
	await timerChannel();
	await setPushButtons().catch(() => {});
	const { granted } = await Notifications.requestPermissionsAsync();
	if (!granted) return false;
	// a build without Firebase (google-services.json) has no token to give
	const device = await Notifications.getDevicePushTokenAsync().catch(
		() => null,
	);
	if (typeof device?.data !== "string") return false;
	await graphql(REGISTER_APP_PUSH, { token: device.data });
	token = device.data;
	return true;
}

/** Settings → Push "Turn off", and signing out: the server forgets this phone. */
export async function unregisterPush(remember = false) {
	if (remember) await SecureStore.setItemAsync(OFF_KEY, "1").catch(() => {});
	// registered on an earlier launch (this one may have started offline): ask the phone for it
	const known =
		token ??
		(await Notifications.getDevicePushTokenAsync()
			.then((d) => (typeof d.data === "string" ? d.data : null))
			.catch(() => null));
	if (!known) return;
	await graphql(UNREGISTER_APP_PUSH, { token: known }).catch(() => {});
	token = null;
}

/** 'on' (allowed and registered), 'off' (can be turned on), 'blocked' (only the phone's settings can). */
export async function pushStatus(): Promise<"on" | "off" | "blocked"> {
	if (Platform.OS !== "android") return "blocked";
	const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
	if (!granted) return canAskAgain ? "off" : "blocked";
	return token ? "on" : "off";
}

/**
 * Where a notification's website link goes in the app: Notifications, Chat, a task and a project
 * open here; any other link opens on the website.
 */
export function openLink(url: string) {
	const path = url.replace(/^https?:\/\/[^/]+/, "");
	const [, slug, rest = ""] = /^\/w\/([^/?#]+)(.*)$/.exec(path) ?? [];
	if (!slug) return openOnWebsite(path || "/");
	setWorkspace(slug);
	if (rest.startsWith("/notifications"))
		return router.navigate("/notifications");
	if (rest.startsWith("/chat")) {
		const channel = /[?&]c=([^&#]+)/.exec(rest)?.[1];
		if (!channel) return router.navigate("/chat");
		return router.push({ pathname: "/chat/[id]", params: { id: channel } });
	}
	const [, projectId, query = ""] = /^\/p\/([^/?#]+)(.*)$/.exec(rest) ?? [];
	const taskId = /[?&]task=([^&#]+)/.exec(query)?.[1];
	if (taskId)
		return router.push({ pathname: "/task/[id]", params: { id: taskId } });
	if (projectId)
		return router.push({ pathname: "/p/[id]", params: { id: projectId } });
	openOnWebsite(path);
}

/** Tapping a notification opens its page, also when the tap started the app. Returns a stop. */
export function openTappedNotifications() {
	if (Platform.OS !== "android") return () => {};
	const open = (r: Notifications.NotificationResponse | null) => {
		// a button (Reply, Mark done…) does its own thing without opening a page (push-actions.ts)
		if (r?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
		const url = r?.notification.request.content.data?.url;
		if (typeof url === "string") openLink(url);
	};
	const last = Notifications.getLastNotificationResponse();
	if (last?.notification.request.content.data?.url) {
		Notifications.clearLastNotificationResponse();
		open(last);
	}
	const sub = Notifications.addNotificationResponseReceivedListener(open);
	return () => sub.remove();
}
