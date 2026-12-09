import {
	APPEARANCE,
	UPDATE_PREFERENCES,
} from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { SHOP_ACCENTS } from "@zadaci/shared/lib/xp";
import { Uniwind } from "uniwind";
import { graphql } from "./api";
import { iconFollows } from "./app-icon";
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
/** The free accents and those bought with coins (lib/xp), by name: light, then dark. */
const ALL_ACCENTS: Record<string, readonly [string, string]> = {
	...ACCENTS,
	...Object.fromEntries(
		Object.entries(SHOP_ACCENTS).map(([k, v]) => [k, v.colors]),
	),
};
export type Accent = string;

/** The chosen accent (or one by name): its colour in light mode, then in dark. */
export const accentPair = (name: Accent = accent) =>
	ALL_ACCENTS[name] ?? ACCENTS.orange;

let accent: Accent = "orange";

function applyAccent(name: Accent) {
	accent = name;
	const [light, dark] = accentPair(name);
	iconFollows(name);
	Uniwind.updateCSSVariables("light", { "--accent": light, "--link": light });
	// white on the accent, as on the website; graphite and gold are light in dark mode, so dark text
	Uniwind.updateCSSVariables("dark", {
		"--accent": dark,
		"--link": dark,
		"--accent-foreground":
			name === "graphite" || name === "gold" ? "#1d1c1a" : "#ffffff",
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
			if (name && name in ALL_ACCENTS) applyAccent(name);
		}),
	]).catch(() => {});

/** What's chosen now: "system" while the app follows the phone. */
export const currentTheme = (): Theme =>
	Uniwind.hasAdaptiveThemes
		? "system"
		: Uniwind.currentTheme === "dark"
			? "dark"
			: "light";

function keepTheme(theme: Theme) {
	Uniwind.setTheme(theme);
	void SecureStore.setItemAsync(KEY, theme).catch(() => {});
}

// the account keeps the theme and accent too, so the website and other phones follow
const saveToAccount = () =>
	graphql(UPDATE_PREFERENCES, {
		patch: { theme: currentTheme(), accent },
	}).catch(() => {});

export function setTheme(theme: Theme) {
	keepTheme(theme);
	void saveToAccount();
}

export const currentAccent = () => accent;

function keepAccent(name: Accent) {
	applyAccent(name);
	void SecureStore.setItemAsync(ACCENT_KEY, name).catch(() => {});
}

export function setAccent(name: Accent) {
	keepAccent(name);
	void saveToAccount();
}

/**
 * The account's saved theme and accent, taken once signed in (asked fresh, never a saved copy,
 * which could undo a newer pick); an account with none gets this phone's.
 */
export async function followAccount() {
	const saved = await graphql(APPEARANCE, {})
		.then((d) => d.me?.preferences)
		.catch(() => null);
	if (!saved) return;
	if (
		(saved.theme === "light" ||
			saved.theme === "dark" ||
			saved.theme === "system") &&
		saved.theme !== currentTheme()
	)
		keepTheme(saved.theme);
	if (saved.accent && saved.accent in ALL_ACCENTS && saved.accent !== accent)
		keepAccent(saved.accent);
	if (!saved.theme || !saved.accent) void saveToAccount();
}

export function toggleTheme(current: string) {
	const theme = current === "dark" ? "light" : "dark";
	setTheme(theme);
	toast.info(theme === "dark" ? "Dark mode on" : "Light mode on", {
		duration: 1800,
	});
}
