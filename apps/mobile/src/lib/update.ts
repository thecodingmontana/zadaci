import * as Application from "expo-application";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";
import { type Update, updateFrom } from "./releases";
import * as SecureStore from "./storage";

export type { Update } from "./releases";

// The app updates itself from GitHub Releases, as Misri does: recent releases, enough to cover
// any version someone skipped.
const RELEASES =
	"https://api.github.com/repos/thecodingmontana/zadaci/releases?per_page=30";
const LATER_KEY = "zadaci.update-later";

/**
 * A newer app on GitHub Releases than this one, with what changed since yours; null when up to
 * date or on a build that isn't a release.
 */
export async function checkForUpdate(): Promise<Update | null> {
	if (Platform.OS !== "android") return null;
	const installed = Number(Application.nativeBuildVersion ?? 0);
	if (!installed) return null;
	const res = await fetch(RELEASES, {
		headers: { accept: "application/vnd.github+json" },
	});
	// a failed check keeps whatever update is already known
	if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
	return updateFrom(await res.json(), installed);
}

/** "Later": the page doesn't open by itself again for this release. */
export async function putOff(tag: string) {
	await SecureStore.setItemAsync(LATER_KEY, tag).catch(() => {});
}

/** Whether this release was already put off (the update button still offers it). */
export async function wasPutOff(tag: string) {
	return (await SecureStore.getItemAsync(LATER_KEY).catch(() => null)) === tag;
}

// The update found, and whether its page is open: shared by the page and the update button, so
// an update stays one tap away until installed.
export type Download =
	| { status: "idle" }
	| { status: "downloading"; written: number; total: number }
	| { status: "ready" }
	| { status: "failed"; error: string };
type State = { update: Update | null; open: boolean; download: Download };
let state: State = { update: null, open: false, download: { status: "idle" } };
const listeners = new Set<() => void>();
export const updateStore = {
	get: () => state,
	set(next: Partial<State>) {
		state = { ...state, ...next };
		for (const listen of listeners) listen();
	},
	subscribe(listen: () => void) {
		listeners.add(listen);
		return () => listeners.delete(listen);
	},
};

// The APK is downloaded inside the app, into its cache, and handed to Android's installer from
// there: no browser, no Downloads folder.
const apkFile = (update: Update) =>
	new File(Paths.cache, `zadaci-${update.version}.apk`);

/** Whether this update's APK is already fully downloaded. */
export function downloaded(update: Update) {
	const file = apkFile(update);
	return file.exists && file.size === update.size;
}

/** Downloads the update in the app, reporting progress; it keeps going while the page is closed. */
export async function startDownload(update: Update) {
	if (state.download.status === "downloading") return;
	const file = apkFile(update);
	if (downloaded(update)) {
		updateStore.set({ download: { status: "ready" } });
		return;
	}
	updateStore.set({
		download: { status: "downloading", written: 0, total: update.size },
	});
	let shown = 0;
	try {
		await File.downloadFileAsync(update.apk, file, {
			idempotent: true,
			onProgress: ({ bytesWritten, totalBytes }) => {
				// a redraw per whole percent, not per network packet
				const total = totalBytes > 0 ? totalBytes : update.size;
				const percent = Math.floor((bytesWritten / total) * 100);
				if (percent === shown) return;
				shown = percent;
				updateStore.set({
					download: { status: "downloading", written: bytesWritten, total },
				});
			},
		});
		// a cut-off download must never reach the installer
		if (file.size !== update.size) throw new Error("The download was cut off.");
		updateStore.set({ download: { status: "ready" } });
	} catch (error) {
		if (file.exists) file.delete();
		updateStore.set({
			download: {
				status: "failed",
				error: (error as Error).message.includes("cut off")
					? "The download was cut off. Check your connection and try again."
					: "The download didn't finish. Check your connection and try again.",
			},
		});
	}
}

/** Opens Android's "update this app?" screen for the downloaded APK. */
export async function installUpdate() {
	const { update } = state;
	if (!update) return;
	const file = apkFile(update);
	if (!file.exists) {
		updateStore.set({ download: { status: "idle" } });
		return startDownload(update);
	}
	await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
		data: await getContentUriAsync(file.uri),
		type: "application/vnd.android.package-archive",
		// FLAG_GRANT_READ_URI_PERMISSION: the installer may read our file
		flags: 1,
	});
}

/** Up to date: APKs from earlier updates only take space. */
export function clearOldDownloads() {
	if (Platform.OS !== "android") return;
	try {
		for (const entry of Paths.cache.list()) {
			if (entry instanceof File && /^zadaci-.*\.apk$/.test(entry.name))
				entry.delete();
		}
	} catch {
		// nothing to tidy
	}
}
