import { toast } from "@zadaci/shared/lib/toast";
import { Uniwind } from "uniwind";
import * as SecureStore from "./storage";

// The website's appearance settings for this phone: the theme (light, dark, or the phone's own) and
// the accent colour, picked once and remembered here.
const KEY = "zadaci.theme";
const ACCENT_KEY = "zadaci.accent";

export type Theme = "light" | "dark" | "system";

/** The website's accents (ui.css data-accent): the colour in light mode, then in dark. */
export const ACCENTS = {
	orange: ["#ea5a32", "#f9845f"],
	indigo: ["#4b5bd6", "#8e9af3"],
	blue: ["#2f6cd4", "#74a7f0"],
	violet: ["#7348cc", "#ae93f0"],
	teal: ["#1a7f7a", "#5cc4ba"],
	rose: ["#b93d68", "#ec8dae"],
	graphite: ["#34332f", "#d9d6cf"],
} as const;
export type Accent = keyof typeof ACCENTS;

let accent: Accent = "orange";

function applyAccent(name: Accent) {
	accent = name;
	const [light, dark] = ACCENTS[name];
	Uniwind.updateCSSVariables("light", { "--accent": light });
	// white on the accent, as on the website; graphite is light grey in dark mode, so dark text on it
	Uniwind.updateCSSVariables("dark", {
		"--accent": dark,
		"--accent-foreground": name === "graphite" ? "#1d1c1a" : "#ffffff",
	});
}

/** At launch: the theme and accent picked before, if any. */
export const loadTheme = () =>
	Promise.all([
		SecureStore.getItemAsync(KEY).then((theme) => {
			if (theme === "light" || theme === "dark" || theme === "system")
				Uniwind.setTheme(theme);
		}),
		SecureStore.getItemAsync(ACCENT_KEY).then((name) => {
			if (name && name in ACCENTS) applyAccent(name as Accent);
		}),
	]).catch(() => {});

/** What's chosen now: "system" while the app follows the phone. */
export const currentTheme = (): Theme =>
	Uniwind.hasAdaptiveThemes
		? "system"
		: Uniwind.currentTheme === "dark"
			? "dark"
			: "light";

export function setTheme(theme: Theme) {
	Uniwind.setTheme(theme);
	void SecureStore.setItemAsync(KEY, theme).catch(() => {});
}

export const currentAccent = () => accent;

export function setAccent(name: Accent) {
	applyAccent(name);
	void SecureStore.setItemAsync(ACCENT_KEY, name).catch(() => {});
}

export function toggleTheme(current: string) {
	const theme = current === "dark" ? "light" : "dark";
	setTheme(theme);
	toast.info(theme === "dark" ? "Dark mode on" : "Light mode on", {
		duration: 1800,
	});
}
