import { toast } from "@zadaci/shared/lib/toast";
import { Uniwind } from "uniwind";
import * as SecureStore from "./storage";

// Light or dark, as the website's theme switch: picked once, remembered on this phone. Until
// someone picks, the app follows the phone's own setting.
const KEY = "zadaci.theme";

/** At launch: the theme picked before, if any. */
export const loadTheme = () =>
	SecureStore.getItemAsync(KEY)
		.then((theme) => {
			if (theme === "light" || theme === "dark" || theme === "system")
				Uniwind.setTheme(theme);
		})
		.catch(() => {});

export function toggleTheme(current: string) {
	const theme = current === "dark" ? "light" : "dark";
	Uniwind.setTheme(theme);
	void SecureStore.setItemAsync(KEY, theme).catch(() => {});
	toast.info(theme === "dark" ? "Dark mode on" : "Light mode on", {
		duration: 1800,
	});
}

export type Appearance = "light" | "dark" | "system";

/** The website's account-menu choice: Light, Dark, or follow the phone (System). */
export function setAppearance(mode: Appearance) {
	Uniwind.setTheme(mode);
	void SecureStore.setItemAsync(KEY, mode).catch(() => {});
}

/** What's chosen now: "system" while the app follows the phone. */
export const appearance = (): Appearance =>
	Uniwind.hasAdaptiveThemes
		? "system"
		: Uniwind.currentTheme === "dark"
			? "dark"
			: "light";
