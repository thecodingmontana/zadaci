import { getAppIconName, setAlternateAppIcon } from "expo-alternate-app-icons";
import { AppState, Platform } from "react-native";

// The launcher icon in the picked accent (app.json expo-alternate-app-icons: one per accent,
// orange is the default icon). It changes as the app goes to the background, so the launcher
// never redraws the icon under the person's finger.

let wanted: string | null | undefined;

/** The icon to switch to next time the app leaves the screen. */
export function iconFollows(accent: string) {
	if (Platform.OS !== "android") return; // iOS is on hold (ZAD-97)
	wanted =
		accent === "orange" ? null : accent[0].toUpperCase() + accent.slice(1);
}

if (Platform.OS === "android")
	AppState.addEventListener("change", (state) => {
		if (state !== "background" || wanted === undefined) return;
		if (wanted === getAppIconName()) return;
		setAlternateAppIcon(wanted).catch(() => {});
	});
